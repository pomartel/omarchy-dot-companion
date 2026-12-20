// Listen while the panel is open or following a send. Never print a signed URL,
// message body, progress text or an icon URL from the account-wide stream.
import { readFileSync } from "node:fs"
import { pathToFileURL } from "node:url"

const topic = "calpico-chatgpt-messaging"
const id = /^[a-zA-Z0-9_~-]{1,256}$/

export function activity(frame, room, member) {
  const event = frame?.payload
  const data = event?.payload
  if (frame?.type !== "message" || frame.topic_id !== topic || data?.room_id !== room) return
  if (event.type === "calpico-message-add") {
    const message = data.message
    if (message?.account_user_id === member && typeof message.id === "string" && id.test(message.id))
      return {reply: message.id}
    return
  }
  if (event.type !== "calpico-is-responding-heartbeat" || data.source?.account_user_id !== member) return
  const p = data.progress
  if (!p || typeof p.request_id !== "string" || !id.test(p.request_id) ||
      !Number.isSafeInteger(p.revision) || p.revision < 0 ||
      (p.after_reply_message_id != null && (typeof p.after_reply_message_id !== "string" ||
        !id.test(p.after_reply_message_id)))) return
  const image = p.inline?.image
  const icon = image?.type === "emoji" ? image.emoji : p.inline?.emoji
  const emoji = typeof icon === "string" && icon.length <= 32 && /^\p{RGI_Emoji}$/v.test(icon) ? icon : ""
  return {request: p.request_id, after: p.after_reply_message_id ?? "", revision: p.revision,
    active: data.typing !== false || !!p.inline, emoji}
}

export function listen(url, room, member) {
  const address = new URL(url)
  if (address.origin !== "wss://ws.chatgpt.com" || address.username || address.password) throw Error()
  const socket = new WebSocket(address)
  const deadline = setTimeout(() => process.exit(1), 15000)
  socket.onopen = () => socket.send(JSON.stringify([
    {id: 1, command: {type: "connect"}},
    {id: 2, command: {type: "subscribe", topic_id: topic}}
  ]))
  socket.onmessage = ({data}) => {
    let frames
    try { frames = JSON.parse(data) } catch { return }
    for (const frame of Array.isArray(frames) ? frames : [frames]) {
      if (frame?.reply?.type === "subscribe" && frame.reply.topic_id === topic) {
        clearTimeout(deadline)
        console.log("ready")
      }
      // Deliberately skip replayed messages nested in the subscription reply.
      const update = activity(frame, room, member)
      if (update) console.log(JSON.stringify(update))
    }
  }
  socket.onerror = socket.onclose = () => process.exit(1)
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { listen(JSON.parse(readFileSync(0, "utf8")).websocket_url, ...process.argv.slice(2)) }
  catch { process.exit(1) }
}
