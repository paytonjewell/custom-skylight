// A picture being chosen in a form (a recipe's, a gift's): from the files, from a link (the Worker
// fetches it, so we keep our own copy; a shop or recipe page's link gives the page's picture), or
// pasted anywhere on the page. Each is resized here before it's saved (prepareRecipeImage).
import { useEffect, useEffectEvent, useState } from 'react';
import { api } from '../data/api';
import { prepareRecipeImage } from '../data/upload';

export function usePicture(current: string | null) {
  /** undefined = as it was, a resized image = a new one, null = none */
  const [picture, setPicture] = useState<Blob | null | undefined>(undefined);
  const [preparing, setPreparing] = useState(false);
  const [err, setErr] = useState('');

  const pick = (image: Blob | undefined) => {
    if (!image) return;
    setPreparing(true);
    setErr('');
    void prepareRecipeImage(image)
      .then(setPicture, () => setErr('Couldn’t read that picture.'))
      .finally(() => setPreparing(false));
  };
  /** Resolves true once the picture at the link is in */
  const fromLink = async (link: string): Promise<boolean> => {
    if (!link.trim() || preparing) return false;
    setPreparing(true);
    setErr('');
    const ok = await api
      .imageFromLink(link.trim())
      .then(prepareRecipeImage)
      .then(
        (image) => {
          setPicture(image);
          return true;
        },
        (e: Error) => {
          setErr(e.message || 'Couldn’t get that picture.');
          return false;
        },
      );
    setPreparing(false);
    return ok;
  };

  const pasteImage = useEffectEvent((e: ClipboardEvent) => {
    const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'));
    if (!file) return;
    e.preventDefault();
    pick(file);
  });
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => pasteImage(e);
    document.addEventListener('paste', onPaste);
    return () => document.removeEventListener('paste', onPaste);
  }, []);

  // What the picture shows now: a new one picked here, else the one it had (unless it was removed)
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!(picture instanceof Blob)) return setUrl(null);
    const u = URL.createObjectURL(picture);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [picture]);
  const shown = picture === undefined ? current : url;

  return { picture, preparing, err, shown, pick, fromLink, clear: () => setPicture(null) };
}
