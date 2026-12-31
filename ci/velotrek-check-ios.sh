#!/bin/bash
# Velotrek on the simulator: fake ride -> Apple Health workout -> share picture.
export PATH="$PATH:$HOME/.maestro/bin" MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_DRIVER_STARTUP_TIMEOUT=600000; mkdir -p logs; L=$PWD/logs
app=app/Velotrek.app; id=com.ch4r1y.velotrek
dev=$(xcrun simctl list devices available -j | python3 -c "import json,sys;print([d['udid'] for r,l in sorted(json.load(sys.stdin)['devices'].items()) if 'iOS' in r for d in l if 'iPhone' in d['name'] and 'Pro' in d['name']][-1])")
xcrun simctl boot "$dev"; xcrun simctl bootstatus "$dev" -b >/dev/null
xcrun simctl install "$dev" "$app"
xcrun simctl privacy "$dev" grant location-always $id
xcrun simctl location "$dev" set 50.4501,30.5234
flow() { maestro --device "$dev" test ci/velotrek-check-ios.yaml -e PART="$1" --debug-output "$L/maestro-$1" 2>&1 | tail -40; cp "$L/maestro-$1"/.maestro/tests/*/screenshot*.png "$L"/ 2>/dev/null; }
# pictures every 10 s: Maestro's own takeScreenshot does not finish on the slow Intel runner
( n=0; while sleep 10; do n=$((n+1)); xcrun simctl io "$dev" screenshot "$L/shot-$(printf %03d $n).png" >/dev/null 2>&1; done ) & shots=$!
flow start
xcrun simctl location "$dev" start --speed=10 --interval=1 50.4501,30.5234 50.4651,30.5234
sleep 100; xcrun simctl io "$dev" screenshot "$L/02-ride.png"
flow finish
xcrun simctl spawn "$dev" log show --last 15m --style compact --predicate 'process == "Velotrek" AND (subsystem CONTAINS[c] "health" OR eventMessage CONTAINS[c] "health")' 2>/dev/null | tail -300 > "$L/health-log.txt"
kill $shots
find "$L/maestro-start" "$L/maestro-finish" -name "maestro.log" | while read f; do cp "$f" "$L/$(echo "$f" | grep -o "maestro-[a-z]*" | head -1).log"; done
data=$(xcrun simctl getenv "$dev" SIMULATOR_SHARED_RESOURCES_DIRECTORY)
db="$data/Library/Health/healthdb_secure.sqlite"; ls -la "$data/Library/Health" | head
{
  echo "== workouts"; sqlite3 -header "$db" "select * from workouts" ; sqlite3 -header "$db" "select * from workout_activities"
  echo "== samples"; sqlite3 -header "$db" "select s.data_id,data_type,start_date,end_date,quantity from samples s left join quantity_samples q on q.data_id=s.data_id"
  echo "== metadata"; sqlite3 -header "$db" "select k.key,v.string_value,v.numerical_value from metadata_values v join metadata_keys k on k.ROWID=v.key_id"
} 2>&1 | tee "$L/health.txt"
c=$(xcrun simctl get_app_container "$dev" $id data); find "$c" -name 'velotrek-ride.png' -exec cp {} "$L/card.png" \;
file "$L"/card.png
cp ~/Library/Logs/DiagnosticReports/Velotrek*.ips "$L"/ 2>/dev/null
true
