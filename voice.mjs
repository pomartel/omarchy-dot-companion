// One call per process. Quickshell owns stdin. A closed pipe ends the call,
// even if the panel disappeared during setup. No server or debugging port.
import {execFile, spawn} from "node:child_process"
import {mkdtempSync, readFileSync, readdirSync, rmSync} from "node:fs"
import {rm} from "node:fs/promises"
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

// WirePlumber remembers one volume per application, under the first of these
// names it has.
const owner = ({properties}) => ["application.id", "application.name"].find(name => properties[name])

// A silent stream in the name of an application that has none left.
function silence({name, value, channels, map}) {
  const child = spawn("pacat", ["--playback", "--raw", "--channels=" + channels, "--channel-map=" + map,
    `--property=${name}=${value}`, "/dev/zero"], {stdio: "ignore"})
  child.on("error", () => {})
  return () => child.kill()
}

export async function lowerPlayback(run = pactl, stand = silence) {
  async function streams() {
    try { return JSON.parse(await run("-f", "json", "list", "sink-inputs")) }
    catch { return [] }
  }
  const saved = []
  const untouched = new Set()
  const levels = stream => Object.values(stream.volume).map(channel => channel.value)
  const serial = stream => stream.index + ":" + stream.properties["object.serial"]
  const set = (stream, values) => run("set-sink-input-volume", String(stream.index), ...values.map(String))
  await Promise.all((await streams()).map(async stream => {
    const props = stream.properties
    untouched.add(serial(stream))
    if (stream.corked || stream.mute || !props["application.name"] || props["node.virtual"] === "true"
        || /^(phone|communication|event|notification|production)$/i.test(props["media.role"])) return
    const original = levels(stream)
    if (!original.some(Boolean)) return
    const reduced = original.map(value => Math.round(value / 2))
    const name = owner(stream)
    try {
      await set(stream, reduced)
      untouched.delete(serial(stream))
      saved.push({original, reduced, serial: serial(stream), name, value: props[name],
        channels: original.length, map: stream.channel_map})
    } catch { /* A stream can disappear at any time. */ }
  }))

  const belongs = (stream, prior) => stream.properties[prior.name] === prior.value && owner(stream) === prior.name
  // A player that opened a new stream during the call got the lowered volume
  // back from WirePlumber, so look past the streams that were lowered.
  async function raise(list) {
    await Promise.all(list.map(async stream => {
      if (untouched.has(serial(stream))) return
      const current = levels(stream)
      const lowered = prior => current.length === prior.reduced.length
        && current.every((v, i) => Math.abs(v - prior.reduced[i]) <= 1)
      const own = saved.find(prior => prior.serial === serial(stream))
      const prior = own || saved.find(prior => belongs(stream, prior) && lowered(prior))
      if (!prior || !lowered(prior)) return
      try { await set(stream, prior.original) } catch { /* The player closed. */ }
    }))
  }
  return async () => {
    if (!saved.length) return
    const list = await streams()
    await raise(list)
    // With no stream left, only the remembered volume is still lowered.
    const gone = saved.filter((prior, i) => !list.some(stream => belongs(stream, prior))
      && saved.findIndex(other => other.name === prior.name && other.value === prior.value) === i)
    if (!gone.length) return
    const ends = gone.map(stand)
    try {
      for (let i = 0; i < 20; i++) {
        await delay(100)
        const now = await streams()
        if (!gone.every(prior => now.some(stream => belongs(stream, prior)))) continue
        // WirePlumber sets the remembered volume just after the stream appears.
        await delay(200)
        await raise(await streams())
        await delay(200)
        break
      }
    } finally { ends.forEach(end => end()) }
  }
}

// A killed process leaves its profile behind, named after it.
function sweep(runtime) {
  for (const name of readdirSync(runtime)) {
    const pid = Number(name.match(/^dot-voice-(\d+)-/)?.[1])
    if (!pid) continue
    try { process.kill(pid, 0) } catch (error) {
      if (error.code === "ESRCH") rm(runtime + "/" + name, {recursive: true, force: true, maxRetries: 3}).catch(() => {})
    }
  }
}

export async function browser(binary, flags = []) {
  const runtime = process.env.XDG_RUNTIME_DIR
  if (!runtime || !isAbsolute(runtime)) throw Error("runtime")
  sweep(runtime)
  const profile = mkdtempSync(runtime + "/dot-voice-" + process.pid + "-")
  const page = new URL("./voice.html", import.meta.url).href
  const child = spawn(binary, ["--headless", "--disable-background-networking", "--no-first-run",
    "--autoplay-policy=no-user-gesture-required", "--remote-debugging-pipe", "--user-data-dir=" + profile,
    ...flags, "about:blank"], {
    stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"],
    // Its own ID, so that the call never takes the volume, or the
    // microphone, WirePlumber remembers for the user's browser.
    env: {...process.env, PULSE_PROP: "application.id=pomartel.dot-companion"}
  })
  let force
  function close() {
    child.kill()
    // A browser that ignores SIGTERM would keep the microphone open.
    force ??= setTimeout(() => child.kill("SIGKILL"), 2000)
  }
  const pending = new Map()
  let serial = 0, sessionId, buffer = ""
  child.on("error", () => {})
  child.stdio[3].on("error", () => {})
  child.on("close", async () => {
    clearTimeout(force)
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
    await rpc("Page.navigate", {url: page})
    for (let i = 0; i < 60; i++) {
      if (await run('typeof offer === "function"')) return {run, close}
      await delay(50)
    }
    throw Error("page")
  } catch (error) {
    close()
    throw error
  }
}

export async function call(controls, open, post, report, lower) {
  let restore, media, path, connected = false
  let ending = false, restoring, releasing, failure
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
      media.run("mic.enabled = !mic.enabled").then(on => report(on ? "live" : "muted"), error => {
        if (!ending) failure = error
        stop()
      })
    }
  })
  try {
    if (lower) restore = await lower()
    if (ending) return
    media = await open()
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
      if (state === "hungup") { report("hungup"); return }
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
  if (failure) throw failure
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
    await call(controls, () => browser(process.argv[3]), post, state => console.log(state), lowerPlayback)
  } catch (error) {
    process.exitCode = error.message === "media" ? 2 : 1
  } finally {
    controls.close()
    process.stdin.unref()
  }
}
