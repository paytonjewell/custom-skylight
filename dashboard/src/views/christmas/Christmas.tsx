// Christmas planning: a column per person we buy for, banded by family group, each with their gifts
// (a picture, a title, where it's at, and which get-together it's for). The status pill on a gift moves
// it on a step (to buy → ordered → received → wrapped); tapping the gift opens it. The tabs at the top
// show one get-together's gifts at a time; with all of them shown, each person's gifts are sorted under
// the get-together they're for. Hold a person's name to move their column within their family group,
// or a gift to move it among that person's gifts for the same get-together.
import {
  STATUS_LABEL,
  STATUSES,
  attends,
  giftImageUrl,
  nextStatus,
  reorderXmas,
  setGiftStatus,
  useChristmasStatus,
} from '../../data/christmas';
import { useRef, type RefObject } from 'react';
import { useHoldReorder } from '../../ui/useHoldReorder';
import { useData } from '../../data/store';
import type { Christmas as Data, Gift, GiftStatus, XmasEvent, XmasPerson } from '../../data/types';
import { useLayout } from '../../app/layout';
import { createStore, store, stored, useStore } from '../../lib/store';
import { useNow } from '../../lib/clock';
import { pluralize } from '../../lib/fmt';
import { EmptyNote } from '../../ui/EmptyNote';
import { Fab } from '../../ui/Fab';
import { Icon } from '../../ui/Icon';
import { Segmented } from '../../ui/Segmented';
import { PageHeader } from '../../ui/headers';
import { tappable } from '../../ui/tappable';
import { openGift, openNewGift } from './GiftSheet';
import { openPerson } from './PersonSheet';
import { openSetup } from './SetupSheet';
import css from './Christmas.module.css';

/** The get-together being shown ('' for all of them), remembered on this device */
const shown = createStore<string>(stored('xmasEvent', ''));
const showEvent = (id: string) => {
  shown.set(id);
  store('xmasEvent', id);
};

export function Christmas() {
  const { christmas: c } = useData('christmas');
  const phone = useLayout() === 'phone';
  // A column being moved is drawn over the page, in here
  const page = useRef<HTMLDivElement>(null);
  const status = useChristmasStatus();
  const picked = useStore(shown, (s) => s);
  // An event that's gone (deleted on another device) falls back to all of them
  const event = c.events.some((e) => e.id === picked) ? picked : '';
  const gifts = event ? c.gifts.filter((g) => g.event === event) : c.gifts;
  const counts = countByStatus(gifts);

  const kicker = status === 'loading' && !c.people.length ? 'Loading…' : <Countdown />;

  return (
    <div className={css.page} ref={page}>
      <PageHeader
        kicker={kicker}
        title="Christmas"
        actions={
          phone && (
            <button aria-label="Events and family groups" onClick={openSetup}>
              <Icon name="settings" size={24} />
            </button>
          )
        }
      >
        {/* How many gifts are at each status (also the key to the colours) */}
        {c.people.length > 0 && (
          <div className={css.summary}>
            {STATUSES.map((s) => (
              <span key={s} className={css.count} data-status={s}>
                <i />
                <b>{counts[s]}</b> {STATUS_LABEL[s]}
              </span>
            ))}
          </div>
        )}
        {!phone && (
          <button className={css.cog} aria-label="Events and family groups" onClick={openSetup}>
            <Icon name="settings" size={24} />
          </button>
        )}
        {phone ? (
          <Fab label="Add a person" onClick={() => openPerson()} />
        ) : (
          <button className="btn btn--solid" onClick={() => openPerson()}>
            <Icon name="plus" size={22} />
            Person
          </button>
        )}
      </PageHeader>

      {/* A row of their own, as event names tend to be long */}
      {c.events.length > 0 && (
        <Segmented
          className={css.events}
          options={[['', 'All'] as const, ...c.events.map((e) => [e.id, e.name] as const)]}
          value={event}
          onChange={showEvent}
        />
      )}

      {c.people.length ? (
        <Board c={c} gifts={gifts} event={event} container={page} />
      ) : (
        status !== 'loading' && (
          <div className={css.empty}>
            <span className={css.emptyIcon}>
              <Icon name="gift" size={40} />
            </span>
            <EmptyNote large>Who are we buying for?</EmptyNote>
            <button className="btn btn--solid" onClick={() => openPerson()}>
              <Icon name="plus" size={22} />
              Add a person
            </button>
            {!c.events.length && (
              <button className={css.setupLink} onClick={openSetup}>
                Set up your events and family groups
              </button>
            )}
          </div>
        )
      )}
    </div>
  );
}

/** "21 days to Christmas" */
function Countdown() {
  const now = useNow();
  const year = now.getMonth() === 11 && now.getDate() > 26 ? now.getFullYear() + 1 : now.getFullYear();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.round((new Date(year, 11, 25).getTime() - today.getTime()) / 86400000);
  if (days === 0) return <>Merry Christmas!</>;
  if (days < 0) return <>Christmas planning</>;
  return (
    <>
      {days} {pluralize(days, 'day')} to Christmas
    </>
  );
}

function countByStatus(gifts: Gift[]): Record<GiftStatus, number> {
  const n: Record<GiftStatus, number> = { idea: 0, ordered: 0, received: 0, wrapped: 0 };
  for (const g of gifts) n[g.status]++;
  return n;
}

/** How the gifts split between the statuses, as one bar of colours */
function StatusBar({ counts, className }: { counts: Record<GiftStatus, number>; className?: string }) {
  const total = STATUSES.reduce((n, s) => n + counts[s], 0);
  return (
    <span className={css.bar + (className ? ' ' + className : '')} aria-hidden>
      {total > 0 && STATUSES.map((s) => counts[s] > 0 && <i key={s} data-status={s} style={{ flexGrow: counts[s] }} />)}
    </span>
  );
}

/** The people, in a band per family group (people in none come last) */
function Board({
  c,
  gifts,
  event,
  container,
}: {
  c: Data;
  gifts: Gift[];
  event: string;
  container: RefObject<HTMLDivElement | null>;
}) {
  // An event's tab shows only the people who'll be at it
  const people = event ? c.people.filter((p) => attends(p, event)) : c.people;
  const bands: Band[] = [
    ...c.groups.map((g) => ({ ...g, people: people.filter((p) => p.group === g.id) })),
    {
      id: '',
      name: c.groups.length ? 'Others' : '',
      people: people.filter((p) => !p.group || !c.groups.some((g) => g.id === p.group)),
    },
  ].filter((b) => b.people.length);
  return (
    <div className={css.board} data-scroll-top>
      {bands.map((b) => (
        <BandView
          key={b.id || 'others'}
          band={b}
          gifts={gifts}
          event={event}
          // With all of them shown, the gifts are sorted under the get-together each is for
          events={!event && c.events.length ? c.events : undefined}
          container={container}
        />
      ))}
    </div>
  );
}

interface Band {
  id: string;
  name: string;
  people: XmasPerson[];
}

/** A family group's columns. Hold a person's name, then drag, to move them among their group. */
function BandView({
  band,
  gifts,
  event,
  events,
  container,
}: {
  band: Band;
  gifts: Gift[];
  event: string;
  events?: XmasEvent[];
  container: RefObject<HTMLDivElement | null>;
}) {
  const columns = useRef<HTMLDivElement>(null);
  const { order, ghost, ghostStyle, itemProps } = useHoldReorder({
    ids: band.people.map((p) => p.id),
    onCommit: (ids) => reorderXmas('people', ids),
    container,
    scroller: columns,
  });
  const byId = new Map(band.people.map((p) => [p.id, p]));
  const column = (p: XmasPerson, drag?: ColumnDrag, lifted?: boolean) => (
    <Column
      key={p.id}
      person={p}
      gifts={gifts.filter((g) => g.person === p.id)}
      event={event}
      events={events}
      drag={drag}
      lifted={lifted}
    />
  );
  const dragged = ghost && byId.get(ghost.id);
  return (
    <section className={css.band}>
      {band.name && (
        <h2 className={css.bandName}>
          <Icon name="users" size={18} />
          {band.name}
        </h2>
      )}
      <div className={css.columns} ref={columns}>
        {order.map((id) => {
          const p = byId.get(id);
          return p && column(p, itemProps(id), ghost?.id === id);
        })}
      </div>
      {dragged && (
        <div className={css.ghost} style={ghostStyle}>
          {column(dragged)}
        </div>
      )}
    </section>
  );
}

/** What useHoldReorder puts on a column: the column is measured, its name is what's held */
type ColumnDrag = ReturnType<ReturnType<typeof useHoldReorder>['itemProps']>;

function Column({
  person,
  gifts,
  event,
  events,
  drag,
  lifted,
}: {
  person: XmasPerson;
  gifts: Gift[];
  event: string;
  events?: XmasEvent[];
  drag?: ColumnDrag;
  lifted?: boolean;
}) {
  const box = useRef<HTMLDivElement | null>(null);
  const counts = countByStatus(gifts);
  // Under a heading per get-together (those with gifts), then any with none yet
  const sections = events
    ? [
        ...events.map((e) => ({ id: e.id, name: e.name, gifts: gifts.filter((g) => g.event === e.id) })),
        {
          id: '',
          name: 'No event yet',
          gifts: gifts.filter((g) => !g.event || !events.some((e) => e.id === g.event)),
        },
      ].filter((x) => x.gifts.length)
    : [{ id: event, name: '', gifts }];
  const { ref, ...press } = drag ?? {};
  return (
    <div
      className={css.column + ' surface' + (lifted ? ' ' + css.isLifted : '')}
      ref={(el) => {
        box.current = el;
        ref?.(el);
      }}
    >
      <button className={css.head} {...press} onClick={() => openPerson(person)}>
        <span className={css.name}>{person.name}</span>
        <span className={css.tally}>
          {gifts.length ? `${counts.wrapped}/${gifts.length}` : ''}
          {gifts.length > 0 && counts.wrapped === gifts.length && <Icon name="check" size={16} />}
        </span>
      </button>
      <StatusBar counts={counts} className={css.headBar} />
      <div className={css.gifts}>
        {sections.map((x) => (
          <GiftSection key={x.id || 'none'} name={x.name} noEvent={!x.id} gifts={x.gifts} container={box} />
        ))}
        <button className={css.add} onClick={() => openNewGift(person, event)}>
          <Icon name="plus" size={20} />
          Gift
        </button>
      </div>
    </div>
  );
}

/** One person's gifts for one get-together. Hold one, then drag, to move it among them. */
function GiftSection({
  name,
  noEvent,
  gifts,
  container,
}: {
  name: string;
  noEvent: boolean;
  gifts: Gift[];
  container: RefObject<HTMLDivElement | null>;
}) {
  const list = useRef<HTMLDivElement>(null);
  const { order, ghost, ghostStyle, itemProps } = useHoldReorder({
    ids: gifts.map((g) => g.id),
    onCommit: (ids) => reorderXmas('gifts', ids),
    container,
    scroller: list,
  });
  const byId = new Map(gifts.map((g) => [g.id, g]));
  const dragged = ghost && byId.get(ghost.id);
  return (
    <div className={css.section}>
      {name && <div className={css.sectionName + (noEvent ? ' ' + css.noEvent : '')}>{name}</div>}
      <div className={css.sectionGifts} ref={list}>
        {order.map((id) => {
          const g = byId.get(id);
          return g && <GiftCard key={id} g={g} drag={itemProps(id)} lifted={ghost?.id === id} />;
        })}
      </div>
      {dragged && (
        <div className={css.ghost + ' ' + css.giftGhost} style={ghostStyle}>
          <GiftCard g={dragged} />
        </div>
      )}
    </div>
  );
}

function GiftCard({ g, drag, lifted }: { g: Gift; drag?: ColumnDrag; lifted?: boolean }) {
  const src = giftImageUrl(g);
  return (
    <div
      className={css.gift + (lifted ? ' ' + css.isLifted : '')}
      data-status={g.status}
      role="button"
      tabIndex={0}
      {...tappable(() => openGift(g))}
      {...drag}
    >
      <span className={css.art}>
        {src ? <img src={src} alt="" decoding="async" /> : <Icon name="gift" size={24} />}
      </span>
      <span className={css.giftText}>
        <span className={css.giftTitle}>{g.title}</span>
        <span>
          <button
            className={css.pill}
            data-status={g.status}
            aria-label={`${STATUS_LABEL[g.status]}: mark ${STATUS_LABEL[nextStatus(g.status)].toLowerCase()}`}
            onClick={(e) => {
              e.stopPropagation();
              setGiftStatus(g.id, nextStatus(g.status));
            }}
          >
            <i />
            {STATUS_LABEL[g.status]}
          </button>
        </span>
      </span>
    </div>
  );
}
