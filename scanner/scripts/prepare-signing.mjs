// Prepares iOS signing for 3D Scan using only EXPO_TOKEN (same way as No Returns).
//
// The Expo account (ch4r1y) already holds an Apple Distribution certificate and an
// App Store Connect API key (used for VeltroUp / Shiftbook). This script:
//   1. reads that certificate (.p12 + password) and API key (.p8) from EAS;
//   2. with the API key, makes sure the bundle ID exists at Apple and that an
//      App Store provisioning profile for it (signed by that certificate) exists;
//   3. writes the files for xcodebuild and exports names and the API key for the next steps.
// Nothing is printed or committed: values go to files under signing/ (gitignored)
// and are masked in the GitHub log.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ACCOUNT = 'ch4r1y';
const BUNDLE_ID = 'com.ch4r1y.scan3d';
const APP_NAME = '3D Scan';
const OUT = path.resolve(process.argv[2] || 'signing');

const token = process.env.EXPO_TOKEN;
if (!token) throw new Error('EXPO_TOKEN is not set');
const mask = v => { if (process.env.GITHUB_ACTIONS && v) console.log(`::add-mask::${v}`); };
const setEnv = (k, v) => { if (process.env.GITHUB_ENV) fs.appendFileSync(process.env.GITHUB_ENV, `${k}=${v}\n`); };

// ---------------------------------------------------------------- Expo GraphQL
async function gql(query, variables = {}) {
  const r = await fetch('https://api.expo.dev/graphql', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ query, variables }),
  });
  const j = await r.json();
  if (j.errors) throw new Error('Expo API: ' + JSON.stringify(j.errors));
  return j.data;
}

const certs = (await gql(`query($n:String!){account{byName(accountName:$n){
  appleDistributionCertificatesPaginated(first:50){edges{node{
    id certificateP12 certificatePassword serialNumber developerPortalIdentifier validityNotAfter
    appleTeam{appleTeamIdentifier}
    iosAppBuildCredentialsList{id}
  }}}}}}`, { n: ACCOUNT })).account.byName.appleDistributionCertificatesPaginated.edges.map(e => e.node);

const now = Date.now();
const cert = certs
  .filter(c => c.certificateP12 && new Date(c.validityNotAfter).getTime() > now)
  // prefer the certificate the other apps already build with, then the longest-lived
  .sort((a, b) => (b.iosAppBuildCredentialsList.length > 0) - (a.iosAppBuildCredentialsList.length > 0)
    || new Date(b.validityNotAfter) - new Date(a.validityNotAfter))[0];
if (!cert) throw new Error(`No valid Apple Distribution certificate in the Expo account ${ACCOUNT}`);
const teamId = cert.appleTeam?.appleTeamIdentifier;
console.log(`Distribution certificate: serial …${cert.serialNumber.slice(-6)}, valid until ${cert.validityNotAfter}, team ${teamId}`);

const keys = (await gql(`query($n:String!){account{byName(accountName:$n){
  appStoreConnectApiKeysPaginated(first:20){edges{node{id keyIdentifier issuerIdentifier}}}}}}`, { n: ACCOUNT }))
  .account.byName.appStoreConnectApiKeysPaginated.edges.map(e => e.node);
const keyMeta = keys.find(k => k.issuerIdentifier);
if (!keyMeta) throw new Error(`No App Store Connect API key with an Issuer ID in the Expo account ${ACCOUNT}`);
const key = (await gql(`query($id:ID!){appStoreConnectApiKey{byId(id:$id){keyIdentifier issuerIdentifier keyP8}}}`,
  { id: keyMeta.id })).appStoreConnectApiKey.byId;
console.log(`App Store Connect API key: ${key.keyIdentifier}`);

// ---------------------------------------------------------------- App Store Connect API
function ascJwt() {
  const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const head = b64({ alg: 'ES256', kid: key.keyIdentifier, typ: 'JWT' });
  // back-date a minute: a runner clock slightly ahead of Apple's makes the token "not yet valid" (401)
  const iat = Math.floor(Date.now() / 1000) - 60;
  const body = b64({ iss: key.issuerIdentifier, iat, exp: iat + 15 * 60, aud: 'appstoreconnect-v1' });
  const sig = crypto.sign('sha256', Buffer.from(`${head}.${body}`), { key: key.keyP8, dsaEncoding: 'ieee-p1363' });
  return `${head}.${body}.${sig.toString('base64url')}`;
}
async function asc(method, p, body) {
  for (let attempt = 1; ; attempt++) {
    const r = await fetch(`https://api.appstoreconnect.apple.com${p}`, {
      method,
      headers: { authorization: `Bearer ${ascJwt()}`, 'content-type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    const j = r.status === 204 ? {} : await r.json();
    if (r.ok) return j;
    // App Store Connect sometimes answers 401 to a valid token; retry a few times.
    if (r.status === 401 && attempt < 4) {
      console.log(`App Store Connect ${method} ${p.split('?')[0]}: 401, retry ${attempt}`);
      await new Promise(res => setTimeout(res, 5000 * attempt));
      continue;
    }
    throw new Error(`App Store Connect ${method} ${p}: ${r.status} ${JSON.stringify(j.errors ?? j)}`);
  }
}

let bundle = (await asc('GET', `/v1/bundleIds?filter[identifier]=${BUNDLE_ID}&limit=10`)).data
  .find(b => b.attributes.identifier === BUNDLE_ID);
if (!bundle) {
  bundle = (await asc('POST', '/v1/bundleIds', { data: { type: 'bundleIds',
    attributes: { identifier: BUNDLE_ID, name: APP_NAME, platform: 'IOS' } } })).data;
  console.log('Registered bundle ID', BUNDLE_ID);
}

// Apple's API can't create the app record. Without it the build is still signed, but not uploaded.
const ascApp = (await asc('GET', `/v1/apps?filter[bundleId]=${BUNDLE_ID}&limit=1`)).data[0];
console.log(ascApp ? `App Store Connect app: ${ascApp.attributes.name} (${ascApp.id})`
  : `::warning::App Store Connect has no app with bundle ID ${BUNDLE_ID} yet, the build will not be uploaded`);
setEnv('ASC_APP_ID', ascApp?.id ?? '');

let certAppleId = cert.developerPortalIdentifier;
if (!certAppleId) {
  const list = (await asc('GET', '/v1/certificates?limit=200')).data;
  certAppleId = list.find(c => c.attributes.serialNumber?.toUpperCase() === cert.serialNumber.toUpperCase())?.id;
  if (!certAppleId) throw new Error('The EAS distribution certificate was not found at Apple (revoked?)');
}

const profileName = `${APP_NAME} AppStore ${cert.serialNumber.slice(-6)}`;
let profile = (await asc('GET', `/v1/profiles?filter[name]=${encodeURIComponent(profileName)}&filter[profileState]=ACTIVE&limit=10`)).data
  .find(p => p.attributes.name === profileName && p.attributes.profileType === 'IOS_APP_STORE');
if (!profile) {
  profile = (await asc('POST', '/v1/profiles', { data: { type: 'profiles',
    attributes: { name: profileName, profileType: 'IOS_APP_STORE' },
    relationships: {
      bundleId: { data: { type: 'bundleIds', id: bundle.id } },
      certificates: { data: [{ type: 'certificates', id: certAppleId }] },
    } } })).data;
  console.log('Created provisioning profile', profileName);
} else {
  console.log('Reusing provisioning profile', profileName);
}

// ---------------------------------------------------------------- files for EAS + upload
fs.mkdirSync(OUT, { recursive: true, mode: 0o700 });
mask(cert.certificatePassword);
fs.writeFileSync(path.join(OUT, 'dist.p12'), Buffer.from(cert.certificateP12, 'base64'), { mode: 0o600 });
fs.writeFileSync(path.join(OUT, 'profile.mobileprovision'), Buffer.from(profile.attributes.profileContent, 'base64'), { mode: 0o600 });
const keyPath = path.join(OUT, `AuthKey_${key.keyIdentifier}.p8`);
fs.writeFileSync(keyPath, key.keyP8, { mode: 0o600 });

setEnv('P12_PASSWORD', cert.certificatePassword);
setEnv('PROFILE_NAME', profileName);
setEnv('ASC_KEY_ID', key.keyIdentifier);
setEnv('ASC_ISSUER_ID', key.issuerIdentifier);
setEnv('APPLE_TEAM_ID', teamId ?? '');
console.log('Signing prepared: profile, certificate, API key.');
