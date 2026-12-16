import { DEFAULT_SITES, ORIGIN } from './config.js';

const $ = (id) => document.getElementById(id);
$('dashboard').href = ORIGIN;

let { person, sites } = await chrome.storage.local.get({ person: '', sites: DEFAULT_SITES });
let family = [];

const el = (tag, props) => Object.assign(document.createElement(tag), props);

function show(state) {
  const waiting = state.emergencyFrom > Date.now();
  $('status').textContent =
    state.problem ||
    (waiting
      ? `Emergency unlock starts at ${new Date(state.emergencyFrom).toLocaleTimeString([], { timeStyle: 'short' })}.`
      : state.locked
        ? `Locked. Still to do: ${state.remaining.join(', ')}`
        : 'Unlocked.');
}

/** Changes save as they're made */
async function save() {
  await chrome.storage.local.set({ person, sites });
  show(await chrome.runtime.sendMessage('check'));
}

function drawPeople() {
  $('people').replaceChildren(
    ...family.map((p) => {
      const button = el('button', { textContent: p.name, className: p.id === person ? 'on' : '' });
      button.addEventListener('click', () => {
        person = p.id;
        drawPeople();
        save();
      });
      return button;
    }),
  );
}

function drawSites() {
  const query = $('site').value.trim().toLowerCase();
  $('sites').replaceChildren(
    ...sites
      .filter((s) => s.includes(query))
      .map((site) => {
        const row = el('li', {});
        const remove = el('button', { textContent: 'Remove', ariaLabel: `Remove ${site}` });
        remove.addEventListener('click', () => {
          sites = sites.filter((s) => s !== site);
          drawSites();
          save();
        });
        row.append(el('span', { textContent: site }), remove);
        return row;
      }),
  );
}

$('site').addEventListener('input', drawSites);
$('add').addEventListener('submit', (event) => {
  event.preventDefault();
  const site = $('site').value.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(site)) return;
  if (!sites.includes(site)) sites = [site, ...sites];
  $('site').value = '';
  drawSites();
  save();
});
$('emergency').addEventListener('click', async () => show(await chrome.runtime.sendMessage('emergency')));

drawSites();
try {
  const res = await fetch(ORIGIN + '/api/family', { credentials: 'include' });
  if (!res.ok) throw new Error();
  const answer = await res.json();
  family = (Array.isArray(answer) ? answer : answer.people).filter((p) => p.tasks !== false && !p.pet);
  drawPeople();
} catch {
  $('people').textContent = 'Sign in to the dashboard first.';
}
show(await chrome.runtime.sendMessage('check'));
