// A new recipe, from a phone: name and emoji (or a picture), tags, time and servings, then ingredients and
// steps typed one per line. Ingredient lines are read as you type ("1 1/2 cups flour, sifted") and shown as they'll
// be kept; tap one there to mark it Pantry (in the cupboard) or Optional.
//
// Or start from a link: the Worker reads the page's recipe (worker/recipeImport.ts) and fills the form
// to check over. A site that won't let apps read it: paste the recipe's text instead, and it's split at
// its "Ingredients" and "Instructions" headings.
//
// The same form edits a recipe (openEditRecipe), filled in from it, without the import.
import { Stepper } from '../../ui/Stepper';
import { Chip } from '../../ui/Chip';
import { useEffect, useEffectEvent, useState } from 'react';
import type { Ingredient, Recipe } from '../../data/types';
import { useData, newId } from '../../data/store';
import { amount, guessEmoji, ingredientLine, parseIngredient, parseRecipeText, parseSteps } from '../../data/recipes';
import { api } from '../../data/api';
import type { ImportedRecipe } from '../../data/types';
import { addRecipe, setRecipeImage, updateRecipe } from '../../data/kitchenActions';
import { prepareRecipeImage } from '../../data/upload';
import { IS_KIOSK } from '../../app/layout';
import { closeSheet, openSheet, toast } from '../../app/ui';
import { EmojiTitle } from '../../ui/EmojiTitle';
import { Icon } from '../../ui/Icon';
import { SheetHeader } from '../../ui/headers';
import { openKitchen } from './kitchenTab';
import { openRecipe } from './RecipeSheet';
import { recipeImageUrl } from './RecipeArt';
import css from './AddRecipeSheet.module.css';

const kindOfIngredient = (i: Ingredient): Kind => (i.optional ? 'optional' : i.pantry ? 'pantry' : 'needed');

const TAGS = ['Dinner', 'Lunch', 'Breakfast', 'Side', 'Dessert', 'Baking', "Kids' pick", 'Quick', 'Make ahead'];
const MINUTES = [15, 30, 45, 60, 90];
type Kind = 'needed' | 'pantry' | 'optional';
const NEXT: Record<Kind, Kind> = { needed: 'pantry', pantry: 'optional', optional: 'needed' };

/**
 * A recipe link shared to the app (public/sw.js sends it here as ?recipe=…): open Kitchen with the New
 * recipe form importing it. Called once at start (src/app/App.tsx).
 */
export function checkSharedRecipe(): void {
  const q = new URLSearchParams(location.search);
  const link = q.get('recipe');
  if (!link) return;
  q.delete('recipe');
  history.replaceState(null, '', location.pathname + (q.size ? '?' + q : '') + '#kitchen');
  openSharedRecipe(link);
}

/** A link shared to the app (a recipe page from the browser): Kitchen, with New recipe importing it */
export function openSharedRecipe(link: string): void {
  openKitchen('recipes');
  openAddRecipe({ link });
}

/** `link`: start by importing it (e.g. shared to the app from a browser). `title`: start with this name. */
export function openAddRecipe(start: { link?: string; title?: string } = {}): void {
  openSheet(() => <AddRecipe link={start.link} title={start.title} />, { cls: css.sheet });
}

/** The form, filled in from a recipe, to change it */
export function openEditRecipe(recipe: Recipe): void {
  openSheet(() => <AddRecipe edit={recipe} />, { cls: css.sheet });
}

const site = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
};

function AddRecipe({
  link: startLink,
  title: startTitle = '',
  edit,
}: {
  link?: string;
  title?: string;
  edit?: Recipe;
}) {
  const data = useData('recipes');
  const [title, setTitle] = useState(edit?.title ?? startTitle);
  const [emoji, setEmoji] = useState(edit?.emoji ?? (startTitle ? guessEmoji(startTitle) : '🍽️'));
  const [tags, setTags] = useState<string[]>(edit?.tags ?? ['Dinner']);
  const [newTag, setNewTag] = useState('');
  const [minutes, setMinutes] = useState(edit?.minutes ?? 30);
  const [servings, setServings] = useState(edit?.servings ?? 4);
  const [ingText, setIngText] = useState(edit?.ingredients.map(ingredientLine).join('\n') ?? '');
  const [stepText, setStepText] = useState(edit?.steps.join('\n') ?? '');
  const [notes, setNotes] = useState(edit?.notes ?? '');
  /** Pantry / Optional chosen in the preview, by line text (an edited recipe's, from the recipe) */
  const [kinds, setKinds] = useState<Record<string, Kind>>(() =>
    Object.fromEntries(edit?.ingredients.map((i) => [ingredientLine(i), kindOfIngredient(i)]) ?? []),
  );
  /** A picture instead of the emoji: undefined = as it was, a resized image = a new one, null = none */
  const [picture, setPicture] = useState<Blob | null | undefined>(undefined);
  const [preparing, setPreparing] = useState(false);
  const [tried, setTried] = useState(false);
  // Importing from a link
  const [link, setLink] = useState(startLink ?? '');
  const [source, setSource] = useState(edit?.source ?? '');
  const [importing, setImporting] = useState(false);
  const [importErr, setImportErr] = useState('');
  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState('');

  const fill = (x: Pick<ImportedRecipe, 'title' | 'ingredients' | 'steps'> & Partial<ImportedRecipe>) => {
    if (x.title) {
      setTitle(x.title);
      setEmoji(guessEmoji(x.title));
    }
    setIngText(x.ingredients.join('\n'));
    setStepText(x.steps.join('\n'));
    if (x.minutes) setMinutes(Math.min(2880, x.minutes));
    if (x.servings) setServings(x.servings);
    if (x.tags?.length) setTags(x.tags);
    setKinds({});
  };
  const fetchLink = (url = link) => {
    if (!url.trim() || importing) return;
    setImporting(true);
    setImportErr('');
    void api
      .importRecipe(url.trim())
      .then(
        (x) => {
          fill(x);
          setSource(x.source);
          setPasting(false);
        },
        (e: Error) => {
          setImportErr(e.message || 'Couldn’t read that page.');
          setSource(url.trim());
        },
      )
      .then(() => setImporting(false));
  };
  // Opened with a link: import it straight away
  const importStartLink = useEffectEvent(() => {
    if (startLink) fetchLink(startLink);
  });
  useEffect(() => importStartLink(), []);
  const applyPasted = () => {
    const x = parseRecipeText(pasted);
    if (!x)
      return setImportErr(
        'Couldn’t find an “Ingredients” heading in that text. Paste from the recipe’s name down through its steps.',
      );
    fill(x);
    setPasting(false);
    setImportErr('');
  };

  const lines = ingText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const parsed = lines
    .map((line) => ({ line, i: parseIngredient(line) }))
    .filter((x): x is { line: string; i: Ingredient } => !!x.i);
  const kindOf = (line: string, i: Ingredient): Kind =>
    kinds[line] ?? (i.optional ? 'optional' : i.pantry ? 'pantry' : 'needed');
  const ingredients: Ingredient[] = parsed.map(({ line, i }) => {
    const { pantry: _p, optional: _o, ...rest } = i;
    const k = kindOf(line, i);
    return { ...rest, ...(k === 'pantry' ? { pantry: true } : {}), ...(k === 'optional' ? { optional: true } : {}) };
  });
  const steps = parseSteps(stepText);
  const missing = [!title.trim() && 'a name', !ingredients.length && 'ingredients'].filter(Boolean) as string[];

  const save = () => {
    setTried(true);
    if (missing.length || preparing) return;
    const id = edit?.id ?? newId();
    const recipe: Recipe = {
      id,
      title: title.trim(),
      emoji,
      tone: edit?.tone ?? (data.recipes.length % 4) + 1,
      tags,
      minutes,
      servings,
      ingredients,
      steps,
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      ...(/^https?:\/\//.test(source) ? { source } : {}),
      favorite: false,
    };
    if (edit) updateRecipe(recipe);
    else addRecipe(recipe);
    if (picture !== undefined) setRecipeImage(id, picture);
    closeSheet();
    toast(
      edit ? (
        <>
          Saved <b>{title.trim()}</b>
        </>
      ) : (
        <>
          Added <b>{title.trim()}</b> to Recipes
        </>
      ),
      { icon: 'recipe' },
    );
    openRecipe(id);
  };
  // The Worker keeps up to 12 (worker/kitchen.ts recipeFields)
  const full = () => {
    toast('A recipe can have up to 12 tags', { icon: 'x' });
    return true;
  };
  const toggleTag = (t: string) => {
    if (!tags.includes(t) && tags.length >= 12 && full()) return;
    setTags((x) => (x.includes(t) ? x.filter((y) => y !== t) : [...x, t]));
  };
  // The usual tags, then any others the recipes use, then this one's own
  const allTags = [...new Set([...TAGS, ...data.recipes.flatMap((r) => r.tags), ...tags])];
  const addTag = () => {
    const t = newTag.trim().replace(/\s+/g, ' ').slice(0, 40);
    setNewTag('');
    if (!t) return;
    const tag = allTags.find((x) => x.toLowerCase() === t.toLowerCase()) ?? t;
    if (tags.includes(tag) || (tags.length >= 12 && full())) return;
    setTags((x) => [...x, tag]);
  };

  // A picture from the files, a link (the Worker fetches it, so the recipe keeps its own copy), or
  // pasted anywhere in the form; each is resized here before it's saved
  const [linking, setLinking] = useState(false);
  const [pictureLink, setPictureLink] = useState('');
  const [pictureErr, setPictureErr] = useState('');
  const pick = (image: Blob | undefined) => {
    if (!image) return;
    setPreparing(true);
    setPictureErr('');
    void prepareRecipeImage(image)
      .then(
        (p) => {
          setPicture(p);
          setLinking(false);
          setPictureLink('');
        },
        () => setPictureErr('Couldn’t read that picture.'),
      )
      .finally(() => setPreparing(false));
  };
  const fetchPicture = () => {
    if (!pictureLink.trim() || preparing) return;
    setPreparing(true);
    setPictureErr('');
    void api.imageFromLink(pictureLink.trim()).then(pick, (e: Error) => {
      setPictureErr(e.message || 'Couldn’t get that picture.');
      setPreparing(false);
    });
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
  // What the picture shows now: a new one picked here, or the recipe's own (unless it was removed)
  const [pictureUrl, setPictureUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!(picture instanceof Blob)) return setPictureUrl(null);
    const url = URL.createObjectURL(picture);
    setPictureUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [picture]);
  const shownPicture = picture === undefined ? (edit ? recipeImageUrl(edit) : null) : pictureUrl;

  return (
    <div className={'sheet-pad ' + css.form}>
      <SheetHeader kicker="Kitchen" title={edit ? 'Edit recipe' : 'New recipe'} />

      {/* Start from a link (or, if the site won't share, the recipe's text) */}
      {!edit && (
        <div className={css.import}>
          <div className={css.linkRow}>
            <Icon name="link" size={20} />
            <input
              type="url"
              inputMode="url"
              placeholder="Paste a recipe link"
              value={link}
              onChange={(e) => setLink(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') fetchLink();
              }}
              enterKeyHint="go"
            />
            <button className="btn btn--solid" disabled={!link.trim() || importing} onClick={() => fetchLink()}>
              {importing ? 'Reading…' : 'Get recipe'}
            </button>
          </div>
          {source && !importErr && !importing && (
            <small className={css.imported}>From {site(source)} · check it over below</small>
          )}
          {importErr && (
            <p className={css.importErr}>
              {importErr}{' '}
              {!pasting && <button onClick={() => setPasting(true)}>Paste the recipe’s text instead</button>}
            </p>
          )}
          {!importErr && !pasting && !source && (
            <button className={css.pasteLink} onClick={() => setPasting(true)}>
              or paste a recipe’s text
            </button>
          )}
          {pasting && (
            <>
              <textarea
                className={css.area}
                rows={6}
                autoFocus
                placeholder={'Copy the recipe from the page, from its name down through the steps, and paste it here.'}
                value={pasted}
                onChange={(e) => setPasted(e.target.value)}
              />
              <button className={'btn btn--ghost ' + css.pasteBtn} disabled={!pasted.trim()} onClick={applyPasted}>
                Fill in the form
              </button>
            </>
          )}
        </div>
      )}

      <EmojiTitle
        emoji={emoji}
        onEmoji={setEmoji}
        title={title}
        onTitle={setTitle}
        placeholder="Recipe name"
        invalid={tried && !title.trim()}
        enterKeyHint="next"
      />

      {/* A picture instead of the emoji. From files: not on the frame, whose WebView can't open a file picker. */}
      <div className={css.picture}>
        {shownPicture && <img className={css.pictureThumb} src={shownPicture} alt="" />}
        <span className={css.pictureLabel}>
          {preparing
            ? 'Getting the picture ready…'
            : shownPicture
              ? 'Change picture:'
              : 'Use a picture instead of the emoji:'}
        </span>
        {!IS_KIOSK && (
          <label className={css.pictureBtn}>
            <Icon name="photo" size={18} /> From your files
            <input
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                pick(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>
        )}
        <button className={css.pictureBtn} onClick={() => setLinking(!linking)}>
          <Icon name="link" size={18} /> From a link
        </button>
        {shownPicture && (
          <button className={css.pictureBtn} onClick={() => setPicture(null)}>
            Use the emoji
          </button>
        )}
      </div>
      {linking && (
        <div className={css.import}>
          <div className={css.linkRow}>
            <Icon name="link" size={20} />
            <input
              type="url"
              inputMode="url"
              autoFocus
              placeholder="Paste a picture’s link, or the recipe page’s"
              value={pictureLink}
              onChange={(e) => setPictureLink(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') fetchPicture();
              }}
              enterKeyHint="go"
            />
            <button className="btn btn--solid" disabled={!pictureLink.trim() || preparing} onClick={fetchPicture}>
              {preparing ? 'Getting it…' : 'Get picture'}
            </button>
          </div>
        </div>
      )}
      {pictureErr && <p className={css.importErr}>{pictureErr}</p>}
      <small className={css.hint}>Or paste a copied picture anywhere in this form.</small>

      <div className="label">Tags</div>
      <div className="chips">
        {allTags.map((t) => (
          <Chip key={t} on={tags.includes(t)} onClick={() => toggleTag(t)}>
            {t}
          </Chip>
        ))}
        <input
          className={css.newTag}
          placeholder="+ New tag"
          aria-label="New tag"
          maxLength={40}
          value={newTag}
          onChange={(e) => setNewTag(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') addTag();
          }}
          onBlur={addTag}
          enterKeyHint="done"
        />
      </div>

      <div className={css.nums}>
        <div>
          <div className="label">Minutes, start to finish</div>
          <div className={css.minutes}>
            <input
              type="number"
              inputMode="numeric"
              min={0}
              max={2880}
              value={minutes}
              onChange={(e) => setMinutes(Math.max(0, Math.min(2880, Math.round(Number(e.target.value) || 0))))}
            />
            <div className="chips">
              {MINUTES.map((m) => (
                <Chip key={m} on={minutes === m} className="chip--ghost" onClick={() => setMinutes(m)}>
                  {m}
                </Chip>
              ))}
            </div>
          </div>
        </div>
        <div>
          <div className="label">Serves</div>
          <Stepper value={servings} onChange={setServings} max={100} label="servings" compact />
        </div>
      </div>

      <div className="label">Ingredients · one per line</div>
      <textarea
        className={css.area + (tried && !ingredients.length ? ' ' + css.isMissing : '')}
        rows={5}
        placeholder={'1 lb ground beef\n2 cloves garlic, minced\n1 1/2 cups shredded cheddar\nsalt and pepper to taste'}
        value={ingText}
        onChange={(e) => setIngText(e.target.value)}
      />
      {parsed.length > 0 && (
        <>
          <small className={css.hint}>How they’ll read · tap one to mark it Pantry or Optional</small>
          <ul className={css.preview}>
            {parsed.map(({ line, i }) => {
              const k = kindOf(line, i);
              return (
                <li key={line}>
                  <button onClick={() => setKinds((x) => ({ ...x, [line]: NEXT[k] }))}>
                    <span>
                      {amount(i) && <b>{amount(i)} </b>}
                      {i.name}
                      {i.note && <small>, {i.note}</small>}
                    </span>
                    {k !== 'needed' && <em className={css.kind}>{k === 'pantry' ? 'Pantry' : 'Optional'}</em>}
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}

      <div className="label">Steps · one per line</div>
      <textarea
        className={css.area}
        rows={5}
        placeholder={'Brown the beef in a skillet, about 7 minutes.\nAdd the garlic and cook 1 minute.\n…'}
        value={stepText}
        onChange={(e) => setStepText(e.target.value)}
      />
      {steps.length > 0 && (
        <small className={css.hint}>
          {steps.length} {steps.length === 1 ? 'step' : 'steps'} · times in a step (“bake 25 minutes”) become timers in
          Cook mode
        </small>
      )}

      <div className="label">Notes</div>
      <textarea
        className={css.area}
        rows={2}
        placeholder="Optional"
        value={notes}
        onChange={(e) => setNotes(e.target.value)}
      />

      {tried && missing.length > 0 && <p className={css.err}>Add {missing.join(' and ')} to save it.</p>}
      <div className="sheet-actions">
        <button className="btn btn--ghost" onClick={closeSheet}>
          Cancel
        </button>
        <button className="btn btn--solid" disabled={preparing} onClick={save}>
          {edit ? 'Save changes' : 'Save recipe'}
        </button>
      </div>
    </div>
  );
}
