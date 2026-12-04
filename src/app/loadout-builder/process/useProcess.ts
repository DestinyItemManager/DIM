import { SetBonusCounts } from '@destinyitemmanager/dim-api-types';
import { PluggableInventoryItemDefinition } from 'app/inventory/item-types';
import { unlockedPlugSetItemsSelector } from 'app/inventory/selectors';
import { DimStore } from 'app/inventory/store-types';
import { Loadout } from 'app/loadout/loadout-types';
import { ModMap } from 'app/loadout/mod-assignment-utils';
import { useD2Definitions } from 'app/manifest/selectors';
import { infoLog } from 'app/utils/log';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import type { ProcessInputs } from '../process-worker/process';
import { ProcessArmorSet, ProcessStatistics } from '../process-worker/types';
import {
  ArmorEnergyRules,
  DesiredStatRange,
  ItemsByBucket,
  ModStatChanges,
  StatRanges,
} from '../types';
import { FontOptionsByBucket } from './font-mod-options';
import { getAutoMods } from './mappers';
import { runProcess } from './process-wrapper';

interface ProcessState {
  processing: boolean;
  startTime: number;
  resultStoreId: string;
  result: {
    sets: ProcessArmorSet[];
    /**
     * The mods and rules used to generate the sets above. The sets
     * are guaranteed (modulo bugs in worker) to fit these mods given
     * these settings, so set rendering must use these to render sets.
     * Otherwise set rendering may render old sets with new settings/mods,
     * which will fail in ways indistinguishable from legitimate mismatches.
     */
    mods: PluggableInventoryItemDefinition[];
    replaceableFonts: PluggableInventoryItemDefinition[];
    loadout: Loadout;
    desiredStatRanges: DesiredStatRange[];
    armorEnergyRules: ArmorEnergyRules;
    modStatChanges: ModStatChanges;
    includeRuntimeStatBenefits: boolean;
    combos: number;
    processTime: number;
    statRangesFiltered?: StatRanges;

    // What the actual process did to remove some sets.
    processInfo: ProcessStatistics | undefined;
  } | null;
  totalCombos: number;
  completedCombos: number;
}

let lastProgress = 0;

/**
 * Hook to process all the stat groups for LO in a web worker.
 */
export function useProcess({
  selectedStore,
  loadout,
  replaceableFonts,
  filteredItems,
  lockedModMap,
  setBonuses,
  perks,
  modStatChanges,
  armorEnergyRules,
  desiredStatRanges,
  anyExotic,
  autoStatMods,
  fontOptions,
  includeRuntimeStatBenefits,
  strictUpgrades,
}: {
  selectedStore: DimStore;
  loadout: Loadout;
  replaceableFonts: PluggableInventoryItemDefinition[];
  filteredItems: ItemsByBucket;
  lockedModMap: ModMap;
  setBonuses: SetBonusCounts;
  perks: number[];
  modStatChanges: ModStatChanges;
  armorEnergyRules: ArmorEnergyRules;
  desiredStatRanges: DesiredStatRange[];
  anyExotic: boolean;
  autoStatMods: boolean;
  fontOptions?: FontOptionsByBucket;
  includeRuntimeStatBenefits: boolean;
  strictUpgrades: boolean;
}) {
  const [{ result, processing, totalCombos, completedCombos, startTime, resultStoreId }, setState] =
    useState<ProcessState>({
      processing: false,
      startTime: 0,
      resultStoreId: selectedStore.id,
      result: null,
      totalCombos: 0,
      completedCombos: 0,
    });
  const autoModDefs = useAutoMods(selectedStore.id);
  const firstTime = result === null;
  const resultContext = useMemo(
    () => ({
      loadout:
        includeRuntimeStatBenefits === (loadout.parameters?.includeRuntimeStatBenefits ?? true)
          ? loadout
          : { ...loadout, parameters: { ...loadout.parameters, includeRuntimeStatBenefits } },
      mods: lockedModMap.allMods,
      replaceableFonts,
      desiredStatRanges,
      armorEnergyRules,
      modStatChanges,
      includeRuntimeStatBenefits,
    }),
    [
      loadout,
      lockedModMap.allMods,
      replaceableFonts,
      desiredStatRanges,
      armorEnergyRules,
      modStatChanges,
      includeRuntimeStatBenefits,
    ],
  );

  // Normally we'd just use the cleanup function in the main useEffect, but we
  // want to be able to short circuit updates without killing in-progress
  // processes.
  const cleanupRef = useRef<() => void>(undefined);
  useEffect(
    () => () => {
      // Cleanup the previous process if it exists
      cleanupRef.current?.();
      cleanupRef.current = undefined;
    },
    [],
  );
  // This allows for some memoization of the inputs to the worker
  const lastRunRef = useRef<{
    input: ProcessInputs;
    storeId: string;
    context: typeof resultContext;
  }>(undefined);

  useEffect(() => {
    const doProcess = async () => {
      const handleProgress = (completed: number, total: number) => {
        const now = Date.now();
        // Save some UI recomputation cycles and prevent flickering, by updating the progress display at most every half second
        if (now - lastProgress > 500 || total === completed) {
          setState((state) => ({
            ...state,
            totalCombos: total,
            completedCombos: completed,
          }));
          lastProgress = now;
        }
      };

      const lastRun = lastRunRef.current;
      const processInfo = runProcess({
        autoModDefs,
        filteredItems,
        lockedModMap,
        setBonuses,
        perks,
        modStatChanges,
        armorEnergyRules,
        desiredStatRanges,
        anyExotic,
        autoStatMods,
        fontOptions,
        stopOnFirstSet: false,
        strictUpgrades,
        lastInput: lastRun?.storeId === selectedStore.id ? lastRun.input : undefined,
        onProgress: handleProgress,
      });
      if (processInfo === undefined) {
        infoLog('loadout optimizer', 'Inputs were equal to the previous run, not recalculating');
        if (lastRun && lastRun.context !== resultContext) {
          // A different set of replaceable Fonts can produce identical worker inputs.
          // Update a finished result now, or use the new context when this run finishes.
          lastRun.context = resultContext;
          setState((state) =>
            state.result && !state.processing
              ? { ...state, result: { ...state.result, ...resultContext } }
              : state,
          );
        }
        return;
      }

      const { cleanup, resultPromise, input } = processInfo;
      cleanupRef.current?.();
      cleanupRef.current = cleanup;
      const run = { input, storeId: selectedStore.id, context: resultContext };
      lastRunRef.current = run;

      setState((state) => ({
        processing: true,
        startTime: Date.now(),
        resultStoreId: selectedStore.id,
        result: selectedStore.id === state.resultStoreId ? state.result : null,
        totalCombos: 0,
        completedCombos: 0,
      }));

      try {
        const { sets, combos, statRangesFiltered, processInfo, processTime } = await resultPromise;
        if (cleanupRef.current !== cleanup) {
          return;
        }
        const context = run.context;
        setState((oldState) => ({
          ...oldState,
          processing: false,
          result: {
            sets,
            ...context,
            combos,
            processTime,
            statRangesFiltered,
            processInfo,
          },
        }));
      } catch (error) {
        // Switching search options terminates the old workers. Their rejection
        // must not clear the active search or surface as an unhandled error.
        if (cleanupRef.current === cleanup) {
          lastRunRef.current = undefined;
          setState((state) => ({ ...state, processing: false }));
          throw error;
        }
      } finally {
        cleanup();
        if (cleanupRef.current === cleanup) {
          cleanupRef.current = undefined;
        }
      }
    };

    const timer = setTimeout(
      () => {
        doProcess();
      },
      firstTime ? 0 : 500,
    );

    return () => {
      clearTimeout(timer);
    };
  }, [
    filteredItems,
    selectedStore.id,
    desiredStatRanges,
    anyExotic,
    armorEnergyRules,
    autoStatMods,
    fontOptions,
    resultContext,
    lockedModMap,
    setBonuses,
    perks,
    modStatChanges,
    autoModDefs,
    strictUpgrades,
    firstTime,
  ]);

  return {
    result: resultStoreId === selectedStore.id ? result : null,
    processing,
    startTime,
    totalCombos,
    completedCombos,
  };
}

/**
 * Compute information about the mods LO could automatically assign.
 */
export function useAutoMods(storeId: string) {
  const defs = useD2Definitions()!;
  const unlockedPlugs = useSelector(unlockedPlugSetItemsSelector(storeId));
  return useMemo(() => getAutoMods(defs, unlockedPlugs), [defs, unlockedPlugs]);
}
