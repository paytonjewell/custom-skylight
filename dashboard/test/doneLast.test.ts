// Tests for doneLast (src/lib/list.ts): done items shown last in their section
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { doneLast } from '../src/lib/list.ts';

const item = (id: string, done = false) => ({ id, text: id, done });
const head = (id: string) => ({ id, text: id, done: false, heading: true });
const shown = (items: { id: string; text: string; done: boolean; heading?: boolean }[]) =>
  doneLast(items)
    .map((i) => i.id)
    .join(' ');

test('checked items go last, each group in its own order', () => {
  assert.equal(shown([item('a', true), item('b'), item('c', true), item('d')]), 'b d a c');
});

test('checked items stay in their section', () => {
  const items = [item('a', true), item('b'), head('H'), item('c', true), item('d'), head('I'), item('e')];
  assert.equal(shown(items), 'b a H d c I e');
});

test('empty sections and empty lists are fine', () => {
  assert.equal(shown([]), '');
  assert.equal(shown([item('a', true), head('H'), head('I')]), 'a H I');
});
