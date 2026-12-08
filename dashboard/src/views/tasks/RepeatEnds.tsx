// When a repeat stops: never, after a number of times, or on a day. Shared by the task and event
// editors, under "How often". Events hand Google the choice as it is (src/lib/rrule.ts RepeatEnd);
// tasks keep only a last day, so the task editor turns a number of times into one (nthOccurrence).
import { Chip, DateChip } from '../../ui/Chip';
import { Stepper } from '../../ui/Stepper';
import { fmt } from '../../lib/fmt';
import type { RepeatEnd } from '../../lib/rrule';

export type EndKind = RepeatEnd['kind'];

export function RepeatEnds({
  ends,
  onEnds,
  count,
  onCount,
  until,
  onUntil,
  min,
  allowCount = true,
}: {
  ends: EndKind;
  onEnds: (k: EndKind) => void;
  count: number;
  onCount: (n: number) => void;
  /** The last day ('YYYY-MM-DD') */
  until: string;
  onUntil: (day: string) => void;
  /** The earliest last day that can be picked */
  min: string;
  /** A number of times makes sense (not for repeats counted from when it's done, or times a week) */
  allowCount?: boolean;
}) {
  return (
    <>
      <div className="label">Ends</div>
      <div className="chips">
        <Chip on={ends === 'never'} onClick={() => onEnds('never')}>
          Never
        </Chip>
        {allowCount && (
          <Chip on={ends === 'count'} onClick={() => onEnds('count')}>
            After a number of times
          </Chip>
        )}
        <DateChip
          on={ends === 'until'}
          value={until}
          min={min}
          onChange={(v) => {
            if (v) onUntil(v);
            onEnds('until');
          }}
        >
          {ends === 'until'
            ? 'Until ' + fmt.monthShort(new Date(until + 'T00:00:00')) + ' ' + Number(until.slice(8))
            : 'On a day'}
        </DateChip>
      </div>
      {ends === 'count' && allowCount && (
        <div className="sheet-panel">
          <Stepper
            value={count}
            onChange={onCount}
            min={2}
            max={365}
            label="times"
            unit={(n) => (n === 1 ? 'time' : 'times')}
          />
        </div>
      )}
    </>
  );
}
