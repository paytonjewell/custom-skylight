// A tick box: a ring that fills, with a white tick, when it's on. Round for something to check off (a
// list item, a grocery), square for picking (a recipe's ingredients to add). It fills with --tick (the
// accent unless the place it's in sets another) and the tick is --tick-ink. `pop` grows it a touch, for
// the moment between a tap and the row going away.
import { Icon } from './Icon';
import css from './Tick.module.css';

export function Tick({ on, square, pop }: { on: boolean; square?: boolean; pop?: boolean }) {
  return (
    <span
      className={css.tick + (square ? ' ' + css.square : '') + (on ? ' ' + css.on : '') + (pop ? ' ' + css.pop : '')}
      aria-hidden="true"
    >
      <Icon name="check" size={square ? 16 : 22} />
    </span>
  );
}
