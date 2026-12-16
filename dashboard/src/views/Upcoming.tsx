// The home screen's third page (app/launcher.ts): today's events and the next two weeks', as
// countdown chips. Tapping one opens its details.
import { useEvents } from '../data/hooks';
import { upcoming } from '../data/select';
import { useNow } from '../lib/clock';
import { CountdownChip } from '../ui/CountdownChip';
import { PageHeader } from '../ui/headers';
import css from './Upcoming.module.css';

export function Upcoming() {
  const events = useEvents();
  const now = useNow();
  const list = upcoming(events, now);
  return (
    <>
      <PageHeader title="Upcoming" kicker="Today and the next two weeks" />
      <div className={css.list}>
        {list.map((e) => (
          <CountdownChip key={e.id} e={e} wide />
        ))}
        {!list.length && <p className={css.none}>Nothing coming up.</p>}
      </div>
    </>
  );
}
