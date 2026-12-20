import { settingSelector } from 'app/dim-api/selectors';
import { ConfirmButton } from 'app/dim-ui/ConfirmButton';
import ExternalLink from 'app/dim-ui/ExternalLink';
import { PressTip } from 'app/dim-ui/PressTip';
import Switch from 'app/dim-ui/Switch';
import { I18nKey, t } from 'app/i18next-t';
import { showNotification } from 'app/notifications/notifications';
import { AppIcon, banIcon, deleteIcon, plusIcon, refreshIcon } from 'app/shell/icons';
import { wishListGuideLink } from 'app/shell/links';
import { useThunkDispatch } from 'app/store/thunk-dispatch';
import { errorMessage } from 'app/utils/errors';
import { builtInWishlists, validateWishListURLs, wishListAllowedHosts } from 'app/wishlists/utils';
import { fetchWishList, saveLocalWishList } from 'app/wishlists/wishlist-fetch';
import { toWishList } from 'app/wishlists/wishlist-file';
import { parseWishListSource } from 'app/wishlists/wishlist-json';
import { useEffect, useState } from 'react';
import { DropzoneOptions } from 'react-dropzone';
import { useSelector } from 'react-redux';
import FileUpload from '../dim-ui/FileUpload';
import HelpLink from '../dim-ui/HelpLink';
import { showWishListGrades } from '../wishlists/actions';
import {
  combinedWishListSelector,
  showWishListGradesSelector,
  wishListsLastFetchedSelector,
  wishListsSelector,
} from '../wishlists/selectors';
import Checkbox from './Checkbox';
import { fineprintClass, horizontalClass, settingClass } from './SettingsPage';
import * as styles from './WishListSettings.m.scss';
import { Settings } from './initial-settings';

export default function WishListSettings() {
  const dispatch = useThunkDispatch();
  const settingsWishListSource = useSelector(settingSelector('wishListSource'));
  const showGrades = useSelector(showWishListGradesSelector);
  const wishListLastUpdated = useSelector(wishListsLastFetchedSelector);
  const { localFile } = useSelector(wishListsSelector);
  const wishList = useSelector(combinedWishListSelector);
  const numWishListRolls = wishList.wishListRolls.length;
  useEffect(() => {
    dispatch(fetchWishList());
  }, [dispatch]);

  const activeWishlistUrls = settingsWishListSource
    ? settingsWishListSource.split('|').map((url) => url.trim())
    : [];

  const reloadWishList = async (
    reloadWishListSource: string | undefined,
    manualRefresh?: boolean | false,
  ) => {
    try {
      await dispatch(fetchWishList(reloadWishListSource, manualRefresh));
    } catch (e) {
      showNotification({
        type: 'error',
        title: t('WishListRoll.Header'),
        body: t('WishListRoll.ImportError', {
          url: reloadWishListSource ?? '',
          error: errorMessage(e),
        }),
      });
    }
  };

  const loadWishList: DropzoneOptions['onDrop'] = (acceptedFiles) => {
    const file = acceptedFiles[0];
    const reader = new FileReader();
    const failed = () =>
      showNotification({
        type: 'warning',
        title: t('WishListRoll.Header'),
        body: t('WishListRoll.ImportFailed'),
      });
    reader.onerror = failed;
    reader.onload = async () => {
      if (typeof reader.result === 'string') {
        const source = parseWishListSource(reader.result);
        // A local import must not make any network requests on the file's behalf.
        if (source && typeof source !== 'string' && source.include.length) {
          showNotification({
            type: 'warning',
            title: t('WishListRoll.Header'),
            body: t('WishListRoll.LocalIncludes'),
          });
        }
        const wishListAndInfo = toWishList(source ? [[undefined, source]] : []);
        if (wishListAndInfo.wishListRolls.length) {
          await dispatch(
            saveLocalWishList({ list: wishListAndInfo, filename: file.name, enabled: true }),
          );
        } else {
          failed();
        }
      }
    };

    if (file) {
      reader.readAsText(file);
    } else {
      showNotification({ type: 'error', title: t('WishListRoll.ImportNoFile') });
    }
    return false;
  };

  const clearWishListEvent = () => {
    reloadWishList('');
  };

  const changeUrl = (url: string, enabled: boolean) => {
    const toAddOrRemove = validateWishListURLs(url);
    const newUrls = enabled
      ? [...activeWishlistUrls, ...toAddOrRemove.filter((url) => !activeWishlistUrls.includes(url))]
      : [...activeWishlistUrls.filter((url) => !toAddOrRemove.includes(url))];
    reloadWishList(newUrls.join('|'));
  };

  const handleReloadWishlists = () => {
    reloadWishList(activeWishlistUrls.join('|'), true);
    showNotification({
      type: 'warning',
      title: t('Settings.WishlistRefreshNotificationTitle'),
      body: t('Settings.WishlistRefreshNotificationBody'),
    });
  };

  const addUrlDisabled = (url: string) => {
    const urls = validateWishListURLs(url);
    if (!urls.length) {
      return `${t('WishListRoll.InvalidExternalSource')}\n${wishListAllowedHosts
        .map((h) => `https://${h}`)
        .join('\n')}`;
    }
    if (!urls.some((url) => !activeWishlistUrls.includes(url))) {
      return t('WishListRoll.SourceAlreadyAdded');
    }
    return false;
  };

  const disabledBuiltinLists = builtInWishlists.filter(
    (list) => !activeWishlistUrls.includes(list.url),
  );

  const hasRemoteWishList = activeWishlistUrls.length > 0;
  const localInfo = localFile?.list.infos[0];

  return (
    <section id="wishlist">
      <h2>
        {t('WishListRoll.Header')} <HelpLink helpLink={wishListGuideLink} />
      </h2>

      <div className={settingClass}>
        <div className={horizontalClass}>
          <label htmlFor="showWishListGrades">{t('WishListRoll.ShowGrades')}</label>
          <Switch
            name="showWishListGrades"
            checked={showGrades}
            onChange={(checked) => dispatch(showWishListGrades(checked))}
          />
        </div>
        <div className={fineprintClass}>{t('WishListRoll.GradesHelp')}</div>
      </div>

      {numWishListRolls > 0 && (
        <div className={settingClass}>
          <div className={horizontalClass}>
            <span className={styles.rollCount}>
              {t('WishListRoll.Num', { count: numWishListRolls })}
            </span>
            {hasRemoteWishList && (
              <button type="button" className="dim-button" onClick={clearWishListEvent}>
                <AppIcon icon={banIcon} />{' '}
                {localFile ? t('WishListRoll.ClearOnline') : t('WishListRoll.Clear')}
              </button>
            )}
            {hasRemoteWishList && (
              <button type="button" className="dim-button" onClick={handleReloadWishlists}>
                <AppIcon icon={refreshIcon} /> {t('WishListRoll.Refresh')}
              </button>
            )}
          </div>
          {wishListLastUpdated instanceof Date && (
            <div className={fineprintClass}>
              {t('WishListRoll.LastUpdated', {
                lastUpdatedDate: wishListLastUpdated.toLocaleDateString(),
                lastUpdatedTime: wishListLastUpdated.toLocaleTimeString(),
              })}
            </div>
          )}
        </div>
      )}

      {activeWishlistUrls.map((url) => {
        const loadedData = wishList.infos.find((info) => info.url === url);
        const builtinEntry = builtInWishlists.find((list) => list.url === url);
        if (builtinEntry) {
          return (
            <BuiltinWishlist
              key={url}
              url={url}
              name={builtinEntry.name}
              title={loadedData?.title}
              description={loadedData?.description}
              rollsCount={loadedData?.numRolls}
              dupeRollsCount={loadedData?.dupeRolls}
              checked={true}
              onChange={(checked) => changeUrl(url, checked)}
            />
          );
        } else {
          return (
            <UrlWishlist
              key={url}
              url={url}
              title={loadedData?.title}
              description={loadedData?.description}
              rollsCount={loadedData?.numRolls}
              dupeRollsCount={loadedData?.dupeRolls}
              onRemove={() => changeUrl(url, false)}
            />
          );
        }
      })}

      {disabledBuiltinLists.map((list) => (
        <BuiltinWishlist
          key={list.url}
          url={list.url}
          name={list.name}
          title={undefined}
          description={undefined}
          checked={false}
          rollsCount={undefined}
          dupeRollsCount={undefined}
          onChange={(checked) => changeUrl(list.url, checked)}
        />
      ))}

      <NewUrlWishlist
        addWishlistDisabled={addUrlDisabled}
        onAddWishlist={(url) => changeUrl(url, true)}
      />

      <div className={settingClass}>
        {localFile && localInfo && (
          <>
            <div className={horizontalClass}>
              <label htmlFor="localWishList">{localInfo.title || localFile.filename}</label>
              <Switch
                name="localWishList"
                checked={localFile.enabled}
                onChange={(enabled) => dispatch(saveLocalWishList({ ...localFile, enabled }))}
              />
            </div>
            <div className={styles.fileDetails}>
              <span>
                {t('WishListRoll.NumRolls', { count: localInfo.numRolls })} / {localFile.filename}
              </span>
              <ConfirmButton danger onClick={() => dispatch(saveLocalWishList(null))}>
                {t('WishListRoll.RemoveFile')}
              </ConfirmButton>
            </div>
          </>
        )}
        <div className={fineprintClass}>{t('WishListRoll.LocalHelp')}</div>
        <FileUpload
          accept={{ 'text/plain': ['.txt'], 'application/json': ['.json'] }}
          onDrop={loadWishList}
          title={localFile ? t('WishListRoll.ReplaceFile') : t('WishListRoll.Import')}
        />
      </div>
    </section>
  );
}

function BuiltinWishlist({
  name,
  url,
  title,
  description,
  rollsCount,
  dupeRollsCount,
  checked,
  onChange,
}: {
  name: I18nKey;
  url: string;
  title: string | undefined;
  description: string | undefined;
  rollsCount: number | undefined;
  dupeRollsCount: number | undefined;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <div className={settingClass}>
      <Checkbox label={t(name)} name={name as keyof Settings} value={checked} onChange={onChange} />
      <ExternalLink href={url}>
        {rollsCount !== undefined && t('WishListRoll.NumRolls', { count: rollsCount })}
        {dupeRollsCount !== undefined &&
          dupeRollsCount > 0 &&
          t('WishListRoll.DupeRolls', { num: dupeRollsCount })}
      </ExternalLink>
      {(title || description) && (
        <div className={fineprintClass}>
          <b>{title}</b>
          <br />
          {description}
        </div>
      )}
    </div>
  );
}

function UrlWishlist({
  url,
  title,
  description,
  rollsCount,
  dupeRollsCount,
  onRemove,
}: {
  url: string;
  title: string | undefined;
  description: string | undefined;
  rollsCount: number | undefined;
  dupeRollsCount: number | undefined;
  onRemove: () => void;
}) {
  return (
    <div className={settingClass}>
      <label>{title || url}</label>
      <ConfirmButton key="delete" danger onClick={onRemove}>
        <AppIcon icon={deleteIcon} title={t('Loadouts.Delete')} />
      </ConfirmButton>
      {!title && <div className={fineprintClass}>{url}</div>}
      <ExternalLink href={url}>
        {rollsCount !== undefined && t('WishListRoll.NumRolls', { count: rollsCount })}
        {dupeRollsCount !== undefined &&
          dupeRollsCount > 0 &&
          t('WishListRoll.DupeRolls', { num: dupeRollsCount })}
      </ExternalLink>
      {description && <div className={fineprintClass}>{description}</div>}
    </div>
  );
}

function NewUrlWishlist({
  addWishlistDisabled,
  onAddWishlist,
}: {
  addWishlistDisabled: (url: string) => string | false;
  onAddWishlist: (url: string) => void;
}) {
  const [newWishlistSource, setNewWishlistSource] = useState('');
  const canAddError = addWishlistDisabled(newWishlistSource);
  const disabled = canAddError !== false;
  return (
    <div className={settingClass}>
      <div>{t('WishListRoll.ExternalSource')}</div>
      <div>
        <input
          type="text"
          className={styles.text}
          value={newWishlistSource}
          onChange={(e) => setNewWishlistSource(e.target.value)}
          placeholder={t('WishListRoll.ExternalSourcePlaceholder')}
        />
      </div>
      <div className={styles.tooltipDiv}>
        <PressTip tooltip={canAddError !== undefined ? canAddError : undefined}>
          <button
            type="button"
            className="dim-button"
            disabled={disabled}
            onClick={() => {
              onAddWishlist(newWishlistSource);
              setNewWishlistSource('');
            }}
          >
            <AppIcon icon={plusIcon} /> {t('WishListRoll.UpdateExternalSource')}
          </button>
        </PressTip>
      </div>
    </div>
  );
}
