// Compiled and used only by this test's own, sandboxed upstream Electron
// example. No event taps, global monitors, text, selections or system writes.
#import <Cocoa/Cocoa.h>
#include <node_api.h>

static void flag(napi_env env,napi_value obj,const char *key,BOOL value) {
  napi_value b;
  napi_get_boolean(env,value,&b);
  napi_set_named_property(env,obj,key,b);
}

static napi_value snapshot(napi_env env,napi_callback_info info) {
  napi_value obj;
  napi_create_object(env,&obj);
  @autoreleasepool {
    if(![NSThread isMainThread] || ![NSBundle.mainBundle.executablePath containsString:@"/xmind-official/electron-control/"]){
      napi_throw_error(env,NULL,"Only the disposable reference window is allowed");
      return NULL;
    }
    NSWindow *keyWindow=NSApp.keyWindow;
    NSTextInputContext *ctx=[NSTextInputContext currentInputContext];
    flag(env,obj,"keyWindow",keyWindow!=nil);
    flag(env,obj,"active",[NSApp isActive]);
    flag(env,obj,"context",ctx!=nil);
    flag(env,obj,"sameClient",ctx!=nil&&(id)ctx.client==(id)keyWindow.firstResponder);
    NSString *sid=ctx.selectedKeyboardInputSource;
    flag(env,obj,"hasSource",sid.length>0);
    flag(env,obj,"pinyin",[sid isEqualToString:@"com.apple.inputmethod.SCIM.ITABC"]);
  }
  return obj;
}
static napi_value install(napi_env env,napi_value exports){
  napi_value fn;
  napi_create_function(env,"snapshot",NAPI_AUTO_LENGTH,snapshot,NULL,&fn);
  napi_set_named_property(env,exports,"snapshot",fn);
  return exports;
}
NAPI_MODULE(NODE_GYP_MODULE_NAME,install)
