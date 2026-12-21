#!/bin/bash
# Velotrek: start a ride with a fake GPS position, shoot the expanded and collapsed ride panel.
tag=$1; pkg=$2
tapText() { # tap the centre of the first node whose text/desc contains $1
  adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb pull /sdcard/ui.xml logs/ui.xml >/dev/null 2>&1
  b=$(python3 - "$1" <<'PY'
import re,sys
x=open('logs/ui.xml',encoding='utf-8').read()
for m in re.finditer(r'<node [^>]*>',x):
    n=m.group(0)
    if sys.argv[1] in n:
        a=re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"',n)
        if a:
            x1,y1,x2,y2=map(int,a.groups()); print((x1+x2)//2,(y1+y2)//2); break
PY
)
  [ -n "$b" ] && adb shell input tap $b && echo "tapped $1 at $b" || echo "no $1"
}
for p in ACCESS_FINE_LOCATION ACCESS_COARSE_LOCATION ACCESS_BACKGROUND_LOCATION POST_NOTIFICATIONS; do adb shell pm grant $pkg android.permission.$p 2>/dev/null; done
adb emu geo fix 30.5234 50.4501
adb shell monkey -p "$pkg" -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 20
adb emu geo fix 30.5236 50.4503
adb exec-out screencap -p > "logs/$tag-idle.png"
read W H < <(adb shell wm size | grep -oE '[0-9]+x[0-9]+' | tail -1 | tr x ' ')
adb shell input tap $((W*74/100)) $((H*77/100)); echo tap-start; sleep 9
adb exec-out screencap -p > "logs/$tag-after-start.png"
for i in 1 2 3 4 5 6; do adb emu geo fix 30.52$((36+i*3)) 50.45$((3+i)); sleep 1; done
adb exec-out screencap -p > "logs/$tag-ride-expanded.png"
adb shell input swipe $((W/2)) $((H*55/100)) $((W/2)) $((H*85/100)) 300; sleep 2
adb exec-out screencap -p > "logs/$tag-ride-collapsed.png"
adb shell input swipe $((W/2)) $((H*80/100)) $((W/2)) $((H*45/100)) 300; sleep 2
adb exec-out screencap -p > "logs/$tag-ride-reexpanded.png"
adb logcat -d | grep -nE "FATAL|AndroidRuntime" | head -20
adb shell pidof "$pkg" > "logs/$tag-ride-pid.txt" || echo DEAD > "logs/$tag-ride-pid.txt"
