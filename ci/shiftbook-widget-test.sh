#!/bin/bash
# Puts the Money widget on the emulator's home screen: locked without Pro, figures with Pro. Needs a test build (test_ads=1).
export API=$1; P=com.ch4r1y.shiftbook; mkdir -p logs; LOG="logs/$API-widget-steps.txt"; : > "$LOG"
source <(sed -n '/^shot()/,/^hasnt()/p' ci/shiftbook-test.sh | sed 's/steps.txt/widget-steps.txt/g')
home() { adb shell input keyevent KEYCODE_HOME; sleep "${1:-3}"; }
adb shell settings put global hide_error_dialogs 1; adb install -r universal.apk
adb shell monkey -p $P -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 35
tapt "Get started"; sleep 2; home
adb shell input swipe 540 1100 540 1100 1500; sleep 2; tapt "Widgets"; sleep 3
tapt "Search"; adb shell input text Shiftbook; sleep 2
[ "$(adb shell dumpsys input_method | grep -c 'mInputShown=true')" -gt 0 ] && { adb shell input keyevent KEYCODE_BACK; sleep 2; }
tapt "Shiftbook: "; sleep 2; shot w1-picker; cp /tmp/u.xml "logs/$API-w0.xml"
adb shell uiautomator dump /sdcard/u.xml >/dev/null 2>&1; adb exec-out cat /sdcard/u.xml > "logs/$API-w1.xml"
q=$(xy "2 × 2"); [ -z "$q" ] && q=$(xy "2 wide"); [ -z "$q" ] && q=$(xy "Shiftbook: ")
read -r x y <<< "$q"; [ "${y:-0}" -lt 900 ] && y=1050 || y=$((y - 200)); x=540; echo "preview @ $x $y" >> "$LOG"
adb shell input tap $x $y; sleep 2; shot w2-tap
if [ -n "$(xy "Add")" ]; then tapt "Add"; else adb shell input draganddrop $x $y 540 800 3000; fi; sleep 4
home; shot w3-locked; has "Shiftbook Pro"; has "Open Pro"
tapt "Open Pro"; sleep 5; shot w4-opened; has "Statement import"; adb shell input keyevent KEYCODE_BACK; sleep 2
adb shell am start -W -a android.intent.action.VIEW -d shiftbook://test-pro $P >/dev/null; sleep 5; home 5; shot w5-pro; hasnt "Open Pro"; has "December"
adb logcat -d > "logs/$API-widget-logcat.txt"; cat "$LOG"; true
