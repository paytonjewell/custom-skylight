// "Share → White Lotus HQ" in the phone app (SharePlugin.java). Photos are added as the Add button adds
// them; a link opens Kitchen importing it as a recipe. In a browser the installed web app gets shares
// through its service worker instead (public/sw.js).
import type { PluginListenerHandle } from '@capacitor/core';
import { toast } from './ui';

interface Shared {
  text: string | null;
  files: { index: number; name: string; type: string; size: number }[];
}
interface SharePlugin {
  read(opts: { index: number }): Promise<{ data: string }>;
  clear(): Promise<void>;
  addListener(event: 'shared', fn: (s: Shared) => void): Promise<PluginListenerHandle>;
}

export async function startAppShare(): Promise<void> {
  // Loaded only in the app. The plugin is used straight away, never passed through a promise: it
  // answers to any method name, `then` included (see src/data/push.ts).
  const { registerPlugin } = await import('@capacitor/core');
  const share = registerPlugin<SharePlugin>('Share');
  // The native side keeps a share until this listens, so one that started the app still arrives
  void share.addListener('shared', (s) => {
    void receive(share, s).catch(reportShareError);
  });
}

/** The service worker hands recipe links to the dashboard as ?recipe=… */
export function checkSharedRecipe(): void {
  const query = new URLSearchParams(location.search);
  const link = query.get('recipe');
  if (!link) return;
  void import('../views/recipes/AddRecipeSheet')
    .then(({ openSharedRecipe }) => {
      query.delete('recipe');
      history.replaceState(null, '', location.pathname + (query.size ? '?' + query : '') + '#kitchen');
      openSharedRecipe(link);
    })
    .catch(reportShareError);
}

/** Check on startup so files shared while signed out are picked up after sign-in. */
export async function receiveSharedPhotos(): Promise<void> {
  if (!('caches' in window)) return;
  try {
    const inbox = await caches.open('share-inbox');
    const keys = await inbox.keys();
    if (!keys.length) return;
    const files: File[] = [];
    for (const key of keys) {
      const res = await inbox.match(key);
      if (!res) continue;
      files.push(
        new File([await res.blob()], decodeURIComponent(res.headers.get('X-Name') ?? 'photo'), {
          type: res.headers.get('Content-Type') ?? '',
          lastModified: Number(res.headers.get('X-Modified')) || Date.now(),
        }),
      );
    }
    const { addSharedPhotos } = await import('../views/Photos');
    await addSharedPhotos(files);
    // Clear only after upload. A retry after closing the app skips duplicates.
    await Promise.all(keys.map((key) => inbox.delete(key)));
  } catch (e) {
    reportShareError(e);
  }
}

function reportShareError(error: unknown): void {
  console.warn('Share failed', error);
  toast('Couldn’t add what was shared', { icon: 'x' });
}

async function receive(share: SharePlugin, s: Shared): Promise<void> {
  if (s.files.length) {
    const files: File[] = [];
    for (const f of s.files) {
      const { data } = await share.read({ index: f.index });
      const blob = await (await fetch(`data:${f.type};base64,${data}`)).blob();
      files.push(new File([blob], f.name, { type: f.type, lastModified: Date.now() }));
    }
    const { addSharedPhotos } = await import('../views/Photos');
    await addSharedPhotos(files);
    await share.clear();
    return;
  }
  // Browsers often put the link in the text, after the page title
  const link = s.text?.match(/https?:\/\/\S+/)?.[0];
  if (link) {
    const { openSharedRecipe } = await import('../views/recipes/AddRecipeSheet');
    openSharedRecipe(link);
  } else toast('Share a photo, or a link to a recipe', { icon: 'x' });
}
