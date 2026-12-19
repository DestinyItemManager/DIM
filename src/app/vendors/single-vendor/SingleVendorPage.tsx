import { DestinyAccount } from 'app/accounts/destiny-account';
import ShowPageLoading from 'app/dim-ui/ShowPageLoading';
import { t } from 'app/i18next-t';
import { useLoadStores } from 'app/inventory/store/hooks';
import { getCurrentStore } from 'app/inventory/stores-helpers';
import clsx from 'clsx';
import { useSelector } from 'react-redux';
import { useLocation, useParams } from 'react-router';
import { storesSelector } from '../../inventory/selectors';
import SingleVendor from './SingleVendor';
import * as styles from './SingleVendorPage.m.scss';

/**
 * A page that loads its own info for a single vendor, so we can link to a vendor or show engram previews.
 */
export default function SingleVendorPage({ account }: { account: DestinyAccount }) {
  const { vendorHash: vendorHashString } = useParams();
  const vendorHash = parseInt(vendorHashString ?? '', 10);
  const { search } = useLocation();
  const stores = useSelector(storesSelector);
  const storesLoaded = useLoadStores(account);

  // TODO: get for all characters, or let people select a character? This is a hack
  // we at least need to display that character!
  const characterId =
    (search && new URLSearchParams(search).get('characterId')) ||
    (stores.length && getCurrentStore(stores)?.id);
  if (!characterId) {
    // When this page is opened directly, we need the stores to pick a character
    if (!storesLoaded) {
      return <ShowPageLoading message={t('Loading.Profile')} />;
    }
    throw new Error('no characters chosen or found to use for vendor API call');
  }

  return (
    <div className={clsx(styles.page, 'dim-page')}>
      <SingleVendor
        account={account}
        vendorHash={vendorHash}
        characterId={characterId}
        updatePageTitle
      />
    </div>
  );
}
