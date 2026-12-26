#!/bin/sh
# Bundles the pure logic (no React Native) and runs the tests in Node.
cd "$(dirname "$0")/.." || exit 1
out=$(mktemp -d)
npx -y esbuild tests/logic.test.ts tests/pro.test.ts --bundle --platform=node --log-level=error --outdir="$out" --out-extension:.js=.cjs \
  --alias:@react-native-async-storage/async-storage=./tests/storage.js --alias:react-native=./tests/rn.js --alias:expo-localization=./tests/loc.js \
  && TZ=Europe/Kyiv node --test "$out"/*.cjs
