import type { AdminInfo, ProfileSettings } from '../src/data/types';
import { checkPin, forgetDevice, signOut, type Device } from './auth';
import { configuredFamily, family } from './home';
import { bad, done, json, notFound, pathParts, readJson } from './http';
import { UUID } from './validate';

const ADMIN_MS = 10 * 60 * 1000;

export async function adminRoute(req: Request, env: Env, path: string, device: Device): Promise<Response> {
  const method = req.method;
  const unlocking = path === '/api/admin/unlock' && method === 'POST';
  if (unlocking) {
    const result = await checkPin(req, env, device, ADMIN_MS);
    if (!result.ok) return result;
  }
  if (path === '/api/admin/lock' && method === 'POST') {
    await env.DB.prepare('UPDATE devices SET admin_until = 0 WHERE id = ?').bind(device.id).run();
    return done();
  }

  const until = await env.DB.prepare('SELECT admin_until FROM devices WHERE id = ?')
    .bind(device.id)
    .first<number>('admin_until');
  const remaining = (until ?? 0) - Date.now();
  if (remaining <= 0) return bad('Enter the dashboard PIN to unlock Admin.', 423);

  if (unlocking || (path === '/api/admin' && method === 'GET')) {
    const [people, devices] = await Promise.all([
      family(env),
      env.DB.prepare(
        'SELECT id, name, created_at AS createdAt, last_seen AS lastSeen FROM devices ORDER BY last_seen DESC, name, id',
      ).all<Omit<AdminInfo['devices'][number], 'current'>>(),
    ]);
    return json<AdminInfo>({
      people,
      devices: devices.results.map((row) => ({ ...row, current: row.id === device.id })),
      unlockedForMs: Math.max(0, (until ?? 0) - Date.now()),
    });
  }

  const [target] = pathParts(path, '/api/admin/devices/*', (id) => UUID.test(id)) ?? [];
  if (target && method === 'DELETE') {
    if (target === device.id) return signOut(req, env, device);
    await forgetDevice(env, target);
    return done();
  }

  const [profile] = pathParts(path, '/api/admin/profiles/*', () => true) ?? [];
  if (profile && method === 'PUT') return saveProfile(req, env, profile);
  return notFound('Not found');
}

async function saveProfile(req: Request, env: Env, key: string): Promise<Response> {
  const profile = configuredFamily(env).find((person) => encodeURIComponent(person.id) === key);
  if (!profile) return notFound('No such profile.');
  const settings = await readJson<Partial<ProfileSettings>>(req);
  const name = typeof settings?.name === 'string' ? settings.name.trim() : '';
  if (!name || name.length > 40) return bad('Enter a name of 1–40 characters.');
  if (typeof settings?.tone !== 'number' || ![0, 1, 2, 3, 4].includes(settings.tone))
    return bad('Choose a profile colour.');
  if (typeof settings.tasks !== 'boolean' || typeof settings.calendar !== 'boolean')
    return bad('Choose where the profile appears.');

  await env.DB.prepare(
    `INSERT INTO profile_settings (id, name, tone, tasks, calendar) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET name = excluded.name, tone = excluded.tone,
       tasks = excluded.tasks, calendar = excluded.calendar`,
  )
    .bind(profile.id, name, settings.tone, Number(settings.tasks), Number(settings.calendar))
    .run();
  return json(await family(env));
}
