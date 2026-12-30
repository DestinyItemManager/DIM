import ClassIcon from 'app/dim-ui/ClassIcon';
import { DimStore } from 'app/inventory/store-types';
import clsx from 'clsx';
import * as styles from './StoreIcon.m.scss';

/**
 * Show both the store emblem and class icon for a given store.
 *
 * Providing a label overrides the class icon.
 *
 * @param useBackground uses a portion of the emblem's banner,
 * which is a little more neutral, instead of the square
 * version of the emblem
 * @param alt names the store for screen readers. Leave it out when something nearby, such as
 * the button this is in, already says which store it is.
 */
export function StoreIcon({
  store,
  label,
  useBackground,
  alt = '',
}: {
  store: DimStore;
  label?: string;
  useBackground?: boolean;
  alt?: string;
}) {
  const bgColor =
    store.color &&
    `rgb(${[store.color.red, store.color.green, store.color.blue].map(Math.round).join()})`;

  return (
    <>
      <img
        src={!useBackground ? store.icon : store.background}
        alt={alt}
        className={clsx({ [styles.dimmedBg]: store.isVault && label })}
        style={{ backgroundColor: bgColor ?? 'black' }}
      />
      {label ? (
        <span className={styles.label}>{label}</span>
      ) : (
        !store.isVault && (
          <ClassIcon ariaHidden classType={store.classType} className={styles.classIcon} />
        )
      )}
    </>
  );
}
