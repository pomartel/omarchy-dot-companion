import assert from "node:assert/strict"
import {spawnSync} from "node:child_process"
import {EventEmitter} from "node:events"
import {mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync} from "node:fs"
import {tmpdir} from "node:os"
import {setTimeout as delay} from "node:timers/promises"
import {browser, call, lowerPlayback} from "../voice.mjs"

// Keep the two channels independent, skip paused players, and respect
// manual volume changes, recycled IDs and streams created during a call.
const players = [1, 2, 3, 4, 5].map(index => ({
  index, properties: {"application.name": "Player", "object.serial": index},
  volume: {left: {value: 60000}, right: {value: 40000}}
}))
players[3].corked = true
players[4].properties["media.role"] = "phone"
const restore = await lowerPlayback(async (command, id, left, right) => {
  if (command === "-f") return JSON.stringify(players)
  assert.equal(command, "set-sink-input-volume")
  const volume = players[Number(id) - 1].volume
  volume.left.value = Number(left)
  volume.right.value = Number(right)
})
const leftLevels = () => players.map(p => p.volume.left.value)
assert.deepEqual(leftLevels(), [30000, 30000, 30000, 60000, 60000])
assert.equal(players[0].volume.right.value, 20000)
players[1].volume.left.value = 50000
players[2].properties["object.serial"] = 100
players.push({...players[2], index: 6})
// A volume the user had already set to half is not one the call lowered.
players[3].volume = {left: {value: 30000}, right: {value: 20000}}
await restore()
assert.deepEqual(leftLevels(), [60000, 50000, 60000, 30000, 60000, 60000])
assert.equal(players[0].volume.right.value, 40000)

// A player gone by the end of the call must not come back at half volume:
// a silent stream in its name corrects what WirePlumber remembers.
{
  const player = {index: 7, properties: {"application.name": "Gone", "object.serial": 7},
    channel_map: "mono", volume: {mono: {value: 60000}}}
  let list = [player], ended = false
  const end = await lowerPlayback(async (command, id, level) => {
    if (command === "-f") return JSON.stringify(list)
    list.find(p => p.index === Number(id)).volume.mono.value = Number(level)
  }, prior => {
    assert.deepEqual([prior.name, prior.value, prior.channels, prior.map], ["application.name", "Gone", 1, "mono"])
    list = [{...player, index: 8, properties: {...player.properties, "object.serial": 8}}]
    return () => { ended = true }
  })
  assert.equal(player.volume.mono.value, 30000)
  list = []
  await end()
  assert.equal(list[0].volume.mono.value, 60000)
  assert.ok(ended)
}

// Cancel while ChatGPT allocates the call, or fail to attach. Both must stop it.
for (const cancel of [true, false]) {
  const controls = new EventEmitter()
  const paths = []
  let restored = false
  const result = call(controls, async () => ({run: async () => "offer", close() {}}), async path => {
    paths.push(path)
    if (!path) {
      if (cancel) controls.emit("close")
      return new Response("answer", {headers: {location: "/calls/test"}})
    }
    if (path.endsWith("attach")) throw Error("attach")
  }, assert.fail, async () => () => { restored = true })
  if (cancel) await result
  else await assert.rejects(result, /attach/)
  assert.ok(restored)
  assert.deepEqual(paths, cancel ? ["", "/test/stop"] : ["", "/test/attach", "/test/stop"])
}

// A microphone button that fails ends the call with an error, not in silence.
{
  const controls = new EventEmitter()
  const answers = {"offer()": "offer", "callStatus()": "connected"}
  await assert.rejects(call(controls, async () => ({close() {}, run: async expression => {
    if (expression.startsWith("mic.")) throw Error("mute")
    return answers[expression]
  }}), async () => new Response("answer", {headers: {location: "/calls/test"}}),
  () => setImmediate(() => controls.emit("line", "mute"))), /mute/)
}

// A browser deaf to SIGTERM is killed, and the profile of a dead process goes.
{
  const runtime = mkdtempSync(tmpdir() + "/dot-voice-test-")
  const before = process.env.XDG_RUNTIME_DIR
  const binary = runtime + "/deaf"
  writeFileSync(binary, "#!/bin/bash\ntrap '' TERM\necho $$ >" + runtime + "/pid\nwhile :; do sleep 0.1; done\n", {mode: 0o700})
  const dead = spawnSync("true").pid
  mkdirSync(`${runtime}/dot-voice-${dead}-old`)
  process.env.XDG_RUNTIME_DIR = runtime
  try {
    await assert.rejects(browser(binary))
    await delay(3500)
    assert.throws(() => process.kill(Number(readFileSync(runtime + "/pid", "utf8")), 0), {code: "ESRCH"})
    assert.deepEqual(readdirSync(runtime).filter(name => name.startsWith("dot-voice-")), [])
  } finally {
    process.env.XDG_RUNTIME_DIR = before
    rmSync(runtime, {recursive: true, force: true})
  }
}

// Two local peers, generated audio, muted speakers. No session or network API.
async function testCall(remote) {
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
    assert.ok(await media.run(`ring.loop && ring.context.state === "running" && !mic.enabled
      && ring.buffer.getChannelData(0).some(v => Math.abs(v) > 0.05)
      && ring.buffer.getChannelData(0).slice(ring.context.sampleRate * 2).every(v => v === 0)`))
    const answer = await media.run(`(async () => {
      window.other = new RTCPeerConnection()
      other.ondatachannel = ({channel}) => { window.sender = channel }
      const track = mic.clone()
      track.enabled = true
      other.addTrack(track)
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
    if (state === "hungup") return
    if (states.length < 3) controls.emit("line", "mute")
    else setTimeout(async () => {
      try {
        audio = await media.run(`(async () => {
          const stats = [...(await peer.getStats()).values()]
          return [stats.some(s => s.type === "outbound-rtp" && s.bytesSent > 0),
            stats.some(s => s.type === "inbound-rtp" && s.bytesReceived > 0),
            !output.paused && output.currentTime > 0, mic.enabled && !ring]
        })()`)
      } finally {
        if (remote) {
          await media.run(`sender.send(JSON.stringify({
            type: "session.closed", reason: "close_requested", close_source: "hangup_tool"
          }))`)
        } else {
          controls.emit("line", "stop")
          assert.ok(stopped, "The stop request waited for a poll")
        }
      }
    }, 1000)
  })
  clearTimeout(timeout)
  assert.deepEqual(audio, [true, true, true, true])
  assert.deepEqual(states, ["live", "muted", "live", ...(remote ? ["hungup"] : [])])
  assert.ok(stopped)
}
await testCall(false)
await testCall(true)
console.log("Voice tests passed.")
