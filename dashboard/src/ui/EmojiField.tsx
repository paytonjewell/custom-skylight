// An emoji box that takes its emoji from the device's own keyboard: Gboard's emoji panel on the frame
// and phones, the Character Viewer on a Mac (Fn+E or ⌃⌘Space). The box shows the emoji; over it is a
// text field you can't see, holding the same emoji, selected when it takes the focus. An emoji typed
// into it replaces the old one and the keyboard closes. Letters are ignored. With `clearable`, deleting
// the emoji leaves none. The box's size and look come from `className`.
import type { ReactNode } from 'react';
import { addedEmoji } from '../lib/emoji';
import { Icon } from './Icon';
import css from './EmojiField.module.css';

export function EmojiField({
  emoji,
  onEmoji,
  fallback,
  clearable,
  label,
  className,
}: {
  emoji: string;
  /** The chosen emoji, or '' for none */
  onEmoji: (emoji: string) => void;
  /** Shown when there's no emoji (else a smiley) */
  fallback?: ReactNode;
  clearable?: boolean;
  label: string;
  className?: string;
}) {
  return (
    <label className={css.field + (className ? ' ' + className : '')}>
      <span aria-hidden="true">{emoji || fallback || <Icon name="smile" size={28} />}</span>
      <input
        // A new emoji starts the field over with it
        key={emoji}
        className={css.input}
        defaultValue={emoji}
        aria-label={label}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        enterKeyHint="done"
        // Selected, so the next emoji replaces it and deleting removes it
        onFocus={(e) => e.currentTarget.select()}
        onInput={(e) => {
          const field = e.currentTarget;
          if (!field.value) {
            if (clearable && emoji) onEmoji('');
            return;
          }
          const picked = addedEmoji(field.value, emoji);
          if (picked === null) return;
          field.blur();
          if (picked !== emoji) onEmoji(picked);
        }}
        // Whatever else was typed goes
        onBlur={(e) => {
          e.currentTarget.value = emoji;
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur();
        }}
      />
      {/* A page can't open a Mac's emoji panel, so say how (shown only with a mouse, while waiting) */}
      <span className={css.hint} aria-hidden="true">
        ⌃⌘Space for emoji
      </span>
    </label>
  );
}
