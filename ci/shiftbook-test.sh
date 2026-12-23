#!/bin/bash
# Walks through Shiftbook on the emulator (English locale); screenshots and logcat go to logs/.
P=com.ch4r1y.shiftbook; API=$1; mkdir -p logs
shot() { adb exec-out screencap -p > "logs/$API-$1.png"; }
xy() { # centre of the first node whose text or description contains $1 ($2 = which match, default 1)
  adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; adb exec-out cat /sdcard/u.xml > /tmp/u.xml
  python3 - "$1" "${2:-1}" <<'PY'
import re,sys
t,n=sys.argv[1],int(sys.argv[2]); x=open('/tmp/u.xml',encoding='utf8').read(); k=0
for m in re.finditer(r'<node[^>]*>',x):
    s=m.group(0); v=re.findall(r'(?:text|content-desc)="([^"]*)"',s)
    if any(t in a for a in v):
        k+=1
        if k==n:
            a=list(map(int,re.findall(r'\d+',re.search(r'bounds="([^"]*)"',s).group(1)))); print((a[0]+a[2])//2,(a[1]+a[3])//2); break
PY
}
tapt() { local p; p=$(xy "$1" "$2"); if [ -z "$p" ]; then echo "MISSING: $1" | tee -a "logs/$API-steps.txt"; return 1; fi; echo "tap $1 @ $p" >> "logs/$API-steps.txt"; adb shell input tap $p; sleep 2; }
has() { [ -n "$(xy "$1")" ] && echo "OK: $1" >> "logs/$API-steps.txt" || echo "NOT SHOWN: $1" >> "logs/$API-steps.txt"; }

adb install -r universal.apk
adb shell cmd notification allow_listener $P/com.ch4r1y.banknotifs.BankNotificationService
adb logcat -c
adb shell monkey -p $P -c android.intent.category.LAUNCHER 1 >/dev/null
sleep 30
echo "pid after launch: $(adb shell pidof $P || echo DEAD)" | tee "logs/$API-steps.txt"
shot 01-welcome
tapt "Get started"; sleep 1; shot 02-today
tapt "Add today"; shot 03-editor
tapt "Note"; adb shell input tap $(xy "Note" | awk '{print $1, $2+60}'); sleep 3; shot 04-note-keyboard
adb shell input text "keyboardtest"; sleep 1; shot 05-note-typed
adb shell input keyevent KEYCODE_BACK; sleep 1
tapt "Save"; shot 06-saved
tapt "Log"; shot 07-log
tapt "Money"; shot 08-money
tapt "Auto-capture"; shot 09-auto
adb shell input swipe 540 1900 540 700 300; sleep 1
p=$(xy "Read all apps"); [ -n "$p" ] && adb shell input tap 905 $(echo $p | awk '{print $2+45}'); sleep 2; shot 10-allapps
tapt "Close"
adb shell input keyevent KEYCODE_HOME; sleep 2
adb shell "cmd notification post -t Bank tagA 'Paid £12.40 at Tesco'"; sleep 2
adb shell "cmd notification post -t Bank tagB 'Spent \$1,234.50 at Amazon'"; sleep 2
adb shell "cmd notification post -t Bank tagC '12:30 paid 150 uah Silpo'"; sleep 2
adb shell "cmd notification post -t Bank tagD 'Buy now, pay later: \$354'"; sleep 2
adb shell "cmd notification post -t MAGAZYN tagE 'Visa *1218 334,55 uah'"; sleep 3
adb shell am start -W -a android.intent.action.VIEW -d shiftbook://money $P >/dev/null; sleep 8; shot 11-after-notifs
tapt "Transactions" 1; shot 12-ops
tapt "Settings"; shot 13-settings
adb shell input swipe 540 1500 540 300 300; sleep 2; adb shell input swipe 540 1500 540 300 300; sleep 2; shot 14-settings2
g=$(xy "0 = off"); [ -n "$g" ] && adb shell input tap 850 $(echo $g | awk '{print $2}'); sleep 3; shot 14b-goal-keyboard
adb shell input keyevent KEYCODE_BACK; sleep 1
adb shell am force-stop $P; sleep 1
adb shell am start -W -a android.intent.action.VIEW -d shiftbook://money $P >/dev/null; sleep 12; shot 15-widget-link-cold
has "Merchants"
echo "pid at end: $(adb shell pidof $P || echo DEAD)" | tee -a "logs/$API-steps.txt"
adb logcat -d > "logs/$API-logcat.txt"
grep -nE "FATAL|AndroidRuntime|ReactNativeJS|WorkDatabase" "logs/$API-logcat.txt" | head -60
true
