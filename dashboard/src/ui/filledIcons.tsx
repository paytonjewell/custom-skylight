// Filled versions of the screen icons, for the chosen screen on the rail and the phone tab bar (as iOS
// swaps a tab's symbol for its .fill version). Drawn over Lucide's shapes: `f` parts are solid, and the
// details are cut out of them (`k` lines, `kf` shapes) in --knock, the colour of whatever is behind
// the icon (the rail's tile, the tab bar's pill). Styles in css/base.css (.i--solid).
import type { ReactNode } from 'react';
import type { IconName } from './icons';

export const FILLED: Partial<Record<IconName, ReactNode>> = {
  home: (
    <>
      <path
        className="f"
        d="M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"
      />
      <path className="kf" d="M9.5 22.5V15a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v7.5z" />
    </>
  ),
  calendar: (
    <>
      <rect className="f" x="3" y="3" width="18" height="18" rx="2" />
      <path className="k" d="M3 9h18" />
      <path className="kf" d="M7 13h2v2H7zM11 13h2v2h-2zM15 13h2v2h-2zM7 17h2v2H7zM11 17h2v2h-2z" />
    </>
  ),
  tasks: (
    <>
      <rect className="f" x="3" y="3" width="18" height="18" rx="2.5" />
      <path className="k" d="m8 12 3 3 5-6" />
    </>
  ),
  list: (
    <>
      <rect className="f" x="3" y="3.5" width="7" height="7" rx="1.5" />
      <rect className="f" x="3" y="13.5" width="7" height="7" rx="1.5" />
      <path className="k" d="m5 7 1.5 1.5 2-2.5M5 17l1.5 1.5 2-2.5" />
      <path d="M14 7h7M14 17h7" />
    </>
  ),
  recipe: (
    <>
      <path
        className="f"
        d="M6 12.65c0-.457-.316-.844-.727-1.041A4 4 0 017.52 4.034a1.53 1.53 0 001.367-.547 4 4 0 016.225 0 1.53 1.53 0 001.367.547 4 4 0 012.248 7.575c-.411.197-.727.584-.727 1.04V19a2 2 0 01-2 2H8a2 2 0 01-2-2z"
      />
      <path className="k" d="M6 16h12" />
    </>
  ),
  gift: (
    <>
      <rect className="f" x="3" y="7" width="18" height="4" rx="1" />
      <path className="f" d="M20 11v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8z" />
      <path d="M7.5 7a1 1 0 0 1 0-5A4.8 8 0 0 1 12 7a4.8 8 0 0 1 4.5-5 1 1 0 0 1 0 5" />
      <path className="k" d="M12 7v14M3 11.5h18" />
    </>
  ),
  news: (
    <>
      <path className="f" d="M8 2h12a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H4a2 2 0 0 0 2-2V4a2 2 0 0 1 2-2z" />
      <path d="M6 20a2 2 0 0 1-4 0v-9a2 2 0 0 1 2-2h2" />
      <rect className="kf" x="10" y="6" width="8" height="4" rx="1" />
      <path className="k" d="M15 18h-5M18 14h-8" />
    </>
  ),
  photo: (
    <>
      <rect className="f" x="3" y="3" width="18" height="18" rx="2" />
      <circle className="kf" cx="9" cy="9" r="2" />
      <path className="k" d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" />
    </>
  ),
};
