// 임시 실험: 앱에서 초점이 있는 칸의 글을 읽는다
import Cocoa
import ApplicationServices
let app = AXUIElementCreateApplication(pid_t(CommandLine.arguments[1])!)
var f: CFTypeRef?, v: CFTypeRef?
AXUIElementCopyAttributeValue(app, kAXFocusedUIElementAttribute as CFString, &f)
guard let e = f else { print("초점 없음"); exit(0) }
AXUIElementCopyAttributeValue(e as! AXUIElement, kAXValueAttribute as CFString, &v)
print((v as? String) ?? "값 없음")
