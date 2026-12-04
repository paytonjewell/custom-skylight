// Pictures on a recipe or a gift: the image is in R2 at `<folder>/<id>/<version>`, and the row keeps
// the version, so a new picture gets a new URL (served as immutable) and the old one is deleted.
import type { RecipeImage } from '../src/data/types';
import { bad, done, json, notFound } from './http';

/** A picture's version: part of its URL */
export const PICTURE_VER = /^[0-9a-f]{12}$/;
const MAX_IMAGE = 2 * 1024 * 1024;
const IMAGE_TYPES = new Set(['image/jpeg', 'image/webp', 'image/png']);

/** Where a kind of row keeps its pictures: its table (with an `image` column) and R2 folder */
export interface PictureHome {
  table: 'recipes' | 'xmas_gifts';
  folder: string;
  /** For "No such …" */
  noun: string;
}

export const pictureKey = (home: PictureHome, id: string, ver: string) => `${home.folder}/${id}/${ver}`;

/** PUT …/:id/image (the image itself as the body): a new picture, which replaces the old */
export async function setPicture(req: Request, env: Env, home: PictureHome, id: string): Promise<Response> {
  // Without parameters such as "; charset=…"
  const type = (req.headers.get('Content-Type') ?? '').split(';')[0].trim();
  if (!IMAGE_TYPES.has(type)) return bad('Images must be JPEG, WebP or PNG');
  if (Number(req.headers.get('Content-Length')) > MAX_IMAGE) return bad('Image too large', 413);
  const old = await env.DB.prepare(`SELECT image FROM ${home.table} WHERE id = ?`).bind(id).first<string>('image');
  if (old == null) return notFound(`No such ${home.noun}`);
  const body = await req.arrayBuffer();
  if (!body.byteLength) return bad('Expected an image');
  if (body.byteLength > MAX_IMAGE) return bad('Image too large', 413);
  const image = crypto.randomUUID().replace(/-/g, '').slice(0, 12);
  await env.PHOTOS.put(pictureKey(home, id, image), body, { httpMetadata: { contentType: type } });
  await env.DB.prepare(`UPDATE ${home.table} SET image = ? WHERE id = ?`).bind(image, id).run();
  if (old) await env.PHOTOS.delete(pictureKey(home, id, old));
  return json<RecipeImage>({ image });
}

/** DELETE …/:id/image: no picture (a recipe goes back to its emoji) */
export async function clearPicture(env: Env, home: PictureHome, id: string): Promise<Response> {
  const old = await env.DB.prepare(`SELECT image FROM ${home.table} WHERE id = ?`).bind(id).first<string>('image');
  if (old == null) return notFound(`No such ${home.noun}`);
  if (old) {
    await env.DB.prepare(`UPDATE ${home.table} SET image = '' WHERE id = ?`).bind(id).run();
    await env.PHOTOS.delete(pictureKey(home, id, old));
  }
  return done();
}
