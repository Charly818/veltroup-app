#!/bin/bash
# Velotrek: ride with fake GPS (5 m/s): in the app, minimised, with the screen off; then finish it and open the summary.
tag=$1; pkg=$2; L="logs/$tag"
shot() { adb exec-out screencap -p > "$L-$1.png"; }
i=0
ride() { # $1 = seconds
  for _ in $(seq "$1"); do
    i=$((i+1)); adb emu geo fix 30.5234 "$(awk "BEGIN{printf \"%.6f\", 50.4501+$i*0.000045}")" 120 10 10 >/dev/null; sleep 1
  done
}
for p in ACCESS_FINE_LOCATION ACCESS_COARSE_LOCATION POST_NOTIFICATIONS; do adb shell pm grant "$pkg" android.permission.$p; done
# a system "app isn't responding" dialog (e.g. Pixel Launcher) would swallow the taps
adb shell settings put global hide_error_dialogs 1; adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS >/dev/null
# health permission granted up front: its dialog would cover the ride summary
for p in WRITE_EXERCISE WRITE_DISTANCE WRITE_TOTAL_CALORIES_BURNED READ_EXERCISE; do adb shell pm grant "$pkg" android.permission.health.$p; done
adb shell am force-stop "$pkg"; adb logcat -c
adb emu geo fix 30.5234 50.4501 120 10 0
adb shell monkey -p "$pkg" -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 20
adb emu geo fix 30.5234 50.4501 120 10 0; sleep 3; shot 1-idle
adb shell screenrecord --size 720x1600 --bit-rate 3000000 --time-limit 90 /sdcard/ride.mp4 & rec=$!
sleep 2; adb shell input tap 865 1866; sleep 7
ride 20; shot 2-ride
adb shell input keyevent KEYCODE_HOME; sleep 2; adb shell cmd statusbar expand-notifications; ride 15; shot 3-notification
adb shell cmd statusbar collapse
adb shell dumpsys activity services "$pkg" | grep -E "ServiceRecord|isForeground|foregroundServiceType|types=" > "$L-service.txt"
ride 5
adb shell monkey -p "$pkg" -c android.intent.category.LAUNCHER 1 >/dev/null; ride 6; shot 4-back
wait $rec; adb pull /sdcard/ride.mp4 "$L-ride.mp4"
adb shell input keyevent KEYCODE_SLEEP; ride 40; adb shell input keyevent KEYCODE_WAKEUP; adb shell wm dismiss-keyguard; ride 5; shot 5-after-screen-off
adb shell input swipe 540 1250 540 1700 300; ride 3; shot 6-collapsed
adb shell input swipe 540 2250 540 1700 300; ride 3; shot 7-expanded
adb shell input swipe 707 2140 707 2140 1800; sleep 15; shot 8-summary
adb shell input swipe 540 1900 540 700 400; sleep 2; shot 9-summary-bottom
adb shell input keyevent KEYCODE_BACK; sleep 2; shot 10-closed
adb shell input tap 740 2230; sleep 3; shot 11-history
for _ in 1 2 3; do adb shell input swipe 540 1900 540 500 300; sleep 1; done; shot 12-settings
adb logcat -d > "$L-ride-logcat.txt"; grep -nE "FATAL|ReactNativeJS|LocationTask" "$L-ride-logcat.txt" | head -30
adb shell pidof "$pkg" > "$L-ride-pid.txt" || echo DEAD > "$L-ride-pid.txt"
