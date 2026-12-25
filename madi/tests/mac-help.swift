// 맥 시험 도우미. mac.test.cjs가 swiftc로 만들어 쓴다(앱에는 들어가지 않는다).
//   keys  "49+ 55+ 49- 55-"          진짜 키보드처럼 키 번호를 누르고(+) 뗀다(-)
//   mouse 가로 세로                   진짜 마우스처럼 화면의 그 자리를 누른다(왼쪽 위가 0 0)
//   input com.apple.keylayout.ABC    입력기를 바꾸고 지금 입력기를 알려 준다
//   names 프로세스번호                화면 읽기 기능으로 단추를 세고 이름이 있는지 본다(눌린 상태가 있는 단추는 체크 상자로 보인다)
//   sound 파일                        퀵타임과 같은 방식으로 틀 때 가장 큰 소리가 나는 시각(초), 크기, 길이
//   frame 파일 초 나올파일            퀵타임과 같은 방식으로 푼 그 시각의 화면을 160×90 RGBA로 적는다
import AppKit
import AVFoundation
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

case "mouse":
  guard a.count > 3, let x = Double(a[2]), let y = Double(a[3]) else { fail("자리가 아님") }
  let src = CGEventSource(stateID: .hidSystemState)
  for (t, wait) in [(CGEventType.mouseMoved, 120_000), (.leftMouseDown, 70_000), (.leftMouseUp, 120_000)] {
    guard let e = CGEvent(mouseEventSource: src, mouseType: t, mouseCursorPosition: CGPoint(x: x, y: y), mouseButton: .left) else { fail("마우스 신호를 만들지 못함") }
    e.post(tap: .cghidEventTap); usleep(useconds_t(wait))
  }
  // 그 자리에 있는 창을 위에서부터 적는다. 알림 같은 것이 가리면 누른 것이 앱에 닿지 않는다
  let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
  let over = list.filter { w in guard let d = w[kCGWindowBounds as String] as? NSDictionary, let r = CGRect(dictionaryRepresentation: d) else { return false }; return r.contains(CGPoint(x: x, y: y)) }.prefix(4).map { "\($0[kCGWindowOwnerName as String] ?? "?")#\($0[kCGWindowLayer as String] ?? "?")" }
  print(over.first?.hasPrefix("마디") == true || over.first?.hasPrefix("Madi") == true ? "" : over.joined(separator: " > "), CGEvent(source: nil)?.location ?? .zero)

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

case "sound":
  let s = AVURLAsset(url: URL(fileURLWithPath: a[2])), tracks = s.tracks(withMediaType: .audio); guard !tracks.isEmpty, let r = try? AVAssetReader(asset: s) else { fail("소리 없음") }
  let o = AVAssetReaderAudioMixOutput(audioTracks: tracks, audioSettings: [AVFormatIDKey: kAudioFormatLinearPCM, AVSampleRateKey: 48000, AVNumberOfChannelsKey: 1, AVLinearPCMBitDepthKey: 32, AVLinearPCMIsFloatKey: true, AVLinearPCMIsBigEndianKey: false, AVLinearPCMIsNonInterleaved: false])
  r.add(o); guard r.startReading() else { fail("읽지 못함 \(r.error?.localizedDescription ?? "")") }
  var top: Float = 0, at = -1.0, n = 0
  while let b = o.copyNextSampleBuffer() {
    guard let d = CMSampleBufferGetDataBuffer(b) else { continue }; let t = CMTimeGetSeconds(CMSampleBufferGetPresentationTimeStamp(b)), c = CMBlockBufferGetDataLength(d) / 4; var v = [Float](repeating: 0, count: c)
    CMBlockBufferCopyDataBytes(d, atOffset: 0, dataLength: c * 4, destination: &v); for i in 0..<c where abs(v[i]) > top { top = abs(v[i]); at = t + Double(i) / 48000 }; n += c
  }
  print(at, top, Double(n) / 48000)

case "frame":
  let g = AVAssetImageGenerator(asset: AVURLAsset(url: URL(fileURLWithPath: a[2]))); g.requestedTimeToleranceBefore = .zero; g.requestedTimeToleranceAfter = .zero
  guard let m = try? g.copyCGImage(at: CMTime(seconds: Double(a[3])!, preferredTimescale: 60000), actualTime: nil) else { fail("화면 없음") }
  // 그림이 가진 색 공간 그대로 그려서, 색을 바꾸지 않은 값을 본다
  let of = { (s: CGColorSpace) in CGContext(data: nil, width: 160, height: 90, bitsPerComponent: 8, bytesPerRow: 640, space: s, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue) }, own = m.colorSpace ?? CGColorSpaceCreateDeviceRGB()
  guard let c = of(own) ?? of(CGColorSpace(name: CGColorSpace.sRGB)!) else { fail("그릴 수 없음") }; c.interpolationQuality = .high; c.draw(m, in: CGRect(x: 0, y: 0, width: 160, height: 90))
  try! Data(bytes: c.data!, count: 160 * 90 * 4).write(to: URL(fileURLWithPath: a[4])); print((own.name as String?) ?? "이름 없는 색 공간", m.width, m.height)

default: fail("모르는 일")
}
