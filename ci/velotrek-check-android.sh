#!/bin/bash
# Velotrek on the emulator: ~900 m fake ride -> Health Connect record -> share picture -> delete the ride.
pkg=com.ch4r1y.velotrek; mkdir -p logs; L=logs
shot() { adb exec-out screencap -p > "$L/$1.png"; }
tap() { # text or content-desc, whole match; $2 = tries
  for _ in $(seq "${2:-5}"); do
    adb shell rm -f /sdcard/ui.xml; adb shell uiautomator dump /sdcard/ui.xml 2>&1 | tail -1; adb pull /sdcard/ui.xml "$L/ui.xml" >/dev/null 2>&1
    xy=$(python3 -I - "$1" "$L/ui.xml" <<'P'
import re,sys,xml.etree.ElementTree as E
for n in E.parse(sys.argv[2]).iter('node'):
    if sys.argv[1] in (n.get('text'),n.get('content-desc')):
        a,b,c,d=map(int,re.findall(r'\d+',n.get('bounds')));print((a+c)//2,(b+d)//2);break
P
)
    [ -n "$xy" ] && { echo "tap '$1' $xy"; adb shell input tap $xy; return 0; }
    sleep 2
  done
  echo "NOT FOUND: $1"; return 1
}
db() { # rows of the Health Connect database
  f=$(adb shell find /data -name 'healthconnect.db' 2>/dev/null | head -1 | tr -d '\r'); rm -rf "$L/db"; mkdir "$L/db"
  for s in '' -wal -shm; do adb pull "$f$s" "$L/db/" >/dev/null 2>&1; done
  echo "== $1 ($f)"
  for t in exercise_session_record_table distance_record_table total_calories_burned_record_table; do
    echo "-- $t"; sqlite3 -header -line "$L/db/healthconnect.db" "select * from $t" 2>&1 | grep -E "client_record_id|start_time |end_time |distance|energy|exercise_type|recording_method|rror"
  done
}
adb root; sleep 3; adb wait-for-device
# a system "Pixel Launcher isn't responding" dialog would swallow the taps
adb shell settings put global hide_error_dialogs 1; sleep 20
calm() { adb shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS >/dev/null; }
adb install -r velotrek.apk
for p in ACCESS_FINE_LOCATION ACCESS_COARSE_LOCATION POST_NOTIFICATIONS; do adb shell pm grant "$pkg" android.permission.$p; done
adb emu geo fix 30.5234 50.4501 120 10 0
adb shell monkey -p "$pkg" -c android.intent.category.LAUNCHER 1 >/dev/null; sleep 25; calm; sleep 1; tap Wait 1
adb emu geo fix 30.5234 50.4501 120 10 0; sleep 3; shot 01-idle
adb shell input tap 865 1866; sleep 7
for i in $(seq 90); do adb emu geo fix 30.5234 "$(awk "BEGIN{printf \"%.6f\", 50.4501+$i*0.00009}")" 120 10 20 >/dev/null; sleep 1; done
shot 02-ride
adb shell input swipe 707 2140 707 2140 1800; sleep 8; shot 03-health-dialog
tap "Get started" 3; sleep 3; shot 03b-permissions; tap "Allow all" 3; sleep 1; shot 04-allowed; tap "Allow" 3; sleep 10; shot 05-summary
adb shell input swipe 540 1900 540 500 400; sleep 2; adb shell input swipe 540 1900 540 500 400; sleep 2; shot 06-summary-bottom
db "after the ride" | tee "$L/health.txt"
tap "Поділитися"; sleep 4; shot 07-card
tap "Поділитися"; sleep 8; shot 08-share-sheet
adb pull /data/data/$pkg/cache/velotrek-ride.png "$L/card-hidden.png"
adb shell input keyevent KEYCODE_BACK; sleep 2
tap "Сховати початок і кінець"; sleep 1; tap "Квадрат"; sleep 2; shot 09-square; tap "Поділитися"; sleep 8
adb pull /data/data/$pkg/cache/velotrek-ride.png "$L/card-square-full.png"
adb shell input keyevent KEYCODE_BACK; sleep 2; tap "Закрити"; sleep 2; shot 10-closed
# deleting the ride must also remove its Health Connect records
tap "Видалити поїздку"; sleep 2; shot 11-delete; tap "Видалити" 2 || tap "ВИДАЛИТИ" 2; sleep 6; shot 12-deleted
db "after deleting the ride" | tee -a "$L/health.txt"
adb logcat -d > "$L/logcat.txt"; grep -nE "FATAL|ReactNativeJS|HealthConnect" "$L/logcat.txt" | head -30
file "$L"/card*.png; adb shell pidof $pkg || echo DEAD
true
