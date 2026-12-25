import { PressTip } from 'app/dim-ui/PressTip';
import { t } from 'app/i18next-t';
import { DimItem } from 'app/inventory/item-types';
import { DimStore } from 'app/inventory/store-types';
import { maxLightItemSet, maxLightLoadout } from 'app/loadout-drawer/auto-loadouts';
import { applyLoadout } from 'app/loadout-drawer/loadout-apply';
import { getLight } from 'app/loadout-drawer/loadout-utils';
import { AppIcon, powerActionIcon, powerIndicatorIcon } from 'app/shell/icons';
import { useThunkDispatch } from 'app/store/thunk-dispatch';
import helmetIcon from 'destiny-icons/armor_types/helmet.svg';
import * as styles from './MaxlightButton.m.scss';

interface Props {
  allItems: DimItem[];
  dimStore: DimStore;
  hasClassified: boolean;
}

export default function MaxlightButton({ allItems, dimStore, hasClassified }: Props) {
  const dispatch = useThunkDispatch();

  const maxLight = getLight(dimStore, maxLightItemSet(allItems, dimStore).equippable);

  // Apply a loadout that's dynamically calculated to maximize Light level (preferring not to change currently-equipped items)
  const makeMaxLightLoadout = () => {
    const loadout = maxLightLoadout(allItems, dimStore);
    dispatch(applyLoadout(dimStore, loadout, { allowUndo: true }));
  };

  return (
    <>
      <span onClick={makeMaxLightLoadout}>
        <AppIcon ariaHidden icon={powerActionIcon} />
        <span>
          {dimStore.destinyVersion === 2
            ? t('Loadouts.MaximizePower')
            : t('Loadouts.MaximizeLight')}
        </span>
        <PressTip
          tooltip={hasClassified ? t('Loadouts.Classified') : undefined}
          elementType="span"
          className={styles.light}
        >
          {dimStore.destinyVersion === 1 ? (
            <>
              <AppIcon ariaHidden icon={powerIndicatorIcon} />
              {Math.floor(maxLight * 10) / 10}
            </>
          ) : (
            <>
              <img className={styles.yellowInlineSvg} src={helmetIcon} />
              {Math.floor(maxLight)}
            </>
          )}

          {hasClassified && <sup>*</sup>}
        </PressTip>
      </span>
    </>
  );
}
