// One call per process. Quickshell owns stdin. A closed pipe ends the call,
// even if the panel disappeared during setup. No server or debugging port.
import {execFile, spawn} from "node:child_process"
import {mkdtempSync, readFileSync, rmSync} from "node:fs"
import {createInterface} from "node:readline"
import {isAbsolute} from "node:path"
import {setTimeout as delay} from "node:timers/promises"
import {promisify} from "node:util"
import {pathToFileURL} from "node:url"

// Snapshot playback before the call browser exists. Keep the sink, filters,
// other calls and any changes the listener makes during the call alone.
const execute = promisify(execFile)
async function pactl(...args) {
  const {stdout} = await execute("pactl", args, {timeout: 1500})
  return stdout
}

export async function lowerPlayback(run = pactl) {
  async function streams() {
    try { return JSON.parse(await run("-f", "json", "list", "sink-inputs")) }
    catch { return [] }
  }
  const saved = new Map()
  const levels = stream => Object.values(stream.volume).map(channel => channel.value)
  const set = (stream, values) => run("set-sink-input-volume", String(stream.index), ...values.map(String))
  await Promise.all((await streams()).map(async stream => {
    const props = stream.properties
    if (stream.corked || stream.mute || !props["application.name"] || props["node.virtual"] === "true"
        || /^(phone|communication|event|notification|production)$/i.test(props["media.role"])) return
    const original = levels(stream)
    if (!original.some(Boolean)) return
    const reduced = original.map(value => Math.round(value / 2))
    try {
      await set(stream, reduced)
      saved.set(stream.index, {original, reduced, serial: props["object.serial"]})
    } catch { /* A stream can disappear at any time. */ }
  }))
  return async () => {
    if (!saved.size) return
    await Promise.all((await streams()).map(async stream => {
      const prior = saved.get(stream.index)
      if (!prior || prior.serial !== stream.properties["object.serial"]) return
      const current = levels(stream)
      if (current.length !== prior.reduced.length || current.some((v, i) => Math.abs(v - prior.reduced[i]) > 1)) return
      try { await set(stream, prior.original) } catch { /* The player closed. */ }
    }))
  }
}

export async function browser(binary, flags = [], report = () => {}) {
  const runtime = process.env.XDG_RUNTIME_DIR
  if (!runtime || !isAbsolute(runtime)) throw Error("runtime")
  const profile = mkdtempSync(runtime + "/dot-voice-")
  const page = new URL("./voice.html", import.meta.url).href
  const child = spawn(binary, ["--headless", "--disable-background-networking", "--no-first-run",
    "--autoplay-policy=no-user-gesture-required", "--remote-debugging-pipe", "--user-data-dir=" + profile,
    ...flags, "about:blank"], {stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"]})
  const pending = new Map()
  let serial = 0, sessionId, buffer = ""
  child.on("error", () => {})
  child.stdio[3].on("error", () => {})
  child.on("close", async () => {
    for (const done of [...pending.values()]) done({})
    // Chromium’s network process can finish writing after the parent exits.
    await delay(750)
    rmSync(profile, {recursive: true, force: true, maxRetries: 3})
  })
  child.stdio[4].setEncoding("utf8").on("data", chunk => {
    const frames = (buffer + chunk).split("\0")
    buffer = frames.pop()
    for (const frame of frames) {
      const message = JSON.parse(frame)
      if (message.method === "Runtime.bindingCalled" && message.sessionId === sessionId
          && message.params.name === "ringState" && ["ring", "gap", "steady"].includes(message.params.payload))
        report(message.params.payload)
      pending.get(message.id)?.(message)
    }
  })
  function rpc(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++serial
      const timer = setTimeout(() => done({}), 10000)
      function done(message) {
        clearTimeout(timer)
        pending.delete(id)
        if (message.result) resolve(message.result)
        else reject(Error(method))
      }
      pending.set(id, done)
      child.stdio[3].write(JSON.stringify({id, sessionId, method, params}) + "\0")
    })
  }
  async function run(expression) {
    const result = await rpc("Runtime.evaluate", {expression, awaitPromise: true, returnByValue: true})
    if (result.exceptionDetails) throw Error("media")
    return result.result.value
  }
  try {
    const {targetId} = await rpc("Target.createTarget", {url: "about:blank"})
    await rpc("Browser.grantPermissions", {origin: "file://", permissions: ["audioCapture"]})
    sessionId = (await rpc("Target.attachToTarget", {targetId, flatten: true})).sessionId
    await rpc("Runtime.enable")
    await rpc("Runtime.addBinding", {name: "ringState"})
    await rpc("Page.navigate", {url: page})
    for (let i = 0; i < 60; i++) {
      if (await run('typeof offer === "function"')) return {run, close: () => child.kill()}
      await delay(50)
    }
    throw Error("page")
  } catch (error) {
    child.kill()
    throw error
  }
}

export async function call(controls, open, post, report, lower) {
  let restore, media, path, connected = false
  let ending = false, restoring, releasing
  const wake = new AbortController()
  function stop() {
    ending = true
    wake.abort()
    media?.close()
    media = null
    // Never wait for the status poll, an outstanding attach or the HTTP
    // response before restoring local audio. Allocation may finish later.
    if (restore) { restoring = restore(); restore = null }
    if (path && !releasing) releasing = post(path + "/stop", {}).catch(() => null)
  }
  controls.on("close", stop)
  controls.on("line", line => {
    if (line === "stop") stop()
    if (connected && !ending && line === "mute") {
      media.run("mic.enabled = !mic.enabled").then(on => report(on ? "live" : "muted"), stop)
    }
  })
  try {
    if (lower) restore = await lower()
    if (ending) return
    media = await open(report)
    if (ending) return
    const sdp = await media.run("offer()")
    if (ending) return
    // Let allocation finish even after cancellation so we can release its ID.
    const response = await post("", {sdp})
    const id = response.headers.get("location")?.split("?")[0].split("/").at(-1)
    if (!id || !/^[\w~-]+$/.test(id)) throw Error("call")
    path = "/" + id
    if (ending) return
    const answer = await response.text()
    await media.run('peer.setRemoteDescription({type:"answer",sdp:' + JSON.stringify(answer) + '})')
    if (ending) return
    await post(path + "/attach", {})
    let deadline = Date.now() + 15000
    while (!ending) {
      const state = await media.run("callStatus()")
      if (state === "ended" || Date.now() > deadline) throw Error("disconnected")
      if (state === "connected") {
        deadline = Date.now() + 8000
        if (!connected) { connected = true; report("live") }
      }
      await delay(350, undefined, {signal: wake.signal})
    }
  } catch (error) {
    if (!ending) throw error
  } finally {
    stop()
    await Promise.all([restoring, releasing])
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const headers = new Headers({"Content-Type": "application/json"})
  for (const line of readFileSync(3, "utf8").trim().split("\n")) {
    const colon = line.indexOf(":")
    headers.set(line.slice(0, colon), line.slice(colon + 1).trim())
  }
  const base = "https://chatgpt.com/backend-api/tbo/" + encodeURIComponent(process.argv[2]) + "/voice/calls"
  async function post(path, body) {
    const response = await fetch(base + path, {method: "POST", headers, body: JSON.stringify(body),
      redirect: "error", signal: AbortSignal.timeout(15000)})
    if (!response.ok) throw Error("call")
    return response
  }
  const controls = createInterface({input: process.stdin})
  for (const signal of ["SIGTERM", "SIGINT"]) process.once(signal, () => controls.close())
  process.stdout.on("error", () => controls.close())
  try {
    await call(controls, report => browser(process.argv[3], [], report), post, state => console.log(state), lowerPlayback)
  } catch (error) {
    process.exitCode = error.message === "media" ? 2 : 1
  } finally {
    controls.close()
    process.stdin.unref()
  }
}
