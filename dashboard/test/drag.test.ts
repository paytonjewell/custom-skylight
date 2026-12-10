// Tests for trackDrag (src/ui/drag.ts): when a press becomes a drag, its direction, and flicks
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { flicked, trackDrag } from '../src/ui/drag.ts';

test('a small move is still a tap; past the slop it takes the direction it moved most', () => {
  const d = trackDrag(100, 100, 0);
  assert.equal(d.move(104, 103, 10).axis, null);
  assert.equal(d.move(112, 103, 20).axis, 'x');
  // Locked: moving down later doesn't change it
  assert.equal(d.move(112, 160, 30).axis, 'x');
  assert.equal(trackDrag(0, 0, 0).move(3, -12, 10).axis, 'y');
});

test('sideways asks for a clearly sideways move', () => {
  assert.equal(trackDrag(0, 0, 0, { sideways: 1.2 }).move(10, 9, 10).axis, 'y');
  assert.equal(trackDrag(0, 0, 0, { sideways: 1.2 }).move(12, 9, 10).axis, 'x');
});

test("distances are in the element's own px when it's scaled on screen", () => {
  const d = trackDrag(0, 0, 0, { scale: 0.9 }).move(90, 0, 10);
  assert.equal(Math.round(d.dx), 100);
});

test('a quick move at the end is a flick; a slow one, or a short one, is not', () => {
  const quick = trackDrag(0, 0, 0);
  quick.move(10, 0, 100); // starts moving (after resting a while)
  quick.move(30, 0, 120);
  assert.ok(flicked(quick.move(50, 0, 140)));
  const slow = trackDrag(0, 0, 0);
  slow.move(10, 0, 0);
  assert.ok(!flicked(slow.move(60, 0, 500)));
  const short = trackDrag(0, 0, 0);
  short.move(9, 0, 0);
  assert.ok(!flicked(short.move(14, 0, 2)));
});
