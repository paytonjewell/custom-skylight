// For a repeating task (or event): do this just this once, or every time? A short sheet with the two
// choices and Cancel, opened when a swipe or a drag would change something that repeats.
import type { ReactNode } from 'react';
import { closeSheet, openSheet } from '../../app/ui';
import { SheetHeader } from '../../ui/headers';

export function openScopeChoice(c: {
  kicker: string;
  title: ReactNode;
  one: string;
  all: string;
  onOne: () => void;
  onAll: () => void;
  /** The "every time" choice deletes something (shown in red) */
  danger?: boolean;
}): void {
  openSheet(
    () => (
      <div className="sheet-pad">
        <SheetHeader kicker={c.kicker} title={c.title} />
        <div className="sheet-actions">
          <button className="btn btn--ghost" onClick={closeSheet}>
            Cancel
          </button>
          <button
            className="btn btn--ghost"
            onClick={() => {
              closeSheet();
              c.onOne();
            }}
          >
            {c.one}
          </button>
          <button
            className={'btn ' + (c.danger ? 'btn--danger' : 'btn--solid')}
            onClick={() => {
              closeSheet();
              c.onAll();
            }}
          >
            {c.all}
          </button>
        </div>
      </div>
    ),
    { compact: true },
  );
}
