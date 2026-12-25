import { IconDefinition } from '@fortawesome/fontawesome-svg-core';
import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import clsx from 'clsx';
import { memo } from 'react';
import './AppIcon.scss';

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
      <FontAwesomeIcon
        className={clsx('app-icon', className)}
        aria-hidden={ariaHidden}
        icon={icon}
        title={title}
        spin={spinning}
      />
    );
  }
}

export default memo(AppIcon);
