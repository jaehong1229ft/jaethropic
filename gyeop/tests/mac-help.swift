// 맥 시험 도우미. mac.test.cjs가 swiftc로 만들어 쓴다(앱에는 들어가지 않는다).
//   keys  "49+ 55+ 49- 55-"          진짜 키보드처럼 키 번호를 누르고(+) 뗀다(-). 사이에 "@가로,세로"를 넣으면 마우스로 그 자리를 누르고, "~80"을 넣으면 80ms 기다린다. "%35"를 넣으면 그 뒤로 신호 사이를 35ms로 한다(보통 90ms)
//   input com.apple.keylayout.ABC    입력기를 바꾸고 지금 입력기를 알려 준다
//   mouse 가로 세로 [횟수]             진짜 마우스처럼 화면의 그 자리를 누른다(왼쪽 위가 0 0). 2면 두 번 누른다. 그 자리에 있는 창을 위에서부터 적는다
//   photo 경로 형식 방향 [p3]         네 귀퉁이 색이 다른 400x300 사진을 방향 표시와 함께 만든다
//   names 프로세스번호                화면 읽기 기능으로 단추를 세고 이름이 있는지 본다(눌린 상태가 있는 단추는 체크 상자로 보인다)
import AppKit
import Carbon
import ImageIO

let a = CommandLine.arguments
func fail(_ m: String) -> Never { print(m); exit(2) }

switch a.count > 1 ? a[1] : "" {
case "keys":
  let mods: [CGKeyCode: CGEventFlags] = [55: .maskCommand, 56: .maskShift, 58: .maskAlternate, 59: .maskControl]
  var on = CGEventFlags(), gap: useconds_t = 90_000; let src = CGEventSource(stateID: .hidSystemState)
  for t in a[2].split(separator: " ") {
    if t.hasPrefix("~") { guard let ms = useconds_t(t.dropFirst()) else { fail("시간이 아님 \(t)") }; usleep(ms * 1000); continue }
    if t.hasPrefix("%") { guard let ms = useconds_t(t.dropFirst()) else { fail("시간이 아님 \(t)") }; gap = ms * 1000; continue }
    if t.hasPrefix("@") {
      let n = t.dropFirst().split(separator: ",").compactMap { Double($0) }; guard n.count == 2 else { fail("자리가 아님 \(t)") }
      for (k, wait) in [(CGEventType.mouseMoved, 120_000), (.leftMouseDown, 60_000), (.leftMouseUp, 0)] as [(CGEventType, useconds_t)] {
        guard let e = CGEvent(mouseEventSource: nil, mouseType: k, mouseCursorPosition: CGPoint(x: n[0], y: n[1]), mouseButton: .left) else { fail("마우스 신호를 만들지 못함") }
        e.setIntegerValueField(.mouseEventClickState, value: k == .mouseMoved ? 0 : 1); e.post(tap: .cghidEventTap); usleep(wait)
      }
      continue
    }
    let down = t.hasSuffix("+"); guard let c = CGKeyCode(t.dropLast()) else { fail("키 번호가 아님 \(t)") }
    if let m = mods[c] { if down { on.insert(m) } else { on.remove(m) } }
    guard let e = CGEvent(keyboardEventSource: src, virtualKey: c, keyDown: down) else { fail("키를 만들지 못함") }
    e.flags = on; e.post(tap: .cghidEventTap); usleep(gap)
  }

case "input":
  func find(_ id: String) -> TISInputSource? { (TISCreateInputSourceList([kTISPropertyInputSourceID as String: id] as CFDictionary, true)?.takeRetainedValue() as? [TISInputSource])?.first }
  if a[2].hasPrefix("com.apple.inputmethod.Korean"), let p = find("com.apple.inputmethod.Korean") { TISEnableInputSource(p) }
  guard let s = find(a[2]) else { fail("없는 입력기 \(a[2])") }
  let e = TISEnableInputSource(s), r = TISSelectInputSource(s); usleep(400_000)
  let now = TISCopyCurrentKeyboardInputSource().takeRetainedValue()
  print("켜기 \(e) 고르기 \(r) 지금", Unmanaged<CFString>.fromOpaque(TISGetInputSourceProperty(now, kTISPropertyInputSourceID)).takeUnretainedValue())

case "mouse":
  guard a.count > 3, let x = Double(a[2]), let y = Double(a[3]) else { fail("자리가 아님") }
  let times = a.count > 4 ? Int64(a[4]) ?? 1 : 1
  let p = CGPoint(x: x, y: y), all = CGDisplayBounds(CGMainDisplayID()); guard all.contains(p) else { fail("화면 밖의 자리 \(p) \(all)") }
  let over = (CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []).filter { w in
    guard let d = w[kCGWindowBounds as String] as? NSDictionary, let r = CGRect(dictionaryRepresentation: d) else { return false }; return r.contains(p)
  }
  print(over.prefix(4).map { "\($0[kCGWindowOwnerName as String] ?? "?")#\($0[kCGWindowLayer as String] ?? "?")" }.joined(separator: " > "))
  var steps: [(CGEventType, Int64, useconds_t)] = [(.mouseMoved, 0, 120_000)]
  for n in 1...times { steps.append((.leftMouseDown, n, 60_000)); steps.append((.leftMouseUp, n, 60_000)) }
  for (t, n, wait) in steps {
    guard let e = CGEvent(mouseEventSource: nil, mouseType: t, mouseCursorPosition: p, mouseButton: .left) else { fail("마우스 신호를 만들지 못함") }
    e.setIntegerValueField(.mouseEventClickState, value: n); e.post(tap: .cghidEventTap); usleep(wait)
  }

case "photo":
  let W = 400, H = 300, space = CGColorSpace(name: a.count > 5 ? CGColorSpace.displayP3 : CGColorSpace.sRGB)!
  let c = CGContext(data: nil, width: W, height: H, bitsPerComponent: 8, bytesPerRow: 0, space: space, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue)!
  // CoreGraphics는 아래에서 위로 센다: 위 왼쪽 빨강, 위 오른쪽 초록, 아래 왼쪽 파랑, 아래 오른쪽 밝은 회색
  for (x, y, v) in [(0, 150, [0.8, 0.2, 0.2]), (200, 150, [0.2, 0.7, 0.3]), (0, 0, [0.2, 0.3, 0.8]), (200, 0, [0.9, 0.9, 0.9])] {
    let k = CGColor(colorSpace: space, components: v.map { CGFloat($0) } + [1])!; c.setFillColor(k); c.fill(CGRect(x: x, y: y, width: 200, height: 150))
    let s = k.converted(to: CGColorSpace(name: CGColorSpace.sRGB)!, intent: .relativeColorimetric, options: nil)!.components!; print(s.prefix(3).map { String(Int(($0 * 255).rounded())) }.joined(separator: ","))
  }
  guard let d = CGImageDestinationCreateWithURL(URL(fileURLWithPath: a[2]) as CFURL, a[3] as CFString, 1, nil) else { fail("이 형식으로 쓸 수 없음 \(a[3])") }
  CGImageDestinationAddImage(d, c.makeImage()!, [kCGImagePropertyOrientation: Int(a[4])!] as CFDictionary)
  if !CGImageDestinationFinalize(d) { fail("사진을 쓰지 못함") }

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
