#!/bin/bash
# Shiftbook Pro on the emulator: locked features, Pro on and off, PDF report, updates from the version before Pro.
# Needs a test build (test_ads=1): shiftbook://test-pro switches Pro there. $1 = API, universal.apk = new, old.apk = before Pro.
export API=$1; P=com.ch4r1y.shiftbook; mkdir -p logs; LOG="logs/$API-pro-steps.txt"; : > "$LOG"
source <(sed -n '/^shot()/,/^hasnt()/p' ci/shiftbook-test.sh | sed 's/steps.txt/pro-steps.txt/g')
say() { echo "== $*" | tee -a "$LOG"; }
link() { adb shell am start -W -a android.intent.action.VIEW -d "shiftbook://$1" $P >/dev/null; sleep "${2:-6}"; }
back() { adb shell input keyevent KEYCODE_BACK; sleep 2; }
closead() { for _ in 1 2 3 4 5 6; do adb shell dumpsys activity activities | grep ResumedActivity | grep -q AdActivity || return 0; sleep 5; back; done; }
start() { adb shell monkey -p $P -c android.intent.category.LAUNCHER 1 >/dev/null; sleep "${1:-25}"; }
first() { start 35; tapt "Get started"; tapt "Add today"; tapt "Save"; sleep 3; closead; start 3; }
listener() { adb shell cmd notification "$1" $P/com.ch4r1y.banknotifs.BankNotificationService; sleep 2; }

adb root; sleep 5; adb wait-for-device; adb shell settings put global hide_error_dialogs 1; adb logcat -c

say "1. new install: automation and PDF are locked"
adb install -r universal.apk; first
tapt "Money"; shot p01-money-locked; has "PRO"
tapt "Auto-capture"; sleep 4; shot p02-paywall; has "Statement import"; has "Monthly PDF report"; hasnt "already free"
adb shell input swipe 540 1800 540 600 300; sleep 1; shot p03-paywall-bottom; back
tapt "Statement"; sleep 2; has "Restore purchases"; back
tapt "Log"; shot p04-log-locked; tapt "PDF"; sleep 3; has "Statement import"; back

say "2. Pro on: everything opens"
link test-pro; tapt "Money"; shot p05-money-pro; hasnt "PRO"
listener allow_listener
tapt "Auto-capture"; adb shell input swipe 540 1900 540 700 300; sleep 1
q=$(xy "Read all apps"); [ -n "$q" ] && adb shell input tap 905 $(echo $q | awk '{print $2+45}'); sleep 2; shot p06-auto; tapt "Close"
tapt "Log"; tapt "PDF"; sleep 8; shot p07-pdf-share
adb shell "ls -la /data/data/$P/cache/*.pdf" | tee -a "$LOG"
for f in $(adb shell "ls /data/data/$P/cache/ | grep pdf" | tr -d '\r'); do adb pull "/data/data/$P/cache/$f" "logs/$API-$f"; done
adb unroot; sleep 4; adb wait-for-device # root is only for reading the PDF; notifications posted by root are refused
back
tapt "Settings"; shot p08-settings-pro; has "Active"

say "3. Pro ends: payments wait and are filed when Pro is back"
link test-pro; tapt "Settings"; shot p09-settings-paused; has "capture is paused"
adb shell "cmd notification post -t Bank tagA 'Paid 150 uah at Tesco'"; sleep 3
adb shell input keyevent KEYCODE_HOME; sleep 2; link money; tapt "Transactions" 2; hasnt "Tesco"
link test-pro; link money; tapt "Transactions" 2; shot p10-filed; has "Tesco"

say "4. widget link while locked"
link test-pro; link pro; shot p11-pro-link; has "Statement import"; back

say "5. update, automation was used before: stays free, PDF needs Pro"
adb uninstall $P; adb install old.apk; first; listener allow_listener
adb shell am force-stop $P; adb install -r universal.apk; listener allow_listener; start
tapt "Money"; shot p12-update-used; hasnt "PRO"; tapt "Auto-capture"; has "access granted"; tapt "Close"
tapt "Log"; shot p13-update-log; has "PRO"; tapt "PDF"; sleep 3; shot p14-update-paywall; has "already free"; back

say "6. update, automation never used: locked"
listener disallow_listener; adb uninstall $P; adb install old.apk; first
adb shell am force-stop $P; adb install -r universal.apk; start
tapt "Money"; shot p15-update-unused; has "PRO"; has "Left"

say "7. widget on the home screen (best effort)"
adb shell input keyevent KEYCODE_HOME; sleep 2; adb shell input swipe 540 1100 540 1100 1500; sleep 2; tapt "Widgets"; sleep 3
tapt "Search"; adb shell input text Shiftbook; sleep 2; adb shell input keyevent KEYCODE_BACK; sleep 2; tapt "1 widget"; sleep 1
adb shell input swipe 540 1700 540 1100 400; sleep 2; shot p17-widget-list
q=$(xy "Shiftbook: ")
if [ -n "$q" ]; then
  read -r x y <<< "$q"; y=$((y - 200))
  adb shell input tap $x $y; sleep 2
  if [ -n "$(xy "Add")" ]; then tapt "Add"; else adb shell input draganddrop $x $y 540 800 3000; fi; sleep 4; shot p18-widget-placed
else echo "MISSING: widget preview" | tee -a "$LOG"; fi
adb shell input keyevent KEYCODE_HOME; sleep 3; shot p19-widget-locked
link test-pro; adb shell input keyevent KEYCODE_HOME; sleep 5; shot p20-widget-pro
echo "pid at end: $(adb shell pidof $P || echo DEAD)" | tee -a "$LOG"
adb logcat -d > "logs/$API-pro-logcat.txt"
grep -nE "FATAL|AndroidRuntime|ReactNativeJS" "logs/$API-pro-logcat.txt" | head -40
cat "$LOG"
true
