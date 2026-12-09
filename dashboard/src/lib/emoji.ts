// Picking out the emoji from what a keyboard sends to an emoji field (src/ui/EmojiField.tsx).

const graphemes = new Intl.Segmenter();
/** Part of an emoji: a pictograph (with its skin tone or joined parts), a flag letter, or a keycap's frame */
const EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}|⃣/u;

/**
 * The emoji just typed into a field that held `current`: the last one that isn't `current` (whole: with
 * its skin tone, both letters of a flag, every member of a family), or `current` when it was picked
 * again. Null when no emoji arrived (letters, or nothing).
 */
export function addedEmoji(text: string, current: string): string | null {
  const found = Array.from(graphemes.segment(text), (g) => g.segment).filter((g) => EMOJI.test(g));
  if (!found.length || (found.length === 1 && found[0] === current)) return null;
  return found.filter((g) => g !== current).at(-1) ?? current;
}
