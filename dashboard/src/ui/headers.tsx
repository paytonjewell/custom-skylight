import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { useLayout } from '../app/layout';
import { Icon } from './Icon';

/**
 * Screen header: small label over a big serif title. `meta` sits right after the title (e.g. a
 * count); `children` are controls pushed to the right edge. `onBack` adds a back button before the
 * title (a screen within a screen, e.g. one list on the Lists screen).
 *
 * Phones get iOS's large-title header: a navigation bar on top (Back on the left, `actions` on the
 * right, in --action) over the large title, with the label under it. The bar stays at the top while
 * the screen scrolls: clear at first, frosted once the large title has gone under it, when it shows
 * the screen's name in small type (`barTitle`, or the title itself when that's plain text). On the
 * frame, `actions` sit with the other controls, before `children`.
 */
export function PageHeader({
  kicker,
  title,
  barTitle,
  meta,
  className,
  onBack,
  backLabel = 'Back',
  actions,
  children,
}: {
  kicker?: ReactNode;
  title: ReactNode;
  barTitle?: string;
  meta?: ReactNode;
  className?: string;
  onBack?: () => void;
  /** Phone: the back button's label (where it goes back to) */
  backLabel?: string;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  const phone = useLayout() === 'phone';
  const cls = 'page-head' + (className ? ' ' + className : '');
  if (!phone)
    return (
      <header className={cls}>
        {onBack && (
          <button className="icon-btn page-head-back" aria-label="Back" onClick={onBack}>
            <Icon name="left" size={30} />
          </button>
        )}
        <div className="page-head-title">
          <div className="label">{kicker}</div>
          <h1 className="serif">{title}</h1>
        </div>
        {meta}
        {(actions || children) && (
          <div className="page-head-end">
            {actions}
            {children}
          </div>
        )}
      </header>
    );
  return (
    <PhoneHeader
      cls={cls}
      kicker={kicker}
      title={title}
      barTitle={barTitle ?? (typeof title === 'string' ? title : undefined)}
      meta={meta}
      onBack={onBack}
      backLabel={backLabel}
      actions={actions}
    >
      {children}
    </PhoneHeader>
  );
}

function PhoneHeader({
  cls,
  kicker,
  title,
  barTitle,
  meta,
  onBack,
  backLabel,
  actions,
  children,
}: {
  cls: string;
  kicker: ReactNode;
  title: ReactNode;
  barTitle?: string;
  meta?: ReactNode;
  onBack?: () => void;
  backLabel: string;
  actions?: ReactNode;
  children?: ReactNode;
}) {
  const bar = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const compact = useCompactBar(bar, heading);
  return (
    <>
      <div className={'page-bar' + (compact ? ' is-compact' : '')} ref={bar}>
        <div className="page-bar-start">
          {onBack && (
            <button className="page-bar-back" onClick={onBack}>
              <Icon name="left" size={26} />
              {backLabel}
            </button>
          )}
        </div>
        <div className="page-bar-title" aria-hidden="true">
          {barTitle}
        </div>
        <div className="page-bar-end">{actions}</div>
      </div>
      <header className={cls}>
        <div className="page-head-title">
          <h1 className="serif" ref={heading}>
            {title}
          </h1>
          <div className="label">{kicker}</div>
        </div>
        {meta}
        {children && <div className="page-head-end">{children}</div>}
      </header>
    </>
  );
}

/** True once the large title has scrolled up under the bar (whichever element is doing the scrolling) */
function useCompactBar(bar: RefObject<HTMLElement | null>, heading: RefObject<HTMLElement | null>) {
  const [compact, setCompact] = useState(false);
  useEffect(() => {
    const el = heading.current;
    const b = bar.current;
    if (!el || !b) return;
    const io = new IntersectionObserver(
      ([e]) => {
        // (a hidden screen reports nothing in view: only "gone above the bar" counts)
        const top = e.rootBounds?.top ?? 0;
        setCompact(!e.isIntersecting && e.boundingClientRect.bottom <= top + 1 && e.boundingClientRect.height > 0);
      },
      {
        rootMargin: `-${Math.round(b.getBoundingClientRect().bottom)}px 0px 0px 0px`,
      },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [bar, heading]);
  return compact;
}

/** Pop-up heading: small label over a serif title */
export function SheetHeader({ kicker, title }: { kicker: ReactNode; title: ReactNode }) {
  return (
    <>
      <div className="label">{kicker}</div>
      <h2 className="serif sheet-h">{title}</h2>
    </>
  );
}
