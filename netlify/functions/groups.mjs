// Start a group, or rename or leave one you are in.
// Set NEW_GROUPS to "off" on Netlify to stop new groups; existing ones carry on.
import { getStore } from '@netlify/blobs';
import { anyOrigin, cleanName, createGroup, findGroup, json, leaveGroup, memberOf, renameGroup } from '../lib/groups.mjs';

export default anyOrigin(async req => {
  // Leaving only stops this browser being counted. The group and its photos stay as they are.
  if (req.method === 'DELETE') {
    const group = await findGroup(req), me = group && memberOf(req, group);
    if (!me) return json({ error: 'group' }, 401);
    await leaveGroup(getStore({ name: 'gallery', consistency: 'strong' }), group, me);
    return json({ left: true });
  }
  if (Number(req.headers.get('content-length')) > 2000) return json({ error: 'too-big' }, 413);
  let body;
  try { body = await req.json(); } catch { return json({ error: 'bad-form' }, 400); }
  const name = cleanName(body?.name);
  if (!name) return json({ error: 'name' }, 400);

  if (req.method === 'POST') {
    if ((process.env.NEW_GROUPS || '').toLowerCase() === 'off') return json({ error: 'closed' }, 403);
    const made = await createGroup(name);
    return made ? json(made, 201) : json({ error: 'closed' }, 403);
  }
  if (req.method === 'PATCH') {
    const group = await findGroup(req);
    if (!group) return json({ error: 'group' }, 401);
    await renameGroup(group.id, name);
    return json({ name });
  }
  return json({ error: 'method' }, 405);
});

// From another address, the browser's permission check counts as a request too
export const config = {
  path: '/api/groups',
  rateLimit: { windowLimit: 8, windowSize: 180, aggregateBy: ['ip', 'domain'] }
};
