#!/bin/bash
# VeltroUp on the emulator: home, keyboard over an input, settings, light theme, hardware back.
tag=$1; pkg=$2
shot() { adb exec-out screencap -p > "logs/$tag-$1.png"; }
dump() { adb shell uiautomator dump /sdcard/ui.xml >/dev/null 2>&1; adb pull /sdcard/ui.xml "logs/$tag-ui.xml" >/dev/null 2>&1; }
# tapNode <regex> [first|last]: tap the centre of a node whose XML matches
tapNode() {
  # The WebView tree can be empty in the first dump after a start, so try a few times.
  for try in 1 2 3 4 5; do dump; grep -qE -- "$1" "logs/$tag-ui.xml" && break; sleep 3; done
  b=$(python3 - "$1" "${2:-first}" "logs/$tag-ui.xml" <<'PY'
import re,sys
x=open(sys.argv[3],encoding='utf-8').read(); hit=[]
for m in re.finditer(r'<node [^>]*>',x):
    if re.search(sys.argv[1],m.group(0)):
        a=re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"',m.group(0))
        x1,y1,x2,y2=map(int,a.groups())
        if x2>x1 and y2>y1: hit.append(((x1+x2)//2,(y1+y2)//2))
if hit: print(*(hit[0] if sys.argv[2]=='first' else hit[-1]))
PY
)
  if [ -n "$b" ]; then adb shell input tap $b; echo "tapped $1 at $b"; else echo "no $1"; fi
}
adb shell am force-stop "$pkg"; adb shell am force-stop com.google.android.healthconnect.controller
for p in ACTIVE_CALORIES_BURNED BASAL_METABOLIC_RATE TOTAL_CALORIES_BURNED NUTRITION WEIGHT EXERCISE; do adb shell pm grant "$pkg" android.permission.health.READ_$p; done
adb shell monkey -p "$pkg" -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 25
adb shell dumpsys package "$pkg" | grep "health.READ" | sort -u | head -20
shot home; dump; cp "logs/$tag-ui.xml" "logs/$tag-home.xml"
# Sample data, then the weekly card must reach the system share sheet.
tapNode 'Show a sample'; sleep 4; shot sample
tapNode '"Progress"'; sleep 3; shot progress
read W H < <(adb shell wm size | grep -oE '[0-9]+x[0-9]+' | tail -1 | tr x ' ')
for i in $(seq 1 24); do
  dump
  # On screen and clear of the bottom bar (a node below the fold has inverted bounds).
  python3 - "logs/$tag-ui.xml" $((H*60/100)) <<'PY' && break
import re,sys
for n in re.findall(r'<node [^>]*text="Share my week"[^>]*>',open(sys.argv[1],encoding='utf-8').read()):
    x1,y1,x2,y2=map(int,re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"',n).groups())
    if y2>y1 and y2<int(sys.argv[2]): sys.exit(0)
sys.exit(1)
PY
  adb shell input swipe $((W/2)) $((H*55/100)) $((W/2)) $((H*35/100)) 500; sleep 1
done
tapNode 'Share my week'; sleep 4; shot card
tapNode 'text="Share"'; sleep 6; shot share-sheet
adb shell dumpsys window | grep mCurrentFocus | tee "logs/$tag-share-focus.txt" # chooser: the sheet opened
adb shell input keyevent KEYCODE_BACK; sleep 2 # close the chooser
adb shell am force-stop "$pkg"; adb shell monkey -p "$pkg" -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 30
adb shell settings put secure show_ime_with_hard_keyboard 1
read W H < <(adb shell wm size | grep -oE '[0-9]+x[0-9]+' | tail -1 | tr x ' ')
# Settings opens from the bottom bar; hardware back must return to the home screen, not leave the app.
tapNode '"More"' last; sleep 3; shot settings
adb shell input keyevent KEYCODE_BACK; sleep 3; shot after-back
echo "after back from settings:"; adb shell dumpsys window | grep mCurrentFocus
# Scroll until the weight field sits in the lower half, where the keyboard would cover it.
for i in $(seq 1 16); do
  dump
  y=$(python3 - "logs/$tag-ui.xml" <<'PY'
import re,sys
for n in re.findall(r'<node [^>]*class="android.widget.EditText"[^>]*>',open(sys.argv[1],encoding='utf-8').read()):
    x1,y1,x2,y2=map(int,re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"',n).groups())
    if y2-y1>20: print((y1+y2)//2); break
PY
)
  echo "field y=$y of $H"
  [ -n "$y" ] && [ "$y" -lt $((H*64/100)) ] && break
  adb shell input swipe $((W/2)) $((H*60/100)) $((W/2)) $((H*42/100)) 500; sleep 2
done
shot scrolled
tapNode 'class="android.widget.EditText"'; sleep 4; shot keyboard; dump; cp "logs/$tag-ui.xml" "logs/$tag-keyboard.xml"
adb shell input text 80.5; sleep 1; shot typed
adb shell input keyevent KEYCODE_BACK; sleep 2; shot keyboard-closed
adb shell dumpsys window | grep mCurrentFocus
adb shell input keyevent KEYCODE_BACK; sleep 2
adb shell dumpsys window | grep mCurrentFocus | tee "logs/$tag-focus.txt" # launcher: back on home leaves the app
# Without a network there is no banner, so the weight field can sit where the keyboard opens.
adb shell am force-stop "$pkg"; adb shell svc wifi disable; adb shell svc data disable; sleep 3
adb shell monkey -p "$pkg" -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 20
for i in 1 2 3 4; do adb shell input swipe $((W/2)) $((H*60/100)) $((W/2)) $((H*42/100)) 500; sleep 1; done
for i in $(seq 1 18); do
  dump
  y=$(python3 - "logs/$tag-ui.xml" <<'PY'
import re,sys
for n in re.findall(r'<node [^>]*class="android.widget.EditText"[^>]*>',open(sys.argv[1],encoding='utf-8').read()):
    x1,y1,x2,y2=map(int,re.search(r'bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"',n).groups())
    if y2-y1>20: print((y1+y2)//2); break
PY
)
  [ -n "$y" ] && [ "$y" -lt $((H*83/100)) ] && break
  adb shell input swipe $((W/2)) $((H*55/100)) $((W/2)) $((H*47/100)) 500; sleep 1
done
echo "offline field y=$y"; shot low-field
tapNode 'class="android.widget.EditText"'; sleep 4; shot low-keyboard
adb shell svc wifi enable; adb shell svc data enable
adb shell pidof "$pkg" || echo DEAD
adb logcat -d > "logs/$tag-ui-logcat.txt"
