// Christmas planning API (D1: xmas_events, xmas_groups, xmas_people, xmas_gifts; gift pictures in R2).
// Ids are made by the app, so changes show at once there and are saved here in the background.
import type { Christmas, Gift, GiftStatus, RecipeImage, XmasPerson } from '../src/data/types';
import { bad, done, json, notFound, now, pathParts, readJson } from './http';
import { serveImmutable } from './photos';
import { ID, isId, readIds, reorder, str } from './validate';

const MAX_NAME = 120;
const MAX_TITLE = 200;
const MAX_GIFTS = 500;
const STATUSES = new Set<GiftStatus>(['idea', 'ordered', 'received', 'wrapped']);

/** The three tables that are only a name in order */
const NAMED = { events: 'xmas_events', groups: 'xmas_groups' } as const;
type Named = keyof typeof NAMED;

interface GiftRow {
  id: string;
  person_id: string;
  event_id: string | null;
  title: string;
  status: GiftStatus;
  image: string;
}

const giftOf = (r: GiftRow): Gift => ({
  id: r.id,
  person: r.person_id,
  title: r.title,
  status: r.status,
  ...(r.event_id ? { event: r.event_id } : {}),
  ...(r.image ? { image: r.image } : {}),
});

/** GET /api/christmas */
async function getChristmas(env: Env): Promise<Response> {
  const [events, groups, people, gifts] = await env.DB.batch([
    env.DB.prepare('SELECT id, name FROM xmas_events ORDER BY position, created_at'),
    env.DB.prepare('SELECT id, name FROM xmas_groups ORDER BY position, created_at'),
    env.DB.prepare('SELECT id, name, group_id, events FROM xmas_people ORDER BY position, created_at'),
    env.DB.prepare(
      'SELECT id, person_id, event_id, title, status, image FROM xmas_gifts ORDER BY position, created_at',
    ),
  ]);
  return json<Christmas>({
    events: events.results as { id: string; name: string }[],
    groups: groups.results as { id: string; name: string }[],
    people: (people.results as { id: string; name: string; group_id: string | null; events: string | null }[]).map(
      (p): XmasPerson => ({
        id: p.id,
        name: p.name,
        ...(p.group_id ? { group: p.group_id } : {}),
        ...(p.events ? { events: JSON.parse(p.events) as string[] } : {}),
      }),
    ),
    gifts: (gifts.results as unknown as GiftRow[]).map(giftOf),
  });
}

const goodName = (v: unknown, max = MAX_NAME): v is string => str(v, max) && !!v.trim();

/** The events someone will be at: a list of ids (at most one per event there could be) */
const MAX_EVENTS = 50;
const eventIds = (v: unknown): v is string[] => Array.isArray(v) && v.length <= MAX_EVENTS && v.every(isId);

/** INSERT that turns a repeated id into a 409 (the app retried a save that had gone through) */
async function insert(run: () => Promise<unknown>): Promise<Response> {
  try {
    await run();
  } catch (e) {
    if (String(e).includes('UNIQUE')) return bad('Already exists', 409);
    throw e;
  }
  return json({ ok: true }, 201);
}

/**
 * UPDATE one row, setting the columns given (undefined leaves one as it is; the names are ours, never
 * the app's). False when there's no such row.
 */
async function update(
  env: Env,
  table: 'xmas_people' | 'xmas_gifts',
  id: string,
  cols: Record<string, string | null | undefined>,
): Promise<boolean> {
  const set = Object.entries(cols).filter(([, v]) => v !== undefined);
  if (!set.length) return !!(await env.DB.prepare(`SELECT 1 FROM ${table} WHERE id = ?`).bind(id).first());
  const { meta } = await env.DB.prepare(`UPDATE ${table} SET ${set.map(([k]) => `${k} = ?`).join(', ')} WHERE id = ?`)
    .bind(...set.map(([, v]) => v), id)
    .run();
  return meta.changes > 0;
}

// ---------------------------------------------------------------- events and groups

/** POST /api/christmas/events|groups ({ id, name }): added last */
async function addNamed(req: Request, env: Env, kind: Named): Promise<Response> {
  const b = await readJson<{ id?: unknown; name?: unknown }>(req);
  if (!b || !isId(b.id) || !goodName(b.name)) return bad('Expected { id, name }');
  const t = NAMED[kind];
  const [id, name, at] = [b.id, b.name.trim(), now()];
  return insert(() =>
    env.DB.prepare(
      `INSERT INTO ${t} (id, name, position, created_at) VALUES (?, ?, (SELECT COALESCE(MAX(position), 0) + 1 FROM ${t}), ?)`,
    )
      .bind(id, name, at)
      .run(),
  );
}

/** PATCH /api/christmas/events|groups/:id ({ name }) */
async function renameNamed(req: Request, env: Env, kind: Named, id: string): Promise<Response> {
  const b = await readJson<{ name?: unknown }>(req);
  if (!b || !goodName(b.name)) return bad('Expected { name }');
  const { meta } = await env.DB.prepare(`UPDATE ${NAMED[kind]} SET name = ? WHERE id = ?`)
    .bind(b.name.trim(), id)
    .run();
  return meta.changes ? done() : notFound('Not found');
}

/** DELETE /api/christmas/events|groups/:id: its gifts (or people) stay, without one */
async function deleteNamed(env: Env, kind: Named, id: string): Promise<Response> {
  const leftWithout =
    kind === 'events'
      ? [
          env.DB.prepare('UPDATE xmas_gifts SET event_id = NULL WHERE event_id = ?').bind(id),
          // Nobody is at it any more
          env.DB.prepare(
            `UPDATE xmas_people SET events = (SELECT json_group_array(value) FROM json_each(events) WHERE value != ?1)
             WHERE events IS NOT NULL AND EXISTS (SELECT 1 FROM json_each(events) WHERE value = ?1)`,
          ).bind(id),
        ]
      : [env.DB.prepare('UPDATE xmas_people SET group_id = NULL WHERE group_id = ?').bind(id)];
  const results = await env.DB.batch([
    ...leftWithout,
    env.DB.prepare(`DELETE FROM ${NAMED[kind]} WHERE id = ?`).bind(id),
  ]);
  return results.at(-1)?.meta.changes ? done() : notFound('Not found');
}

// ---------------------------------------------------------------- people

/** A gift from the app, checked (`person` is filled in by the caller when it comes with a person) */
function giftFields(v: unknown): Omit<Gift, 'person'> | null {
  const g = v as Partial<Gift> | null;
  if (!g || !isId(g.id) || !goodName(g.title, MAX_TITLE) || !STATUSES.has(g.status as GiftStatus)) return null;
  if (g.event !== undefined && !isId(g.event)) return null;
  if (g.image !== undefined && !(typeof g.image === 'string' && IMAGE_VER.test(g.image))) return null;
  return {
    id: g.id,
    title: g.title.trim(),
    status: g.status as GiftStatus,
    ...(g.event ? { event: g.event } : {}),
    ...(g.image ? { image: g.image } : {}),
  };
}

/** A gift's picture is only kept when it's still in R2 (an Undo brings a deleted gift back with it) */
async function keptImage(env: Env, id: string, image: string | undefined): Promise<string> {
  return image && (await env.PHOTOS.head(imageKey(id, image))) ? image : '';
}

const insertGift = (env: Env, personId: string, g: Omit<Gift, 'person'>, image: string, at: string) =>
  env.DB.prepare(
    `INSERT INTO xmas_gifts (id, person_id, event_id, title, status, image, position, created_at)
     VALUES (?, ?, ?, ?, ?, ?, (SELECT COALESCE(MAX(position), 0) + 1 FROM xmas_gifts), ?)`,
  ).bind(g.id, personId, g.event ?? null, g.title, g.status, image, at);

/**
 * POST /api/christmas/people ({ id, name, group?, events?, gifts? }): added last; without `events`
 * they're at all of them. Gifts come with them when a deleted person is brought back with Undo.
 */
async function addPerson(req: Request, env: Env): Promise<Response> {
  const b = await readJson<{ id?: unknown; name?: unknown; group?: unknown; events?: unknown; gifts?: unknown }>(req);
  if (
    !b ||
    !isId(b.id) ||
    !goodName(b.name) ||
    (b.group !== undefined && !isId(b.group)) ||
    (b.events !== undefined && !eventIds(b.events))
  )
    return bad('Expected { id, name, group?, events? }');
  const events = b.events ? JSON.stringify(b.events) : null;
  const raw = b.gifts ?? [];
  if (!Array.isArray(raw) || raw.length > MAX_GIFTS) return bad('Bad gifts');
  const gifts = raw.map(giftFields);
  if (gifts.some((g) => !g)) return bad('Bad gifts');
  const images = await Promise.all(gifts.map((g) => keptImage(env, g!.id, g!.image)));
  const at = now();
  const personId = b.id;
  return insert(() =>
    env.DB.batch([
      env.DB.prepare(
        'INSERT INTO xmas_people (id, name, group_id, events, position, created_at) VALUES (?, ?, ?, ?, (SELECT COALESCE(MAX(position), 0) + 1 FROM xmas_people), ?)',
      ).bind(personId, (b.name as string).trim(), b.group ?? null, events, at),
      ...gifts.map((g, i) => insertGift(env, personId, g!, images[i], at)),
    ]),
  );
}

/**
 * PATCH /api/christmas/people/:id ({ name?, group?, events? }): group null takes them out of their
 * group; events null puts them at all of them
 */
async function editPerson(req: Request, env: Env, id: string): Promise<Response> {
  const b = await readJson<{ name?: unknown; group?: unknown; events?: unknown }>(req);
  if (
    !b ||
    (b.name !== undefined && !goodName(b.name)) ||
    (b.group !== undefined && b.group !== null && !isId(b.group)) ||
    (b.events !== undefined && b.events !== null && !eventIds(b.events))
  )
    return bad('Expected { name?, group?, events? }');
  const found = await update(env, 'xmas_people', id, {
    name: typeof b.name === 'string' ? b.name.trim() : undefined,
    group_id: b.group as string | null | undefined,
    events: b.events === undefined ? undefined : b.events === null ? null : JSON.stringify(b.events),
  });
  return found ? done() : notFound('No such person');
}

/** DELETE /api/christmas/people/:id, with their gifts (pictures stay in R2, for Undo) */
async function deletePerson(env: Env, id: string): Promise<Response> {
  const [, gone] = await env.DB.batch([
    env.DB.prepare('DELETE FROM xmas_gifts WHERE person_id = ?').bind(id),
    env.DB.prepare('DELETE FROM xmas_people WHERE id = ?').bind(id),
  ]);
  return gone.meta.changes ? done() : notFound('No such person');
}

// ---------------------------------------------------------------- gifts

/** POST /api/christmas/gifts ({ id, person, title, status, event?, image? }): image only for Undo */
async function addGift(req: Request, env: Env): Promise<Response> {
  const b = await readJson<Partial<Gift>>(req);
  const g = giftFields(b);
  if (!g || !isId(b?.person)) return bad('Expected { id, person, title, status }');
  const person = b.person;
  if (!(await env.DB.prepare('SELECT 1 FROM xmas_people WHERE id = ?').bind(person).first()))
    return notFound('No such person');
  const image = await keptImage(env, g.id, g.image);
  return insert(() => insertGift(env, person, g, image, now()).run());
}

/** PATCH /api/christmas/gifts/:id ({ title?, status?, event?, person? }): event null clears it */
async function editGift(req: Request, env: Env, id: string): Promise<Response> {
  const b = await readJson<{ title?: unknown; status?: unknown; event?: unknown; person?: unknown }>(req);
  if (
    !b ||
    (b.title !== undefined && !goodName(b.title, MAX_TITLE)) ||
    (b.status !== undefined && !STATUSES.has(b.status as GiftStatus)) ||
    (b.event !== undefined && b.event !== null && !isId(b.event)) ||
    (b.person !== undefined && !isId(b.person))
  )
    return bad('Expected { title?, status?, event?, person? }');
  const found = await update(env, 'xmas_gifts', id, {
    title: typeof b.title === 'string' ? b.title.trim() : undefined,
    status: b.status as string | undefined,
    event_id: b.event as string | null | undefined,
    person_id: b.person as string | undefined,
  });
  return found ? done() : notFound('No such gift');
}

/** DELETE /api/christmas/gifts/:id (its picture stays in R2, for Undo) */
async function deleteGift(env: Env, id: string): Promise<Response> {
  const { meta } = await env.DB.prepare('DELETE FROM xmas_gifts WHERE id = ?').bind(id).run();
  return meta.changes ? done() : notFound('No such gift');
}

// ---------------------------------------------------------------- gift pictures, as recipe pictures
// (worker/kitchen.ts): the app resizes them first, and a new picture gets a new version, so its address
// changes and nothing shows a cached old one.

const IMAGE_VER = /^[0-9a-f]{12}$/;
const MAX_IMAGE = 2 * 1024 * 1024;
const IMAGE_TYPES = new Set(['image/jpeg', 'image/webp', 'image/png']);
const imageKey = (id: string, ver: string) => `gifts/${id}/${ver}`;

/** PUT /api/christmas/gifts/:id/image (the image itself as the body) */
async function setGiftImage(req: Request, env: Env, id: string): Promise<Response> {
  const type = (req.headers.get('Content-Type') ?? '').split(';')[0].trim();
  if (!IMAGE_TYPES.has(type)) return bad('Images must be JPEG, WebP or PNG');
  if (Number(req.headers.get('Content-Length')) > MAX_IMAGE) return bad('Image too large', 413);
  const old = await env.DB.prepare('SELECT image FROM xmas_gifts WHERE id = ?').bind(id).first<string>('image');
  if (old === null) return notFound('No such gift');
  const body = await req.arrayBuffer();
  if (!body.byteLength) return bad('Expected an image');
  if (body.byteLength > MAX_IMAGE) return bad('Image too large', 413);
  const image = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  await env.PHOTOS.put(imageKey(id, image), body, { httpMetadata: { contentType: type } });
  await env.DB.prepare('UPDATE xmas_gifts SET image = ? WHERE id = ?').bind(image, id).run();
  if (old) await env.PHOTOS.delete(imageKey(id, old));
  return json<RecipeImage>({ image });
}

/** DELETE /api/christmas/gifts/:id/image */
async function clearGiftImage(env: Env, id: string): Promise<Response> {
  const old = await env.DB.prepare('SELECT image FROM xmas_gifts WHERE id = ?').bind(id).first<string>('image');
  if (old === null) return notFound('No such gift');
  if (old) {
    await env.DB.prepare("UPDATE xmas_gifts SET image = '' WHERE id = ?").bind(id).run();
    await env.PHOTOS.delete(imageKey(id, old));
  }
  return done();
}

// ---------------------------------------------------------------- order

/**
 * PUT /api/christmas/events|groups|people|gifts/order ({ ids }): the new order of all the events or
 * groups, of the people in one family group, or of one person's gifts for one event. Only their order
 * among themselves matters (the page shows them apart from the rest), so they take positions 0, 1, 2…
 */
async function orderXmas(
  req: Request,
  env: Env,
  table: 'xmas_events' | 'xmas_groups' | 'xmas_people' | 'xmas_gifts',
): Promise<Response> {
  const ids = await readIds(req, MAX_GIFTS);
  if (!ids) return bad('Expected { ids: [...] }');
  await reorder(env, table, ids);
  return done();
}

// ---------------------------------------------------------------- routes

/** /api/christmas… and gift pictures (/media/gifts/…) */
export async function christmasRoute(req: Request, env: Env, path: string, m: string): Promise<Response | null> {
  if (path === '/api/christmas' && m === 'GET') return getChristmas(env);
  for (const kind of ['events', 'groups'] as const) {
    if (path === `/api/christmas/${kind}` && m === 'POST') return addNamed(req, env, kind);
    if (path === `/api/christmas/${kind}/order` && m === 'PUT') return orderXmas(req, env, NAMED[kind]);
    const [id] = pathParts(path, `/api/christmas/${kind}/*`, isId) ?? [];
    if (id && m === 'PATCH') return renameNamed(req, env, kind, id);
    if (id && m === 'DELETE') return deleteNamed(env, kind, id);
  }
  if (path === '/api/christmas/people' && m === 'POST') return addPerson(req, env);
  if (path === '/api/christmas/people/order' && m === 'PUT') return orderXmas(req, env, 'xmas_people');
  if (path === '/api/christmas/gifts/order' && m === 'PUT') return orderXmas(req, env, 'xmas_gifts');
  const [person] = pathParts(path, '/api/christmas/people/*', isId) ?? [];
  if (person && m === 'PATCH') return editPerson(req, env, person);
  if (person && m === 'DELETE') return deletePerson(env, person);
  if (path === '/api/christmas/gifts' && m === 'POST') return addGift(req, env);
  const [gift] = pathParts(path, '/api/christmas/gifts/*', isId) ?? [];
  if (gift && m === 'PATCH') return editGift(req, env, gift);
  if (gift && m === 'DELETE') return deleteGift(env, gift);
  const [pictured] = pathParts(path, '/api/christmas/gifts/*/image', isId) ?? [];
  if (pictured && m === 'PUT') return setGiftImage(req, env, pictured);
  if (pictured && m === 'DELETE') return clearGiftImage(env, pictured);
  const [shown, ver] = pathParts(path, '/media/gifts/*/*', (p, i) => (i ? IMAGE_VER.test(p) : ID.test(p))) ?? [];
  if (ver && (m === 'GET' || m === 'HEAD')) return serveImmutable(req, env, imageKey(shown, ver));
  return null;
}
