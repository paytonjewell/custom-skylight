// Asks the dashboard whether must-do tasks are left (GET /api/gate) and blocks the listed sites while
// they are. It uses this browser's dashboard sign-in, so there's no key to set up.
import { DEFAULT_SITES, EMERGENCY_OPEN, EMERGENCY_WAIT, ORIGIN } from './config.js';

const settings = () =>
  chrome.storage.local.get({ person: '', sites: DEFAULT_SITES, locked: false, remaining: [], problem: '', emergencyFrom: 0 });

const matches = (url, sites) => {
  try {
    const host = new URL(url).hostname;
    return sites.some((s) => host === s || host.endsWith('.' + s));
  } catch {
    return false;
  }
};

async function check() {
  const { person } = await settings();
  if (!person) {
    await chrome.storage.local.set({ locked: false, remaining: [], problem: 'Choose whose tasks to follow.' });
  } else {
    try {
      const res = await fetch(`${ORIGIN}/api/gate?person=${encodeURIComponent(person)}`, {
        credentials: 'include',
        cache: 'no-store',
      });
      if (!res.ok) throw new Error(res.status === 401 ? 'Sign in to the dashboard in this browser.' : `Error ${res.status}`);
      const { locked, remaining } = await res.json();
      await chrome.storage.local.set({ locked, remaining, problem: '' });
    } catch (e) {
      // The last answer stands, so going offline doesn't unlock anything
      await chrome.storage.local.set({ problem: e.message });
    }
  }
  await apply();
}

async function apply() {
  const { locked, sites, emergencyFrom } = await settings();
  const now = Date.now();
  const on = locked && !(now >= emergencyFrom && now < emergencyFrom + EMERGENCY_OPEN);
  await chrome.declarativeNetRequest.updateDynamicRules({
    // Always the same one rule, so two checks running at once can't add it twice
    removeRuleIds: [1],
    addRules:
      on && sites.length
        ? [
            {
              id: 1,
              action: { type: 'redirect', redirect: { extensionPath: '/blocked.html' } },
              condition: { requestDomains: sites, resourceTypes: ['main_frame'] },
            },
          ]
        : [],
  });
  chrome.action.setBadgeText({ text: on ? 'ON' : '' });
  if (!on) return;
  // Tabs that were already open
  for (const tab of await chrome.tabs.query({})) {
    if (tab.url && matches(tab.url, sites)) chrome.tabs.update(tab.id, { url: chrome.runtime.getURL('blocked.html') });
  }
}

const start = () => {
  chrome.alarms.create('check', { periodInMinutes: 0.5 });
  check();
};
chrome.runtime.onInstalled.addListener(start);
chrome.runtime.onStartup.addListener(start);
chrome.alarms.onAlarm.addListener(check);

chrome.runtime.onMessage.addListener((message, _sender, reply) => {
  (async () => {
    if (message === 'emergency') {
      const { emergencyFrom } = await settings();
      if (Date.now() >= emergencyFrom + EMERGENCY_OPEN)
        await chrome.storage.local.set({ emergencyFrom: Date.now() + EMERGENCY_WAIT });
    }
    await check();
    reply(await settings());
  })();
  return true;
});
