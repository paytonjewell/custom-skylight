// Round trips through the API against a real local D1: what the app saves is what it loads back
import { env, SELF } from 'cloudflare:test';
import { beforeAll, describe, expect, test } from 'vitest';
import { AISLES, STORES } from '../../src/data/grocery';
import { shiftDay } from '../../src/lib/repeat';
import { clearPurchased } from '../../worker/groceries';
import { client, ORIGIN, signIn } from './helpers';

let api: ReturnType<typeof client>;
let cookie: string;
beforeAll(async () => {
  cookie = await signIn();
  api = client(cookie);
});
const get = async <T>(path: string) => {
  const res = await api('GET', path);
  expect(res.status).toBe(200);
  return (await res.json()) as T;
};

describe('tasks', () => {
  const task = {
    id: 'task0001',
    title: '  Take out recycling ',
    emoji: '♻️',
    who: 'john',
    repeat: { kind: 'daily', start: '2026-11-01' },
    due: null,
    slot: 'evening',
    time: '19:00',
    habit: false,
    onCalendar: true,
    remind: '18:30',
    notify: ['john', 'john', 'mary'],
    listId: null,
    listItemId: null,
    created: '2026-11-01T12:00:00.000Z',
  };
  type Tasks = { tasks: Record<string, unknown>[]; done: Record<string, unknown>[] };

  test('add, load, change, check off and delete', async () => {
    expect((await api('POST', '/api/tasks', task)).status).toBe(201);
    expect((await api('POST', '/api/tasks', task)).status).toBe(409);
    let got = await get<Tasks>('/api/tasks');
    expect(got.tasks).toEqual([
      { ...task, title: 'Take out recycling', notify: ['john', 'mary'], created: '2026-11-01T12:00:00.000Z' },
    ]);

    expect(
      (await api('PATCH', '/api/tasks/task0001', { title: 'Recycling', position: 2, notes: ' Blue bin ' })).status,
    ).toBe(204);
    expect((await api('PATCH', '/api/tasks/task0001', { slot: 'teatime' })).status).toBe(400);
    expect((await api('PATCH', '/api/tasks/task0001', { notes: 'x'.repeat(2001) })).status).toBe(400);
    expect(
      (await api('PUT', '/api/tasks/task0001/done/2026-11-16', { at: '2026-11-16T20:00:00Z', by: 'john' })).status,
    ).toBe(204);
    got = await get<Tasks>('/api/tasks');
    expect(got.tasks[0]).toMatchObject({ title: 'Recycling', position: 2, notes: 'Blue bin' });
    expect(got.done).toEqual([{ task: 'task0001', day: '2026-11-16', at: '2026-11-16T20:00:00.000Z', by: 'john' }]);

    expect((await api('DELETE', '/api/tasks/task0001/done/2026-11-16')).status).toBe(204);
    expect((await get<Tasks>('/api/tasks')).done).toEqual([]);
    expect((await api('DELETE', '/api/tasks/task0001')).status).toBe(204);
    expect((await get<Tasks>('/api/tasks')).tasks).toEqual([]);
  });

  test('changes to a task that isn’t there are 404', async () => {
    expect((await api('PATCH', '/api/tasks/missing01', { title: 'x' })).status).toBe(404);
    expect((await api('DELETE', '/api/tasks/missing01')).status).toBe(404);
    expect((await api('PUT', '/api/tasks/missing01/done/2026-11-16', { at: '2026-11-16T20:00:00Z' })).status).toBe(404);
    // Not an id or not a day: no such route
    expect((await api('PATCH', '/api/tasks/NOT-AN-ID', { title: 'x' })).status).toBe(404);
    expect((await api('PUT', '/api/tasks/task0001/done/yesterday', {})).status).toBe(404);
  });
});

describe('rooms', () => {
  type Info = { tasks: { id: string; room?: string }[]; rooms: { id: string; name: string; emoji: string }[] };
  test('add, rename, reorder, and delete (its chores stay, as plain tasks)', async () => {
    expect((await api('POST', '/api/rooms', { id: 'room0001', name: ' Kitchen ', emoji: '🍳' })).status).toBe(201);
    expect((await api('POST', '/api/rooms', { id: 'room0002', name: 'Living room', emoji: '🛋️' })).status).toBe(201);
    expect((await api('POST', '/api/rooms', { id: 'room0003', name: '  ', emoji: '' })).status).toBe(400);
    expect(
      (
        await api('POST', '/api/tasks', {
          id: 'chore001',
          title: 'Vacuum',
          emoji: '',
          who: 'any',
          repeat: { kind: 'afterDone', every: 1, unit: 'day', start: '2026-12-01' },
          due: null,
          slot: 'anytime',
          room: 'room0002',
        })
      ).status,
    ).toBe(201);
    expect((await api('PATCH', '/api/rooms/room0001', { name: 'Kitchen & dining' })).status).toBe(204);
    expect((await api('PUT', '/api/rooms/order', { ids: ['room0002', 'room0001'] })).status).toBe(204);
    let got = await get<Info>('/api/tasks');
    expect(got.rooms).toEqual([
      { id: 'room0002', name: 'Living room', emoji: '🛋️' },
      { id: 'room0001', name: 'Kitchen & dining', emoji: '🍳' },
    ]);
    expect(got.tasks.find((t) => t.id === 'chore001')?.room).toBe('room0002');

    expect((await api('DELETE', '/api/rooms/room0002')).status).toBe(204);
    got = await get<Info>('/api/tasks');
    expect(got.rooms.map((r) => r.id)).toEqual(['room0001']);
    expect(got.tasks.find((t) => t.id === 'chore001')?.room).toBeUndefined();
    expect((await api('DELETE', '/api/rooms/room0002')).status).toBe(404);
    await api('DELETE', '/api/tasks/chore001');
    await api('DELETE', '/api/rooms/room0001');
  });
});

describe('steps', () => {
  type Info = { tasks: { id: string; steps?: unknown }[]; done: { task: string }[]; stepDone: unknown[] };
  test('saved with the task, checked off per day, and cleared when the task comes undone', async () => {
    const steps = [
      { id: 'step0001', title: ' Bath ' },
      { id: 'step0002', title: 'Teeth' },
    ];
    const res = await api('POST', '/api/tasks', {
      id: 'steptask',
      title: 'Bedtime',
      emoji: '🌙',
      who: 'any',
      repeat: null,
      due: null,
      slot: 'evening',
      steps,
    });
    expect(res.status).toBe(201);
    // Bad steps: a blank title, the same id twice
    expect((await api('PATCH', '/api/tasks/steptask', { steps: [{ id: 'step0003', title: ' ' }] })).status).toBe(400);
    expect((await api('PATCH', '/api/tasks/steptask', { steps: [steps[0], steps[0]] })).status).toBe(400);

    expect((await api('PUT', '/api/tasks/steptask/steps/step0001/done/2026-12-09')).status).toBe(204);
    expect((await api('PUT', '/api/tasks/nosuchtask/steps/step0001/done/2026-12-09')).status).toBe(404);
    let got = await get<Info>('/api/tasks');
    expect(got.tasks.find((t) => t.id === 'steptask')?.steps).toEqual([
      { id: 'step0001', title: 'Bath' },
      { id: 'step0002', title: 'Teeth' },
    ]);
    expect(got.stepDone).toContainEqual({ task: 'steptask', step: 'step0001', day: '2026-12-09' });

    // Done, then not: its steps for the day go too
    await api('PUT', '/api/tasks/steptask/done/2026-12-09', { at: '2026-12-09T20:00:00Z' });
    expect((await api('DELETE', '/api/tasks/steptask/done/2026-12-09')).status).toBe(204);
    got = await get<Info>('/api/tasks');
    expect(got.stepDone).not.toContainEqual(expect.objectContaining({ task: 'steptask' }));

    await api('PUT', '/api/tasks/steptask/steps/step0002/done/2026-12-09');
    expect((await api('DELETE', '/api/tasks/steptask')).status).toBe(204);
    expect((await get<Info>('/api/tasks')).stepDone).not.toContainEqual(expect.objectContaining({ task: 'steptask' }));
  });
});

describe('lists', () => {
  type Lists = { id: string; title: string; emoji: string; items: { id: string; text: string; done: boolean }[] }[];

  test('a list and its items, in order', async () => {
    expect(
      (
        await api('POST', '/api/lists', {
          id: 'list0001',
          title: 'Packing',
          emoji: '🧳',
          items: [{ id: 'item0001', text: 'Socks', done: false }],
        })
      ).status,
    ).toBe(201);
    expect((await api('POST', '/api/lists/list0001/items', { id: 'item0002', text: ' Toothbrush ' })).status).toBe(201);
    expect((await api('POST', '/api/lists/nolist01/items', { id: 'item0003', text: 'x' })).status).toBe(404);
    expect((await api('PATCH', '/api/lists/list0001/items/item0001', { done: true })).status).toBe(204);
    expect((await api('PUT', '/api/lists/list0001/items/order', { ids: ['item0002', 'item0001'] })).status).toBe(204);
    expect((await api('PATCH', '/api/lists/list0001', { title: 'Trip' })).status).toBe(204);

    const lists = await get<Lists>('/api/lists');
    const mine = lists.find((l) => l.id === 'list0001')!;
    expect(mine).toEqual({
      id: 'list0001',
      title: 'Trip',
      emoji: '🧳',
      items: [
        { id: 'item0002', text: 'Toothbrush', done: false },
        { id: 'item0001', text: 'Socks', done: true },
      ],
    });

    expect((await api('DELETE', '/api/lists/list0001/items/item0002')).status).toBe(204);
    expect((await api('DELETE', '/api/lists/list0001/items/item0002')).status).toBe(404);
    expect((await api('DELETE', '/api/lists/list0001')).status).toBe(204);
    expect((await api('PATCH', '/api/lists/list0001', { title: 'x' })).status).toBe(404);
    expect((await get<Lists>('/api/lists')).some((l) => l.id === 'list0001')).toBe(false);
  });

  test('lists reorder', async () => {
    for (const id of ['lista001', 'listb001'])
      expect((await api('POST', '/api/lists', { id, title: id, emoji: '' })).status).toBe(201);
    expect((await api('PUT', '/api/lists/order', { ids: ['listb001', 'lista001'] })).status).toBe(204);
    const ids = (await get<Lists>('/api/lists')).map((l) => l.id).filter((id) => id.endsWith('001'));
    expect(ids.indexOf('listb001')).toBeLessThan(ids.indexOf('lista001'));
    expect((await api('PUT', '/api/lists/order', { ids: ['BAD'] })).status).toBe(400);
  });
});

describe('groceries', () => {
  type Groceries = { items: { id: string; name: string; qty: number; done: boolean }[]; known: [string, string][] };
  const milk = { id: 'groc0001', name: 'Milk', cat: AISLES[0], qty: 1, store: STORES[0].id };

  test('add, change, reorder, clear and delete', async () => {
    expect((await api('POST', '/api/groceries', milk)).status).toBe(201);
    expect((await api('POST', '/api/groceries', { ...milk, id: 'groc0002', name: 'Eggs' })).status).toBe(201);
    expect((await api('PATCH', '/api/groceries/groc0001', { qty: 2 })).status).toBe(204);
    expect((await api('PATCH', '/api/groceries/missing1', { qty: 2 })).status).toBe(404);
    expect((await api('PUT', '/api/groceries/order', { ids: ['groc0002', 'groc0001'] })).status).toBe(204);
    let got = await get<Groceries>('/api/groceries');
    expect(got.items.map((i) => [i.id, i.qty])).toEqual([
      ['groc0002', 1],
      ['groc0001', 2],
    ]);
    expect(got.known.map(([name]) => name).sort()).toEqual(['Eggs', 'Milk']);

    expect((await api('POST', '/api/groceries/clear', { ids: ['groc0002'] })).status).toBe(204);
    expect((await api('DELETE', '/api/groceries/groc0001')).status).toBe(204);
    expect((await api('DELETE', '/api/groceries/groc0001')).status).toBe(404);
    got = await get<Groceries>('/api/groceries');
    expect(got.items).toEqual([]);
  });

  test('purchased items are hidden after a few days, and deleted by the daily cron', async () => {
    await api('POST', '/api/groceries', { ...milk, id: 'groc0010', done: true });
    await api('POST', '/api/groceries', { ...milk, id: 'groc0011', done: true });
    const old = new Date(Date.now() - 5 * 864e5).toISOString();
    await env.DB.prepare("UPDATE groceries SET done_at = ? WHERE id = 'groc0010'").bind(old).run();
    expect((await get<Groceries>('/api/groceries')).items.map((i) => i.id)).toEqual(['groc0011']);
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM groceries').first('n')).toBe(2);
    await clearPurchased(env);
    expect(await env.DB.prepare('SELECT COUNT(*) AS n FROM groceries').first('n')).toBe(1);
  });
});

describe('kitchen', () => {
  // The API drops plan days older than two weeks.
  const today = new Date().toISOString().slice(0, 10);
  const tomorrow = shiftDay(today, 1);

  test('changes to a recipe, plan or item that isn’t there are 404', async () => {
    expect((await api('PATCH', '/api/recipes/no-such-recipe', { favorite: true })).status).toBe(404);
    expect((await api('DELETE', `/api/plan/${today}`)).status).toBe(404);
    expect((await api('DELETE', '/api/inventory/missing1')).status).toBe(404);
    expect((await api('PATCH', '/api/inventory/missing1', { qty: 2 })).status).toBe(404);
  });

  test('a recipe, planned and unplanned', async () => {
    const recipe = {
      id: 'pancakes',
      title: 'Pancakes',
      emoji: '🥞',
      tone: 2,
      tags: ['Breakfast'],
      minutes: 20,
      servings: 4,
      ingredients: [{ qty: 2, unit: 'cups', name: 'flour' }],
      steps: ['Mix', 'Cook'],
    };
    expect((await api('POST', '/api/recipes', recipe)).status).toBe(201);
    expect((await api('PATCH', '/api/recipes/pancakes', { favorite: true })).status).toBe(204);
    expect((await api('PUT', `/api/plan/${today}`, { recipe: 'pancakes' })).status).toBe(204);
    const k = await get<{ recipes: { id: string; favorite: boolean }[]; plan: Record<string, string> }>('/api/kitchen');
    expect(k.recipes).toEqual([{ ...recipe, favorite: true }]);
    expect(k.plan).toEqual({ [today]: 'pancakes' });
    expect((await api('DELETE', `/api/plan/${today}`)).status).toBe(204);
  });

  test('a deleted recipe leaves the plan, and Undo puts it back where it was', async () => {
    const recipe = (id: string) => ({
      id,
      title: id,
      emoji: '🍲',
      tone: 1,
      tags: [],
      minutes: 30,
      servings: 2,
      ingredients: [{ qty: 1, unit: '', name: 'onion' }],
      steps: ['Cook'],
    });
    // The tests in this file share a database: start from no recipes
    await env.DB.batch([env.DB.prepare('DELETE FROM meal_plan'), env.DB.prepare('DELETE FROM recipes')]);
    for (const id of ['soup', 'stew', 'chili'])
      expect((await api('POST', '/api/recipes', recipe(id))).status).toBe(201);
    await api('PATCH', '/api/recipes/stew', { favorite: true, made: '2026-11-01' });
    await api('PUT', `/api/plan/${today}`, { recipe: 'stew' });
    await api('PUT', `/api/plan/${tomorrow}`, { recipe: 'stew' });
    type K = { recipes: { id: string; favorite: boolean; made?: string }[]; plan: Record<string, string> };

    expect((await api('DELETE', '/api/recipes/stew')).status).toBe(204);
    expect((await api('DELETE', '/api/recipes/stew')).status).toBe(404);
    let k = await get<K>('/api/kitchen');
    expect(k.recipes.map((r) => r.id)).toEqual(['soup', 'chili']);
    expect(k.plan).toEqual({});

    // Meanwhile something else was planned for tomorrow: that stays
    await api('PUT', `/api/plan/${tomorrow}`, { recipe: 'chili' });
    const body = {
      recipe: { ...recipe('stew'), favorite: true, made: '2026-11-01' },
      at: 1,
      plan: [today, tomorrow],
    };
    expect((await api('POST', '/api/recipes/stew/restore', body)).status).toBe(204);
    // A retried save changes nothing
    expect((await api('POST', '/api/recipes/stew/restore', body)).status).toBe(204);
    k = await get<K>('/api/kitchen');
    expect(k.recipes.map((r) => r.id)).toEqual(['soup', 'stew', 'chili']);
    expect(k.recipes[1]).toMatchObject({ favorite: true, made: '2026-11-01' });
    expect(k.plan).toEqual({ [today]: 'stew', [tomorrow]: 'chili' });

    expect((await api('POST', '/api/recipes/soup/restore', { ...body, at: -1 })).status).toBe(400);
  });

  test('an edit changes the recipe, and keeps its favorite, "made", place and picture', async () => {
    await env.DB.batch([env.DB.prepare('DELETE FROM meal_plan'), env.DB.prepare('DELETE FROM recipes')]);
    const base = {
      id: 'tacos',
      title: 'Tacos',
      emoji: '🌮',
      tone: 3,
      tags: ['Dinner'],
      minutes: 30,
      servings: 4,
      ingredients: [{ qty: 1, unit: 'lb', name: 'ground beef' }],
      steps: ['Brown the beef'],
    };
    await api('POST', '/api/recipes', { ...base, id: 'first' });
    await api('POST', '/api/recipes', base);
    await api('PATCH', '/api/recipes/tacos', { favorite: true, made: '2026-11-10' });
    const edited = {
      ...base,
      title: 'Fish tacos',
      tags: ['Dinner', 'Taco Tuesday'],
      ingredients: [
        { qty: 1, unit: 'lb', name: 'cod', note: 'cut in strips' },
        { qty: 8, unit: '', name: 'tortillas' },
      ],
      steps: ['Fry the fish', 'Fill the tortillas'],
      notes: 'Lime on the side',
      favorite: false,
    };
    expect((await api('PUT', '/api/recipes/tacos', edited)).status).toBe(204);
    expect((await api('PUT', '/api/recipes/nope-nope', { ...edited, id: 'nope-nope' })).status).toBe(404);
    expect((await api('PUT', '/api/recipes/tacos', { ...edited, id: 'other' })).status).toBe(400);
    const k = await get<{ recipes: Record<string, unknown>[] }>('/api/kitchen');
    expect(k.recipes.map((r) => r.id)).toEqual(['first', 'tacos']);
    expect(k.recipes[1]).toEqual({ ...edited, favorite: true, made: '2026-11-10' });
  });

  test('a recipe picture: added, served, replaced, removed, and kept through Undo', async () => {
    const put = (id: string, body: BodyInit, type = 'image/jpeg') =>
      SELF.fetch(`${ORIGIN}/api/recipes/${id}/image`, {
        method: 'PUT',
        headers: { Cookie: cookie, Origin: ORIGIN, 'Content-Type': type },
        body,
      });
    const media = (url: string) => SELF.fetch(ORIGIN + url, { headers: { Cookie: cookie } });
    const image = async () =>
      (await get<{ recipes: { id: string; image?: string }[] }>('/api/kitchen')).recipes.find((r) => r.id === 'tacos')
        ?.image;

    expect((await put('tacos', 'not a picture', 'text/plain')).status).toBe(400);
    expect((await put('no-such-recipe', new Uint8Array([1]))).status).toBe(404);
    const first = await put('tacos', new Uint8Array([0xff, 0xd8, 1, 2, 3]));
    expect(first.status).toBe(200);
    const v1 = ((await first.json()) as { image: string }).image;
    expect(await image()).toBe(v1);
    const served = await media(`/media/recipes/tacos/${v1}`);
    expect(served.status).toBe(200);
    expect(served.headers.get('Content-Type')).toBe('image/jpeg');
    expect(served.headers.get('Cache-Control')).toContain('immutable');
    expect([...new Uint8Array(await served.arrayBuffer())]).toEqual([0xff, 0xd8, 1, 2, 3]);
    // Pictures are private, like photos
    expect((await SELF.fetch(`${ORIGIN}/media/recipes/tacos/${v1}`)).status).toBe(401);

    // A new picture replaces the old, which is deleted
    const v2 = ((await (await put('tacos', new Uint8Array([0xff, 0xd8, 9]))).json()) as { image: string }).image;
    expect(v2).not.toBe(v1);
    expect((await media(`/media/recipes/tacos/${v1}`)).status).toBe(404);

    // Deleted and brought back: the picture comes back with it
    const recipe = (await get<{ recipes: { id: string }[] }>('/api/kitchen')).recipes.find((r) => r.id === 'tacos');
    expect((await api('DELETE', '/api/recipes/tacos')).status).toBe(204);
    expect((await api('POST', '/api/recipes/tacos/restore', { recipe, at: 1, plan: [] })).status).toBe(204);
    expect(await image()).toBe(v2);

    // Back to the emoji
    expect((await api('DELETE', '/api/recipes/tacos/image')).status).toBe(204);
    expect(await image()).toBeUndefined();
    expect((await media(`/media/recipes/tacos/${v2}`)).status).toBe(404);
  });
});

describe('photos', () => {
  const hash = (n: number) => n.toString(16).padStart(64, '0');

  test('which photos are already added, for more than 100 at once (D1’s parameter limit)', async () => {
    for (const n of [3, 150, 499])
      await env.DB.prepare(
        "INSERT INTO photos (id, width, height, added_at, position, source_hash) VALUES (?, 1, 1, '2026-01-01', 0, ?)",
      )
        .bind(crypto.randomUUID(), hash(n))
        .run();
    const hashes = Array.from({ length: 500 }, (_, n) => hash(n));
    const res = await api('POST', '/api/photos/known', { hashes });
    expect(res.status).toBe(200);
    expect(((await res.json()) as { known: string[] }).known.sort()).toEqual([hash(150), hash(3), hash(499)].sort());
    expect((await api('POST', '/api/photos/known', { hashes: [...hashes, hash(500)] })).status).toBe(400);
  });
});

describe('one occurrence of a repeating task, changed on its own', () => {
  const day = new Date(Date.now() + 2 * 864e5).toISOString().slice(0, 10);
  test('set, loaded with the tasks, replaced, cleared, and gone with the task', async () => {
    const t = {
      id: 'taskchg1',
      title: 'Dishes',
      emoji: '',
      who: 'john',
      repeat: { kind: 'daily', start: '2026-11-01' },
      due: null,
      slot: 'evening',
      time: null,
      habit: false,
      onCalendar: false,
      remind: null,
      notify: [],
      listId: null,
      listItemId: null,
      created: '2026-11-01T12:00:00.000Z',
    };
    expect((await api('POST', '/api/tasks', t)).status).toBe(201);
    const path = `/api/tasks/taskchg1/changes/${day}`;
    // Only what an occurrence can have of its own: never the title or emoji
    expect((await api('PUT', path, { title: 'Nope' })).status).toBe(400);
    expect((await api('PUT', path, { who: 'not a person!' })).status).toBe(400);
    expect((await api('PUT', '/api/tasks/nosuchtask/changes/' + day, { skip: true })).status).toBe(404);

    expect((await api('PUT', path, { who: 'mary', slot: 'morning', remind: '07:30', notify: ['mary'] })).status).toBe(
      204,
    );
    const changes = async () =>
      ((await (await api('GET', '/api/tasks')).json()) as { changes: Record<string, unknown>[] }).changes.filter(
        (c) => c.task === 'taskchg1',
      );
    expect(await changes()).toEqual([
      { task: 'taskchg1', day, who: 'mary', slot: 'morning', remind: '07:30', notify: ['mary'] },
    ]);
    // Replaced as a whole
    expect((await api('PUT', path, { skip: true })).status).toBe(204);
    expect(await changes()).toEqual([{ task: 'taskchg1', day, skip: true }]);
    // Back to the usual
    expect((await api('DELETE', path)).status).toBe(204);
    expect(await changes()).toEqual([]);
    // Deleting the task takes its changes with it
    expect((await api('PUT', path, { moveTo: day })).status).toBe(204);
    expect((await api('DELETE', '/api/tasks/taskchg1')).status).toBe(204);
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM task_changes WHERE task_id = 'taskchg1'").first('n')).toBe(
      0,
    );
  });
});
