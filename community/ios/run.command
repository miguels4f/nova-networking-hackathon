#!/bin/bash
set -eu
cd "$(dirname "$0")/.."
device="${1:-$(xcrun simctl list devices available | awk -F '[()]' '/iPhone.*Booted/{print $2;exit}')}"
if [ -z "$device" ]; then
  device=$(xcrun simctl list devices available | awk -F '[()]' '/iPhone/{print $2;exit}')
fi
if ! xcrun simctl list devices booted | grep -Fq "($device)"; then xcrun simctl boot "$device"; fi
viewer="$(xcode-select -p)/Applications/Simulator.app"
if [ -d "$viewer" ]; then open "$viewer" --args -CurrentDeviceUDID "$device"; else open "$(xcode-select -p)/../Applications/DeviceHub.app"; fi
app="$(mktemp -d)/Routes.app"
mkdir "$app"
npm run build
if ! curl -fsS --max-time 2 'http://127.0.0.1:5187/community/?worker' >/dev/null 2>&1; then
  nohup ios/server.command >"${TMPDIR:-/tmp}/routes-community.log" 2>&1 </dev/null &
  for attempt in {1..20}; do
    if curl -fsS --max-time 1 'http://127.0.0.1:5187/community/?worker' >/dev/null 2>&1; then break; fi
    sleep 0.3
  done
fi
sed 's/<html lang="en" data-founders>/<html lang="en" data-founders data-worker>/' Routes.html > "$app/Demo.html"
grep -q 'data-founders data-worker' "$app/Demo.html"
cat > "$app/Info.plist" <<'PLIST'
{
 CFBundleExecutable = Routes;
 CFBundleIdentifier = "app.routes.community.demo";
 CFBundleName = Routes;
 CFBundlePackageType = APPL;
 CFBundleVersion = 1;
 CFBundleShortVersionString = "1.0";
 UIApplicationSceneManifest = { UISceneConfigurations = { UIWindowSceneSessionRoleApplication = ({ UISceneDelegateClassName = RoutesScene; }); }; };
 NSAppTransportSecurity = { NSAllowsLocalNetworking = YES; };
 UILaunchScreen = {};
 UIUserInterfaceStyle = Light;
 NSMicrophoneUsageDescription = "Dictate a community answer for review.";
}
PLIST
plutil -convert xml1 "$app/Info.plist"
xcrun --sdk iphonesimulator clang -target "$(uname -m)-apple-ios17.0-simulator" -fobjc-arc -framework CoreGraphics -framework UIKit -framework WebKit -framework Foundation ios/main.m -o "$app/Routes"
codesign --force --sign - "$app"
xcrun simctl install "$device" "$app"
xcrun simctl launch --terminate-running-process "$device" app.routes.community.demo
