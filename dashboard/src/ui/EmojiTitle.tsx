// The top of the add/edit sheets (tasks, events, recipes, rooms): an emoji box beside a big title field.
// The emoji comes from the device's emoji keyboard (./EmojiField); with `clearable`, deleting it leaves none.
import type { ReactNode } from 'react';
import { EmojiField } from './EmojiField';
import css from './EmojiTitle.module.css';

export function EmojiTitle({
  emoji,
  onEmoji,
  fallback,
  clearable,
  title,
  onTitle,
  placeholder,
  autoFocus,
  invalid,
  enterKeyHint = 'done',
}: {
  emoji: string;
  /** The chosen emoji, or '' for none */
  onEmoji: (emoji: string) => void;
  /** Shown in the box when there's no emoji (else a smiley) */
  fallback?: ReactNode;
  clearable?: boolean;
  title: string;
  onTitle: (title: string) => void;
  placeholder: string;
  autoFocus?: boolean;
  /** Marked as needing a title (after trying to save without one) */
  invalid?: boolean;
  enterKeyHint?: 'done' | 'next';
}) {
  return (
    <div className={css.row}>
      <EmojiField
        className={css.emoji}
        emoji={emoji}
        onEmoji={onEmoji}
        fallback={fallback}
        clearable={clearable}
        label={emoji ? 'Change emoji' : 'Add an emoji'}
      />
      <input
        className={css.title + (invalid ? ' ' + css.isMissing : '')}
        placeholder={placeholder}
        aria-label={placeholder}
        value={title}
        autoFocus={autoFocus}
        enterKeyHint={enterKeyHint}
        onChange={(e) => onTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && enterKeyHint === 'done') e.currentTarget.blur();
        }}
      />
    </div>
  );
}
