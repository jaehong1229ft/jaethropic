// 임시 실험(가락): 입력기가 창에 보내는 명령과 창이 돌려주는 답을 적는다
#import <AppKit/AppKit.h>
#import <objc/runtime.h>
static FILE *out;
static void say(NSString *s) { if (out) { fprintf(out, "%.0f %s\n", NSDate.date.timeIntervalSince1970 * 1000, s.UTF8String); fflush(out); } }
static NSString *R(NSRange r) { return r.location == NSNotFound ? @"-" : r.length ? [NSString stringWithFormat:@"%lu+%lu", (unsigned long)r.location, (unsigned long)r.length] : [NSString stringWithFormat:@"%lu", (unsigned long)r.location]; }
static NSString *S(id s) { return [s isKindOfClass:NSAttributedString.class] ? [s string] : s; }
static void (*oIns)(id, SEL, id, NSRange); static void nIns(id v, SEL c, id s, NSRange r) { say([NSString stringWithFormat:@"넣기(%@)[%@]", S(s), R(r)]); oIns(v, c, s, r); }
static void (*oMark)(id, SEL, id, NSRange, NSRange); static void nMark(id v, SEL c, id s, NSRange a, NSRange b) { say([NSString stringWithFormat:@"표시(%@ %@)[%@]", S(s), R(a), R(b)]); oMark(v, c, s, a, b); }
static void (*oUn)(id, SEL); static void nUn(id v, SEL c) { say(@"표시풀기"); oUn(v, c); }
static NSRange (*oSel)(id, SEL); static NSRange nSel(id v, SEL c) { NSRange r = oSel(v, c); say([@"선택=" stringByAppendingString:R(r)]); return r; }
static NSRange (*oMr)(id, SEL); static NSRange nMr(id v, SEL c) { NSRange r = oMr(v, c); say([@"표시자리=" stringByAppendingString:R(r)]); return r; }
static BOOL (*oHas)(id, SEL); static BOOL nHas(id v, SEL c) { BOOL r = oHas(v, c); say(r ? @"표시중=예" : @"표시중=아니오"); return r; }
static NSAttributedString *(*oSub)(id, SEL, NSRange, NSRange *); static NSAttributedString *nSub(id v, SEL c, NSRange q, NSRange *a) { NSAttributedString *r = oSub(v, c, q, a); say([NSString stringWithFormat:@"글(%@)=\"%@\"%@", R(q), r.string, a ? R(*a) : @""]); return r; }
static void (*oDown)(id, SEL, NSEvent *); static void nDown(id v, SEL c, NSEvent *e) { say([NSString stringWithFormat:@"글쇠%d{", e.keyCode]); oDown(v, c, e); say(@"}"); }
static void (*oDo)(id, SEL, SEL); static void nDo(id v, SEL c, SEL s) { say([@"명령 " stringByAppendingString:NSStringFromSelector(s)]); oDo(v, c, s); }
static id (*oCtx)(id, SEL); static id lastCtx; static id nCtx(id v, SEL c) { id r = oCtx(v, c); if (r != lastCtx) { lastCtx = r; say(r ? @"입력창구 있음" : @"입력창구 없음"); } return r; }
static NSArray *(*oAttr)(id, SEL); static NSArray *nAttr(id v, SEL c) { NSArray *r = oAttr(v, c); const char *m = getenv("SPY_ATTR"); static int n; if (!n++) say([@"속성=" stringByAppendingString:[r componentsJoinedByString:@","]]); if (!m) return r; if (!strcmp(m, "none")) return @[]; NSMutableArray *k = [r mutableCopy]; for (NSString *x in r) if ([x containsString:@"Replacement"]) [k removeObject:x]; return k; }
// 화면이 입력기에 "커서가 바뀌었다"고 알리는 말들
#define NOTE(NAME, WORD) static void (*o##NAME)(id, SEL); static void n##NAME(id v, SEL c) { say(WORD); o##NAME(v, c); }
NOTE(Disc, @"알림:조합버림") NOTE(Inv, @"알림:자리무효") NOTE(Act, @"알림:켜짐") NOTE(Deact, @"알림:꺼짐") NOTE(Upd, @"알림:선택바뀜") NOTE(Res, @"알림:초기화")
static void (*oSet)(id, SEL, NSString *, size_t, NSRange); static void nSet(id v, SEL c, NSString *t, size_t o, NSRange r) { say([NSString stringWithFormat:@"화면이알림(\"%@\" %zu %@)", t, o, R(r)]); oSet(v, c, t, o, r); }
static IMP swap(Class k, SEL s, IMP n) { Method m = class_getInstanceMethod(k, s); if (!m) { say([@"없는 함수 " stringByAppendingString:NSStringFromSelector(s)]); return NULL; } return method_setImplementation(m, n); }
__attribute__((constructor)) static void go(void) {
  const char *p = getenv("SPY_LOG"); Class k = NSClassFromString(@"RenderWidgetHostViewCocoa"); if (!p || !k) return; out = fopen(p, "a"); say(@"엿보기 시작");
  oIns = (void *)swap(k, @selector(insertText:replacementRange:), (IMP)nIns); oMark = (void *)swap(k, @selector(setMarkedText:selectedRange:replacementRange:), (IMP)nMark); oUn = (void *)swap(k, @selector(unmarkText), (IMP)nUn);
  oSel = (void *)swap(k, @selector(selectedRange), (IMP)nSel); oMr = (void *)swap(k, @selector(markedRange), (IMP)nMr); oHas = (void *)swap(k, @selector(hasMarkedText), (IMP)nHas); oSub = (void *)swap(k, @selector(attributedSubstringForProposedRange:actualRange:), (IMP)nSub);
  oDown = (void *)swap(k, @selector(keyDown:), (IMP)nDown); oDo = (void *)swap(k, @selector(doCommandBySelector:), (IMP)nDo); oCtx = (void *)swap(k, @selector(inputContext), (IMP)nCtx); oAttr = (void *)swap(k, @selector(validAttributesForMarkedText), (IMP)nAttr);
  Class x = NSTextInputContext.class; oDisc = (void *)swap(x, @selector(discardMarkedText), (IMP)nDisc); oInv = (void *)swap(x, @selector(invalidateCharacterCoordinates), (IMP)nInv); oAct = (void *)swap(x, @selector(activate), (IMP)nAct); oDeact = (void *)swap(x, @selector(deactivate), (IMP)nDeact);
  SEL u = NSSelectorFromString(@"textInputClientDidUpdateSelection"), z = NSSelectorFromString(@"setTextSelectionText:offset:range:"); if ([x instancesRespondToSelector:u]) oUpd = (void *)swap(x, u, (IMP)nUpd); if ([k instancesRespondToSelector:z]) oSet = (void *)swap(k, z, (IMP)nSet);
}
