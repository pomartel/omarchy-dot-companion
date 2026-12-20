import assert from "node:assert/strict"
import { activity, listen } from "../activity.mjs"

const progress = {request_id: "ask", revision: 7, inline: {emoji: "💭", text: "private"}}
const data = {room_id: "r", source: {account_user_id: "dot"}, progress}
const frame = {type: "message", topic_id: "calpico-chatgpt-messaging",
  payload: {type: "calpico-is-responding-heartbeat", payload: data}}
const read = () => activity(frame, "r", "dot")
assert.deepEqual(read(), {request: "ask", revision: 7, after: "", active: true, emoji: "💭"})
assert.equal(activity(frame, "other", "dot"), undefined)
assert.equal(activity(frame, "r", "other"), undefined)
assert.equal(activity({reply: {messages: [frame]}}, "r", "dot"), undefined)
progress.after_reply_message_id = "first"
progress.inline.image = {type: "emoji", emoji: "👩🏽‍💻"}
assert.equal(read().emoji, "👩🏽‍💻")
assert.equal(read().after, "first")
progress.inline = {image: {type: "url", url: "https://example.org"}, emoji: "<b>"}
assert.equal(read().emoji, "")
progress.inline = null
data.typing = false
assert.equal(read().active, false)
progress.revision = -1
assert.equal(read(), undefined)
frame.payload = {type: "calpico-message-add", payload: {room_id: "r",
  message: {account_user_id: "dot", id: "first", content: "private"}}}
assert.deepEqual(read(), {reply: "first"})
assert.equal(activity(frame, "other", "dot"), undefined)
assert.equal(activity(frame, "r", "other"), undefined)
assert.throws(() => listen("wss://ws.chatgpt.com.example.org", "r", "dot"))
console.log("Activity tests passed.")
