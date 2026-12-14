// One call per process. Quickshell owns stdin. A closed pipe ends the call,
// even if the panel disappeared during setup. No server or debugging port.
import {spawn} from "node:child_process"
import {mkdtempSync, readFileSync, rmSync} from "node:fs"
import {createInterface} from "node:readline"
import {isAbsolute} from "node:path"
import {setTimeout as delay} from "node:timers/promises"
import {pathToFileURL} from "node:url"

export async function browser(binary, flags = []) {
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
      if (await run('typeof offer === "function"')) return {run, close: () => child.kill()}
      await delay(50)
    }
    throw Error("page")
  } catch (error) {
    child.kill()
    throw error
  }
}

export async function call(controls, open, post, report) {
  let media, path, ending = false, connected = false
  function stop() {
    ending = true
    media?.close()
  }
  controls.on("close", stop)
  controls.on("line", line => {
    if (line === "stop") stop()
    if (connected && !ending && line === "mute") {
      media.run("mic.enabled = !mic.enabled").then(on => report(on ? "live" : "muted"), stop)
    }
  })
  try {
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
      if (state === "ended" || Date.now() > deadline) throw Error("disconnected")
      if (state === "connected") {
        deadline = Date.now() + 8000
        if (!connected) { connected = true; report("live") }
      }
      await delay(350)
    }
  } catch (error) {
    if (!ending) throw error
  } finally {
    stop()
    if (path) await post(path + "/stop", {})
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
    await call(controls, () => browser(process.argv[3]), post, state => console.log(state))
  } catch (error) {
    process.exitCode = error.message === "media" ? 2 : 1
  } finally {
    controls.close()
    process.stdin.unref()
  }
}
