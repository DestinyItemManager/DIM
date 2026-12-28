import clsx from 'clsx';
import { memo } from 'react';
import './AppIcon.scss';
import { IconDefinition } from './custom/utils';

/**
 * Icons need either a title, or to be hidden from assistive technology because
 * they're decorative or something else (nearby text, the button's title)
 * already describes them.
 */
export type IconLabelProps =
  { title: string; ariaHidden?: undefined } | { title?: undefined; ariaHidden: true };

function AppIcon({
  icon,
  className,
  title,
  spinning,
  ariaHidden,
}: {
  icon: string | IconDefinition;
  className?: string;
  spinning?: boolean;
} & IconLabelProps) {
  if (typeof icon === 'string') {
    return (
      <span
        className={clsx(icon, 'app-icon', className, spinning ? 'fa-spin' : false)}
        title={title}
        aria-hidden={ariaHidden}
      />
    );
  } else {
    return (
      <svg
        className={clsx('svg-inline--fa', 'app-icon', className, spinning ? 'fa-spin' : false)}
        data-icon={icon.name}
        role="img"
        aria-hidden={ariaHidden}
        viewBox={`0 0 ${icon.width} ${icon.height}`}
      >
        {title && <title>{title}</title>}
        <path fill="currentColor" d={icon.pathData} />
      </svg>
    );
  }
}

export default memo(AppIcon);
