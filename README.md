# Dot Companion

Call your ChatGPT Dot or send a message from the Omarchy bar. Type in the
panel, dictate a message from anywhere, and get notified when your Dot replies.

[View Dot Companion on Omarchy Plugins](https://plugins.omarchy.org/plugin.html?id=pomartel.dot-companion)

![Dot Companion on the Omarchy bar, with an animated pet above a conversation about what's for dinner.](screenshots/readme.png)

- Call your Dot from the panel or with a global shortcut.
- Send messages, follow links, and react to replies.
- Use **+** beside the message box to share photos, files, or screenshots.
- Choose whether replies appear in the panel or as desktop notifications.
- If your Dot has a Codex pet, it waves when you open the panel and cheers
  when a reply arrives. You can also put the pet on your bar.

## Demo


https://github.com/user-attachments/assets/65e1c183-fe5a-43c9-8a71-4d94aceae039


## Requirements

- Omarchy with `cmp` (from `diffutils`) for avatar changes and `flock` (from
  `util-linux`) to coordinate local cache checks and session renewals.
- A ChatGPT account with a Dot.
- [Codex](https://developers.openai.com/codex/cli) signed in to that account
  with `codex login`. An API key alone won't work.
- For live activity emoji, install Node.js 22 or newer and an emoji font.
- For calls, install Node.js 22 or newer and Chromium or Brave.
- For dictation, set up dictation in Omarchy under
  **Setup → Defaults → Dictation**.

OpenAI does not make or endorse this plugin. It uses the same private
interface as the ChatGPT web app, which can change without notice.

## Install

```sh
omarchy plugin add https://github.com/pomartel/omarchy-dot-companion.git --enable
```

Dot Companion uses the ChatGPT session that Codex saves in `auth.json`. When
it expires, the plugin asks Codex to renew it and never writes the file itself. If you aren't signed in, choose
**Sign in with Codex** in the panel. The plugin can't use a session stored in the system keyring.

## Getting started

1. Click the cloud icon on the bar to open your conversation. Type a message
   and press <kbd>Enter</kbd> to send it.
2. Right-click the icon to open **Settings**. You can also press <kbd>Ctrl</kbd> + <kbd>,</kbd>
   in the panel.
3. Under **Notifications → Show in**, choose **Panel** or **System notification**.
4. If your Dot has a pet, select **Panel and bar → Bar icon → The Dot's pet**
   to replace the cloud.

### Call from anywhere

Click the phone in the upper right of the panel to call your Dot. While
you hear the ringback tone, the phone on the bar pulses amber. It turns
solid green when your Dot answers.

Use the microphone button to mute or unmute yourself. When you're muted,
the bar shows a green crossed-out microphone in place of the phone.

Closing the panel keeps the call going. Click the call icon on the bar
to reopen the controls. Click the red phone to hang up. Audio stops
immediately while the browser closes in the background.

With `pactl` (from `libpulse`), starting a call halves the volume of
applications already playing audio. The speaker volume stays the same.
When the call ends, playback returns to its previous level unless you
adjusted that stream during the call. Your Dot's voice keeps a volume of its
own, separate from your browser's. Calls also work without `pactl`.

In **Settings → Voice calls → Shortcut**, press a free key combination.
Press it once to call without opening the panel and again to hang up. Backspace
or Delete clears it. The plugin binds it in Hyprland at runtime and leaves
your configuration files alone. Calls and dictation use separate shortcuts
and cannot use the microphone at the same time.

Press Escape to cancel a call your Dot has not answered yet, whichever
window has the keyboard.

### Dictate from anywhere

In **Settings → Dictation**, click the **Shortcut** field and press the keys you
want to use. If you don't see **Dictation**, set it up in Omarchy first.

- **Toggle** (default) — Press the shortcut to start, then press it again to stop.
- **Hold** — Hold the shortcut while you speak and release it to stop.

Both modes send automatically when you finish dictating. If the panel is
open, the message includes any text already in the box. Press Escape during
a recording to cancel, whichever window has the keyboard.

Escape works the same way for calls, dictation and replies: the plugin binds
it in Hyprland only while a call rings, a dictation records or a reply shows,
next to any binding you already have on it.

## Settings

Right-click the bar icon to change settings, or edit the widget entry in
`~/.config/omarchy/shell.json`. This example shows all messages in the panel
for eight seconds.

```json
{ "id": "pomartel.dot-companion", "notifications": "always", "replyIn": "plugin", "replyTimeout": 8 }
```

| Setting | Default | Values |
| --- | --- | --- |
| `notifications` | `"replies"` | `"replies"` to messages sent from here, `"always"` for every Dot message, `"off"` |
| `replyIn` | `"plugin"` | `"plugin"` opens the panel, `"system"` sends a desktop notification |
| `replyTimeout` | `8` | 1–600 seconds for the panel, 8–30 for system notifications, `0` to keep open |
| `callShortcut` | None | A key combination such as `"SUPER + SHIFT + PERIOD"` |
| `dictationShortcut` | None | A key combination such as `"SUPER + PERIOD"` or a function key such as `"F9"` |
| `dictationShortcutMode` | Toggle | `"hold"` dictates while the shortcut is held down |
| `barIcon` | Cloud | `"pet"` shows the Codex pet on the bar |
| `language` | Automatic | `"en"`, `"fr"`, `"es"`, `"pt"`, `"de"` or `"it"` (only in `shell.json`) |
| `panelWidth` | `380` | 360–1000 |
| `panelHeight` | `560` | 280–1200, the maximum height before the conversation scrolls |

Messages that arrive while the computer sleeps are not announced when it
wakes. You will find them in the conversation.

## Commands and shortcuts

```sh
omarchy-shell pomartel.dot-companion toggle         # open or close the panel
omarchy-shell pomartel.dot-companion settings       # open or close the settings
omarchy-shell pomartel.dot-companion call           # call or hang up
omarchy-shell pomartel.dot-companion mute           # mute or unmute
omarchy-shell pomartel.dot-companion hangup         # end an active call
omarchy-shell pomartel.dot-companion dictate        # start or stop dictation
omarchy-shell pomartel.dot-companion dictateStart   # or start and stop separately
omarchy-shell pomartel.dot-companion dictateStop
omarchy-shell pomartel.dot-companion dictateCancel
omarchy-shell pomartel.dot-companion refresh        # read the conversation again
```

## Privacy

Starting a call opens the default microphone. A separate headless Chromium
or Brave process uses a local page and a temporary profile under
`$XDG_RUNTIME_DIR`. Node.js sets up the call with ChatGPT using the Codex
session. The browser exchanges audio with OpenAI over WebRTC. Muting sends
silence. Hanging up closes the browser and removes its temporary profile. The
next call removes one left by a crash.
The plugin does not save audio. ChatGPT may show a call and its summary
in your conversation, which the plugin caches like other messages.

While the panel is open and for up to three minutes after you send a message,
Node.js subscribes to ChatGPT messaging updates
over `wss://ws.chatgpt.com`. The feed covers the account. Only the current
Dot's reply IDs, progress identifiers, state and emoji reach the plugin. Progress is
never saved. The bar icon animates when the Dot keeps working after a reply,
even with the panel closed and notifications off.
Without live updates, or until the Dot gives an emoji, the panel shows only the dots.

Messages and files go through `chatgpt.com`. Adding files queues them for
upload, up to three at a time, even if you never send the message. Removing
a waiting file takes it out of the queue. You can attach up to 10 files of
up to 50 MB each. Codex renews the session with `auth.openai.com`.

The panel shows text first, then downloads up to two pictures at a time.
ChatGPT attachments load automatically. Avatars and downloads can also
come from `*.oaiusercontent.com`, and pet animations from `chatgpt.com`
and `persistent.oaistatic.com`.

Up to four Markdown previews per message appear separately from attachments.
For an external picture, the panel shows the host. Clicking requests that
HTTPS address once, without ChatGPT session headers or redirects. The host
sees your IP address and the requested URL. A failed request needs another
click. The standalone `messages` command skips external pictures. Temporary
image addresses stay out of the saved conversation.

The last 32 messages are cached in `~/.cache/pomartel.dot-companion`.
Private media is grouped by account and conversation. The unsent text is
stored separately in `~/.local/state/pomartel.dot-companion`. A verified
sign-out or account change clears the previous account's conversation,
draft and private media. An unreadable session postpones cleanup. On
upgrade, the last room and screenshots are migrated when the saved account
matches. Other unscoped media caches are discarded.

The running plugin checks locally at startup, when the session changes
and hourly while signed in. It scans all rooms at most once an hour,
removing cached screenshots older than one day, downloaded documents
older than 30 days, and images and avatars older than 60 days. Public
pet animations are shared. Original files you selected are left alone.

## Remove

```sh
omarchy plugin remove pomartel.dot-companion
rm -rf ~/.cache/pomartel.dot-companion ~/.local/state/pomartel.dot-companion
```

Also remove any bindings you added. Your Codex sign-in and your ChatGPT
conversation are not touched.

## Development

```sh
node tests/activity.test.mjs # live progress events
node tests/model.test.js     # message model and Markdown
node tests/voice.test.mjs    # local WebRTC with simulated audio (append chromium to use it)
bash tests/dot.test.sh       # dot.sh against a fake ChatGPT
bash tests/panel.test.sh     # QML tests in headless Sway
omarchy plugin validate .
/usr/lib/qt6/bin/qmllint -I /usr/share/omarchy/shell *.qml
omarchy agent look plugin .  # render the bar widget
```

Use Qt 6 for linting. To resolve Quickshell's `qs.Commons` and `qs.Ui`
imports outside the running shell, add a temporary import root outside
the checkout.

```sh
(
  imports=$(mktemp -d) || exit 1
  trap 'rm -f "$imports/qs" && rmdir "$imports"' EXIT
  ln -s /usr/share/omarchy/shell "$imports/qs" || exit 1
  /usr/lib/qt6/bin/qmllint -I /usr/share/omarchy/shell -I "$imports" *.qml
)
```

`./dot.sh check` tests the real connection and `./dot.sh messages` prints the
latest page as JSON; both are read-only. Run `./dot.sh` without arguments for
the other commands, some of which change the real conversation.

## Releases

Changes are listed in [CHANGELOG.md](CHANGELOG.md). Each release bumps
`version` in `manifest.json` and is tagged `vX.Y.Z`.

## License

MIT. See [LICENSE](LICENSE).
