// Links the App Store Connect API key already stored in the Expo account (used by VeltroUp)
// to Shiftbook's iOS credentials, so `eas submit --non-interactive` works.
const token = process.env.EXPO_TOKEN;
const gql = async (query, variables) => {
  const r = await fetch('https://api.expo.dev/graphql', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ query, variables }),
  });
  const j = await r.json();
  if (j.errors) throw new Error(JSON.stringify(j.errors));
  return j.data;
};
const creds = full => gql(`query($n:String!){app{byFullName(fullName:$n){id iosAppCredentials{id appleAppIdentifier{bundleIdentifier} appStoreConnectApiKeyForSubmissions{id keyIdentifier}}}}}`, { n: full });

const target = (await creds('@ch4r1y/shiftbook')).app.byFullName;
const sb = target.iosAppCredentials.find(c => c.appleAppIdentifier.bundleIdentifier === 'com.ch4r1y.shiftbook');
if (!sb) throw new Error('No iOS credentials for com.ch4r1y.shiftbook on EAS');
if (sb.appStoreConnectApiKeyForSubmissions) { console.log('Already linked:', sb.appStoreConnectApiKeyForSubmissions.keyIdentifier); process.exit(0); }

let keyId = null;
for (const p of ['@ch4r1y/veltroup', '@ch4r1y/velotrek']) {
  try {
    const a = (await creds(p)).app.byFullName;
    const k = a.iosAppCredentials.map(c => c.appStoreConnectApiKeyForSubmissions).find(Boolean);
    if (k) { keyId = k.id; console.log('Using key from', p, k.keyIdentifier); break; }
  } catch (e) { console.log('skip', p, e.message); }
}
if (!keyId) {
  const acc = await gql(`query{account{byName(accountName:"ch4r1y"){appStoreConnectApiKeysPaginated(first:20){edges{node{id keyIdentifier}}}}}}`);
  const k = acc.account.byName.appStoreConnectApiKeysPaginated.edges[0]?.node;
  if (!k) throw new Error('No App Store Connect API key in the Expo account');
  keyId = k.id; console.log('Using account key', k.keyIdentifier);
}
const m = await gql(`mutation($id:ID!,$k:ID!){iosAppCredentials{setAppStoreConnectApiKeyForSubmissions(id:$id,ascApiKeyId:$k){id}}}`, { id: sb.id, k: keyId });
console.log('Linked', JSON.stringify(m));
