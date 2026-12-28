import { ReactElement, ReactNode, cloneElement } from 'react';

/** places a divider between each element of arr */
export function addDividers<T extends React.ReactNode>(
  arr: T[],
  divider: ReactElement,
): ReactNode[] {
  // eslint-disable-next-line @eslint-react/no-clone-element
  return arr.flatMap((e, i) => [i ? cloneElement(divider, { key: `divider-${i}` }) : null, e]);
}

/**
 * Props that make an element that isn't a button, like a div, work as one: it can be
 * focused, and Enter or Space clicks it.
 */
export function clickableProps(onClick: () => void) {
  return {
    role: 'button',
    tabIndex: 0,
    onClick,
    onKeyDown: (e: React.KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        onClick();
      }
    },
  };
}
