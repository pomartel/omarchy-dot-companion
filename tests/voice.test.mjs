import assert from "node:assert/strict"
import {EventEmitter} from "node:events"
import {browser, call} from "../voice.mjs"

// Cancel while ChatGPT allocates the call, or fail to attach. Both must stop it.
for (const cancel of [true, false]) {
  const controls = new EventEmitter()
  const paths = []
  const result = call(controls, async () => ({run: async () => "offer", close() {}}), async path => {
    paths.push(path)
    if (!path) {
      if (cancel) controls.emit("close")
      return new Response("answer", {headers: {location: "/calls/test"}})
    }
    if (path.endsWith("attach")) throw Error("attach")
  }, assert.fail)
  if (cancel) await result
  else await assert.rejects(result, /attach/)
  assert.deepEqual(paths, cancel ? ["", "/test/stop"] : ["", "/test/attach", "/test/stop"])
}

// Two local peers, generated audio, muted speakers. No session or network API.
const controls = new EventEmitter()
const states = []
let media, stopped = false, audio
const timeout = setTimeout(() => controls.emit("close"), 10000)
await call(controls, async () => {
  media = await browser(process.argv[2] || "brave", ["--use-fake-device-for-media-stream", "--mute-audio"])
  return media
}, async (path, body) => {
  if (path === "/test/stop") { stopped = true; return }
  if (path === "/test/attach") return
  assert.equal(path, "")
  assert.match(body.sdp, /m=audio/)
  const answer = await media.run(`(async () => {
    window.other = new RTCPeerConnection()
    other.addTrack(mic.clone())
    await other.setRemoteDescription(peer.localDescription)
    await other.setLocalDescription(await other.createAnswer())
    if (other.iceGatheringState !== "complete") await new Promise(resolve => {
      other.onicegatheringstatechange = () => { if (other.iceGatheringState === "complete") resolve() }
    })
    return other.localDescription.sdp
  })()`)
  return new Response(answer, {headers: {location: "/calls/test"}})
}, state => {
  states.push(state)
  if (states.length < 3) controls.emit("line", "mute")
  else setTimeout(async () => {
    try {
      audio = await media.run(`(async () => {
        const stats = [...(await peer.getStats()).values()]
        return [stats.some(s => s.type === "outbound-rtp" && s.bytesSent > 0),
          stats.some(s => s.type === "inbound-rtp" && s.bytesReceived > 0),
          !output.paused && output.currentTime > 0, mic.enabled]
      })()`)
    } finally { controls.emit("line", "stop") }
  }, 1000)
})
clearTimeout(timeout)
assert.deepEqual(audio, [true, true, true, true])
assert.deepEqual(states, ["live", "muted", "live"])
assert.ok(stopped)
console.log("Voice tests passed.")
