import { PressTip } from 'app/dim-ui/PressTip';
import { useDynamicStringReplacer } from 'app/dim-ui/destiny-symbols/RichDestinyText';
import { ColumnSort, SortDirection } from 'app/dim-ui/table-columns';
import { useAlternateClick } from 'app/dim-ui/useAlternateClick';
import { t } from 'app/i18next-t';
import ItemPopupTrigger from 'app/inventory/ItemPopupTrigger';
import { moveItemTo } from 'app/inventory/move-item';
import { currentStoreSelector } from 'app/inventory/selectors';
import ActionButton from 'app/item-actions/ActionButton';
import { LockActionButton, TagActionButton } from 'app/item-actions/ActionButtons';
import { useD2Definitions } from 'app/manifest/selectors';
import { ColumnDefinition, Row, TableContext } from 'app/organizer/table-types';
import { useThunkDispatch } from 'app/store/thunk-dispatch';
import { noop } from 'app/utils/functions';
import { useSetCSSVarToHeight } from 'app/utils/hooks';
import { nonPullablePostmasterItem } from 'app/utils/item-utils';
import clsx from 'clsx';
import { memo, useCallback, useMemo, useRef } from 'react';
import { useSelector } from 'react-redux';
import { useLocation } from 'react-router';
import ConnectedInventoryItem from '../inventory/ConnectedInventoryItem';
import { DimItem, DimSocket } from '../inventory/item-types';
import {
  AppIcon,
  faAngleLeft,
  faAngleRight,
  faArrowCircleDown,
  faExclamationTriangle,
  shoppingCart,
} from '../shell/icons';
import * as styles from './CompareItem.m.scss';

export default memo(function CompareItem({
  item,
  row,
  tableCtx,
  filteredColumns,
  itemClick,
  remove,
  setHighlight,
}: {
  item: DimItem;
  row: Row;
  tableCtx: TableContext;
  filteredColumns: ColumnDefinition[];
  itemClick: (item: DimItem) => void;
  remove: (item: DimItem) => void;
  setHighlight: (value?: string | number) => void;
  onPlugClicked: (value: { item: DimItem; socket: DimSocket; plugHash: number }) => void;
}) {
  const headerRef = useRef<HTMLDivElement>(null);
  useSetCSSVarToHeight(headerRef, '--compare-item-height');
  const dispatch = useThunkDispatch();
  const currentStore = useSelector(currentStoreSelector)!;
  const pullItem = useCallback(() => {
    dispatch(moveItemTo(item, currentStore, false));
  }, [currentStore, dispatch, item]);

  const { pathname } = useLocation();
  const isFindable = !item.vendor && pathname.endsWith('/inventory');

  const itemHeader = useMemo(
    () => (
      <div ref={headerRef} className={styles.headerContainer}>
        <div className={styles.itemActions}>
          {item.vendor ? (
            <VendorItemWarning item={item} />
          ) : nonPullablePostmasterItem(item) ? (
            <PressTip elementType="span" tooltip={t('MovePopup.CantPullFromPostmaster')}>
              <ActionButton
                onClick={noop}
                disabled
                ariaLabel={t('MovePopup.CantPullFromPostmaster')}
              >
                <AppIcon ariaHidden icon={faExclamationTriangle} />
              </ActionButton>
            </PressTip>
          ) : (
            <ActionButton title={t('Hotkey.Pull')} onClick={pullItem}>
              <AppIcon ariaHidden icon={faArrowCircleDown} />
            </ActionButton>
          )}
          {item.lockable ? <LockActionButton item={item} noHotkey /> : <div />}
          {item.taggable ? <TagActionButton item={item} label={false} hideKeys={true} /> : <div />}
          <button type="button" className={styles.close} onClick={() => remove(item)} />
        </div>
        <ItemPopupTrigger item={item} noCompare={true}>
          {(ref, onClick) => (
            <div className={styles.itemAside} ref={ref} onClick={onClick}>
              <ConnectedInventoryItem item={item} />
            </div>
          )}
        </ItemPopupTrigger>
      </div>
    ),
    [item, pullItem, remove],
  );

  const handleRowClick = (row: Row, column: ColumnDefinition) => {
    if (column.id === 'name' && isFindable) {
      return () => itemClick(row.item);
    }
    return undefined;
  };

  return (
    <>
      {itemHeader}
      {filteredColumns.map((column) => (
        // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
        <div
          key={column.id}
          onClick={handleRowClick(row, column)}
          className={clsx(
            column.className,
            column.id === 'name' && {
              'compare-findable': isFindable,
            },
          )}
          role="cell"
          onPointerEnter={() => setHighlight(column.id)}
        >
          {column.cell
            ? column.cell(row.values[column.id], row.item, tableCtx.minMaxValues[column.id])
            : row.values[column.id]}
        </div>
      ))}
      <div className={styles.separator} />
    </>
  );
});

function VendorItemWarning({ item }: { item: DimItem }) {
  const defs = useD2Definitions()!;
  const replacer = useDynamicStringReplacer(item.owner);
  if (!item.vendor) {
    return null;
  }
  const vendorName =
    replacer(defs.Vendor.get(item.vendor.vendorHash)?.displayProperties?.name) || '--';
  const message = t('Compare.IsVendorItem', { vendorName });
  return (
    <PressTip elementType="span" tooltip={message}>
      <ActionButton onClick={noop} disabled ariaLabel={message}>
        <AppIcon ariaHidden icon={shoppingCart} />
      </ActionButton>
    </PressTip>
  );
}

/** The row headers that appear on the left of the compare window */
export function CompareHeaders({
  columnSorts,
  highlight,
  setHighlight,
  toggleColumnSort,
  filteredColumns,
}: {
  columnSorts: ColumnSort[];
  highlight: string | number | undefined;
  setHighlight: React.Dispatch<React.SetStateAction<string | number | undefined>>;
  toggleColumnSort: (columnId: string, shiftHeld: boolean, sort?: SortDirection) => () => void;
  filteredColumns: ColumnDefinition[];
}) {
  return (
    <>
      <div key="spacer-1" className={styles.spacer} />
      {filteredColumns.map((column) => (
        <div
          key={`hl-${column.id}`}
          className={clsx(styles.highlightBar, {
            [styles.highlighted]: highlight === column.id,
          })}
        />
      ))}
      <div key="spacer-2" className={styles.spacer} />
      {filteredColumns.map((column) => (
        <CompareHeader
          key={column.id}
          column={column}
          columnSorts={columnSorts}
          setHighlight={setHighlight}
          highlight={highlight}
          toggleColumnSort={toggleColumnSort}
        />
      ))}
    </>
  );
}

function CompareHeader({
  column,
  columnSorts,
  setHighlight,
  highlight,
  toggleColumnSort,
}: {
  column: ColumnDefinition;
  columnSorts: ColumnSort[];
  setHighlight: React.Dispatch<React.SetStateAction<string | number | undefined>>;
  highlight: string | number | undefined;
  toggleColumnSort: (columnId: string, shiftHeld: boolean, sort?: SortDirection) => () => void;
}) {
  const alterateClickProps = useAlternateClick((alt) => {
    if (!column.noSort) {
      toggleColumnSort(column.id, alt, column.defaultSort)();
    }
  });

  const columnSort = !column.noSort && columnSorts.find((c) => c.columnId === column.id);
  return (
    <div
      key={column.id}
      className={clsx(
        styles.header,
        column.headerClassName,
        columnSort
          ? columnSort.sort === SortDirection.ASC
            ? styles.sortDesc
            : styles.sortAsc
          : undefined,
        {
          [styles.highlighted]: highlight === column.id,
        },
      )}
      onPointerEnter={() => setHighlight(column.id)}
      onPointerLeave={() => setHighlight(undefined)}
      role="rowheader"
      aria-sort={
        columnSort ? (columnSort.sort === SortDirection.ASC ? 'ascending' : 'descending') : 'none'
      }
      {...alterateClickProps}
    >
      <div className={styles.headerContent}>
        {column.header}
        {columnSort && (
          <AppIcon
            ariaHidden
            icon={columnSort.sort === SortDirection.ASC ? faAngleRight : faAngleLeft}
          />
        )}
      </div>
    </div>
  );
}
