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
hasnt() { [ -z "$(xy "$1")" ] && echo "OK, not there: $1" >> "logs/$API-steps.txt" || echo "WRONG, shown: $1" >> "logs/$API-steps.txt"; }

# full-screen video ad after a pause: wait for its close button, then go back to the app
closead() {
  for _ in 1 2 3 4 5 6 7 8; do
    adb shell dumpsys activity activities | grep ResumedActivity | grep -q AdActivity || return 0
    echo "video ad on screen" >> "logs/$API-steps.txt"; sleep 5; adb shell input keyevent KEYCODE_BACK; sleep 2
  done
}

adb install -r universal.apk
adb shell settings put global hide_error_dialogs 1
adb shell input keyevent KEYCODE_HOME; sleep 3; adb shell input swipe 540 1900 540 500 300; sleep 4; shot 00-launcher
adb shell cmd notification allow_listener $P/com.ch4r1y.banknotifs.BankNotificationService
adb logcat -c
adb shell monkey -p $P -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 1; shot 00-splash; shot 00-splash2
sleep 30
echo "pid after launch: $(adb shell pidof $P || echo DEAD)" | tee "logs/$API-steps.txt"
shot 01-welcome
tapt "Get started"; sleep 1; shot 02-today
tapt "Add today"; shot 03-editor
tapt "Note"; adb shell input tap $(xy "Note" | awk '{print $1, $2+60}'); sleep 3; shot 04-note-keyboard
adb shell input text "keyboardtest"; sleep 1; shot 05-note-typed
adb shell input keyevent KEYCODE_BACK; sleep 1
tapt "Save"; sleep 3; closead
adb shell monkey -p $P -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 3; shot 06-saved # the Back key may have left the app
# automation needs Pro since 1.2.0: a test build (test_ads=1) switches it on here
adb shell am start -W -a android.intent.action.VIEW -d shiftbook://test-pro $P >/dev/null; sleep 4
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
adb shell "cmd notification post -t MAGAZYN tagE 'Visa *1218 334,55 uah'"; sleep 2
adb shell "cmd notification post -t monobank tagG '🛒 149 uah SILPO2 Баланс 100 uah'"; sleep 2
adb shell "cmd notification post -t monobank tagG2 '🛒 147 uah FORA Balance 100 uah'"; sleep 2
adb shell "cmd notification post -t monobank tagG3 '🛒 146 uah NOVUS баланс 100 uah'"; sleep 2
adb shell "cmd notification post -t monobank tagH '🛒 151 uah'"; sleep 2
# a chat message, posted three times like Telegram does: must not become an expense
for i in 1 2 3; do adb shell "cmd notification post -S messaging --conversation Chat --message 'Anna:paid 45,1$i uah' -t Chat tagF$i x"; sleep 1; done; sleep 2
echo "chat notifications on screen: $(adb shell dumpsys notification --noredact | grep -cE 'NotificationRecord.*tag=tagF')" >> "logs/$API-steps.txt"
adb shell dumpsys notification --noredact | grep -aE 'android\.(title|text|template)=' | sort | uniq -c > "logs/$API-posted.txt"
adb shell am start -W -a android.intent.action.VIEW -d shiftbook://money $P >/dev/null; sleep 8; shot 11-after-notifs
tapt "Transactions" 2; shot 12-ops; adb shell input swipe 540 1500 540 700 300; sleep 2; shot 12b-ops
for s in Tesco Amazon Silpo MAGAZYN 334,55 SILPO2 FORA NOVUS monobank; do has "$s"; done
for s in 45,1 354 "218 334" Anna; do hasnt "$s"; done
tapt "Settings"; shot 13-settings
adb shell input swipe 540 1500 540 300 300; sleep 2; adb shell input swipe 540 1500 540 300 300; sleep 2; shot 14-settings2
g=$(xy "0 = off"); [ -n "$g" ] && adb shell input tap 850 $(echo $g | awk '{print $2}'); sleep 3; shot 14b-goal-keyboard
adb shell input keyevent KEYCODE_BACK; sleep 1
adb shell am force-stop $P; sleep 1
adb shell am start -W -a android.intent.action.VIEW -d shiftbook://money $P >/dev/null; sleep 12; shot 15-widget-link-cold
has "Merchants"
# Android 15+ hides from other apps the texts that look like one-time codes (5-8 letters and digits: "SILPO2", "12500").
# Switching off the system's "Enhanced notifications" (the notification assistant) should bring them back.
money() { adb shell input keyevent KEYCODE_HOME; sleep 1; adb shell am start -W -a android.intent.action.VIEW -d shiftbook://money $P >/dev/null; sleep 6; }
adb shell "cmd notification post -t monobank tagI '🛒 148 uah SILPO Баланс 100 uah'"; sleep 2
adb shell "cmd notification post -t monobank tagJ 'Оплата 12500.00 uah NOVA Баланс 100 uah'"; sleep 2
adb shell "cmd notification post -t monobank tagK 'Оплата 12 600,00 uah ROZETKA Баланс 100 uah'"; sleep 2
money; tapt "Transactions" 2; adb shell input swipe 540 1500 540 700 300; sleep 2; shot 16-codes; for s in 148 "500 ₴" "600 ₴"; do has "$s"; done
A=$(adb shell dumpsys notification | tr -d '\r' | grep -A1 'Allowed notification assistants' | tail -1 | awk '{print $1}')
echo "assistant: $A" >> "logs/$API-steps.txt"
adb shell cmd notification disallow_assistant "$A"; sleep 3
adb shell dumpsys notification | tr -d '\r' | grep -iE 'assistant' | head -12 > "logs/$API-assistant.txt" || true
adb shell "cmd notification post -t monobank tagL '🛒 144 uah SILPO4 Баланс 100 uah'"; sleep 2
adb shell "cmd notification post -t monobank tagM 'Оплата 12700.00 uah NOVA Баланс 100 uah'"; sleep 2
money; tapt "Transactions" 2; adb shell input swipe 540 1500 540 700 300; sleep 2; shot 17-codes-off; adb shell input swipe 540 700 540 1500 300; sleep 2; shot 17a-codes-off; for s in SILPO4 "700 ₴"; do has "$s"; done
# shift timer: switch it on, start, pause and resume quickly, take one longer break, finish after a minute
tapt "Settings"; for _ in 1 2 3; do p=$(xy "Show timer"); [ -n "$p" ] && break; adb shell input swipe 540 1500 540 900 300; sleep 2; done
[ -n "$p" ] && adb shell input tap 925 $(echo $p | awk '{print $2+20}'); sleep 2; shot 18-timer-on
tapt "Today"; adb shell input swipe 540 700 540 1700 300; sleep 1; tapt "Start shift"; closead; sleep 6; shot 19-timer
b="307 977"; f="773 977" # uiautomator can't read the screen while the clock ticks
for _ in 1 2 3 4 5 6; do adb shell "input tap $b; sleep 0.4; input tap $b; sleep 0.3"; done
shot 20-timer-resumed; sleep 2; adb shell input tap $b; sleep 1; shot 21-timer-break1; sleep 12; shot 22-timer-break2; adb shell input tap $b; shot 23-timer-resumed; sleep 35
shot 24-timer-before-finish; adb shell input tap $f; sleep 4; closead
adb shell monkey -p $P -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 3; shot 25-timer-saved; has "breaks "; has "off the clock"
echo "pid at end: $(adb shell pidof $P || echo DEAD)" | tee -a "logs/$API-steps.txt"
adb logcat -d > "logs/$API-logcat.txt"
grep -nE "FATAL|AndroidRuntime|ReactNativeJS|WorkDatabase" "logs/$API-logcat.txt" | head -60
true
