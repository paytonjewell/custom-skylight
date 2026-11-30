// A recipe's picture where it has one, else its emoji. `tile`: the span is a sized square (a card's
// art) and the picture fills it; otherwise it's emoji-sized, in a line of text.
import type { Recipe } from '../../data/types';
import css from './RecipeArt.module.css';

/** Where a recipe's picture is served (worker/kitchen.ts) */
export const recipeImageUrl = (r: Pick<Recipe, 'id' | 'image'>) =>
  r.image ? `/media/recipes/${r.id}/${r.image}` : null;

export function RecipeArt({
  r,
  className,
  tile,
}: {
  r: Pick<Recipe, 'id' | 'emoji' | 'image'>;
  className?: string;
  tile?: boolean;
}) {
  const src = recipeImageUrl(r);
  return (
    <span className={[className, src && css.hasImage].filter(Boolean).join(' ') || undefined}>
      {src ? <img src={src} alt="" decoding="async" className={tile ? css.fill : css.inline} /> : r.emoji}
    </span>
  );
}
