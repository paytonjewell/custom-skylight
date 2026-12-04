// Search across everything (src/views/search/SearchSheet.tsx). Two steps, so typing stays quick on the
// frame: searchIndex reads all the data once, then search matches what's typed against it. Pure functions.
import { person } from './select';
import { changesByTask, doneByTask, nextDue, type NextDue } from './tasks';
import { dayDiff, dayOf } from '../lib/repeat';
import type { CalEvent, Checklist, Data, Grocery, InventoryItem, ListItem, NewsStory, Recipe, Task } from './types';

export type SearchData = Pick<
  Data,
  | 'events'
  | 'family'
  | 'groceries'
  | 'inventory'
  | 'lists'
  | 'news'
  | 'people'
  | 'recipes'
  | 'stores'
  | 'taskChanges'
  | 'taskDone'
  | 'tasks'
>;

/** Something found, with what's needed to show and open it */
export type Found =
  | { kind: 'event'; item: CalEvent }
  | { kind: 'task'; item: Task; next: NextDue }
  | { kind: 'list'; item: Checklist }
  | { kind: 'listItem'; item: ListItem; list: Checklist }
  | { kind: 'grocery'; item: Grocery }
  | { kind: 'recipe'; item: Recipe }
  | { kind: 'inventory'; item: InventoryItem }
  | { kind: 'story'; item: NewsStory };

/** The kinds, in the order their groups show when they match equally well */
const KINDS: Found['kind'][] = ['event', 'task', 'list', 'listItem', 'grocery', 'recipe', 'inventory', 'story'];

/** Something that can be found, with its text ready to match (see searchText) */
interface Entry {
  found: Found;
  title: string;
  /** Other text it can be found by (where, notes, tags, who it's for…), which counts for less */
  extra: string;
  /** Over with (a past event, something checked off): shown after the rest of its kind */
  old: boolean;
  /** Breaks ties: lower first (the soonest event or task) */
  order: number;
}

/** Text ready to match: lowercase words with no accents or punctuation ("Mom’s café" → "moms cafe") */
export const searchText = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** A word of `text` starts with `word` */
const startsWord = (text: string, word: string) => (' ' + text).includes(' ' + word);

/**
 * How well something matches what's typed: 0 (its whole title) to 4 (its other text), or null.
 * Every typed word has to be somewhere. All are searchText.
 */
export function matchScore(typed: string, title: string, extra = ''): number | null {
  if (!typed) return null;
  if (title === typed) return 0;
  if (title.startsWith(typed)) return 1;
  const words = typed.split(' ');
  if (words.every((w) => startsWord(title, w))) return 2;
  // Inside a word ("ball" in "basketball"), once there's enough typed for that to mean something
  const inTitle = (w: string) => startsWord(title, w) || (w.length > 2 && title.includes(w));
  if (words.every(inTitle)) return 3;
  return words.every((w) => inTitle(w) || startsWord(extra, w)) ? 4 : null;
}

/**
 * `typed` is the start of `word` with one letter wrong, missing, extra or swapped with the next. Short
 * ones would match too much: under four letters there's no typo to find, and with four, only a missing
 * letter or a swap. Numbers have to be right.
 */
function oneTypo(typed: string, word: string): boolean {
  if (typed.length < 4 || /\d/.test(typed)) return false;
  // One typo is wherever they first differ, so what comes after it has to match
  let i = 0;
  while (i < typed.length && typed[i] === word[i]) i++;
  const missing = word.startsWith(typed.slice(i), i + 1);
  const swapped = typed[i] === word[i + 1] && typed[i + 1] === word[i] && word.startsWith(typed.slice(i + 2), i + 2);
  if (missing || swapped || typed.length === 4) return missing || swapped;
  const rest = typed.slice(i + 1);
  return word.startsWith(rest, i + 1) || word.startsWith(rest, i); // wrong, or extra
}

/**
 * matchScore, allowing a typo in each word of the title ("chiken" finds "Chicken"). For when nothing
 * matches as typed: mixed in with real matches, these would mostly get in the way. Always 5 or null.
 */
export function closeScore(typed: string, title: string, extra = ''): number | null {
  if (!typed) return null;
  const words = title.split(' ');
  const found = (w: string) => startsWord(title, w) || startsWord(extra, w) || words.some((x) => oneTypo(w, x));
  return typed.split(' ').every(found) ? 5 : null;
}

/** An event's place among its kind: what's on now, then the soonest; past ones latest first */
function eventOrder(e: CalEvent, now: Date): Pick<Entry, 'old' | 'order'> {
  const old = e.end <= now;
  return { old, order: old ? +now - +e.start : Math.max(0, +e.start - +now) };
}

export function searchIndex(d: SearchData, now: Date): Entry[] {
  const today = dayOf(now);
  const out: Entry[] = [];
  const add = (found: Found, title: string, extra: (string | undefined)[] = [], at: Partial<Entry> = {}) =>
    out.push({
      found,
      title: searchText(title),
      extra: searchText(extra.filter(Boolean).join(' ')),
      old: false,
      order: 0,
      ...at,
    });
  const name = (id: string) => (id === 'any' ? 'Anyone' : person(d, id).name);

  // A repeating event is in the data once per occurrence: only its next one (or else its last) is found
  const repeating = new Map<string, CalEvent>();
  const addEvent = (e: CalEvent) =>
    add(
      { kind: 'event', item: e },
      e.title,
      // Not everyone's names on a family event, or each name would find them all
      [e.loc, e.notes, ...(e.people.length < d.people.length ? e.people.map(name) : [])],
      eventOrder(e, now),
    );
  for (const e of d.events) {
    if (!e.recurring) {
      addEvent(e);
      continue;
    }
    const key = e.calendar + ':' + searchText(e.title);
    const had = repeating.get(key);
    const a = eventOrder(e, now);
    const b = had && eventOrder(had, now);
    if (!b || Number(a.old) - Number(b.old) < 0 || (a.old === b.old && a.order < b.order)) repeating.set(key, e);
  }
  for (const e of repeating.values()) addEvent(e);

  const done = doneByTask(d.taskDone);
  const ch = changesByTask(d.taskChanges);
  for (const t of d.tasks) {
    const next = nextDue(t, done.get(t.id) ?? [], today, ch.get(t.id));
    add({ kind: 'task', item: t, next }, t.title, [name(t.who), t.habit ? 'habit' : ''], {
      old: next.done,
      order: next.day ? dayDiff(today, next.day) : Infinity,
    });
  }

  for (const l of d.lists) {
    add({ kind: 'list', item: l }, l.title || 'Untitled list');
    for (const i of l.items) add({ kind: 'listItem', item: i, list: l }, i.text, [l.title], { old: i.done });
  }
  // Checked-off groceries are put away under Purchased, so only what's still to get is found
  for (const g of d.groceries)
    if (!g.done)
      add({ kind: 'grocery', item: g }, g.name, [g.cat, g.note, d.stores.find((s) => s.id === g.store)?.name]);
  for (const r of d.recipes)
    add({ kind: 'recipe', item: r }, r.title, [...r.tags, ...r.ingredients.map((i) => i.name)], {
      order: r.favorite ? 0 : 1,
    });
  for (const i of d.inventory) add({ kind: 'inventory', item: i }, i.name, [i.place, i.note]);
  d.news.forEach((s, n) => {
    add({ kind: 'story', item: s }, s.title, [s.source, s.summary], { order: n });
  });
  return out;
}

export interface FoundGroup {
  kind: Found['kind'];
  /** Best matches first */
  found: Found[];
  /** How well its best one matched (from matchScore), to order the groups: lower first */
  score: number;
}

/** Everything matching what's typed, by kind: the kind with the best match first. `match`: or closeScore. */
export function search(index: Entry[], typed: string, match = matchScore): FoundGroup[] {
  const q = searchText(typed);
  const hits = index.flatMap((entry) => {
    const score = match(q, entry.title, entry.extra);
    return score === null ? [] : [{ entry, score }];
  });
  hits.sort(
    (a, b) =>
      Number(a.entry.old) - Number(b.entry.old) ||
      a.score - b.score ||
      // (not a subtraction: two undated tasks are both Infinity)
      (a.entry.order < b.entry.order ? -1 : a.entry.order > b.entry.order ? 1 : 0),
  );
  return KINDS.flatMap((kind) => {
    const mine = hits.filter((h) => h.entry.found.kind === kind);
    // Something over with doesn't bring its whole kind to the top, and the news always comes after
    // the household's own things
    const behind = kind === 'story' ? 10 : 0;
    const score = behind + Math.min(...mine.map((h) => h.score + (h.entry.old ? 2.5 : 0)));
    return mine.length ? [{ kind, score, found: mine.map((h) => h.entry.found) }] : [];
  }).sort((a, b) => a.score - b.score);
}
