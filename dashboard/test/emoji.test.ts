// Tests for addedEmoji (src/lib/emoji.ts): which emoji an emoji field keeps
import { test } from 'vitest';
import assert from 'node:assert/strict';
import { addedEmoji } from '../src/lib/emoji.ts';

test('a new emoji replaces the old one, on either side of it', () => {
  assert.equal(addedEmoji('🍕', ''), '🍕');
  assert.equal(addedEmoji('😀🍕', '😀'), '🍕');
  assert.equal(addedEmoji('🍕😀', '😀'), '🍕');
});

test('an emoji is kept whole: skin tones, families, flags and keycaps', () => {
  assert.equal(addedEmoji('👍🏽', ''), '👍🏽');
  assert.equal(addedEmoji('👨‍👩‍👧', '📝'), '👨‍👩‍👧');
  assert.equal(addedEmoji('🇨🇦', ''), '🇨🇦');
  assert.equal(addedEmoji('1️⃣', ''), '1️⃣');
});

test('letters are ignored, and picking the same emoji again keeps it', () => {
  assert.equal(addedEmoji('a', '😀'), null);
  assert.equal(addedEmoji('😀a', '😀'), null);
  assert.equal(addedEmoji('', '😀'), null);
  assert.equal(addedEmoji('😀😀', '😀'), '😀');
});
