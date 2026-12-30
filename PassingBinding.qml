import QtQuick
import Quickshell
import Quickshell.Hyprland
import "ShortcutModel.js" as ShortcutModel

// Bindings held in Hyprland while `active`, whichever window has the keyboard:
// `names` are those of ShortcutModel's PASSING.
Item {
  id: root

  required property var names
  property bool active: false
  readonly property string owner: ShortcutModel.uuid()
  property bool bound: false

  function bind(on) {
    if (on === bound) return
    bound = on
    Quickshell.execDetached(["hyprctl", "eval", names.map(function(name) {
      return on ? ShortcutModel.passingBindCode(name, owner) : ShortcutModel.releasePassingCode(name, owner)
    }).join("; ")])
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
