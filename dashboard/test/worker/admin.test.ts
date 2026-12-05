import { env } from 'cloudflare:test';
import { expect, test } from 'vitest';
import type { AdminInfo, Person } from '../../src/data/types';
import { client, PIN, signIn } from './helpers';

async function unlock(api: ReturnType<typeof client>): Promise<AdminInfo> {
  const response = await api('POST', '/api/admin/unlock', { pin: PIN });
  expect(response.status).toBe(200);
  return response.json();
}

test('requires the PIN and expires Admin independently of device access', async () => {
  expect((await client('')('GET', '/api/admin')).status).toBe(401);
  const api = client(await signIn());
  expect((await api('GET', '/api/admin')).status).toBe(423);
  expect((await api('PUT', '/api/admin/profiles/john', { name: 'Jack' })).status).toBe(423);
  expect((await api('POST', '/api/admin/unlock', { pin: '000000' })).status).toBe(403);

  const info = await unlock(api);
  expect(info.unlockedForMs).toBeGreaterThan(0);
  const device = info.devices.find((d) => d.current)!;
  expect(device).toEqual({
    id: expect.any(String),
    name: 'Test phone',
    current: true,
    createdAt: expect.any(String),
    lastSeen: expect.any(String),
  });
  expect((await api('POST', '/api/admin/lock')).status).toBe(204);
  expect((await api('GET', '/api/admin')).status).toBe(423);
  await unlock(api);
  await env.DB.prepare('UPDATE devices SET admin_until = 1 WHERE id = ?').bind(device.id).run();
  expect((await api('GET', '/api/admin')).status).toBe(423);
  expect((await api('GET', '/api/family')).status).toBe(200);
});

test('forgetting a device revokes its data access and removes reminders', async () => {
  const admin = client(await signIn());
  const phone = client(await signIn());
  const forgotten = (await unlock(phone)).devices.find((d) => d.current)!;
  // Warm the static-asset session cache before the other device forgets this one.
  await phone('GET', '/assets/dashboard.js');
  const token = 'fixture-forgotten-device-'.repeat(5);
  expect((await phone('PUT', '/api/push', { kind: 'app', token, person: 'john', tz: 'America/Chicago' })).status).toBe(
    200,
  );
  expect((await admin('DELETE', `/api/admin/devices/${forgotten.id}`)).status).toBe(423);
  const list = await unlock(admin);
  expect(list.devices).toContainEqual({ ...forgotten, current: false });
  expect((await admin('DELETE', `/api/admin/devices/${forgotten.id}`)).status).toBe(204);
  expect((await phone('GET', '/api/family')).status).toBe(401);
  expect((await phone('GET', '/api/admin')).status).toBe(401);
  expect(
    await env.DB.prepare('SELECT endpoint FROM push_subs WHERE device_id = ?').bind(forgotten.id).first(),
  ).toBeNull();

  const self = list.devices.find((d) => d.current)!;
  // A due cookie renewal must not override the expiration set by sign-out.
  await env.DB.prepare('UPDATE devices SET last_seen = ? WHERE id = ?').bind('2020-01-01T00:00:00Z', self.id).run();
  const signout = await admin('DELETE', `/api/admin/devices/${self.id}`);
  expect(signout.status).toBe(204);
  expect(signout.headers.getSetCookie()).toEqual([expect.stringContaining('hq_device=; Path=/; Max-Age=0')]);
  expect((await admin('GET', '/api/family')).status).toBe(401);
});

test('profile edits keep the existing ID and update the family and widget', async () => {
  const admin = client(await signIn());
  const viewer = client(await signIn());
  await unlock(admin);
  const body = { name: ' Jack ', tone: 4, tasks: true, calendar: false };
  expect((await admin('PUT', '/api/admin/profiles/missing', body)).status).toBe(404);
  expect((await admin('PUT', '/api/admin/profiles/john', { ...body, tone: 99 })).status).toBe(400);
  expect((await admin('PUT', '/api/admin/profiles/john', body)).status).toBe(200);
  const people: Person[] = await (await viewer('GET', '/api/family')).json();
  expect(people[0]).toEqual({ id: 'john', name: 'Jack', tone: 4, calendar: false, calendarName: 'John' });
  expect(people[1]).toMatchObject({ id: 'mary', name: 'Mary' });
  const widget = await viewer('GET', '/api/widget/tasks?person=john');
  expect(await widget.json()).toMatchObject({ person: { id: 'john', name: 'Jack', tone: 4 } });
});

test('Admin and the frame PIN pad share a persistent per-device retry limit', async () => {
  const api = client(await signIn());
  for (let attempt = 0; attempt < 5; attempt++) {
    expect((await api('POST', '/api/pin', { pin: '000000' })).status).toBe(403);
  }
  expect((await api('POST', '/api/admin/unlock', { pin: PIN })).status).toBe(429);
  expect((await api('GET', '/api/admin')).status).toBe(423);
  await unlock(client(await signIn()));
});
