import type { ItemId, MonsterId, TileContent } from '../game/types';

/** All content → visual mappings live here so art can be swapped later (§5). */
export const MONSTER_SPRITES: Record<MonsterId, string> = {
  rat: '🐀',
  bat: '🦇',
  skeleton: '💀',
  goblin: '👺',
  ghost: '👻',
  ogre: '👹',
  dragon: '🐉',
  hydraHead: '🐍',
  hydraBody: '🐲',
};

export const ITEM_SPRITES: Record<ItemId, string> = {
  gold: '💰',
  potion: '🧪',
  shield: '🛡️',
  scroll: '📜',
  heart: '❤️',
  chest: '🎁',
};

export const ITEM_NAMES: Record<ItemId, string> = {
  gold: 'Gold',
  potion: 'Potion',
  shield: 'Shield',
  scroll: 'Scroll of Sight',
  heart: 'Heart',
  chest: 'Treasure Chest',
};

export const STAIRS_SPRITE = '⬇️';
export const FLAG_SPRITE = '🚩';

export function spriteFor(content: TileContent): string | null {
  switch (content.kind) {
    case 'monster':
      return MONSTER_SPRITES[content.monster];
    case 'item':
      return ITEM_SPRITES[content.item];
    case 'stairs':
      return STAIRS_SPRITE;
    case 'empty':
      return null;
  }
}
