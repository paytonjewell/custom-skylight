import { toast } from '../app/ui';
import { insertAt, orderBy } from '../lib/list';
import { api, DuplicateError } from './api';
import { pendingDeletes, refreshPhotos, trackSave } from './photoSync';
import { dataStore } from './store';
import { fileHash, preparePhoto } from './upload';

const set = dataStore.set;

const UNDO_MS = 6000;

/** Save a new photo order (the grid order, which the slideshow follows) */
export function reorderPhotos(ids: string[]): void {
  set((d) => ({ ...d, photos: orderBy(d.photos, ids) }));
  trackSave(api.reorderPhotos(ids)).catch(() => {
    toast('Couldn’t save the new order', { icon: 'x' });
    void refreshPhotos();
  });
}

/** Deletes waiting out their Undo window, by photo id */
const deleteTimers = new Map<string, number>();

function sendDelete(id: string): void {
  deleteTimers.delete(id);
  trackSave(api.deletePhoto(id))
    .catch(() => toast('Couldn’t delete the photo', { icon: 'x' }))
    .finally(() => {
      pendingDeletes.delete(id);
      void refreshPhotos();
    });
}

/**
 * Send any deletes still waiting out their Undo window right now. Called as the page goes away
 * (reload, pull-to-refresh, app closed or backgrounded); otherwise the timer dies with the page and
 * the photo comes back. keepalive lets the request finish after the page is gone.
 */
function flushPendingDeletes(): void {
  for (const [id, timer] of deleteTimers) {
    clearTimeout(timer);
    deleteTimers.delete(id);
    // If the page was only put away (not closed), this finishes while it's hidden: either way the
    // photo stops being held back, and a delete that failed brings it back on the next refresh
    void trackSave(fetch(`/api/photos/${id}`, { method: 'DELETE', keepalive: true }))
      .catch(() => {})
      .finally(() => pendingDeletes.delete(id));
  }
}
addEventListener('pagehide', flushPendingDeletes);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') flushPendingDeletes();
});

/** Remove a photo now; it's deleted from the server once the Undo toast has had its chance */
export function deletePhoto(id: string): void {
  const before = dataStore.get().photos;
  const at = before.findIndex((p) => p.id === id);
  if (at < 0) return;
  const photo = before[at];
  pendingDeletes.add(id);
  set((d) => ({ ...d, photos: d.photos.filter((p) => p.id !== id) }));
  deleteTimers.set(
    id,
    window.setTimeout(() => sendDelete(id), UNDO_MS),
  );
  toast('Photo deleted', {
    icon: 'photo',
    ms: UNDO_MS,
    undo: () => {
      const timer = deleteTimers.get(id);
      // Already sent (the app was put away and the delete went through)
      if (timer == null) return void toast('Too late to undo: that photo has been deleted', { icon: 'x' });
      clearTimeout(timer);
      deleteTimers.delete(id);
      pendingDeletes.delete(id);
      set((d) => ({ ...d, photos: insertAt(d.photos, photo, at) }));
    },
  });
}

/**
 * Resize and upload photos one at a time (gentle on a phone's memory). Photos already on the
 * dashboard (same original file) are skipped. New photos go first in the list; they're sent
 * last-to-first so they end up in the order they were picked.
 */
export async function addPhotos(
  files: File[],
  progress?: (done: number, total: number) => void,
): Promise<{ added: number; failed: number; skipped: number }> {
  let added = 0,
    failed = 0,
    skipped = 0;
  // Hash one original at a time to bound memory use on phones.
  const hashes: (string | null)[] = [];
  for (const file of files) hashes.push(await fileHash(file).catch(() => null));
  const known = new Set(await api.knownPhotos(hashes.filter((h): h is string => !!h)).catch(() => []));
  const todo: [File, string | null][] = [];
  files.forEach((f, i) => {
    const h = hashes[i];
    if (h && known.has(h)) {
      skipped++;
      return;
    }
    if (h) known.add(h); // the same photo picked twice in one go
    todo.push([f, h]);
  });
  progress?.(skipped, files.length);
  for (const [file, hash] of todo.reverse()) {
    try {
      const p = await preparePhoto(file);
      const form = new FormData();
      form.set('full', p.full, 'full.jpg');
      form.set('thumb', p.thumb, 'thumb.jpg');
      form.set('width', String(p.width));
      form.set('height', String(p.height));
      form.set('takenAt', p.takenAt);
      if (hash) form.set('sourceHash', hash);
      const photo = await trackSave(api.addPhoto(form));
      set((d) => ({ ...d, photos: [photo, ...d.photos.filter((x) => x.id !== photo.id)] }));
      added++;
    } catch (e) {
      if (e instanceof DuplicateError) skipped++;
      else {
        console.warn('Photo upload failed', file.name, e);
        failed++;
      }
    }
    progress?.(added + failed + skipped, files.length);
  }
  return { added, failed, skipped };
}
