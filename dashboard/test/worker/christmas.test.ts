// Christmas planning (worker/christmas.ts): events, groups, people and their gifts, and what deleting
// each one leaves behind
import { describe, expect, test } from 'vitest';
import type { Christmas } from '../../src/data/types';
import { client, signIn } from './helpers';

const id = (n: number) => `xmas${String(n).padStart(8, '0')}`;

describe('christmas', () => {
  test('people, gifts, statuses and events', async () => {
    const api = client(await signIn('203.0.113.95'));
    const get = async () => (await (await api('GET', '/api/christmas')).json()) as Christmas;
    expect((await api('POST', '/api/christmas/events', { id: id(1), name: 'Christmas Eve' })).status).toBe(201);
    expect((await api('POST', '/api/christmas/groups', { id: id(2), name: 'Mom’s side' })).status).toBe(201);
    expect((await api('POST', '/api/christmas/people', { id: id(3), name: 'Grandma', group: id(2) })).status).toBe(201);
    const gift = { id: id(4), person: id(3), title: 'Bird feeder', status: 'idea', event: id(1) };
    expect((await api('POST', '/api/christmas/gifts', gift)).status).toBe(201);
    // A save retried after it went through
    expect((await api('POST', '/api/christmas/gifts', gift)).status).toBe(409);
    // Gifts need someone to be for, and a known status
    expect((await api('POST', '/api/christmas/gifts', { ...gift, id: id(5), person: id(99) })).status).toBe(404);
    expect((await api('POST', '/api/christmas/gifts', { ...gift, id: id(5), status: 'lost' })).status).toBe(400);

    expect((await api('PATCH', `/api/christmas/gifts/${id(4)}`, { status: 'wrapped' })).status).toBe(204);
    let c = await get();
    expect(c.events).toEqual([{ id: id(1), name: 'Christmas Eve' }]);
    expect(c.people).toEqual([{ id: id(3), name: 'Grandma', group: id(2) }]);
    expect(c.gifts).toEqual([{ ...gift, status: 'wrapped' }]);

    // Deleting an event or group leaves its gifts and people, without one
    expect((await api('DELETE', `/api/christmas/events/${id(1)}`)).status).toBe(204);
    expect((await api('DELETE', `/api/christmas/groups/${id(2)}`)).status).toBe(204);
    c = await get();
    expect(c.gifts[0].event).toBeUndefined();
    expect(c.people[0].group).toBeUndefined();

    // Deleting a person takes their gifts; Undo brings both back
    expect((await api('DELETE', `/api/christmas/people/${id(3)}`)).status).toBe(204);
    expect((await get()).gifts).toEqual([]);
    const back = { id: id(3), name: 'Grandma', gifts: [{ id: id(4), title: 'Bird feeder', status: 'wrapped' }] };
    expect((await api('POST', '/api/christmas/people', back)).status).toBe(201);
    expect((await get()).gifts).toEqual([{ id: id(4), person: id(3), title: 'Bird feeder', status: 'wrapped' }]);
  });

  test('who is at which event, and putting things in order', async () => {
    const api = client(await signIn('203.0.113.96'));
    const get = async () => (await (await api('GET', '/api/christmas')).json()) as Christmas;
    for (const n of [11, 12]) await api('POST', '/api/christmas/events', { id: id(n), name: `Event ${n}` });
    await api('POST', '/api/christmas/people', { id: id(13), name: 'Ava', events: [id(11), id(12)] });
    await api('POST', '/api/christmas/people', { id: id(14), name: 'Ben' });
    expect((await api('POST', '/api/christmas/people', { id: id(15), name: 'Cy', events: ['nope'] })).status).toBe(400);

    // Only at the first event; Ben (no list) is at all of them
    expect((await api('PATCH', `/api/christmas/people/${id(13)}`, { events: [id(11)] })).status).toBe(204);
    let c = await get();
    expect(c.people.find((p) => p.id === id(13))?.events).toEqual([id(11)]);
    expect(c.people.find((p) => p.id === id(14))?.events).toBeUndefined();

    // A deleted event comes off everyone's list
    await api('DELETE', `/api/christmas/events/${id(11)}`);
    expect((await get()).people.find((p) => p.id === id(13))?.events).toEqual([]);
    // Back to all of them
    await api('PATCH', `/api/christmas/people/${id(13)}`, { events: null });
    expect((await get()).people.find((p) => p.id === id(13))?.events).toBeUndefined();

    // New orders
    await api('POST', '/api/christmas/events', { id: id(16), name: 'Event 16' });
    expect((await api('PUT', '/api/christmas/events/order', { ids: [id(16), id(12)] })).status).toBe(204);
    expect((await api('PUT', '/api/christmas/people/order', { ids: [id(14), id(13)] })).status).toBe(204);
    c = await get();
    expect(c.events.map((e) => e.id).filter((x) => x === id(12) || x === id(16))).toEqual([id(16), id(12)]);
    expect(c.people.map((p) => p.id).filter((x) => x === id(13) || x === id(14))).toEqual([id(14), id(13)]);
  });
});
