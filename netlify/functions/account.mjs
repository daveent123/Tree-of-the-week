// Optional: "Save my finds with Google". It lets someone's groups and finds follow them to
// another phone. People who don't use it never reach this file.
//
// Two small records are kept for each person, in the "accounts" store:
//   google/<hash of Google's number for them>  holds their browser id
//   saved/<hash of that browser id>            holds their groups, with the invite secrets
// Each is encrypted with the thing it is filed under, which is not stored. No name, email
// or Google number is kept.
import { getStore } from '@netlify/blobs';
import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from 'node:crypto';
import { anyOrigin, browserId, cleanName, groupFor, json, memberId, moveMember } from '../lib/groups.mjs';
import { googlePerson } from '../lib/google.mjs';

const MAX_SAVED = 30;
const accounts = () => getStore({ name: 'accounts', consistency: 'strong' });
const hash = v => createHash('sha256').update(v).digest('hex');
const keyFor = v => Buffer.from(hkdfSync('sha256', v, '', 'tree-of-the-week', 32));

function lock(value, secret) {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', keyFor(secret), iv);
  const body = Buffer.concat([c.update(JSON.stringify(value)), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64');
}
function unlock(text, secret) {
  const b = Buffer.from(text, 'base64'), d = createDecipheriv('aes-256-gcm', keyFor(secret), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]));
}
const read = async (store, key, secret) => { const t = await store.get(key); return t ? unlock(t, secret) : null; };
const savedKey = me => `saved/${hash(me)}`;

// Only groups that exist are kept, once each
async function realGroups(list) {
  const codes = [...new Set((Array.isArray(list) ? list : []).slice(0, MAX_SAVED).map(g => g?.code))];
  const found = await Promise.all(codes.map(async code => ({ code, group: await groupFor(code) })));
  return found.filter(f => f.group);
}
const join = (old, more) => {
  const all = new Map(old.map(g => [g.code, g]));
  for (const { code, group } of more) all.set(code, { code, name: cleanName(group.name) });
  return [...all.values()].slice(0, MAX_SAVED);
};

async function save(store, me, body) {
  const person = await googlePerson(body.credential);
  if (!person) return json({ error: 'google' }, 401);
  const google = `google/${hash(`google:${person}`)}`, here = await realGroups(body.groups);
  const known = await read(store, google, person), member = known?.member || me;
  const saved = await read(store, savedKey(member), member);
  // This browser may still be saved to somebody else's Google account
  if (member !== me && await store.get(savedKey(me))) return json({ error: 'other-account' }, 409);
  if (saved && saved.google !== google) return json({ error: 'other-account' }, 409);
  if (member !== me) {
    const gallery = getStore({ name: 'gallery', consistency: 'strong' });
    for (const { group } of here) await moveMember(gallery, group, memberId(group, me), memberId(group, member));
  }
  const groups = join(saved?.groups || [], here);
  await store.set(savedKey(member), lock({ google, groups }, member));
  if (!known) await store.set(google, lock({ member }, person));
  return json({ member, groups, returning: !!known });
}

export default anyOrigin(async req => {
  const me = browserId(req);
  if (!me) return json({ error: 'member' }, 400);
  const store = accounts();
  let body = {};
  if (['POST', 'PATCH'].includes(req.method)) {
    if (Number(req.headers.get('content-length')) > 20_000) return json({ error: 'too-big' }, 413);
    try { body = await req.json() || {}; } catch { return json({ error: 'bad-form' }, 400); }
  }
  if (req.method === 'POST') return save(store, me, body);

  // From here on, the browser id is the proof of who is asking
  const saved = await read(store, savedKey(me), me);
  if (!saved) return json({ error: 'not-saved' }, 404);
  if (req.method === 'GET') return json({ groups: saved.groups });
  if (req.method === 'PATCH') {
    const gone = Array.isArray(body.remove) ? body.remove : [];
    const groups = join(saved.groups.filter(g => !gone.includes(g.code)), await realGroups(body.add));
    await store.set(savedKey(me), lock({ ...saved, groups }, me));
    return json({ groups });
  }
  // Forgets the link to Google. The photos and groups themselves stay.
  if (req.method === 'DELETE') {
    await store.delete(saved.google);
    await store.delete(savedKey(me));
    return json({ removed: true });
  }
  return json({ error: 'method' }, 405);
});

export const config = {
  path: '/api/account',
  rateLimit: { windowLimit: 30, windowSize: 60, aggregateBy: ['ip', 'domain'] }
};
