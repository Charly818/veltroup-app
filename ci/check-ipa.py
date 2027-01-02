# Looks inside the finished VeltroUp ipa before it is uploaded: version, no ad keys or ad SDK on iOS,
# and nothing left of the web prototype in the JavaScript bundle. Exits with 1 when something is wrong.
import plistlib, re, sys, zipfile

z = zipfile.ZipFile(sys.argv[1])
names = z.namelist()
app = next(re.match(r'Payload/[^/]+\.app/', n).group(0) for n in names if n.startswith('Payload/') and '.app/' in n)
info = plistlib.loads(z.read(app + 'Info.plist'))
js = z.read(app + 'main.jsbundle')
has = lambda s: s.encode() in js or s.encode('utf-16-le') in js

bad = [k for k in info if k.startswith('GAD') or k == 'SKAdNetworkItems']
bad += [n for n in names if re.search(r'GoogleMobileAds|UserMessagingPlatform', n)]
bad += [s for s in ('3940256099942544', 'claude:search', 'claude.use', 'Баланс калорій', 'getWidgets') if has(s)]
if b'3940256099942544' in z.read(app + info['CFBundleExecutable']):
    bad.append('sample ad ID in the executable')
if not has('Lat pulldown'):
    bad.append('the new sample is missing')

print(f"::notice::{info['CFBundleIdentifier']} {info['CFBundleShortVersionString']} ({info['CFBundleVersion']}), "
      f"devices {info.get('UIDeviceFamily')}, min iOS {info.get('MinimumOSVersion')}, keys: {', '.join(sorted(info))}")
if bad:
    print('::error::Found in the build: ' + ', '.join(bad))
    sys.exit(1)
