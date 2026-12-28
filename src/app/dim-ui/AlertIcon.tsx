import { AppIcon, faExclamationTriangle } from 'app/shell/icons';
import { IconLabelProps } from 'app/shell/icons/AppIcon';
import clsx from 'clsx';
import * as styles from './AlertIcon.m.scss';

export function AlertIcon({ className, ...labelProps }: { className?: string } & IconLabelProps) {
  return (
    <AppIcon
      className={clsx(className, styles.alertIcon)}
      {...labelProps}
      icon={faExclamationTriangle}
    />
  );
}
