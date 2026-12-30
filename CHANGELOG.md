# Changelog

Notable changes to Dot Companion. The version follows
[Semantic Versioning](https://semver.org/) and matches `version` in
`manifest.json`; each release is tagged `vX.Y.Z`.

## Unreleased

- On a light theme, messages fade gently and over a shorter distance as they scroll behind the Dot, rather than to black.
- The call button sits closer to the panel’s corner, in a pale round that stays visible.
- Messages that arrive while the computer sleeps are no longer announced when it wakes. They are in the conversation.
- Tables in the Dot’s messages are drawn as tables, rather than as rows of bars.
- A click elsewhere or Escape closes a reply that opened the panel. The click still reaches the window under it.
- Any emoji the Dot reacts with shows on the message, not only the six offered in the panel.
- A reaction from the Dot in place of a reply ends the wait: the dots go away.

## 1.3.0 — 2026-12-20

- The bar icon and pet animate while the Dot works on a follow-up, even with the panel closed.
- The dots show the Dot’s current emoji and return when it keeps working after a reply.
- Escape cancels a call the Dot has not answered yet, from any window.
- After Escape cancels a dictation, the keyboard is back within moments, even when nothing was heard.

## 1.2.0 — 2026-12-18

- Escape cancels a dictation started from the shortcut, even with the panel closed.
- Dictation waits for delayed text from Omarchy and leaves drafts unsent when nothing was heard.
- The dictation shortcut now sends the message automatically even when the panel is open.
- Bold text that contains italics is drawn in bold, without stray asterisks.

## 1.1.1 — 2026-12-15

- Reply notifications stay compact as they fade out.

## 1.1.0 — 2026-12-14

- The cloud and phone pulse a little faster.
- While a call connects, the phone pulses at the same pace as the cloud waiting for a reply.
- The pet stays visible on the bar at rest, including after a call.
- The phone and muted microphone icons now use the bar’s standard icon font size.
- The phone pulses amber while ringing and turns solid green once connected,
  even when the microphone is muted.
- The call button uses the same outlined handset as chatgpt.com.
- Messages fade to black as they scroll behind the Dot, as on chatgpt.com.
- Call your Dot from the panel, or from anywhere with a shortcut that leaves
  the panel closed. It rings until the call connects, and the call goes on
  with the panel closed. Mute the microphone or hang up from the panel, or
  ask your Dot to hang up.
- A phone on the bar pulses while the call connects and stays solid during it.
- Calls turn down other playback until you hang up.
- A call's duration and summary share a bubble in the conversation.
- The back button of the settings stays opaque under the pointer.

## 1.0.2 — 2026-12-12

- A Codex that stalls during a session renewal is stopped within a few
  seconds, so it can't hold up later renewals.

## 1.0.1 — 2026-12-12

- Codex renews an expired session itself: the plugin no longer writes
  Codex's `auth.json`, so it can't overwrite a login or renewal in progress.

## 1.0.0 — 2026-12-11

First public version.

- The conversation with your ChatGPT Dot in a panel under the bar: messages
  with images, links, files and reactions, and earlier messages on scroll.
- Write or dictate a message, and add photos, files or screenshots from **+**.
- Web addresses pasted into a message are clickable in the conversation.
- Dictation from anywhere with a recorded Hyprland shortcut, toggled or held.
- A notification when the Dot replies, in the panel or on the desktop.
- The Dot's Codex pet, animated in the panel and optionally on the bar.
- Settings in the panel, in English, French, Spanish, Portuguese, German and
  Italian.
- Long drafts scroll inside the message box. The cursor stays in view when
  you add files or change the panel height.
- All ten attachments stay visible alongside Markdown previews.
- The panel uploads up to three attachments at a time and keeps the rest in order.
- External Markdown images show their host and load when clicked.
- A message sent from another device ends local reply notifications for the
  previous exchange. The All messages setting still covers both.
- A verified account change or sign-out clears private media. An hourly
  local check removes expired files across conversations.
- The panel explains send, file, reaction and dictation errors in its
  selected language. The command line reports missing option values.
- The marketplace preview keeps the name, tagline and pet visible on wide cards.
  It highlights the pet and shows a sound wave for dictation.
- The README uses the same 16:9 image as the Sudomarchy post.
- The Sunset demo and a getting started guide show how to dictate a message,
  change notifications and put the Dot’s pet on the bar.
- After the Dot's first reply, the plugin checks every five seconds for
  follow-ups, such as an answer that arrives after the Dot restates the question.
- Messages appear without waiting for pictures, the avatar or its animation.
  A failed picture no longer holds up the rest.
- Scrolling back through a long conversation takes less work. Closed panels
  defer list updates, and reaction choices load when the menu opens.
- A file selection, screenshot or download that finishes after a change
  of account or conversation is ignored.
- An unreadable session hides the conversation and keeps the draft until
  the same account and conversation are verified again.
- A message refused at sign-in returns to the box with its files. A refused
  upload can be retried or removed after signing back in.
- Dictation stops on the bar where it started, even after switching monitors.
