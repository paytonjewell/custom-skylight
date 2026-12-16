// Shapes of everything the dashboard shows, as the Worker + D1 API sends them.
import type { Repeat } from '../lib/repeat';

export interface Person {
  id: string;
  name: string;
  /** Palette slot 0–4; each theme defines the colour for each slot (css/tokens.css). 0 = Family. */
  tone: number;
  /** A colour of its own ('#rrggbb') in place of the palette slot (a calendar that's no one's) */
  color?: string;
  age?: number;
  pet?: boolean;
  /** false: on the calendar only (no task column, ring or task picker), e.g. a baby */
  tasks?: false;
  /** false: for tasks only (not on the calendar or in "everyone"), e.g. a "Dashboard" to-do list */
  calendar?: false;
  /** The configured name still used by existing calendar titles after a display name change */
  calendarName?: string;
}

export interface ProfileSettings {
  name: string;
  tone: number;
  tasks: boolean;
  calendar: boolean;
}

export interface AdminDevice {
  id: string;
  name: string;
  createdAt: string;
  lastSeen: string;
  current: boolean;
}

export interface AdminInfo {
  devices: AdminDevice[];
  people: Person[];
  unlockedForMs: number;
}

export interface CalEvent {
  id: string;
  title: string;
  start: Date;
  end: Date;
  /** Person ids */
  people: string[];
  /** Shown before the title, where there is one */
  emoji?: string;
  /** From a calendar that's no one's (birthdays, a team's games): its colour ('#rrggbb'). Shown for everyone. */
  color?: string;
  allDay?: boolean;
  loc?: string;
  /** Minutes of driving before the event */
  travel?: number;
  notes?: string;
  /** From Google: the dashboard's id for its calendar, and Google's id for the event */
  calendar?: string;
  gid?: string;
  /** One occurrence of a repeating Google event (edits change just this one) */
  recurring?: boolean;
  /** A task shown on the calendar ("Show on calendar"): tapping it checks it off */
  task?: { id: string; day: string; done: boolean };
  /** Its phone reminder, in minutes before it starts (EventRecord.remind) */
  remind?: number;
  /** The list that goes with it (EventRecord.list) */
  list?: string;
}

/** A Google account connected to the dashboard */
export interface GoogleAccount {
  id: string;
  email: string;
  /** Google stopped accepting it (password changed, access removed): connect it again */
  error: boolean;
}

/** One of a Google account's calendars */
export interface Calendar {
  id: string;
  account: string;
  name: string;
  /** Its colour ('#rrggbb'): chosen on the dashboard, or Google's */
  color: string;
  /** Whose it is: a person id, 'family' (everyone), or 'none' (no one's: shown in its own colour) */
  person: string;
  /** Names in an event's title decide whose it is ("Jacob dentist" is Jacob's); `person` is for the rest */
  byName: boolean;
  /** New events go on this one */
  isDefault: boolean;
  /** Shown on its events that have no emoji of their own ('' for none) */
  emoji: string;
  /** Google's holidays calendar: each holiday gets a fitting emoji (src/data/holidays.ts) */
  holidays: boolean;
  shown: boolean;
  /** Events can be added and changed (not a read-only or shared-view calendar) */
  writable: boolean;
}

/** An event as the Worker keeps it. Times are Google's: 'YYYY-MM-DD' (all day; end is the day
 * after) or an RFC 3339 time. */
export interface EventRecord {
  id: string;
  calendar: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
  location: string;
  notes: string;
  recurring: boolean;
  /** One occurrence of a repeating event: Google's id for the whole series (to change or delete all of it) */
  series?: string;
  /** People chosen for it on the dashboard (person ids, or ['family']); else whose it is comes from its calendar */
  people?: string[];
  /** This calendar only has a guest's copy; the event belongs to another calendar */
  guest?: boolean;
  /** Emoji chosen for it on the dashboard */
  emoji?: string;
  /**
   * A phone reminder this many minutes before it starts (to its people's phones; everyone's for a
   * family event or one that's no one's). All day: before midnight that day, so -480 is 8 AM on the
   * day and 360 is 6 PM the day before. null on an edit takes it off.
   */
  remind?: number | null;
  /** The checklist (Lists screen) that goes with it, by id; null on an edit takes it off */
  list?: string | null;
}

/** Part of the day a task belongs to (its group on the Tasks screen) */
export type Slot = 'morning' | 'afternoon' | 'evening' | 'anytime';

/** The focus lock (GET /api/gate): locked while a person has must-do tasks left today */
export interface Gate {
  locked: boolean;
  day: string;
  /** Titles of the must-do tasks still to do */
  remaining: string[];
}

/**
 * A task: anything someone needs to do, once or on a repeat (dishes, "Get Appa's meds" monthly,
 * "Call the plumber"). Habits are tasks with `habit` on: they get streaks and sit in the habits panel.
 */
export interface Task {
  id: string;
  title: string;
  /** '' = none (the row shows a dot) */
  emoji: string;
  /** Person id, or 'any' */
  who: string;
  /** null = once */
  repeat: Repeat | null;
  /** For a one-off: the day it's due ('YYYY-MM-DD'), or null for "whenever" */
  due: string | null;
  slot: Slot;
  /** 'HH:MM', optional */
  time: string | null;
  habit: boolean;
  onCalendar: boolean;
  /** 'HH:MM' to send a reminder (phones), and the people who get it */
  remind: string | null;
  notify: string[];
  /** The list item this is a reminder for (Lists screen), if any */
  listId: string | null;
  listItemId: string | null;
  /** ISO time it was made */
  created: string;
  /** Anything else to know about it (absent or '' for none) */
  notes?: string;
  /** The room it's a chore in (Room id); absent or null: not a chore */
  room?: string | null;
  /** Has to be done the day it's due: the focus lock stays on until it is (worker/gate.ts) */
  must?: boolean;
  /** Steps, in order: they share its schedule, and checking off the last one completes it */
  steps?: Step[];
  /** Its place in its group, when dragged into one (lower first); null/absent: the usual order */
  position?: number | null;
}

/**
 * One occurrence of a repeating task changed on its own ("just this one"): skipped, moved to another
 * day, or given to someone else, another part of the day, time or reminder. Its title and emoji
 * always come from the task. Unset fields keep the task's.
 */
export interface TaskChange {
  task: string;
  /** The due day it's an occurrence for ('YYYY-MM-DD'); checking it off counts for this day */
  day: string;
  /** Not due this time */
  skip?: boolean;
  /** Shows on this day instead */
  moveTo?: string;
  who?: string;
  slot?: Slot;
  time?: string | null;
  remind?: string | null;
  notify?: string[];
}

/** One completion of a task */
export interface TaskDone {
  task: string;
  /** The due day it counts for ('YYYY-MM-DD'); for a one-off, the day it was done */
  day: string;
  /** ISO time it was checked off */
  at: string;
  /** Person id, if known */
  by: string | null;
}

export interface GroceryStore {
  id: string;
  name: string;
  /** Shorter name where space is tight (the store switcher on phones) */
  short?: string;
}

export interface Grocery {
  id: string;
  name: string;
  cat: string;
  qty: number;
  store: string;
  done: boolean;
  note: string;
}

/** One line of a checklist. A heading groups the lines under it (e.g. a person on a gift list). */
export interface ListItem {
  id: string;
  text: string;
  done: boolean;
  heading?: boolean;
}

// ---------------------------------------------------------------- Christmas planning (worker/christmas.ts)

/** Where a gift is at: still to buy, then ordered, received and wrapped */
export type GiftStatus = 'idea' | 'ordered' | 'received' | 'wrapped';

/** A Christmas get-together (e.g. Christmas Eve at Grandma's): each gift is given at one */
export interface XmasEvent {
  id: string;
  name: string;
}
/** A family group (e.g. Mom's side), which bands the people on the page */
export interface XmasGroup {
  id: string;
  name: string;
}
/** Someone we buy for (not a dashboard profile) */
export interface XmasPerson {
  id: string;
  name: string;
  /** Their family group, if any */
  group?: string;
  /** The events they'll be at (ids); absent for all of them */
  events?: string[];
}
export interface Gift {
  id: string;
  person: string;
  title: string;
  status: GiftStatus;
  /** The event it's given at, once chosen */
  event?: string;
  /** Its picture's version (served at /media/gifts/<id>/<image>) */
  image?: string;
}
/** GET /api/christmas, everything in display order */
export interface Christmas {
  events: XmasEvent[];
  groups: XmasGroup[];
  people: XmasPerson[];
  gifts: Gift[];
}

/** A list someone made on the Lists screen. (The pinned grocery list is separate: `groceries`.) */
export interface Checklist {
  id: string;
  title: string;
  emoji: string;
  /** In the order people drag them into; shown with checked items last in their section (doneLast) */
  items: ListItem[];
}

export type WxCond = 'sun' | 'moon' | 'partly' | 'cloud' | 'rain' | 'snow' | 'fog' | 'storm';

/** Weather at home (worker/weather.ts, from Open-Meteo). °F and mph. */
export interface Weather {
  place: string;
  /** The day the hourly lists start at midnight of ('YYYY-MM-DD') */
  day: string;
  /** When it was fetched (ISO) */
  updated: string;
  /** Conditions now: temperature, condition, feels-like temperature */
  now: { t: number; c: WxCond; feels: number };
  /** Today's high and low */
  hi: number;
  lo: number;
  humidity: number;
  dew: number;
  /** Today's highest UV index */
  uv: number;
  wind: number;
  gust: number;
  windDir: string;
  /** Today's, 'HH:MM' */
  sunrise: string;
  sunset: string;
  /** Phase, % lit, and the days of the next full and new moons ('YYYY-MM-DD') */
  moon: { phase: string; lit: number; waxing: boolean; full: string; new: string };
  /** Each day from today (d = days from today, 0–7) */
  daily: { d: number; c: WxCond; hi: number; lo: number; p: number }[];
  /** Hourly from midnight of `day` (today and tomorrow, 48): temperature, condition, precipitation chance */
  t: number[];
  c: WxCond[];
  p: number[];
}

/** One line of a recipe's ingredients */
export interface Ingredient {
  /** Amount for the recipe's servings (null: "to taste", "a handful") */
  qty: number | null;
  /** 'cup', 'tbsp', 'lb', 'can'… or '' for a count ("2 eggs") */
  unit: string;
  /** As it goes on the grocery list ("ground beef") */
  name: string;
  /** How it's used ("diced", "shredded") */
  note?: string;
  /** Usually in the cupboard (salt, oil): not added to groceries unless picked */
  pantry?: boolean;
  /** Nice to have (a topping, "to serve"): not needed to make it */
  optional?: boolean;
}

/** Something on hand in the kitchen */
export interface InventoryItem {
  id: string;
  name: string;
  /** Pantry, Fridge or Freezer (src/data/kitchen.ts) */
  place: string;
  qty: number;
  note: string;
}

/** A recipe (kept by the Worker, worker/kitchen.ts; it starts with src/data/recipeSamples.ts) */
export interface Recipe {
  id: string;
  title: string;
  emoji: string;
  /** Palette slot for its card (1–4) */
  tone: number;
  /** e.g. Dinner, Breakfast, Kids' pick, Baking */
  tags: string[];
  /** Hands-on plus cooking, start to finish */
  minutes: number;
  servings: number;
  ingredients: Ingredient[];
  steps: string[];
  notes?: string;
  favorite: boolean;
  /** Last time it was cooked ('YYYY-MM-DD') */
  made?: string;
  /** The web page it was imported from */
  source?: string;
  /** Its own picture, shown instead of the emoji: the image's version (src/views/recipes/RecipeArt.tsx) */
  image?: string;
}

/** A photo stored by the Worker (R2 + D1); served at /media/<id>/full and /media/<id>/thumb */
export interface Photo {
  id: string;
  w: number;
  h: number;
  /** Orientation: landscape / portrait */
  o: 'l' | 'p';
  /** When it was taken (ISO), from the photo's EXIF when available */
  taken: string | null;
  /** Name of the device that added it */
  by: string | null;
  /** When it was added (ISO) */
  added: string;
}

export interface Verse {
  ref: string;
  text: string;
  /** Translation ('NLT'); the built-in ones are KJV */
  version?: string;
}

/** A story from one of the news feeds (worker/news), served by GET /api/news */
export interface NewsStory {
  id: string;
  topic: string;
  /** Outlet, e.g. "Fox News" */
  source: string;
  title: string;
  /** A sentence or two; may be empty */
  summary: string;
  /** The full article on the outlet's site */
  link: string;
  /** Image URL on the outlet's site, if the feed has one */
  img: string | null;
  /** ISO time it was published */
  published: string;
}

export interface Data {
  people: Person[];
  family: Person;
  ALL: string[];
  /** What the calendar shows: Google's events (none until an account is connected) */
  events: CalEvent[];
  /** Google events as the Worker keeps them */
  eventRecords: EventRecord[];
  calendars: Calendar[];
  googleAccounts: GoogleAccount[];
  /** The server has Google's OAuth client set up (null: not loaded yet) */
  googleConfigured: boolean | null;
  tasks: Task[];
  /** Completions, newest last (the Worker sends about the last year) */
  taskDone: TaskDone[];
  /** Occurrences of repeating tasks changed on their own */
  taskChanges: TaskChange[];
  /** Rooms chores belong to, in order */
  rooms: Room[];
  /** Steps checked off on tasks not finished yet */
  stepDone: StepDone[];
  stores: GroceryStore[];
  catOrder: Record<string, string[]>;
  groceries: Grocery[];
  /** Starter aisle guesses: [name, aisle] (src/data/grocery.ts) */
  catalog: [string, string][];
  /** Names added before and the aisle each was last in, most used first (from the Worker) */
  groceryNames: [string, string][];
  usuals: string[];
  lists: Checklist[];
  /** Christmas planning */
  christmas: Christmas;
  /** null until it has loaded once (or when home isn't set: worker/home.ts) */
  weather: Weather | null;
  photos: Photo[];
  recipes: Recipe[];
  /** Dinner plan: day ('YYYY-MM-DD') → recipe id */
  mealPlan: Record<string, string>;
  /** What's in the kitchen */
  inventory: InventoryItem[];
  /** Where each name (lowercase) was last kept: [name, place] */
  inventoryNames: [string, string][];
  /** Kitchen data has loaded from the Worker */
  kitchenLoaded: boolean;
  /** Taught matches: [core of a name, core it counts as] (src/data/names.ts) */
  foodAliases: [string, string][];
  /** Built-in verses (KJV), used when today's can't be loaded */
  verses: Verse[];
  /** Today's verse of the day (worker/weather.ts) */
  verse: Verse | null;
  news: NewsStory[];
  /** [id, label] */
  newsTopics: [string, string][];
}

// ------------------------------------------------------------ API answers
// What the Worker sends (worker/*.ts builds them with these types) and the app reads (src/data/api.ts)

/** GET /api/news */
export interface NewsInfo {
  topics: [string, string][];
  /** When the Worker last refreshed the feeds */
  updated: string;
  stories: NewsStory[];
}

/** GET /api/groceries: the list, and every name added before with its aisle */
export interface GroceriesInfo {
  items: Grocery[];
  known: [string, string][];
}

/** GET /api/tasks */
export interface TasksInfo {
  tasks: Task[];
  done: TaskDone[];
  changes: TaskChange[];
  rooms: Room[];
  stepDone: StepDone[];
}

/** One step of a task */
export interface Step {
  id: string;
  title: string;
}

/** A step checked off, for the task's due day it counts for (while the task isn't done yet) */
export interface StepDone {
  task: string;
  step: string;
  day: string;
}

/** A room or area of the home that chores belong to (the House screen), in the order they show */
export interface Room {
  id: string;
  name: string;
  emoji: string;
}

/** GET /api/events */
export interface EventsInfo {
  events: EventRecord[];
}

/** POST /api/recipes/import: what the app's form is filled with */
export interface ImportedRecipe {
  title: string;
  ingredients: string[];
  steps: string[];
  minutes: number | null;
  servings: number | null;
  tags: string[];
  source: string;
}

/** GET /api/kitchen */
/** PUT /api/recipes/:id/image: the new picture's version (Recipe.image) */
export interface RecipeImage {
  image: string;
}

export interface KitchenInfo {
  recipes: Recipe[];
  plan: Record<string, string>;
  inventory: InventoryItem[];
  names: [string, string][];
  aliases: [string, string][];
}

/** GET /api/calendars */
export interface CalendarInfo {
  /** The server has Google's OAuth client set up */
  configured: boolean;
  accounts: GoogleAccount[];
  calendars: Calendar[];
}
/** Changes to an event; times change together. `calendar` moves it. */
export type EventChange = Partial<
  Pick<
    EventRecord,
    'title' | 'start' | 'end' | 'allDay' | 'location' | 'notes' | 'calendar' | 'people' | 'emoji' | 'remind' | 'list'
  >
>;
/** How a repeating event repeats (GET /api/events/:calendar/:series/repeat) */
export interface EventRepeat {
  /** Its RRULE line, or null when it has none */
  rrule: string | null;
  /** When the series starts: 'YYYY-MM-DD' (all day) or an RFC 3339 time */
  start: string;
}

/** Calendar settings (worker/google.ts editCalendar) */
export type CalendarChange = Partial<Pick<Calendar, 'person' | 'byName' | 'color' | 'isDefault' | 'emoji' | 'shown'>>;

/** GET /api/push: the key to subscribe with, people with reminders on, and this device's phones */
export interface PushInfo {
  key: string;
  people: string[];
  mine: { endpoint: string; person: string }[];
}

/** GET /api/app: the newest build of the phone app (worker/app.ts), or null before the first */
export interface AppRelease {
  /** Android's versionCode: higher is newer (the git commit count it was built from) */
  versionCode: number;
  versionName: string;
  /** Bytes */
  size: number;
  /** ISO time it was published */
  uploaded: string;
}

/** GET /api/widget/tasks?person=…: one person's tasks for today, ready to draw (the phone app's widget) */
export interface WidgetTasks {
  person: { id: string; name: string; tone: number };
  /** Today, in the household's time zone ('YYYY-MM-DD') */
  day: string;
  /** In the shown sections (the widget's settings) */
  done: number;
  total: number;
  /** Habits first, then the parts of the day, as on the Tasks screen; only the tasks `show` lets
   * through, done ones last; empty groups left out */
  groups: { label: string; items: WidgetTask[] }[];
}
export interface WidgetTask {
  id: string;
  title: string;
  emoji: string;
  done: boolean;
  overdue: boolean;
  /** The small line under the title ("Every day", "Overdue · Mon", "🛒 Groceries"), or '' */
  note: string;
}
