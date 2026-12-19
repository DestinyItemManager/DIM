import { t } from 'app/i18next-t';
import { DestinyDisplayPropertiesDefinition } from 'bungie-api-ts/destiny2';
import clsx from 'clsx';
import React from 'react';
import BungieImage from '../dim-ui/BungieImage';
import { ActivityModifier } from './ActivityModifier';
import { DungeonCharacterProgress } from './dungeon-info';
import * as dungeonStyles from './DungeonDisplay.m.scss';
import './milestone.scss';
import * as styles from './RaidDisplay.m.scss';

/**
 * Shows each character's weekly challenge status and the selected character's difficulty details.
 */
export function DungeonDisplay({
  displayProperties,
  characters,
  children,
}: {
  displayProperties: DestinyDisplayPropertiesDefinition;
  characters: readonly DungeonCharacterProgress[];
  children?: React.ReactNode;
}) {
  return (
    <div className="milestone-quest">
      <div className="milestone-icon">
        {displayProperties.hasIcon && (
          <BungieImage className="milestone-img" src={displayProperties.icon} />
        )}
      </div>

      <div className={clsx('milestone-info', styles.raidTiers)}>
        <span className="milestone-name">{displayProperties.name}</span>

        <div className={styles.questObjectives}>
          <div>{t('Milestone.Weekly')}</div>
          <dl className={dungeonStyles.characters}>
            {characters.map(({ id, label, complete }) => (
              <div key={id}>
                <dt>{label}</dt>
                <dd className={complete ? dungeonStyles.complete : undefined}>
                  {complete === undefined
                    ? t('Objectives.Unavailable')
                    : complete
                      ? t('Objectives.Complete')
                      : t('Objectives.Incomplete')}
                </dd>
              </div>
            ))}
          </dl>
        </div>

        {children}
      </div>
    </div>
  );
}

/**
 * Describes difficulty tier and modifiers if applicable.
 *
 * Similar in structure to Raid Activities, but Bungie API does not expose
 * phase information for Dungeons.
 */
export function DungeonActivity({
  displayName,
  modifierHashes,
}: {
  displayName?: string;
  modifierHashes: readonly number[];
}) {
  return (
    <div className={styles.raidActivity}>
      {displayName && <span className="milestone-name">{displayName}</span>}

      {modifierHashes.map((modifierHash) => (
        <ActivityModifier key={modifierHash} modifierHash={modifierHash} small />
      ))}
    </div>
  );
}
