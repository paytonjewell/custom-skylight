import { DEFAULT_SITES, ORIGIN } from './config.js';

const $ = (id) => document.getElementById(id);
$('dashboard').href = ORIGIN;

function show(state) {
  const waiting = state.emergencyFrom > Date.now();
  $('status').textContent =
    state.problem ||
    (waiting
      ? `Emergency unlock starts at ${new Date(state.emergencyFrom).toLocaleTimeString()}.`
      : state.locked
        ? `Locked. To do: ${state.remaining.join(', ')}`
        : 'Unlocked.');
}

const saved = await chrome.storage.local.get({ person: '', sites: DEFAULT_SITES });
$('sites').value = saved.sites.join('\n');
try {
  const res = await fetch(ORIGIN + '/api/family', { credentials: 'include' });
  if (!res.ok) throw new Error();
  const family = await res.json();
  const people = (Array.isArray(family) ? family : family.people).filter((p) => p.tasks !== false);
  $('person').append(new Option('Choose…', ''), ...people.map((p) => new Option(p.name, p.id)));
  $('person').value = saved.person;
} catch {
  $('person').append(new Option('Sign in to the dashboard first', saved.person));
}

$('save').addEventListener('click', async () => {
  const sites = $('sites')
    .value.split('\n')
    .map((s) => s.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0])
    .filter((s) => /^[a-z0-9.-]+\.[a-z]{2,}$/.test(s));
  $('sites').value = sites.join('\n');
  await chrome.storage.local.set({ person: $('person').value, sites });
  show(await chrome.runtime.sendMessage('check'));
});
$('emergency').addEventListener('click', async () => show(await chrome.runtime.sendMessage('emergency')));
show(await chrome.runtime.sendMessage('check'));
