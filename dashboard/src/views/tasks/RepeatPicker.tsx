// Shared recurrence controls for tasks and Google Calendar events.
import { Stepper } from '../../ui/Stepper';
import { Chip } from '../../ui/Chip';
import type { Weekday } from '../../lib/repeat';
import {
  canChangeRepeatBasis,
  isCustomRepeat,
  repeatOption,
  type RepeatChoice,
  type RepeatEdit,
} from './repeatControls';
import css from './TaskSheet.module.css';

const PRESETS = [
  ['once', 'Once'],
  ['daily', 'Daily'],
  ['weekdays', 'Weekdays'],
  ['weekly', 'Weekly'],
  ['monthly', 'Monthly'],
  ['custom', 'Custom…'],
] as const;
const CUSTOM = [
  ['day', 'Every few days'],
  ['week', 'Every few weeks'],
  ['month', 'Every few months'],
  ['monthlyNth', 'A weekday of the month'],
  ['perWeek', 'Times a week'],
] as const;
const WEEK: [Weekday, string][] = [
  [1, 'Mon'],
  [2, 'Tue'],
  [3, 'Wed'],
  [4, 'Thu'],
  [5, 'Fri'],
  [6, 'Sat'],
  [0, 'Sun'],
];
const NTHS: [1 | 2 | 3 | 4 | -1, string][] = [
  [1, '1st'],
  [2, '2nd'],
  [3, '3rd'],
  [4, '4th'],
  [-1, 'Last'],
];
const OFFSETS = [
  [-1, 'Day before'],
  [0, 'On the day'],
  [1, 'Day after'],
] as const;
const LIMIT = { day: 365, week: 52, month: 24 };

export function RepeatPicker({
  choice,
  onEdit,
  forEvents,
}: {
  choice: RepeatChoice;
  onEdit: (edit: RepeatEdit) => void;
  forEvents?: boolean;
}) {
  const adjust = (next: RepeatChoice) => onEdit({ kind: 'adjust', choice: next });
  const option = repeatOption(choice);
  const custom = isCustomRepeat(option);
  const done = choice.kind === 'afterDone';
  const dueDateControls =
    choice.kind === 'weekly' ? (
      <div className="chips">
        {WEEK.map(([day, label]) => (
          <Chip
            key={day}
            on={choice.days.includes(day)}
            onClick={() =>
              adjust({
                ...choice,
                days: choice.days.includes(day) ? choice.days.filter((d) => d !== day) : [...choice.days, day],
              })
            }
          >
            {label}
          </Chip>
        ))}
      </div>
    ) : choice.kind === 'monthly' ? (
      <Stepper
        unit={() => 'day of the month'}
        label="day of the month"
        value={choice.day}
        onChange={(day) => adjust({ ...choice, day })}
        max={31}
      />
    ) : null;
  const intervalLabel = (n: number) => option + (n === 1 ? '' : 's') + (dueDateControls ? ', on' : '');

  return (
    <>
      <div className="label">How often</div>
      <div className="chips">
        {PRESETS.map(([id, label]) => (
          <Chip
            key={id}
            on={(custom ? 'custom' : option) === id}
            onClick={() => onEdit({ kind: 'select', option: id })}
          >
            {label}
          </Chip>
        ))}
      </div>
      {!forEvents && canChangeRepeatBasis(choice) && (
        <div className={css.basis}>
          <span>Repeat from</span>
          <div className="chips">
            <Chip on={!done} onClick={() => onEdit({ kind: 'basis', value: 'due' })}>
              The due date
            </Chip>
            <Chip on={done} onClick={() => onEdit({ kind: 'basis', value: 'done' })}>
              When it’s done
            </Chip>
          </div>
        </div>
      )}
      {!custom && dueDateControls && <div className="sheet-panel">{dueDateControls}</div>}
      {custom && (
        <div className="sheet-panel">
          <div className="chips">
            {CUSTOM.filter(([id]) => !forEvents || id !== 'perWeek').map(([id, label]) => (
              <Chip
                key={id}
                on={option === id}
                className="chip--ghost"
                onClick={() => onEdit({ kind: 'select', option: id })}
              >
                {label}
              </Chip>
            ))}
          </div>
          {canChangeRepeatBasis(choice) &&
            choice.every !== undefined &&
            (option === 'day' || option === 'week' || option === 'month') && (
              <Stepper
                unit={intervalLabel}
                label={option === 'day' ? 'days' : intervalLabel(choice.every)}
                value={choice.every}
                onChange={(every) => adjust({ ...choice, every })}
                max={LIMIT[option]}
              />
            )}
          {dueDateControls}
          {choice.kind === 'perWeek' && (
            <>
              <Stepper
                unit={(n) => (n === 1 ? 'time a week' : 'times a week')}
                label="times a week"
                value={choice.times}
                onChange={(times) => adjust({ ...choice, times })}
                max={6}
              />
              <p className={css.hint}>Any days of the week, Monday to Sunday. It shows each day until it’s done.</p>
            </>
          )}
          {choice.kind === 'monthlyNth' && (
            <>
              <div className="chips">
                {NTHS.map(([nth, label]) => (
                  <Chip key={nth} on={choice.nth === nth} onClick={() => adjust({ ...choice, nth })}>
                    {label}
                  </Chip>
                ))}
              </div>
              <div className="chips">
                {WEEK.map(([weekday, label]) => (
                  <Chip key={weekday} on={choice.weekday === weekday} onClick={() => adjust({ ...choice, weekday })}>
                    {label}
                  </Chip>
                ))}
              </div>
              {!forEvents && (
                <div className="chips">
                  {OFFSETS.map(([offset, label]) => (
                    <Chip
                      key={offset}
                      on={choice.offset === offset}
                      className="chip--ghost"
                      onClick={() => adjust({ ...choice, offset })}
                    >
                      {label}
                    </Chip>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </>
  );
}
