#import <UIKit/UIKit.h>
#import <WebKit/WebKit.h>

@interface Routes : UIResponder <UIApplicationDelegate>
@end
@implementation Routes
@end
@interface RoutesScene : UIResponder <UIWindowSceneDelegate, WKNavigationDelegate, WKUIDelegate>
@property(nonatomic,strong) UIWindow *window;
@end
@implementation RoutesScene
- (void)scene:(UIScene *)scene willConnectToSession:(UISceneSession *)session options:(UISceneConnectionOptions *)options {
    self.window = [[UIWindow alloc] initWithWindowScene:(UIWindowScene *)scene];
    UIViewController *root = [UIViewController new];
    root.view.backgroundColor = UIColor.whiteColor;
    self.window.rootViewController = root;
    WKWebView *web = [[WKWebView alloc] initWithFrame:CGRectZero configuration:[WKWebViewConfiguration new]];
    web.translatesAutoresizingMaskIntoConstraints = NO;
    [root.view addSubview:web];
    UILayoutGuide *area = root.view.safeAreaLayoutGuide;
    [NSLayoutConstraint activateConstraints:@[
        [web.topAnchor constraintEqualToAnchor:area.topAnchor],
        [web.bottomAnchor constraintEqualToAnchor:area.bottomAnchor],
        [web.leftAnchor constraintEqualToAnchor:area.leftAnchor],
        [web.rightAnchor constraintEqualToAnchor:area.rightAnchor]
    ]];
    [self.window makeKeyAndVisible];
    web.navigationDelegate = self;
    web.UIDelegate = self;
    BOOL preview = [NSProcessInfo.processInfo.arguments containsObject:@"--community"];
    NSURL *url = [NSURL URLWithString:preview ? @"http://127.0.0.1:5187/community/?worker&preview" : @"http://127.0.0.1:5187/community/?worker"];
    [web loadRequest:[NSURLRequest requestWithURL:url cachePolicy:NSURLRequestReloadIgnoringLocalCacheData timeoutInterval:5]];
}
// A resource opens outside the demo so returning keeps the chat in place.
- (WKWebView *)webView:(WKWebView *)web createWebViewWithConfiguration:(WKWebViewConfiguration *)configuration
    forNavigationAction:(WKNavigationAction *)action windowFeatures:(WKWindowFeatures *)features {
    NSURL *url = action.request.URL;
    if (!action.targetFrame && action.navigationType == WKNavigationTypeLinkActivated &&
        [url.scheme.lowercaseString isEqualToString:@"https"]) {
        [UIApplication.sharedApplication openURL:url options:@{} completionHandler:nil];
    }
    return nil;
}
- (void)webView:(WKWebView *)web didFailProvisionalNavigation:(WKNavigation *)nav withError:(NSError *)error {
    if (error.code == NSURLErrorCancelled || [error.userInfo[NSURLErrorFailingURLErrorKey] isFileURL]) return;
    NSURL *page = [NSBundle.mainBundle URLForResource:@"Demo" withExtension:@"html"];
    [web loadFileURL:page allowingReadAccessToURL:page];
}
@end

int main(int argc, char **argv) {
    @autoreleasepool { return UIApplicationMain(argc, argv, nil, NSStringFromClass(Routes.class)); }
}
