// After `expo prebuild -p android`: sign release builds with the Play upload key
// and set versionCode. Usage: node android-release-signing.mjs <android dir> <versionCode>
// Reads env ANDROID_KEYSTORE_FILE, ANDROID_KEYSTORE_PASSWORD, ANDROID_KEY_ALIAS.
import fs from 'node:fs';
import path from 'node:path';

const [dir, versionCode] = process.argv.slice(2);
const file = path.join(dir, 'app', 'build.gradle');
let g = fs.readFileSync(file, 'utf8');

const release = `
        release {
            storeFile file(System.getenv("ANDROID_KEYSTORE_FILE"))
            storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
            keyAlias System.getenv("ANDROID_KEY_ALIAS")
            keyPassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
        }`;
if (!/signingConfigs\s*\{/.test(g)) throw new Error('signingConfigs block not found');
g = g.replace(/signingConfigs\s*\{/, m => m + release);

// buildTypes.release uses signingConfigs.debug in the Expo template; switch it.
const bt = g.indexOf('buildTypes');
const rel = g.indexOf('release {', bt);
const re = /signingConfig(\s*=\s*|\s+)signingConfigs\.debug/g;
re.lastIndex = rel;
const m = bt < 0 || rel < 0 ? null : re.exec(g);
if (!m) throw new Error('release buildType signingConfig not found');
g = g.slice(0, m.index) + `signingConfig${m[1]}signingConfigs.release` + g.slice(m.index + m[0].length);

if (versionCode) g = g.replace(/versionCode\s+\d+/, `versionCode ${versionCode}`);
fs.writeFileSync(file, g);

// R8 strips Room's generated WorkDatabase_Impl (WorkManager), so the app crashed at
// startup with "Failed to create an instance of androidx.work.impl.WorkDatabase".
// Ship release builds without R8 minify.
const props = path.join(dir, 'gradle.properties');
let p = fs.readFileSync(props, 'utf8');
p = /android\.enableMinifyInReleaseBuilds=/.test(p)
  ? p.replace(/android\.enableMinifyInReleaseBuilds=\w+/, 'android.enableMinifyInReleaseBuilds=false')
  : p + '\nandroid.enableMinifyInReleaseBuilds=false\n';
fs.writeFileSync(props, p);
console.log('release signing + versionCode', versionCode, 'set in', file);
