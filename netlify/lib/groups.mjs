// A group is known by the secret in its invite link. Only a hash of that secret
// is stored, so the stored data cannot be used to join a group.
import { getStore } from '@netlify/blobs';
import { createHash, randomBytes } from 'node:crypto';

export const MAX_GROUPS = 100;
const SECRET = /^[\w-]{10,64}$/;

export const json = (body, status = 200) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

// Lets the pages use the gallery from another address, such as GitHub Pages. Any site
// may ask, because the group secret, not the address, decides who gets in. No cookies are used.
export const anyOrigin = handler => async req => {
  const res = req.method === 'OPTIONS' ? new Response(null, { status: 204 }) : await handler(req);
  res.headers.set('Access-Control-Allow-Origin', '*');
  if (req.method === 'OPTIONS') {
    res.headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE');
    res.headers.set('Access-Control-Allow-Headers', 'content-type, x-group-code, x-member');
    res.headers.set('Access-Control-Max-Age', '86400');
  }
  return res;
};

export const cleanName = v => (typeof v === 'string' ? v : '').replace(/\s+/g, ' ').trim().slice(0, 40);

const groups = () => getStore({ name: 'groups', consistency: 'strong' });
const idOf = secret => createHash('sha256').update(secret).digest('hex').slice(0, 40);

// The first gallery used one code, kept in GROUP_CODE. Its link keeps working,
// and its photos stay where they were (no prefix).
const isFirst = secret => {
  const code = (process.env.GROUP_CODE || '').trim();
  return code.length >= 10 && idOf(secret) === idOf(code);
};

export async function findGroup(req) {
  let secret = '';
  try { secret = decodeURIComponent(req.headers.get('x-group-code') || ''); } catch { return null; }
  if (!SECRET.test(secret)) return null;
  const id = idOf(secret), saved = await groups().get(id, { type: 'json' }), first = isFirst(secret);
  if (!saved && !first) return null;
  return { id, name: saved?.name || 'Our group', prefix: first ? '' : `g/${id}/` };
}

// Who is asking. There are no accounts: each browser keeps its own random id, and
// only a hash of it, different in every group, is stored.
export function memberOf(req, group) {
  const id = req.headers.get('x-member') || '';
  return /^[\w-]{16,64}$/.test(id) ? idOf(`${group.id}:${id}`).slice(0, 24) : '';
}

// Who has opened a group lately, so it can say "3 of 5 of you". Each browser leaves a marker
// holding only the date, and drops out after four weeks away or when it leaves the group.
const DAY = 864e5, AWAY = 28 * DAY, MAX_MEMBERS = 200;

export async function membersOf(store, group, me) {
  const root = `${group.prefix}member/`, { blobs } = await store.list({ prefix: root }), members = new Set(), now = Date.now();
  let seen = 0;
  await Promise.all(blobs.map(async ({ key }) => {
    const id = key.slice(root.length), at = (await store.getMetadata(key))?.metadata.at || 0;
    if (id === me) seen = at;
    if (now - at < AWAY) members.add(id);
    else if (id !== me) await store.delete(key);
  }));
  if (me && (members.has(me) || members.size < MAX_MEMBERS)) {
    if (now - seen > DAY) await store.set(root + me, '1', { metadata: { at: now } });
    members.add(me);
  }
  return members;
}

export const leaveGroup = (store, group, me) => store.delete(`${group.prefix}member/${me}`);

export async function createGroup(name) {
  const store = groups(), { blobs } = await store.list();
  if (blobs.length >= MAX_GROUPS) return null;
  const secret = randomBytes(16).toString('base64url');
  await store.setJSON(idOf(secret), { name, at: Date.now() });
  return { secret, name };
}

export const renameGroup = (id, name) => groups().setJSON(id, { name, at: Date.now() });
