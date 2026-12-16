// The focus lock (worker/gate.ts): locked until a person's must-do tasks for today are done
import { describe, expect, test } from 'vitest';
import type { Gate } from '../../src/data/types';
import { localNow } from '../../worker/push';
import { client, signIn } from './helpers';

const base = {
  emoji: '',
  due: null,
  time: null,
  slot: 'anytime',
  habit: false,
  onCalendar: false,
  remind: null,
  notify: [],
  listId: null,
  listItemId: null,
  repeat: { kind: 'daily', start: '2026-01-01' },
};

describe('focus lock', () => {
  test('only my own must-do tasks lock it, and ticking them off opens it', async () => {
    const api = client(await signIn('203.0.113.93'));
    const today = localNow('America/Chicago').day;
    const add = (t: Record<string, unknown>) => api('POST', '/api/tasks', { ...base, ...t });
    const gate = async () => (await api('GET', '/api/gate?person=john')).json<Gate>();

    await add({ id: 'gtask001', title: 'Optional', who: 'john' });
    await add({ id: 'gtask002', title: 'Not mine', who: 'mary', must: true });
    await add({ id: 'gtask003', title: 'Anyone’s', who: 'any', must: true });
    expect(await gate()).toMatchObject({ locked: false, remaining: [] });

    await add({ id: 'gtask004', title: 'Take meds', who: 'john', must: true });
    expect(await gate()).toMatchObject({ locked: true, remaining: ['Take meds'] });

    await api('PUT', `/api/tasks/gtask004/done/${today}`, { at: new Date().toISOString(), by: 'john' });
    expect(await gate()).toMatchObject({ locked: false, remaining: [] });
  });

  test('must do can be turned on and off', async () => {
    const api = client(await signIn('203.0.113.94'));
    await api('POST', '/api/tasks', { ...base, id: 'gtask011', title: 'Laundry', who: 'mary' });
    const remaining = async () => (await (await api('GET', '/api/gate?person=mary')).json<Gate>()).remaining;
    await api('PATCH', '/api/tasks/gtask011', { must: true });
    expect(await remaining()).toContain('Laundry');
    await api('PATCH', '/api/tasks/gtask011', { must: false });
    expect(await remaining()).not.toContain('Laundry');
  });

  test('needs a real person and a signed-in device', async () => {
    const api = client(await signIn('203.0.113.95'));
    expect((await api('GET', '/api/gate?person=any')).status).toBe(404);
    expect((await client('')('GET', '/api/gate?person=john')).status).toBe(401);
  });
});
