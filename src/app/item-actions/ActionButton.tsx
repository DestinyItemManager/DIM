import { symbolize } from 'app/hotkeys/hotkeys';
import React from 'react';
import * as styles from './ActionButton.m.scss';

export default function ActionButton({
  disabled,
  title,
  ariaLabel,
  hotkey,
  hotkeyDescription,
  children,
  onClick,
}: {
  title?: string;
  /** A name for buttons whose content is only an icon, when there's no title. */
  ariaLabel?: string;
  disabled?: boolean;
  hotkey?: string;
  hotkeyDescription?: string;
  children: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={styles.actionButton}
      onClick={onClick}
      title={
        title || hotkeyDescription
          ? (title ?? hotkeyDescription) + (hotkey ? ` [${symbolize(hotkey)}]` : '')
          : undefined
      }
      disabled={disabled}
      aria-label={ariaLabel}
      aria-keyshortcuts={hotkey}
    >
      {children}
    </button>
  );
}
