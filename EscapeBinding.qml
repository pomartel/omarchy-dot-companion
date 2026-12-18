import QtQuick
import Quickshell
import Quickshell.Hyprland
import "ShortcutModel.js" as ShortcutModel

// Escape bound in Hyprland while `active`, whichever window has the keyboard:
// `name` says what it cancels, "dictation" or "call".
Item {
  id: root

  required property string name
  property bool active: false
  readonly property string owner: ShortcutModel.uuid()
  property bool bound: false

  function bind(on) {
    if (on === bound) return
    bound = on
    Quickshell.execDetached(["hyprctl", "eval", on ? ShortcutModel.escapeBindCode(name, owner)
      : ShortcutModel.releaseEscapeCode(name, owner)])
  }
  onActiveChanged: bind(active)
  Component.onCompleted: bind(active)
  Component.onDestruction: if (bound) bind(false)
  // A reload of Hyprland's config forgets the binding.
  Connections {
    target: Hyprland
    function onRawEvent(event) {
      if (event.name === "configreloaded" && root.bound) {
        root.bound = false
        root.bind(true)
      }
    }
  }
}
