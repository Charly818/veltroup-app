#!/bin/bash
mkdir -p logs
while read -u 3 tag pkg; do
  [ -z "$tag" ] && continue
  adb install -r "apks/$tag.apk" || echo "install failed $tag"
  adb logcat -c
  adb shell monkey -p "$pkg" -c android.intent.category.LAUNCHER 1
  sleep 40
  adb shell pidof "$pkg" > "logs/$tag-pid.txt" || echo DEAD > "logs/$tag-pid.txt"
  adb exec-out screencap -p > "logs/$tag.png"
  adb logcat -d > "logs/$tag-logcat.txt"
  grep -nE "FATAL|AndroidRuntime|ReactNativeJS|Exception" "logs/$tag-logcat.txt" | head -60
  if [ "$pkg" = "com.ch4r1y.velotrek" ] && [ -f ci/ride-test.sh ]; then bash ci/ride-test.sh "$tag" "$pkg"; fi
  if [ "$pkg" = "com.veltroup.tracker" ]; then bash ci/veltroup-test.sh "$tag" "$pkg"; fi
  adb shell am force-stop "$pkg"
done 3< ci/crash-test.txt
true
adb shell input keyevent KEYCODE_HOME; sleep 3; adb exec-out screencap -p > logs/home.png
adb shell monkey -p com.google.android.apps.nexuslauncher -c android.intent.category.LAUNCHER 1 >/dev/null 2>&1; adb shell input swipe 540 1800 540 400; sleep 3; adb exec-out screencap -p > logs/drawer.png
