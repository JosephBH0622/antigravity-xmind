// Opt-in, disposable GitHub-hosted VM only. Does not request Accessibility access.
#import <Cocoa/Cocoa.h>
#import <Carbon/Carbon.h>
#import <ApplicationServices/ApplicationServices.h>
#include <unistd.h>
static NSString *sid(TISInputSourceRef s) {
  return s ? (__bridge NSString *)TISGetInputSourceProperty(s,kTISPropertyInputSourceID) : nil;
}
static bool inTest(void){
  NSString *path = NSWorkspace.sharedWorkspace.frontmostApplication.executableURL.URLByResolvingSymlinksInPath.path;
  NSString *exe = [NSProcessInfo.processInfo.environment[@"ANTIGRAVITY_BIN"] stringByResolvingSymlinksInPath];
  return [path isEqualToString:exe] && [exe containsString:@"/xmind-official/"];
}
// Pointer events in the current synthetic map window only. No screen capture,
// reactivation of other apps, permission prompts, or system preferences.
static CGRect frontWindow(void) {
 if (!inTest()) return CGRectNull;
 pid_t pid=NSWorkspace.sharedWorkspace.frontmostApplication.processIdentifier;
 NSArray *visible=CFBridgingRelease(CGWindowListCopyWindowInfo(kCGWindowListOptionOnScreenOnly|kCGWindowListExcludeDesktopElements,kCGNullWindowID));
 for (NSDictionary *win in visible) {
  if ([win[(__bridge NSString*)kCGWindowOwnerPID] intValue]!=pid) continue;
  if ([win[(__bridge NSString*)kCGWindowLayer] intValue]!=0) continue;
  CGRect box=CGRectNull;
  if (!CGRectMakeWithDictionaryRepresentation((__bridge CFDictionaryRef)win[(__bridge NSString*)kCGWindowBounds],&box)) continue;
  if(box.size.width>420&&box.size.height>380)return CGRectInset(box,18,42);
 }
 return CGRectNull;
}
static BOOL pointInMap(NSString *command) {
 CGRect rect=frontWindow();
 if(CGRectIsNull(rect))return NO;
 CGPoint point=CGPointMake(CGRectGetMidX(rect),CGRectGetMidY(rect));
 BOOL click=[command hasPrefix:@"double,"];
 if([command isEqualToString:@"positionA"]||[command isEqualToString:@"staticA"])point.x+=13;
 else if([command isEqualToString:@"positionB"]||[command isEqualToString:@"staticB"])point.x-=13;
 else if(![command isEqualToString:@"locate"]) {
  NSArray *parts=[command componentsSeparatedByString:@","];
  if(parts.count!=3)return NO;
  point=CGPointMake([parts[1] doubleValue],[parts[2] doubleValue]);
  if(!CGRectContainsPoint(rect,point))return NO;
 }
 if(!click){
   CGEventRef move=CGEventCreateMouseEvent(NULL,kCGEventMouseMoved,point,kCGMouseButtonLeft);
   if(![command hasPrefix:@"static"])CGEventPost(kCGHIDEventTap,move);
   CFRelease(move);
 }else{
  CGEventRef now=CGEventCreate(NULL);CGPoint current=CGEventGetLocation(now);CFRelease(now);
  if(fabs(current.x-point.x)>2||fabs(current.y-point.y)>2)return NO;
  for(int i=1;i<=2;i++){
    if(!inTest())return NO;
    for(int held=1;held>=0;held--){
     CGEventRef mouse=CGEventCreateMouseEvent(NULL,held?kCGEventLeftMouseDown:kCGEventLeftMouseUp,point,kCGMouseButtonLeft);
     CGEventSetIntegerValueField(mouse,kCGMouseEventClickState,i);CGEventSetFlags(mouse,0);
     CGEventPost(kCGHIDEventTap,mouse);CFRelease(mouse);usleep(4500);
    }
  }
 }
 printf("pointer|%.0f|%.0f\n",point.x,point.y);fflush(stdout);return YES;
}
static void emit(NSString *reason,NSString *source) {
  printf("%s\n",[[NSString stringWithFormat:@"%@|%@",reason,source?:@""] UTF8String]);
}
int main(int argc,char **argv) {
 @autoreleasepool {
  NSDictionary *env=NSProcessInfo.processInfo.environment;
  if(argc!=2||![env[@"GITHUB_ACTIONS"] isEqualToString:@"true"]||![env[@"RUNNER_ENVIRONMENT"] isEqualToString:@"github-hosted"]||![env[@"QA_KEYS"] isEqualToString:@"synthetic-only"])return 8;
  NSString *command=[NSString stringWithUTF8String:argv[1]];
  NSArray *all=CFBridgingRelease(TISCreateInputSourceList(NULL,true));
  TISInputSourceRef pinyin=NULL;
  for (id item in all) {
   TISInputSourceRef ref=(__bridge TISInputSourceRef)item;
   NSString *key=sid(ref);
   if ([key isEqualToString:@"com.apple.inputmethod.SCIM.ITABC"] || [key isEqualToString:@"com.apple.inputmethod.SCIM.Pinyin"]) {pinyin=ref;break;}
  }
  BOOL prepare=[command isEqualToString:@"prepare"];
  if(!pinyin){emit(@"pinyin-unavailable",nil);return 0;}
  if(!CGPreflightPostEventAccess()){emit(@"os-input-permission-unavailable",sid(pinyin));return 0;}
  if([command isEqualToString:@"focus"]||[command isEqualToString:@"select"]){
   NSString *exe = [env[@"ANTIGRAVITY_BIN"] stringByResolvingSymlinksInPath];
   if(![exe containsString:@"/xmind-official/"])return 7;
   if(!inTest()){
    for(NSRunningApplication *app in NSWorkspace.sharedWorkspace.runningApplications){
      if([app.executableURL.URLByResolvingSymlinksInPath.path isEqualToString:exe]){
        [app activateWithOptions:NSApplicationActivateIgnoringOtherApps|NSApplicationActivateAllWindows];
        break;
      }
    }
    for(int i=0;i<20 && !inTest();i++)
      [NSRunLoop.currentRunLoop runUntilDate:[NSDate dateWithTimeIntervalSinceNow:0.1]];
   }
   if([command isEqualToString:@"focus"]){emit(inTest()?@"focused":@"not-active",sid(pinyin));return 0;}
  }
  if(!prepare && !inTest()){emit(@"no-foreground-test-window",sid(pinyin));return 0;}
  if([command isEqualToString:@"status"]){
    TISInputSourceRef snap=TISCopyCurrentKeyboardInputSource();
    emit(@"current",sid(snap));if(snap)CFRelease(snap);return 0;
  }
  if(prepare || [command isEqualToString:@"select"]){
   NSString *bundle=(__bridge NSString *)TISGetInputSourceProperty(pinyin,kTISPropertyBundleID);
   for(int phase=0;phase<2;phase++){
    for(id item in all){
     TISInputSourceRef input=(__bridge TISInputSourceRef)item;
     NSString *key=sid(input);
     NSString *method=(__bridge NSString *)TISGetInputSourceProperty(input,kTISPropertyBundleID);
     NSString *type=(__bridge NSString *)TISGetInputSourceProperty(input,kTISPropertyInputSourceType);
     BOOL parent=[key isEqualToString:@"com.apple.inputmethod.SCIM"]||
      ([method isEqualToString:bundle]&&[type isEqualToString:(__bridge NSString *)kTISTypeKeyboardInputMethodModeEnabled]);
     if((phase==0&&!parent)||(phase==1&&![key isEqualToString:sid(pinyin)]))continue;
     BOOL enabled=[(__bridge NSNumber *)TISGetInputSourceProperty(input,kTISPropertyInputSourceIsEnabled) boolValue];
     BOOL selectable=[(__bridge NSNumber *)TISGetInputSourceProperty(input,kTISPropertyInputSourceIsSelectCapable) boolValue];
     BOOL canEnable=[(__bridge NSNumber *)TISGetInputSourceProperty(input,kTISPropertyInputSourceIsEnableCapable) boolValue];
     OSStatus code=canEnable&&!enabled?TISEnableInputSource(input):0;
     printf("component %s enable %d selectable %d already %d result %d\n",key.UTF8String,canEnable,selectable,enabled,(int)code);
    }
    [NSRunLoop.currentRunLoop runUntilDate:[NSDate dateWithTimeIntervalSinceNow:0.4]];
   }
   OSStatus status=TISSelectInputSource(pinyin);
   if(status!=noErr){emit([NSString stringWithFormat:@"input-source-not-selected-%d",(int)status],sid(pinyin));return 0;}
   [NSRunLoop.currentRunLoop runUntilDate:[NSDate dateWithTimeIntervalSinceNow:1.1]];
  }
  if([command isEqualToString:@"toggle"]){
   if(!inTest())return 10;
   CGEventSourceRef toggleSource=CGEventSourceCreate(kCGEventSourceStateHIDSystemState);
   CGKeyCode keys[]={kVK_Control,kVK_Space,kVK_Space,kVK_Control};
   for(int i=0;i<4;i++){
    if(!inTest())return 10;
    CGEventRef ev=CGEventCreateKeyboardEvent(toggleSource,keys[i],i<2);
    CGEventSetFlags(ev,(i<3)?kCGEventFlagMaskControl:0);
    CGEventPost(kCGHIDEventTap,ev);CFRelease(ev);usleep(45000);
   }
   CFRelease(toggleSource);
   [NSRunLoop.currentRunLoop runUntilDate:[NSDate dateWithTimeIntervalSinceNow:0.9]];
  }
  TISInputSourceRef current=TISCopyCurrentKeyboardInputSource();
  NSString *identifier=sid(current);
  if(![identifier isEqualToString:sid(pinyin)]) {emit(@"input-source-not-active",sid(pinyin));return 0;}
  BOOL persistent=[command isEqualToString:@"stream"];
  FILE *audit=NULL;
  if(persistent){
    audit=fopen([env[@"QA_OUT"] stringByAppendingPathComponent:@"source.tsv"].fileSystemRepresentation,"w");
    if(!audit)return 13;
    fprintf(audit,"epochMs\tcommand\tselected\tkeyboardLayout\tactive\tflags\n");
  }
  if(!prepare&&![command isEqualToString:@"select"]&&![command isEqualToString:@"toggle"]){
   if(persistent){printf("ready|%s\n",identifier.UTF8String);fflush(stdout);}
   do {
    useconds_t half=48000;BOOL adjacent=NO,overlap=NO;
    if(persistent){
     char buf[48]; if(!fgets(buf,sizeof(buf),stdin))break;
     command=[[NSString stringWithUTF8String:buf] stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]];
     if([command isEqualToString:@"finish"])break;
     if([command hasPrefix:@"adjacent:"]||[command hasPrefix:@"overlap:"]){
       overlap=[command hasPrefix:@"overlap:"];
       adjacent=YES;half=12000;
       command=[command substringFromIndex:overlap?8:9];
       if(![command hasPrefix:@"f2-"]&&![command hasPrefix:@"tab-"])return 19;
     }
     if([command hasPrefix:@"quick:"]){half=16000;command=[command substringFromIndex:6];}
     // Deliver any pending source-change notifications before observing TIS again.
     CFRunLoopRunInMode(kCFRunLoopDefaultMode,0,false);
     TISInputSourceRef active=TISCopyCurrentKeyboardInputSource();
     TISInputSourceRef baseLayout=TISCopyCurrentKeyboardLayoutInputSource();
     NSString *logged=adjacent?[(overlap?@"overlap:":@"adjacent:") stringByAppendingString:command]:command;
     fprintf(audit,"%.3f\t%s\t%s\t%s\t%d\t%llu\n",
        NSDate.date.timeIntervalSince1970*1000,logged.UTF8String,(sid(active)?:@"unknown").UTF8String,
        (sid(baseLayout)?:@"unknown").UTF8String,inTest(),(unsigned long long)CGEventSourceFlagsState(kCGEventSourceStateHIDSystemState));
     fflush(audit);
     if(baseLayout)CFRelease(baseLayout);
     BOOL same=[sid(active) isEqualToString:identifier];if(active)CFRelease(active);
     if(!same)return 12;
     if([@[@"positionA",@"positionB",@"staticA",@"staticB"] containsObject:command]||[command isEqualToString:@"locate"] || [command hasPrefix:@"move,"] || [command hasPrefix:@"double,"]){
       if(!pointInMap(command))return 15;
       continue;
     }
    }
   if(![@[@"zhongwen",@"nihao",@"space",@"zhong",@"wen",@"ceshi",@"shuru",@"hanzi",@"pingguo",@"beijing",@"shijie",@"dianzi",@"gongzuo",@"fangfa",@"mingtian",@"kaifa",@"fenxi",@"z",@"n",@"hongwen",@"gwen",@"ihao",@"1",@"m",@"f",@"enter",@"tab",@"escape",@"backspace",@"f2",@"f2-zhongwen",@"f2-nihao",@"tab-zhongwen",@"tab-nihao"] containsObject:command])return 9;
   NSString *letters=[command isEqualToString:@"space"]?@" ":command;
   NSDictionary *codes=@{@"z":@(kVK_ANSI_Z),@"h":@(kVK_ANSI_H),@"o":@(kVK_ANSI_O),@"n":@(kVK_ANSI_N),@"g":@(kVK_ANSI_G),@"w":@(kVK_ANSI_W),@"e":@(kVK_ANSI_E),@"i":@(kVK_ANSI_I),@"a":@(kVK_ANSI_A),@" ":@(kVK_Space),@"c":@(kVK_ANSI_C),@"s":@(kVK_ANSI_S),@"u":@(kVK_ANSI_U),@"r":@(kVK_ANSI_R),@"p":@(kVK_ANSI_P),@"b":@(kVK_ANSI_B),@"j":@(kVK_ANSI_J),@"d":@(kVK_ANSI_D),@"1":@(kVK_ANSI_1),@"m":@(kVK_ANSI_M),@"f":@(kVK_ANSI_F),@"t":@(kVK_ANSI_T),@"x":@(kVK_ANSI_X),@"k":@(kVK_ANSI_K),@"!":@(kVK_Return),@"?":@(kVK_Tab),@"#":@(kVK_Escape),@"~":@(kVK_F2),@"*":@(kVK_Delete)};
   if([command isEqualToString:@"enter"])letters=@"!";
   if([command isEqualToString:@"tab"])letters=@"?";
   if([command isEqualToString:@"escape"])letters=@"#";
   if([command isEqualToString:@"backspace"])letters=@"*";
   if([command isEqualToString:@"f2"]){letters=@"~";half=5000;}
   if([command hasPrefix:@"f2-"])letters=[@"~" stringByAppendingString:[command substringFromIndex:3]];
   if([command hasPrefix:@"tab-"])letters=[@"?" stringByAppendingString:[command substringFromIndex:4]];
   CGEventSourceRef source=CGEventSourceCreate(kCGEventSourceStateHIDSystemState);
   if(adjacent){
     if(!inTest()||letters.length<2)return 10;
     CGKeyCode start=[codes[[letters substringToIndex:1]] unsignedShortValue];
     CGKeyCode next=[codes[[letters substringWithRange:NSMakeRange(1,1)]] unsignedShortValue];
     if((start!=kVK_F2&&start!=kVK_Tab)||(next!=kVK_ANSI_N&&next!=kVK_ANSI_Z))return 17;
     // Type the initial pair in one burst. Cover rollover on distinct keys.
     CGKeyCode keys[]={start,overlap?next:start,overlap?start:next,next};
     for(int index=0;index<4;index++){
       BOOL held=index==0||(overlap?index==1:index==2);
       CGEventRef event=CGEventCreateKeyboardEvent(source,keys[index],held);CGEventSetFlags(event,0);
       CGEventPost(kCGHIDEventTap,event);CFRelease(event);
     }
     letters=[letters substringFromIndex:2];
     usleep(2*half);
   }
   for (NSInteger i=0;i<letters.length;i++){
    if(!inTest())return 10;
    NSString *c=[letters substringWithRange:NSMakeRange(i,1)];
    if(!codes[c])return 11;
    CGKeyCode code=(CGKeyCode)[codes[c] unsignedIntValue];
    for(int down=1;down>=0;down--){
      CGEventRef event=CGEventCreateKeyboardEvent(source,code,down);CGEventSetFlags(event,0);
      CGEventPost(kCGHIDEventTap,event);CFRelease(event);usleep((code==kVK_F2||code==kVK_Tab)&&half==16000?3500:half);
    }
   }
   CFRelease(source);
    if(persistent){printf("sent|%s\n",command.UTF8String);fflush(stdout);}
   }while(persistent);
  }
  emit(@"ok",identifier);if(current)CFRelease(current);
 }
 return 0;
}
