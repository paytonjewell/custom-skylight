// Tests for search (src/data/search.ts): matching, ranking and what each kind is found by
import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  closeScore,
  matchScore,
  search,
  searchIndex,
  searchText,
  type Found,
  type SearchData,
} from '../src/data/search.ts';
import type { CalEvent, Person, Task } from '../src/data/types.ts';
import { SAMPLE_RECIPES } from './fixtures/recipes.ts';

const NOW = new Date(2026, 11, 1, 12, 0);
const people: Person[] = [
  { id: 'p1', name: 'Alex', tone: 1 },
  { id: 'p2', name: 'Sam', tone: 2 },
];
const base: SearchData = {
  events: [],
  family: { id: 'family', name: 'Family', tone: 0 },
  groceries: [],
  inventory: [],
  lists: [],
  news: [],
  people,
  recipes: [],
  stores: [{ id: 's1', name: 'Corner Store' }],
  taskDone: [],
  tasks: [],
};
const event = (id: string, title: string, day: number, more: Partial<CalEvent> = {}): CalEvent => ({
  id,
  title,
  start: new Date(2026, 11, day, 9),
  end: new Date(2026, 11, day, 10),
  people: ['p1', 'p2'],
  ...more,
});
const task = (id: string, title: string, more: Partial<Task> = {}): Task => ({
  id,
  title,
  emoji: '',
  who: 'any',
  repeat: null,
  due: null,
  slot: 'anytime',
  time: null,
  habit: false,
  onCalendar: false,
  remind: null,
  notify: [],
  listId: null,
  listItemId: null,
  created: '2026-11-01T00:00:00Z',
  ...more,
});
const find = (d: Partial<SearchData>, typed: string) => search(searchIndex({ ...base, ...d }, NOW), typed);
const ids = (d: Partial<SearchData>, typed: string) =>
  find(d, typed).flatMap((g) => g.found.map((f: Found) => f.item.id));

test('text is matched without case, accents, punctuation or emoji', () => {
  assert.equal(searchText('  Mom’s Café: “Half & Half” 🎉 '), 'moms cafe half half');
  assert.equal(searchText('🎉'), '');
});

test('better matches score lower, and every word has to be somewhere', () => {
  assert.equal(matchScore('swim', 'swim'), 0);
  assert.equal(matchScore('swim', 'swim lessons'), 1);
  assert.equal(matchScore('les sw', 'swim lessons'), 2);
  assert.equal(matchScore('ball', 'basketball'), 3);
  assert.equal(matchScore('swim pool', 'swim lessons', 'city pool'), 4);
  assert.equal(matchScore('swim beach', 'swim lessons', 'city pool'), null);
  // Too short to look for inside words
  assert.equal(matchScore('al', 'basketball'), null);
  assert.equal(matchScore('', 'anything'), null);
});

test('nothing typed, or only punctuation, finds nothing', () => {
  const events = [event('a', 'Dentist', 2)];
  assert.deepEqual(find({ events }, ''), []);
  assert.deepEqual(find({ events }, ' … '), []);
});

test('upcoming events come soonest first, then past ones latest first', () => {
  const events = [
    event('past', 'Dentist', -20),
    event('later', 'Dentist', 20),
    event('recent', 'Dentist', -2),
    event('soon', 'Dentist checkup', 3),
  ];
  assert.deepEqual(ids({ events }, 'dentist'), ['later', 'soon', 'recent', 'past']);
  assert.deepEqual(ids({ events }, 'dent'), ['soon', 'later', 'recent', 'past']);
});

test('a repeating event is found once: its next occurrence, or else its last', () => {
  const soccer = (day: number) => event('soccer' + day, 'Soccer', day, { recurring: true, calendar: 'c1' });
  assert.deepEqual(ids({ events: [soccer(-6), soccer(15), soccer(8)] }, 'soccer'), ['soccer8']);
  assert.deepEqual(ids({ events: [soccer(-20), soccer(-6), soccer(-13)] }, 'soccer'), ['soccer-6']);
  // Other events with that name are still found
  assert.deepEqual(ids({ events: [soccer(8), event('final', 'Soccer', 9)] }, 'soccer'), ['soccer8', 'final']);
});

test('a name finds that person’s things, but not everything for everyone', () => {
  const events = [event('hers', 'Recital', 2, { people: ['p1'] }), event('all', 'Dinner out', 3)];
  const tasks = [task('t1', 'Trash', { who: 'p1' }), task('t2', 'Dishes', { who: 'p2' })];
  assert.deepEqual(ids({ events, tasks }, 'alex').sort(), ['hers', 't1']);
  assert.deepEqual(ids({ events, tasks }, 'trash alex'), ['t1']);
});

test('tasks come soonest first, undated after dated, done ones last', () => {
  const tasks = [
    task('done', 'Call bank'),
    task('whenever', 'Call bank'),
    task('whenever2', 'Call bank'),
    task('friday', 'Call bank', { due: '2026-12-04' }),
    task('late', 'Call bank', { due: '2026-11-28' }),
  ];
  const taskDone = [{ task: 'done', day: '2026-11-30', at: '2026-11-30T12:00:00Z', by: null }];
  assert.deepEqual(ids({ tasks, taskDone }, 'call'), ['late', 'friday', 'whenever', 'whenever2', 'done']);
});

test('lists and their items and headings are found; checked items last', () => {
  const lists = [
    {
      id: 'l1',
      title: 'Camping',
      emoji: '🏕️',
      items: [
        { id: 'i1', text: 'Tent poles', done: true },
        { id: 'i2', text: 'Tent', done: false },
        { id: 'h1', text: 'Tent things', done: false, heading: true },
      ],
    },
  ];
  assert.deepEqual(ids({ lists }, 'tent'), ['i2', 'h1', 'i1']);
  // The list's own name finds the list first, then what's on it
  assert.deepEqual(
    find({ lists }, 'camping').map((g) => g.kind),
    ['list', 'listItem'],
  );
});

test('recipes are found by ingredient, groceries only while they’re still to get', () => {
  assert.ok(ids({ recipes: SAMPLE_RECIPES }, 'ground beef').includes('tacos'));
  const g = { cat: 'Dairy', qty: 1, store: 's1', note: '' };
  const groceries = [
    { ...g, id: 'g1', name: 'milk', done: false },
    { ...g, id: 'g2', name: 'milk chocolate', done: true },
  ];
  assert.deepEqual(ids({ groceries }, 'milk'), ['g1']);
  assert.deepEqual(ids({ groceries }, 'corner'), ['g1']);
});

test('the kind with the best match comes first, unless it’s over with', () => {
  const recipes = [{ ...SAMPLE_RECIPES[0], id: 'r1', title: 'Taco' }];
  const tasks = [task('t1', 'Plan taco party')];
  assert.deepEqual(ids({ recipes, tasks }, 'taco'), ['r1', 't1']);
  const events = [event('old', 'Taco', -10)];
  assert.deepEqual(ids({ events, tasks }, 'taco'), ['t1', 'old']);
});

test('the news comes after everything else', () => {
  const news = [
    { id: 'n1', topic: 'top', source: 'Paper', title: 'Taco', summary: '', link: '', img: null, published: '' },
  ];
  assert.deepEqual(ids({ news, tasks: [task('t1', 'Plan taco party')] }, 'taco'), ['t1', 'n1']);
});

test('one typo in a word is close: a letter wrong, missing, extra or swapped, even the first', () => {
  const close = (typed: string, title: string, extra = '') => closeScore(typed, title, extra) !== null;
  for (const typed of ['chixken', 'chiken', 'chiccken', 'chickne', 'hcicken', 'vhicken', 'chickenn', 'chikc'])
    assert.ok(close(typed, 'baked chicken'), typed);
  // Each word can have one, or be right (the other text too, but only as typed)
  assert.ok(close('chocolat cokies', 'chocolate chip cookies'));
  assert.ok(close('chiken dinner', 'chicken bake', 'dinner'));
  assert.ok(!close('chiken dinnre', 'chicken bake', 'dinner'));
  // Two typos, or a typo past the start of a word
  assert.ok(!close('chkne', 'chicken'));
  assert.ok(!close('cihkcen', 'chicken'));
  assert.ok(!close('bsket', 'wastebasket'));
  // Four letters: only missing or swapped. Fewer, or with a number: exactly as typed.
  assert.ok(close('mlik', 'milk'));
  assert.ok(close('brea', 'bread'));
  assert.ok(close('bred', 'bread'));
  assert.ok(!close('silk', 'milk'));
  assert.ok(!close('mlk', 'milk'));
  assert.ok(!close('2026x', '2026'));
  assert.ok(!close('', 'milk'));
});

test('typos are found when asked for, ranked as usual within a kind', () => {
  const events = [event('past', 'Dentist', -2), event('later', 'Dentist', 20), event('soon', 'Dentist', 3)];
  const index = searchIndex({ ...base, events, tasks: [task('t1', 'Call dentist')] }, NOW);
  assert.deepEqual(search(index, 'dentsit'), []);
  assert.deepEqual(
    search(index, 'dentsit', closeScore).map((g) => g.found.map((f) => f.item.id)),
    [['soon', 'later', 'past'], ['t1']],
  );
});
