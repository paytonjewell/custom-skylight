// Tests for timers as data (src/lib/timers.ts): time left, names, which one shows, what's saved
import { test } from 'vitest';
import assert from 'node:assert/strict';
import {
  clockText,
  fractionLeft,
  labelTaken,
  lengthText,
  msLeft,
  nextLabel,
  parseTimers,
  soonest,
  type Timer,
} from '../src/lib/timers.ts';

const timer = (p: Partial<Timer>): Timer => ({
  id: p.label ?? 'x',
  label: 'Timer',
  secs: 600,
  end: null,
  left: 600_000,
  done: null,
  ...p,
});

test('time left: running counts down to 0, paused holds, done is 0', () => {
  assert.equal(msLeft(timer({ end: 10_000 }), 4_000), 6_000);
  assert.equal(msLeft(timer({ end: 10_000 }), 12_000), 0);
  assert.equal(msLeft(timer({ left: 90_000 }), 999_999), 90_000);
  assert.equal(msLeft(timer({ end: 10_000, done: 10_000 }), 4_000), 0);
  assert.equal(fractionLeft(timer({ secs: 100, end: 50_000 }), 0), 0.5);
  // A minute more than it was set for doesn't overfill the pie
  assert.equal(fractionLeft(timer({ secs: 60, left: 120_000 }), 0), 1);
});

test('names are unique ignoring case; unnamed ones count up', () => {
  const list = [timer({ label: 'Pizza' }), timer({ label: 'Timer' })];
  assert.equal(labelTaken(list, ' pizza '), true);
  assert.equal(labelTaken(list, 'Pasta'), false);
  assert.equal(nextLabel([]), 'Timer');
  assert.equal(nextLabel(list), 'Timer 2');
  assert.equal(nextLabel([...list, timer({ label: 'timer 2' })]), 'Timer 3');
});

test('clock and length words', () => {
  assert.equal(clockText(245_000), '4:05');
  assert.equal(clockText(244_100), '4:05'); // rounded up
  assert.equal(clockText(0), '0:00');
  assert.equal(clockText(3_600_000), '1:00:00');
  assert.equal(lengthText(45), '45 sec');
  assert.equal(lengthText(300), '5 min');
  assert.equal(lengthText(95), '1 min 35 sec');
  assert.equal(lengthText(3600), '1 hr');
  assert.equal(lengthText(5400), '1 hr 30 min');
});

test('the one shown first: ringing, then ending soonest, then paused', () => {
  const paused = timer({ label: 'Paused' });
  const later = timer({ label: 'Later', end: 50_000 });
  const sooner = timer({ label: 'Sooner', end: 20_000 });
  const ringing = timer({ label: 'Ringing', end: 1, done: 1 });
  assert.equal(soonest([paused, later, sooner], 0)?.label, 'Sooner');
  assert.equal(soonest([paused, later, ringing], 0)?.label, 'Ringing');
  assert.equal(soonest([paused], 0)?.label, 'Paused');
  assert.equal(soonest([], 0), undefined);
});

test('saved timers: kept if they look right, else dropped', () => {
  const good = timer({ label: 'Eggs', end: 5 });
  assert.deepEqual(parseTimers(JSON.stringify([good, { id: 'bad', label: 'No length' }])), [good]);
  assert.deepEqual(parseTimers('not json'), []);
  assert.deepEqual(parseTimers('{}'), []);
});
