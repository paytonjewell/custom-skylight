// PIN sign-in. A correct PIN registers the device and gives it a long-lived cookie holding a random
// token; only the token's SHA-256 is stored (devices table). Delete a device's row to sign it out.
import { sha256, sha256Hex } from './hash';
import { bad, done, readJson } from './http';
import { signInPage } from './signin-page';

export const DEVICE_COOKIE = 'hq_device';
const MAX_AGE = 400 * 24 * 3600; // Chrome's cap on cookie lifetime; renewed while the device is in use
const RENEW_AFTER = 24 * 3600 * 1000; // refresh last_seen and the cookie at most daily
const MIN_PIN = 6;

// Wrong-PIN limits: per IP, and across everyone (so many IPs can't share the guessing).
//
// The overall limit is a deliberate trade-off. Anyone who can reach the sign-in page can spend those
// 30 tries in an hour and so stop *new* devices signing in for up to an hour, even with the right
// PIN. Devices already signed in carry on as normal (they never see the PIN page), so the frame and
// the family's phones keep working; it only delays adding a device. The alternative, per-IP limits
// alone, is easy to get round: an attacker with an IPv6 range has endless addresses, which would make
// a 6-digit PIN guessable. Locking out sign-ins for an hour is the lesser harm for a family dashboard.
const PER_IP = { max: 5, ms: 15 * 60 * 1000 };
const OVERALL = { max: 30, ms: 60 * 60 * 1000 };

export interface Device {
  id: string;
  name: string;
}

// Only bundled assets can use a cached session. The app shell, APIs and private media check D1
// so revoked devices can't make new requests for household data at another Cloudflare location.
const CACHE_MS = 60 * 1000;
const cache = new Map<string, { device: Device; lastSeen: number; until: number }>();

function readCookie(req: Request): string | null {
  const m = (req.headers.get('Cookie') ?? '').match(new RegExp(`(?:^|;\\s*)${DEVICE_COOKIE}=([A-Za-z0-9_-]{20,})`));
  return m ? m[1] : null;
}

function cookieHeader(req: Request, token: string, maxAge = MAX_AGE): string {
  // Secure only over HTTPS, so signing in also works on the dev server from another device on the LAN
  const secure = new URL(req.url).protocol === 'https:' ? '; Secure' : '';
  return `${DEVICE_COOKIE}=${token}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax${secure}`;
}

/** The signed-in device for this request, plus a refreshed cookie when it's due */
export async function authenticate(
  req: Request,
  env: Env,
  bundledAsset: boolean,
): Promise<{ device: Device; setCookie?: string } | null> {
  const token = readCookie(req);
  if (!token) return null;
  const hash = await sha256Hex(token);
  const now = Date.now();

  let hit = bundledAsset ? cache.get(hash) : undefined;
  if (!hit || hit.until < now) {
    const row = await env.DB.prepare('SELECT id, name, last_seen FROM devices WHERE token_hash = ?')
      .bind(hash)
      .first<{ id: string; name: string; last_seen: string }>();
    if (!row) {
      cache.delete(hash);
      return null;
    }
    hit = { device: { id: row.id, name: row.name }, lastSeen: Date.parse(row.last_seen), until: now + CACHE_MS };
    cache.set(hash, hit);
  }

  if (now - hit.lastSeen < RENEW_AFTER) return { device: hit.device };
  hit.lastSeen = now;
  await env.DB.prepare('UPDATE devices SET last_seen = ? WHERE id = ?')
    .bind(new Date(now).toISOString(), hit.device.id)
    .run();
  return { device: hit.device, setCookie: cookieHeader(req, token) };
}

/** POST /signin (a plain form post, so it works without the app's JS) */
export async function signIn(req: Request, env: Env): Promise<Response> {
  // Anything that isn't a form (a stray POST, a bad body) is turned away here rather than throwing
  const form = await req.formData().catch(() => null);
  if (!form) return signInPage(req, { error: 'Enter the PIN to sign in.', status: 400 });
  const pin = String(form.get('pin') ?? '');
  const name =
    String(form.get('name') ?? '')
      .trim()
      .slice(0, 40) || 'Unnamed device';
  const page = (error: string, status: number) => signInPage(req, { error, name, status });

  const secret = env.DASHBOARD_PIN ?? '';
  // Not 5xx: the kiosk app swaps a 5xx page for its offline screen, which would hide this message
  if (secret.length < MIN_PIN)
    return page(`The dashboard's PIN isn't set up yet (it needs at least ${MIN_PIN} digits).`, 200);

  const ip = req.headers.get('CF-Connecting-IP') ?? 'local';
  const now = Date.now();
  await env.DB.prepare('DELETE FROM signin_failures WHERE at < ?')
    .bind(now - OVERALL.ms)
    .run();
  const counts = await env.DB.prepare(
    'SELECT (SELECT count(*) FROM signin_failures WHERE ip = ? AND at > ?) AS ip, (SELECT count(*) FROM signin_failures WHERE at > ?) AS overall',
  )
    .bind(ip, now - PER_IP.ms, now - OVERALL.ms)
    .first<{ ip: number; overall: number }>();
  if (counts && (counts.ip >= PER_IP.max || counts.overall >= OVERALL.max)) {
    return page('Too many wrong PINs. Wait a few minutes and try again.', 429);
  }

  // Compare digests in constant time, so the response time doesn't leak how much of the PIN matched
  const ok = crypto.subtle.timingSafeEqual(await sha256(pin), await sha256(secret));
  if (!ok) {
    await env.DB.prepare('INSERT INTO signin_failures (ip, at) VALUES (?, ?)').bind(ip, now).run();
    return page('That PIN isn’t right.', 401);
  }

  const token = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  const at = new Date(now).toISOString();
  await env.DB.prepare('INSERT INTO devices (id, name, token_hash, created_at, last_seen) VALUES (?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), name, await sha256Hex(token), at, at)
    .run();
  return new Response(null, { status: 303, headers: { Location: '/', 'Set-Cookie': cookieHeader(req, token) } });
}

export async function forgetDevice(env: Env, id: string): Promise<void> {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM push_sent WHERE endpoint IN (SELECT endpoint FROM push_subs WHERE device_id = ?)').bind(
      id,
    ),
    env.DB.prepare('DELETE FROM push_subs WHERE device_id = ?').bind(id),
    env.DB.prepare('DELETE FROM devices WHERE id = ?').bind(id),
  ]);
  for (const [k, v] of cache) if (v.device.id === id) cache.delete(k);
}

/** POST /api/signout: forget this device */
export async function signOut(req: Request, env: Env, device: Device): Promise<Response> {
  await forgetDevice(env, device.id);
  return new Response(null, { status: 204, headers: { 'Set-Cookie': cookieHeader(req, '', 0) } });
}

// Frame unlock and Admin share a limit per registered device, apart from the sign-in limits.
const UNLOCK = { max: 5, ms: 60 * 1000 };

/**
 * POST /api/pin { pin }: whether this is the dashboard's PIN. 204 when it is; 403 when it isn't (not
 * 401, which would make the app reload into the sign-in page); 429 after too many wrong tries.
 */
export async function checkPin(req: Request, env: Env, device: Device, adminForMs = 0): Promise<Response> {
  const now = Date.now();
  const since = now - UNLOCK.ms;
  const attempt = await env.DB.prepare(
    `UPDATE devices
     SET pin_attempts = CASE WHEN pin_window <= ?1 THEN 1 ELSE pin_attempts + 1 END,
         pin_window = CASE WHEN pin_window <= ?1 THEN ?2 ELSE pin_window END
     WHERE id = ?3 AND (pin_window <= ?1 OR pin_attempts < ?4)`,
  )
    .bind(since, now, device.id, UNLOCK.max)
    .run();
  if (!attempt.meta.changes) return bad('Too many wrong PINs. Wait a minute and try again.', 429);

  const body = await readJson<{ pin?: unknown }>(req);
  const pin = typeof body?.pin === 'string' ? body.pin : '';
  const secret = env.DASHBOARD_PIN ?? '';
  // Constant time, as at sign-in
  const ok = secret.length >= MIN_PIN && crypto.subtle.timingSafeEqual(await sha256(pin), await sha256(secret));
  if (!ok) return bad('That PIN isn’t right.', 403);
  await env.DB.prepare('UPDATE devices SET pin_attempts = 0, admin_until = COALESCE(?, admin_until) WHERE id = ?')
    .bind(adminForMs ? now + adminForMs : null, device.id)
    .run();
  return done();
}
