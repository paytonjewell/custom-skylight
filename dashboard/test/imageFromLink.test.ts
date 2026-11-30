// Tests for a recipe picture fetched from a link (worker/recipeImport.ts imageFromLink), with the web faked
import { afterEach, test, vi } from 'vitest';
import assert from 'node:assert/strict';
import { imageFromLink } from '../worker/recipeImport.ts';

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 1, 2, 3]);

/** The web, as { url: response } */
function web(pages: Record<string, () => Response>) {
  const asked: string[] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    asked.push(url);
    return pages[url]?.() ?? new Response('Not found', { status: 404 });
  });
  return asked;
}
const ask = (url: string) =>
  imageFromLink(
    new Request('https://hq.example/api/recipes/image-from-link', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    }),
  );
const errorOf = async (res: Response) => ((await res.json()) as { error: string }).error;

afterEach(() => vi.unstubAllGlobals());

test('a link to a picture gives the picture', async () => {
  web({ 'https://food.example/chili.jpg': () => new Response(JPEG, { headers: { 'Content-Type': 'image/jpeg' } }) });
  const res = await ask('https://food.example/chili.jpg');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Content-Type'), 'image/jpeg');
  assert.deepEqual(new Uint8Array(await res.arrayBuffer()), JPEG);
});

test('a link to the recipe page gives its share picture', async () => {
  const asked = web({
    'https://food.example/chili/': () =>
      new Response('<html><head><meta content="/img/chili.webp?w=1200&amp;h=630" property="og:image"></head></html>', {
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      }),
    'https://food.example/img/chili.webp?w=1200&h=630': () =>
      new Response(JPEG, { headers: { 'Content-Type': 'image/webp' } }),
  });
  const res = await ask('https://food.example/chili/');
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('Content-Type'), 'image/webp');
  assert.deepEqual(asked, ['https://food.example/chili/', 'https://food.example/img/chili.webp?w=1200&h=630']);
});

test('links that aren’t pictures, or can’t be fetched, say why', async () => {
  web({
    'https://food.example/notes.txt': () => new Response('hi', { headers: { 'Content-Type': 'text/plain' } }),
    'https://food.example/plain/': () =>
      new Response('<p>No pictures</p>', { headers: { 'Content-Type': 'text/html' } }),
    'https://food.example/huge.jpg': () =>
      new Response(JPEG, { headers: { 'Content-Type': 'image/jpeg', 'Content-Length': String(50 * 1024 * 1024) } }),
    // A share picture pointing inside a private network isn't fetched
    'https://food.example/sneaky/': () =>
      new Response('<meta property="og:image" content="http://192.168.1.1/admin.png">', {
        headers: { 'Content-Type': 'text/html' },
      }),
  });
  assert.equal(await errorOf(await ask('https://food.example/notes.txt')), 'That link isn’t a picture.');
  assert.equal(await errorOf(await ask('https://food.example/plain/')), 'No picture found at that link.');
  assert.equal((await ask('https://food.example/huge.jpg')).status, 413);
  assert.equal((await ask('https://food.example/sneaky/')).status, 422);
  assert.equal((await ask('https://food.example/gone.jpg')).status, 422);
  assert.equal((await ask('http://10.0.0.5/pic.jpg')).status, 400);
  assert.equal((await ask('not a link')).status, 400);
});
