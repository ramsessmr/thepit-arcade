export type ShopCategory = 'all' | 'chess' | 'connect4' | 'checkers' | 'othello' | 'tables' | 'victory';

export type VictoryEffectId =
  | 'none'
  | 'snow_burst'
  | 'gold_confetti'
  | 'lime_sparks'
  | 'crimson_flame';

export interface ShopCosmeticItem {
  id: string;
  redeemCode: string;
  slot: 'chessSkin' | 'connect4Skin' | 'checkersSkin' | 'othelloSkin' | 'boardSkin' | 'victoryEffect';
  slotValue: string;
  category: Exclude<ShopCategory, 'all'>;
  gameLabel: string;
  name: string;
  description: string;
  swatchA: string;
  swatchB: string;
  boardLight?: string;
  boardDark?: string;
  icon: string;
  pieceExampleLabel: string;
}

export const SHOP_COSMETICS: ShopCosmeticItem[] = [
  // Chess Piece Skins
  {
    id: 'shop-chess-obsidian-brass',
    redeemCode: 'PIT-SHOP-CHESS-BRASS',
    slot: 'chessSkin',
    slotValue: 'obsidian_brass',
    category: 'chess',
    gameLabel: 'Chess Blitz',
    name: 'Obsidian & Brass Staunton',
    description: 'Sculpted matte obsidian kings paired with brushed antique brass highlights.',
    swatchA: '#18181B',
    swatchB: '#D4AF6A',
    boardLight: '#E5DEC9',
    boardDark: '#6B5842',
    icon: '♞',
    pieceExampleLabel: 'Brass Knight vs Obsidian King',
  },
  {
    id: 'shop-chess-frosted-glass',
    redeemCode: 'PIT-SHOP-CHESS-FROST',
    slot: 'chessSkin',
    slotValue: 'frosted_glass',
    category: 'chess',
    gameLabel: 'Chess Blitz',
    name: 'Winter Frosted Glass',
    description: 'Translucent glacier ice white pieces against deep polar slate.',
    swatchA: '#BAE6FD',
    swatchB: '#1E293B',
    boardLight: '#E0F2FE',
    boardDark: '#334155',
    icon: '♛',
    pieceExampleLabel: 'Glacier Queen vs Polar Slate',
  },
  {
    id: 'shop-chess-neon-lime',
    redeemCode: 'PIT-SHOP-CHESS-LIME',
    slot: 'chessSkin',
    slotValue: 'neon_lime',
    category: 'chess',
    gameLabel: 'Chess Blitz',
    name: 'Electric Lime & Carbon',
    description: 'High-contrast tournament pieces accented with signature ThePit lime.',
    swatchA: '#C6F135',
    swatchB: '#27272A',
    boardLight: '#2A2A34',
    boardDark: '#14141A',
    icon: '♜',
    pieceExampleLabel: 'Pit Lime Rook vs Carbon',
  },

  // Connect 4 Disc Skins
  {
    id: 'shop-c4-ember-bullion',
    redeemCode: 'PIT-SHOP-C4-EMBER',
    slot: 'connect4Skin',
    slotValue: 'ember_bullion',
    category: 'connect4',
    gameLabel: 'Connect 4',
    name: 'Lava Ember & Gold Bullion',
    description: 'Fiery crimson discs versus metallic satin gold coins.',
    swatchA: '#EF4444',
    swatchB: '#FACC15',
    boardDark: '#1C1C23',
    icon: '🔴',
    pieceExampleLabel: 'Ember Disc vs Gold Coin',
  },
  {
    id: 'shop-c4-glacier-aurora',
    redeemCode: 'PIT-SHOP-C4-GLACIER',
    slot: 'connect4Skin',
    slotValue: 'glacier_aurora',
    category: 'connect4',
    gameLabel: 'Connect 4',
    name: 'Glacier Ice & Aurora Mint',
    description: 'Winter-themed frosted cyan and luminous emerald tokens.',
    swatchA: '#38BDF8',
    swatchB: '#34D399',
    boardDark: '#111A24',
    icon: '❄️',
    pieceExampleLabel: 'Glacier Disc vs Aurora Disc',
  },
  {
    id: 'shop-c4-carbon-lime',
    redeemCode: 'PIT-SHOP-C4-LIME',
    slot: 'connect4Skin',
    slotValue: 'carbon_lime',
    category: 'connect4',
    gameLabel: 'Connect 4',
    name: 'Graphite & Electric Lime',
    description: 'Minimalist matte graphite discs paired with vivid Pit lime.',
    swatchA: '#71717A',
    swatchB: '#C6F135',
    boardDark: '#141418',
    icon: '🟢',
    pieceExampleLabel: 'Graphite vs Electric Lime',
  },

  // Checkers Piece Skins
  {
    id: 'shop-checkers-mahogany-bone',
    redeemCode: 'PIT-SHOP-CHK-MAHOGANY',
    slot: 'checkersSkin',
    slotValue: 'mahogany_bone',
    category: 'checkers',
    gameLabel: 'Checkers',
    name: 'Mahogany & Carved Bone',
    description: 'Classic salon checkers with engraved crown medallions.',
    swatchA: '#9A3412',
    swatchB: '#F5F5F4',
    boardLight: '#4A3B30',
    boardDark: '#261E18',
    icon: '⛀',
    pieceExampleLabel: 'Mahogany King vs Carved Bone',
  },
  {
    id: 'shop-checkers-titanium-copper',
    redeemCode: 'PIT-SHOP-CHK-TITANIUM',
    slot: 'checkersSkin',
    slotValue: 'titanium_copper',
    category: 'checkers',
    gameLabel: 'Checkers',
    name: 'Brushed Titanium & Copper',
    description: 'Industrial metallic discs with machined edge rings.',
    swatchA: '#94A3B8',
    swatchB: '#C2410C',
    boardLight: '#33363E',
    boardDark: '#1A1C21',
    icon: '♛',
    pieceExampleLabel: 'Titanium Crown vs Copper',
  },
  {
    id: 'shop-checkers-frost-slate',
    redeemCode: 'PIT-SHOP-CHK-FROST',
    slot: 'checkersSkin',
    slotValue: 'frost_slate',
    category: 'checkers',
    gameLabel: 'Checkers',
    name: 'Frost Crystal & Night Slate',
    description: 'Icy sky-blue checkers with crisp winter sheen.',
    swatchA: '#7DD3FC',
    swatchB: '#1E293B',
    boardLight: '#28364A',
    boardDark: '#131C28',
    icon: '⛂',
    pieceExampleLabel: 'Frost Crystal vs Night Slate',
  },

  // Othello Disc Skins
  {
    id: 'shop-othello-crimson-ivory',
    redeemCode: 'PIT-SHOP-OTH-CRIMSON',
    slot: 'othelloSkin',
    slotValue: 'crimson_ivory',
    category: 'othello',
    gameLabel: 'Othello',
    name: 'Crimson Club & Ivory',
    description: 'Deep ruby discs flipping into warm tournament ivory.',
    swatchA: '#DC2626',
    swatchB: '#FAF8F3',
    boardDark: '#1E1517',
    icon: '◉',
    pieceExampleLabel: 'Ruby Disc vs Ivory Disc',
  },
  {
    id: 'shop-othello-aurora-obsidian',
    redeemCode: 'PIT-SHOP-OTH-AURORA',
    slot: 'othelloSkin',
    slotValue: 'aurora_obsidian',
    category: 'othello',
    gameLabel: 'Othello',
    name: 'Aurora Violet & Pearl',
    description: 'Iridescent violet discs paired with clean pearl white.',
    swatchA: '#A855F7',
    swatchB: '#F4F4F6',
    boardDark: '#181424',
    icon: '◉',
    pieceExampleLabel: 'Aurora Violet vs Pearl Disc',
  },

  // Table Skins
  {
    id: 'shop-table-winter-lodge',
    redeemCode: 'PIT-SHOP-TBL-WINTER',
    slot: 'boardSkin',
    slotValue: 'brass',
    category: 'tables',
    gameLabel: 'Blackjack & Rummy',
    name: 'Winter Lodge Pine Felt',
    description: 'Deep evergreen wool felt with subtle frost-gold trim.',
    swatchA: '#14532D',
    swatchB: '#FDE047',
    boardDark: '#12291C',
    icon: '🃏',
    pieceExampleLabel: 'Pine Felt + Gold Trim Cards',
  },
  {
    id: 'shop-table-midnight-velvet',
    redeemCode: 'PIT-SHOP-TBL-VELVET',
    slot: 'boardSkin',
    slotValue: 'walnut',
    category: 'tables',
    gameLabel: 'Blackjack & Rummy',
    name: 'Midnight Velvet & Silver',
    description: 'Dark indigo club surface with crisp silver card backs.',
    swatchA: '#1E1B4B',
    swatchB: '#CBD5E1',
    boardDark: '#15142E',
    icon: '🀄',
    pieceExampleLabel: 'Midnight Velvet + Silver Back',
  },

  // Victory Effects!
  {
    id: 'shop-victory-snow-burst',
    redeemCode: 'PIT-FX-SNOW-BURST',
    slot: 'victoryEffect',
    slotValue: 'snow_burst',
    category: 'victory',
    gameLabel: 'Victory FX',
    name: 'Snowstorm Explosion',
    description: 'Explodes across the victory screen with glowing icy snowflakes.',
    swatchA: '#E0F2FE',
    swatchB: '#38BDF8',
    icon: '❄️',
    pieceExampleLabel: '❄️ Icy Snow Burst FX',
  },
  {
    id: 'shop-victory-gold-confetti',
    redeemCode: 'PIT-FX-GOLD-SHOWER',
    slot: 'victoryEffect',
    slotValue: 'gold_confetti',
    category: 'victory',
    gameLabel: 'Victory FX',
    name: 'Championship Gold Shower',
    description: 'Celebratory shower of gold bullion & ivory confetti on win.',
    swatchA: '#FACC15',
    swatchB: '#FEF08A',
    icon: '✨',
    pieceExampleLabel: '✨ Gold Confetti FX',
  },
  {
    id: 'shop-victory-lime-sparks',
    redeemCode: 'PIT-FX-LIME-SHOCK',
    slot: 'victoryEffect',
    slotValue: 'lime_sparks',
    category: 'victory',
    gameLabel: 'Victory FX',
    name: 'ThePit Lime Shockwave',
    description: 'High-voltage electric lime sparks erupting across the arena.',
    swatchA: '#C6F135',
    swatchB: '#4ADE80',
    icon: '⚡',
    pieceExampleLabel: '⚡ Electric Lime Burst FX',
  },
  {
    id: 'shop-victory-crimson-flame',
    redeemCode: 'PIT-FX-INFERNO-FLAME',
    slot: 'victoryEffect',
    slotValue: 'crimson_flame',
    category: 'victory',
    gameLabel: 'Victory FX',
    name: 'Inferno Ember Burst',
    description: 'Fiery red and amber sparks exploding on match victory.',
    swatchA: '#EF4444',
    swatchB: '#F97316',
    icon: '🔥',
    pieceExampleLabel: '🔥 Crimson Flame FX',
  },
];

export function isShopCosmeticUnlocked(
  isDev: boolean,
  redeemedCodes: string[],
  item: ShopCosmeticItem
): boolean {
  return isDev || redeemedCodes.includes(item.redeemCode);
}
