// Prepares App Store signing for Velotrek (app + widget) using only EXPO_TOKEN, same way as 3D Scan.
//   1. reads the Apple Distribution certificate and the App Store Connect API key from EAS;
//   2. turns on HealthKit for com.ch4r1y.velotrek at Apple when it is off;
//   3. makes App Store profiles that include it and writes credentials.json for `eas build --local`.
// Profiles stored in EAS are not touched. Nothing secret is printed or committed.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ACCOUNT = 'ch4r1y';
const OUT = path.resolve(process.argv[2] || 'signing');

const token = process.env.EXPO_TOKEN;
if (!token) throw new Error('EXPO_TOKEN is not set');
const mask = v => { if (process.env.GITHUB_ACTIONS && v) console.log(`::add-mask::${v}`); };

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

const TARGETS = [
  { target: 'Velotrek', id: 'com.ch4r1y.velotrek', capabilities: ['HEALTHKIT'], entitlement: 'com.apple.developer.healthkit' },
  { target: 'ExpoWidgetsTarget', id: 'com.ch4r1y.velotrek.ExpoWidgetsTarget', capabilities: [] },
];

let certAppleId = cert.developerPortalIdentifier;
if (!certAppleId) {
  const list = (await asc('GET', '/v1/certificates?limit=200')).data;
  certAppleId = list.find(c => c.attributes.serialNumber?.toUpperCase() === cert.serialNumber.toUpperCase())?.id;
  if (!certAppleId) throw new Error('The EAS distribution certificate was not found at Apple (revoked?)');
}

fs.mkdirSync(OUT, { recursive: true, mode: 0o700 });
mask(cert.certificatePassword);
const p12 = path.join(OUT, 'dist.p12');
fs.writeFileSync(p12, Buffer.from(cert.certificateP12, 'base64'), { mode: 0o600 });

const ios = {};
for (const t of TARGETS) {
  const bundle = (await asc('GET', `/v1/bundleIds?filter[identifier]=${t.id}&limit=10`)).data
    .find(b => b.attributes.identifier === t.id);
  if (!bundle) throw new Error(`${t.id} is not registered at Apple`);
  const have = (await asc('GET', `/v1/bundleIds/${bundle.id}/bundleIdCapabilities`)).data.map(c => c.attributes.capabilityType);
  console.log(`${t.id}: capabilities ${have.join(', ')}`);
  for (const c of t.capabilities.filter(c => !have.includes(c))) {
    await asc('POST', '/v1/bundleIdCapabilities', { data: { type: 'bundleIdCapabilities',
      attributes: { capabilityType: c },
      relationships: { bundleId: { data: { type: 'bundleIds', id: bundle.id } } } } });
    console.log(`${t.id}: turned on ${c}`);
  }

  // a changed capability makes old profiles INVALID, so only an ACTIVE one is reused
  const name = `${t.target} AppStore Health ${cert.serialNumber.slice(-6)}`;
  const content = p => Buffer.from(p.attributes.profileContent, 'base64');
  const complete = p => !t.entitlement || content(p).includes(t.entitlement);
  const same = (await asc('GET', `/v1/profiles?filter[name]=${encodeURIComponent(name)}&limit=10`)).data;
  let profile = same.find(p => p.attributes.name === name && p.attributes.profileState === 'ACTIVE' && complete(p));
  if (!profile) {
    profile = (await asc('POST', '/v1/profiles', { data: { type: 'profiles',
      attributes: { name: same.length ? `${name} ${Date.now()}` : name, profileType: 'IOS_APP_STORE' },
      relationships: {
        bundleId: { data: { type: 'bundleIds', id: bundle.id } },
        certificates: { data: [{ type: 'certificates', id: certAppleId }] },
      } } })).data;
    console.log(`${t.id}: created profile ${profile.attributes.name}`);
  }
  if (!complete(profile)) throw new Error(`${t.id}: the profile has no ${t.entitlement}`);
  const file = path.join(OUT, `${t.target}.mobileprovision`);
  fs.writeFileSync(file, content(profile), { mode: 0o600 });
  ios[t.target] = { provisioningProfilePath: path.relative('.', file),
    distributionCertificate: { path: path.relative('.', p12), password: cert.certificatePassword } };
}
fs.writeFileSync('credentials.json', JSON.stringify({ ios }), { mode: 0o600 });
console.log('Signing prepared.');
