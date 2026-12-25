import { addCompareItem } from 'app/compare/actions';
import { t } from 'app/i18next-t';
import { setTag } from 'app/inventory/actions';
import { TagValue, tagConfig } from 'app/inventory/dim-item-info';
import { DimItem } from 'app/inventory/item-types';
import { hideItemPopup } from 'app/item-popup/item-popup';
import { AppIcon, compareIcon } from 'app/shell/icons';
import { useThunkDispatch } from 'app/store/thunk-dispatch';
import { compareBy } from 'app/utils/comparators';
import * as styles from './TagButtons.m.scss';

/**
 * A row of compact buttons for quick-tagging items.
 */
export default function TagButtons({ item, tag }: { item: DimItem; tag: TagValue | undefined }) {
  const dispatch = useThunkDispatch();
  const tagOptions = Object.values(tagConfig)
    .filter((t) => t.type !== 'archive')
    .sort(compareBy((t) => t.sortOrder));

  const handleSetTag = (tag: TagValue) => {
    dispatch(setTag(item, tag));
  };

  const openCompare = () => {
    hideItemPopup();
    dispatch(addCompareItem(item));
  };

  return (
    <div className={styles.tagButtons}>
      <button
        key="compare"
        className="dim-button"
        type="button"
        onClick={openCompare}
        title={t('Compare.Button')}
      >
        <AppIcon ariaHidden icon={compareIcon} />
      </button>
      {tagOptions.map((tagOption) => (
        <button
          key={tagOption.type}
          className="dim-button"
          type="button"
          disabled={tagOption.type === tag}
          onClick={() => handleSetTag(tagOption.type)}
          title={t(tagOption.label)}
        >
          <AppIcon ariaHidden icon={tagOption.icon} />
        </button>
      ))}
    </div>
  );
}
