// 맥 시험 도우미. mac.test.cjs가 swiftc로 만들어 쓴다(앱에는 들어가지 않는다).
//   keys  "49+ 55+ 49- 55-"          진짜 키보드처럼 키 번호를 누르고(+) 뗀다(-)
//   input com.apple.keylayout.ABC    입력기를 바꾸고 지금 입력기를 알려 준다
//   names 프로세스번호                화면 읽기 기능으로 단추를 세고 이름이 있는지 본다(눌린 상태가 있는 단추는 체크 상자로 보인다)
import AppKit
import Carbon

let a = CommandLine.arguments
func fail(_ m: String) -> Never { print(m); exit(2) }

switch a.count > 1 ? a[1] : "" {
case "keys":
  let mods: [CGKeyCode: CGEventFlags] = [55: .maskCommand, 56: .maskShift, 58: .maskAlternate, 59: .maskControl]
  var on = CGEventFlags(); let src = CGEventSource(stateID: .hidSystemState)
  for t in a[2].split(separator: " ") {
    let down = t.hasSuffix("+"); guard let c = CGKeyCode(t.dropLast()) else { fail("키 번호가 아님 \(t)") }
    if let m = mods[c] { if down { on.insert(m) } else { on.remove(m) } }
    guard let e = CGEvent(keyboardEventSource: src, virtualKey: c, keyDown: down) else { fail("키를 만들지 못함") }
    e.flags = on; e.post(tap: .cghidEventTap); usleep(90_000)
  }

case "input":
  func find(_ id: String) -> TISInputSource? { (TISCreateInputSourceList([kTISPropertyInputSourceID as String: id] as CFDictionary, true)?.takeRetainedValue() as? [TISInputSource])?.first }
  if a[2].hasPrefix("com.apple.inputmethod.Korean"), let p = find("com.apple.inputmethod.Korean") { TISEnableInputSource(p) }
  guard let s = find(a[2]) else { fail("없는 입력기 \(a[2])") }
  let e = TISEnableInputSource(s), r = TISSelectInputSource(s); usleep(400_000)
  let now = TISCopyCurrentKeyboardInputSource().takeRetainedValue()
  print("켜기 \(e) 고르기 \(r) 지금", Unmanaged<CFString>.fromOpaque(TISGetInputSourceProperty(now, kTISPropertyInputSourceID)).takeUnretainedValue())

case "names":
  guard AXIsProcessTrusted() else { fail("화면 읽기 권한 없음") }
  let app = AXUIElementCreateApplication(pid_t(a[2])!); var all = 0, buttons = 0, blank = 0, seen: [String] = []
  func get(_ e: AXUIElement, _ k: String) -> CFTypeRef? { var v: CFTypeRef?; return AXUIElementCopyAttributeValue(e, k as CFString, &v) == .success ? v : nil }
  func walk(_ e: AXUIElement, _ deep: Int) {
    all += 1; if deep > 60 || all > 20000 { return }
    if let r = get(e, kAXRoleAttribute) as? String, ["AXButton", "AXCheckBox", "AXRadioButton", "AXPopUpButton", "AXMenuButton"].contains(r) {
      let n = [kAXTitleAttribute, kAXDescriptionAttribute, kAXHelpAttribute].compactMap { get(e, $0) as? String }.first { !$0.isEmpty }
      buttons += 1; if let n { if seen.count < 400 { seen.append(n) } } else if (get(e, kAXSubroleAttribute) as? String)?.hasSuffix("Button") != true { blank += 1 }
    }
    for k in (get(e, kAXChildrenAttribute) as? [AXUIElement]) ?? [] { walk(k, deep + 1) }
  }
  walk(app, 0); print("요소 \(all) 단추 \(buttons) 이름 없음 \(blank)"); print(seen.joined(separator: "|"))

default: fail("모르는 일")
}
