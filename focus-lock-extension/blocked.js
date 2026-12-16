import { ORIGIN } from './config.js';

const list = document.getElementById('list');
const button = document.getElementById('again');
document.getElementById('dashboard').href = ORIGIN + '/#tasks';

async function refresh() {
  const state = await chrome.runtime.sendMessage('check');
  list.replaceChildren(
    ...state.remaining.map((title) => Object.assign(document.createElement('li'), { textContent: title })),
  );
  if (!state.locked) {
    document.querySelector('h1').textContent = 'Unlocked. Nice work.';
    document.querySelector('.label').hidden = true;
    button.hidden = true;
  }
}
button.addEventListener('click', refresh);
refresh();
