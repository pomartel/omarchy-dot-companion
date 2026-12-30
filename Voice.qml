import QtQuick
import Quickshell.Io

// One call shared by every monitor. The panel can close without hanging up.
Item {
  id: root
  required property var service
  property string phase: ""
  // An old worker can still be releasing its call after the controls reset.
  property bool finishing: false
  readonly property bool active: phase !== ""
  readonly property bool connected: phase === "live" || phase === "muted"
  property double started: 0
  property int seconds: 0
  readonly property string duration: Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0")

  function toggle(widget) {
    if (active) { stop(); return }
    if (!widget) return
    if (service.dictationOwner || !service.account || service.signedOut || service.offline) {
      widget.callError(service.dictationOwner ? "callBusy" : "callFailed")
      return
    }
    widget.problem = ""
    seconds = 0
    phase = "connecting"
    if (!finishing) worker.running = true
  }
  function stop() {
    if (!active) return
    phase = ""
    if (finishing) return
    finishing = true
    if (worker.running) worker.write("stop\n")
  }
  function mute() { if (connected) worker.write("mute\n") }

  // Escape cancels a call the Dot has not answered yet, from any window.
  PassingBinding { names: ["call"]; active: root.phase === "connecting" }

  Timer {
    running: root.connected
    interval: 1000
    repeat: true
    onTriggered: root.seconds = Math.floor((Date.now() - root.started) / 1000)
  }
  Process {
    id: worker
    command: [root.service.script, "voice", root.service.room]
    environment: ({DOT_COMPANION_ACCOUNT: root.service.account})
    stdinEnabled: true
    onStarted: if (root.finishing) write("stop\n")
    stdout: SplitParser {
      onRead: function(data) {
        if (root.finishing || !root.active) return
        if (data === "hungup") {
          root.phase = ""
          root.finishing = true
          return
        }
        if (data !== "live" && data !== "muted") return
        if (!root.connected) root.started = Date.now()
        root.phase = data
      }
    }
    onExited: function(code) {
      if (root.finishing) {
        root.finishing = false
        // A second press can request another call while the old one exits.
        if (root.active) { worker.running = true; return }
        if (root.service.account) root.service.refresh()
        return
      }
      root.phase = ""
      var w = root.service.focusedWidget()
      if (code !== 0 && w) w.callError(code === 6 ? "callRequires" : code === 2 ? "callMic" : "callFailed")
      if (root.service.account) root.service.refresh()
    }
  }
}
