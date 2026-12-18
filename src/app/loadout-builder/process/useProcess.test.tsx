import { jest } from '@jest/globals';
import { act, fireEvent, render, renderHook } from '@testing-library/react';
import { hashesToPluggableItems } from 'app/inventory/store/sockets';
import { newLoadout } from 'app/loadout-drawer/loadout-utils';
import { updateLoadout } from 'app/loadout/actions';
import { categorizeArmorMods, ModMap } from 'app/loadout/mod-assignment-utils';
import { getTotalModStatChanges } from 'app/loadout/stats';
import { mapValues } from 'app/utils/collections';
import { BucketHashes } from 'data/d2/generated-enums';
import { noop } from 'es-toolkit';
import { PropsWithChildren, ReactNode, useState } from 'react';
import { Provider } from 'react-redux';
import { legacy_createStore as createStore } from 'redux';
import { getTestDefinitions, getTestStores, setupi18n } from 'testing/test-utils';
import GeneratedSetButtons from '../generated-sets/GeneratedSetButtons';
import { CompareSet } from '../loadout-builder-reducer';
import { loDefaultArmorEnergyRules } from '../types';

const meleeFont = 633101315;
const grenadeFont = 1781551382;
const classFont = 1193713026;

beforeAll(setupi18n);

test('publishes new Font selections alongside the matching result, including cached searches', async () => {
  const [defs, [selectedStore]] = await Promise.all([getTestDefinitions(), getTestStores()]);
  const store = createStore(() => ({ manifest: { d2Manifest: defs }, inventory: {} }));
  const wrapper = ({ children }: PropsWithChildren) => (
    <Provider store={store}>{children}</Provider>
  );
  const loadout = newLoadout('Saved build', [], selectedStore.classType);
  loadout.parameters = { includeRuntimeStatBenefits: false };
  const pinnedFonts = hashesToPluggableItems(defs, [grenadeFont, grenadeFont]);
  const required = categorizeArmorMods([], []).modMap;
  const pinned = { ...required, allMods: pinnedFonts };
  const workerResult = { sets: [], combos: 1 };
  const firstRun = Promise.withResolvers<typeof workerResult>();
  const nextRun = Promise.withResolvers<typeof workerResult>();
  const searches = [firstRun, nextRun];
  // Hold each distinct search open so the previous result stays on screen.
  const runProcess = ({
    lockedModMap,
    lastInput,
  }: {
    lockedModMap: ModMap;
    lastInput?: ModMap;
  }) => {
    if (lockedModMap === lastInput) {
      return undefined;
    }
    return { cleanup: () => noop(), input: lockedModMap, resultPromise: searches.shift()!.promise };
  };
  jest.unstable_mockModule('./process-wrapper', () => ({ runProcess }));
  const { useProcess } = await import('./useProcess');
  const initialProps: Parameters<typeof useProcess>[0] = {
    selectedStore,
    loadout,
    lockedModMap: required,
    replaceableFonts: pinnedFonts,
    filteredItems: {
      [BucketHashes.Helmet]: [],
      [BucketHashes.Gauntlets]: [],
      [BucketHashes.ChestArmor]: [],
      [BucketHashes.LegArmor]: [],
      [BucketHashes.ClassArmor]: [],
    },
    setBonuses: {},
    perks: [],
    modStatChanges: getTotalModStatChanges(defs, [], undefined, selectedStore.classType, true),
    armorEnergyRules: loDefaultArmorEnergyRules,
    desiredStatRanges: [],
    anyExotic: false,
    autoStatMods: false,
    includeRuntimeStatBenefits: true,
    strictUpgrades: false,
  };
  jest.useFakeTimers();
  try {
    const { result, rerender } = renderHook(useProcess, { initialProps, wrapper });
    await act(() => jest.advanceTimersByTimeAsync(0));
    await act(async () => firstRun.resolve(workerResult));
    const firstResult = result.current.result!;
    expect(firstResult.replaceableFonts).toBe(pinnedFonts);
    expect(firstResult.loadout.parameters?.includeRuntimeStatBenefits).toBe(true);

    const next = {
      ...initialProps,
      lockedModMap: pinned,
      replaceableFonts: [],
      includeRuntimeStatBenefits: false,
    };
    rerender(next);
    await act(() => jest.advanceTimersByTimeAsync(500));
    expect(result.current.processing).toBe(true);
    expect(result.current.result).toBe(firstResult);

    const renamed = { ...loadout, name: 'Edited during search' };
    rerender({ ...next, loadout: renamed });
    await act(() => jest.advanceTimersByTimeAsync(500));
    expect(result.current.result).toBe(firstResult);
    await act(async () => nextRun.resolve(workerResult));
    expect(result.current.result?.mods).toBe(pinnedFonts);
    expect(result.current.result?.loadout).toBe(renamed);
    expect(result.current.result?.replaceableFonts).toEqual([]);

    const otherFonts = hashesToPluggableItems(defs, [classFont]);
    rerender({ ...next, replaceableFonts: otherFonts });
    await act(() => jest.advanceTimersByTimeAsync(500));
    expect(result.current.result?.replaceableFonts).toBe(otherFonts);
    expect(result.current.result?.sets).toBe(workerResult.sets);
  } finally {
    jest.useRealTimers();
  }
});

test('Compare saves the Fonts from the result clicked before the next search finished', async () => {
  const [defs, [store]] = await Promise.all([getTestDefinitions(), getTestStores()]);
  const reduxStore = createStore(() => ({
    manifest: { d2Manifest: defs },
    accounts: {},
    dimApi: {},
  }));
  const dispatch = jest.spyOn(reduxStore, 'dispatch');
  const loadout = newLoadout('Original build', [], store.classType);
  loadout.parameters = { includeRuntimeStatBenefits: true };
  const stats = mapValues(
    getTotalModStatChanges(defs, [], undefined, store.classType, true),
    ({ value }) => value,
  );
  const set = { armor: [], stats, armorStats: stats, statMods: [meleeFont, meleeFont, classFont] };
  // Render the drawer's real save action without loading the full inventory views.
  jest.unstable_mockModule('app/dim-ui/Sheet', () => ({
    default: ({ children }: PropsWithChildren) => children,
  }));
  jest.unstable_mockModule('app/loadout/LoadoutView', () => ({
    default: ({ actionButtons }: { actionButtons: ReactNode[] }) => actionButtons,
  }));
  jest.unstable_mockModule('app/dim-ui/useConfirm', () => ({
    default: () => [null, () => Promise.resolve(true)],
  }));
  const { default: CompareLoadoutsDrawer } =
    await import('../generated-sets/CompareLoadoutsDrawer');
  function Results({ requiredFonts }: { requiredFonts: number[] }) {
    const [selection, setSelection] = useState<CompareSet>();
    return (
      <>
        <GeneratedSetButtons
          originalLoadout={
            requiredFonts.length
              ? { ...loadout, parameters: { includeRuntimeStatBenefits: false } }
              : loadout
          }
          store={store}
          items={set.armor}
          set={set}
          lockedMods={hashesToPluggableItems(defs, requiredFonts)}
          canCompareLoadouts={true}
          lbDispatch={(action) => {
            if (action.type === 'openCompareDrawer') {
              setSelection(action.compareSet);
            }
          }}
        />
        {selection && (
          <CompareLoadoutsDrawer
            compareSet={selection}
            loadouts={[loadout]}
            selectedStore={store}
            onClose={() => setSelection(undefined)}
          />
        )}
      </>
    );
  }
  const { getByRole, rerender } = render(<Results requiredFonts={[]} />, {
    wrapper: ({ children }) => <Provider store={reduxStore}>{children}</Provider>,
  });
  fireEvent.click(getByRole('button', { name: 'Compare Loadout' }));
  rerender(<Results requiredFonts={[grenadeFont, grenadeFont]} />);
  await act(async () => {
    fireEvent.click(getByRole('button', { name: 'Save as Original build' }));
  });
  expect(dispatch).toHaveBeenCalledWith(
    updateLoadout({
      ...loadout,
      parameters: { includeRuntimeStatBenefits: true, mods: [meleeFont, meleeFont, classFont] },
    }),
  );
});
