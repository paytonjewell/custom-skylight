import { FILLED } from './filledIcons';
import { ICONS, type IconName } from './icons';

interface Props {
  name: IconName;
  size?: number;
  className?: string;
  /** The filled version, where there is one (the chosen screen's icon: ./filledIcons) */
  filled?: boolean;
}

/**
 * Icon from the shared set (./icons, Lucide). The `i` class lets CSS adjust them; a CSS stroke-width
 * overrides the default 2 (e.g. the lighter rail icons). `i--fill` fills the shape too.
 */
export function Icon({ name, size = 24, className, filled }: Props) {
  const cls = 'i' + (className ? ' ' + className : '');
  const solid = filled && FILLED[name];
  if (solid)
    return (
      <svg
        className={cls + ' i--solid'}
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        {solid}
      </svg>
    );
  const Svg = ICONS[name];
  return <Svg className={cls} size={size} strokeWidth={2} aria-hidden="true" />;
}
