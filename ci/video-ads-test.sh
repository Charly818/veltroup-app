#!/bin/bash
# Full-screen video ad on the emulator, in builds with Google's test ads (tags <app>-testads-N).
# Checks: shows after a natural pause, closes back into the app, and is not shown again right after.
APP=$1; mkdir -p logs; R=logs/$APP-result.txt; : > "$R"
case $APP in
  veltroup) P=com.veltroup.tracker ;;
  shiftbook) P=com.ch4r1y.shiftbook ;;
  velotrek) P=com.ch4r1y.velotrek ;;
esac
shot() { adb exec-out screencap -p > "logs/$APP-$1.png"; }
xy() { # centre of the n-th node whose text or description contains $1 (EditText = first visible input)
  adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; adb exec-out cat /sdcard/u.xml > /tmp/u.xml
  python3 - "$1" "${2:-1}" <<'PY'
import re,sys
t,n=sys.argv[1],int(sys.argv[2]); x=open('/tmp/u.xml',encoding='utf8').read(); k=0
for m in re.finditer(r'<node[^>]*>',x):
    s=m.group(0); v=re.findall(r'(?:text|content-desc)="([^"]*)"',s)
    if (t=='EditText' and 'android.widget.EditText' in s) or any(t==a or (len(t)>5 and t in a) for a in v):
        a=list(map(int,re.findall(r'\d+',re.search(r'bounds="([^"]*)"',s).group(1))))
        if a[3]-a[1]<15: continue
        k+=1
        if k==n: print((a[0]+a[2])//2,(a[1]+a[3])//2); break
PY
}
tapt() { local p; p=$(xy "Close app"); [ -n "$p" ] && { adb shell input tap $p; sleep 3; }; p=$(xy "$1" "$2"); if [ -z "$p" ]; then echo "MISSING: $1" | tee -a "$R"; return 1; fi; adb shell input tap $p; }
adup() { adb shell dumpsys activity activities | grep -E "ResumedActivity" | grep -q AdActivity; }
# expect <yes|no> <name>: is the ad on screen within 8 s?
expect() {
  local got=no; for _ in 1 2 3 4 5 6 7 8; do adup && { got=yes; break; }; sleep 1; done
  sleep 2; shot "$2"
  [ $got = "$1" ] && echo "ok   $2: ad=$got" | tee -a "$R" || echo "FAIL $2: ad=$got, expected $1" | tee -a "$R"
}
closead() {
  for _ in $(seq 12); do
    adup || break; sleep 5; adb shell input keyevent KEYCODE_BACK; sleep 2
    adup && { p=$(xy "Close"); [ -n "$p" ] && adb shell input tap $p; sleep 2; }
  done
  adup && echo "FAIL ad does not close" | tee -a "$R"
  adb shell dumpsys activity activities | grep ResumedActivity | grep -q "$P/" && echo "ok   back in the app" | tee -a "$R" || echo "FAIL not back in the app" | tee -a "$R"
  sleep 1; shot after-ad
}
# "Pixel Launcher isn't responding" on the slow emulator covers the app and swallows the taps
clean() { for _ in 1 2 3; do p=$(xy "Close app"); [ -z "$p" ] && break; adb shell input tap $p; sleep 3; done; }
launch() { adb shell monkey -p $P -c android.intent.category.LAUNCHER 1 >/dev/null; sleep "$1"; clean; }

adb install -r universal.apk
for p in ACCESS_FINE_LOCATION ACCESS_COARSE_LOCATION POST_NOTIFICATIONS; do adb shell pm grant $P android.permission.$p 2>/dev/null; done
for p in ACTIVE_CALORIES_BURNED BASAL_METABOLIC_RATE TOTAL_CALORIES_BURNED NUTRITION WEIGHT EXERCISE; do adb shell pm grant $P android.permission.health.READ_$p 2>/dev/null; done
adb shell settings put global hide_error_dialogs 1
sleep 30; clean; adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS >/dev/null
adb logcat -c
case $APP in
  shiftbook)
    launch 45; expect no launch
    tapt "Get started"; sleep 3
    tapt "Add today"; sleep 3; tapt "Save"; expect yes shift-saved; closead
    tapt "Add today"; sleep 3; tapt "Save"; expect no second-save ;;
  veltroup)
    launch 60; expect no launch
    read W H < <(adb shell wm size | grep -oE '[0-9]+x[0-9]+' | tail -1 | tr x ' ')
    for _ in $(seq 16); do
      y=$(xy EditText | cut -d' ' -f2); [ -n "$y" ] && [ "$y" -lt $((H*60/100)) ] && break
      adb shell input swipe $((W/2)) $((H*60/100)) $((W/2)) $((H*45/100)) 500; sleep 1
    done
    weigh() { tapt EditText; sleep 3; adb shell input text "$1"; sleep 1; adb shell input keyevent KEYCODE_BACK; sleep 2; tapt Save; }
    weigh 80.5; expect yes weight-saved; closead
    weigh 80.7; expect no second-save ;;
  velotrek)
    i=0; geo() { for _ in $(seq "$1"); do i=$((i+1)); adb emu geo fix 30.5234 "$(awk "BEGIN{printf \"%.6f\", 50.4501+$i*0.000045}")" 120 10 10 >/dev/null; sleep 1; done; }
    adb emu geo fix 30.5234 50.4501 120 10 0; launch 45; expect no launch
    rideonce() { adb shell input tap 865 1866; sleep 7; geo 30; }
    rideonce; expect no while-riding
    adb shell input swipe 707 2140 707 2140 1800; sleep 12; expect no summary-open
    adb shell input keyevent KEYCODE_BACK; expect yes summary-closed; closead
    rideonce; adb shell input swipe 707 2140 707 2140 1800; sleep 12; shot summary-2
    adb shell input keyevent KEYCODE_BACK; expect no second-close ;;
esac
adb shell pidof $P >/dev/null && echo "ok   app alive" | tee -a "$R" || echo "FAIL app dead" | tee -a "$R"
adb logcat -d > "logs/$APP-logcat.txt"
grep -nE "FATAL|ReactNativeJS" "logs/$APP-logcat.txt" | head -30
! grep -qE "FAIL|MISSING" "$R"
