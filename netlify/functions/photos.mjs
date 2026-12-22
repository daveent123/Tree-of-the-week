// Photos for one group. Every request carries the secret from that group's invite link.
import { getStore } from '@netlify/blobs';
import { randomUUID } from 'node:crypto';
import { googleId } from '../lib/google.mjs';
import { anyOrigin, findGroup, json, memberOf, membersOf } from '../lib/groups.mjs';

const MAX_FULL = 3_000_000, MAX_THUMB = 300_000, MAX_PER_WEEK = 60, MAX_PER_GROUP = 600, MAX_VOTES = 40;
const WEEK = /^\d{4}-\d{2}-\d{2}$/, ID = /^\d{13}-[0-9a-f-]{36}$/;

async function isJpeg(file, max) {
  if (!file || typeof file === 'string' || file.size > max || file.size < 100) return false;
  const b = new Uint8Array(await file.slice(0, 3).arrayBuffer());
  return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
}

// A find counts once someone else confirms it, unless anyone says it is wrong
const statusOf = votes => votes.some(v => v.v === 'no') ? 'wrong' : votes.length ? 'confirmed' : 'waiting';

async function votesFor(store, group, week, me) {
  const root = `${group.prefix}vote/${week}/`, { blobs } = await store.list({ prefix: root }), byPhoto = {};
  await Promise.all(blobs.map(async ({ key }) => {
    const [id, voter] = key.slice(root.length).split('/'), m = await store.getMetadata(key);
    if (m) (byPhoto[id] ||= []).push({ ...m.metadata, mine: voter === me });
  }));
  return byPhoto;
}

// How the group is doing this week. People are counted, not photos, and only finds that count.
function progressOf(photos, members) {
  const person = p => p.owner || `name:${p.who}`, people = status => new Set(photos.filter(p => p.status === status).map(person));
  const found = people('confirmed'), waiting = [...people('waiting')].filter(x => !found.has(x));
  return { found: found.size, waiting: waiting.length, members: new Set([...members, ...photos.map(person)]).size };
}

async function list(store, group, week, me) {
  const root = `${group.prefix}thumb/`, { blobs } = await store.list({ prefix: root });
  const weeks = {}, ids = [];
  for (const { key } of blobs) {
    const [w, id] = key.slice(root.length).split('/');
    weeks[w] = (weeks[w] || 0) + 1;
    if (w === week) ids.push(id);
  }
  // Counting people is an extra: if it fails, the photos still show
  const [votes, members] = await Promise.all([
    WEEK.test(week || '') ? votesFor(store, group, week, me) : {},
    membersOf(store, group, me).catch(() => [])
  ]);
  const all = (await Promise.all(ids.map(async id => {
    const m = await store.getMetadata(`${root}${week}/${id}`);
    if (!m) return null;
    const v = (votes[id] || []).sort((a, b) => a.at - b.at);
    return { id, week, ...m.metadata, votes: v, status: statusOf(v) };
  }))).filter(Boolean).sort((a, b) => b.at - a.at);
  // First finder: whoever added the earliest photo that counts
  const first = all.findLast(p => p.status === 'confirmed');
  const photos = all.map(({ owner, ...shown }) => ({ ...shown, mine: !!me && owner === me, first: shown.id === first?.id }));
  return json({ google: googleId(), group: group.name, weeks, progress: progressOf(all, members), photos });
}

async function vote(store, group, me, week, id, req) {
  if (!me) return json({ error: 'member' }, 400);
  const root = `${group.prefix}vote/${week}/${id}/`;
  if (req.method === 'DELETE') { await store.delete(root + me); return json({ removed: true }); }
  const photo = await store.getMetadata(`${group.prefix}thumb/${week}/${id}`);
  if (!photo) return json({ error: 'not-found' }, 404);
  if (photo.metadata.owner === me) return json({ error: 'own' }, 403);
  let body;
  try { body = JSON.parse((await req.text()).slice(0, 2000)); } catch { return json({ error: 'bad-form' }, 400); }
  const text = (k, n) => (typeof body?.[k] === 'string' ? body[k] : '').trim().slice(0, n);
  const v = text('v', 3), who = text('who', 30), why = v === 'no' ? text('why', 120) : '';
  if (!['yes', 'no'].includes(v) || !who) return json({ error: 'bad-details' }, 400);
  const { blobs } = await store.list({ prefix: root });
  if (blobs.length >= MAX_VOTES && !blobs.some(b => b.key === root + me)) return json({ error: 'full' }, 409);
  await store.set(root + me, v, { metadata: { v, who, why, at: Date.now() } });
  return json({ v });
}

async function add(store, group, req, me) {
  if (Number(req.headers.get('content-length')) > MAX_FULL + MAX_THUMB + 10_000) return json({ error: 'too-big' }, 413);
  let form;
  try { form = await req.formData(); } catch { return json({ error: 'bad-form' }, 400); }
  const text = (k, n) => String(form.get(k) || '').trim().slice(0, n);
  const week = text('week', 10), tree = text('tree', 40), who = text('who', 30), note = text('note', 140);
  const full = form.get('full'), thumb = form.get('thumb');
  if (!WEEK.test(week) || !/^[a-z-]+$/.test(tree) || !who) return json({ error: 'bad-details' }, 400);
  if (!await isJpeg(full, MAX_FULL) || !await isJpeg(thumb, MAX_THUMB)) return json({ error: 'bad-photo' }, 400);
  const { blobs } = await store.list({ prefix: `${group.prefix}thumb/` });
  const inWeek = blobs.filter(b => b.key.startsWith(`${group.prefix}thumb/${week}/`)).length;
  if (inWeek >= MAX_PER_WEEK || blobs.length >= MAX_PER_GROUP) return json({ error: 'full' }, 409);

  const at = Date.now(), id = `${at}-${randomUUID()}`, metadata = { tree, who, note, at, owner: me };
  await store.set(`${group.prefix}full/${week}/${id}`, await full.arrayBuffer());
  await store.set(`${group.prefix}thumb/${week}/${id}`, await thumb.arrayBuffer(), { metadata });
  return json({ id, week, at }, 201);
}

export default anyOrigin(async req => {
  const group = await findGroup(req);
  if (!group) return json({ error: 'group', google: googleId() }, 401);
  const me = memberOf(req, group);

  const store = getStore({ name: 'gallery', consistency: 'strong' });
  const url = new URL(req.url);
  const [kind, week, id] = url.pathname.split('/').slice(3);

  if (!kind) {
    if (req.method === 'GET') return list(store, group, url.searchParams.get('week'), me);
    if (req.method === 'POST') return add(store, group, req, me);
    return json({ error: 'method' }, 405);
  }
  if (!['full', 'thumb', 'vote'].includes(kind) || !WEEK.test(week || '') || !ID.test(id || '')) return json({ error: 'not-found' }, 404);

  if (kind === 'vote') return ['PUT', 'DELETE'].includes(req.method) ? vote(store, group, me, week, id, req) : json({ error: 'method' }, 405);
  if (req.method === 'GET') {
    const data = await store.get(`${group.prefix}${kind}/${week}/${id}`, { type: 'arrayBuffer' });
    if (!data) return json({ error: 'not-found' }, 404);
    return new Response(data, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store' } });
  }
  if (req.method === 'DELETE') {
    await store.delete(`${group.prefix}thumb/${week}/${id}`);
    await store.delete(`${group.prefix}full/${week}/${id}`);
    const { blobs } = await store.list({ prefix: `${group.prefix}vote/${week}/${id}/` });
    await Promise.all(blobs.map(b => store.delete(b.key)));
    return json({ removed: id });
  }
  return json({ error: 'method' }, 405);
});

// From another address, each photo takes two requests: the browser's permission check, then the photo
export const config = {
  path: ['/api/photos', '/api/photos/:kind/:week/:id'],
  rateLimit: { windowLimit: 400, windowSize: 60, aggregateBy: ['ip', 'domain'] }
};
