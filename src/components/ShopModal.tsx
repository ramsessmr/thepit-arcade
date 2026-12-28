import React, { useState } from 'react';
import { ShoppingBag, Sparkles, X } from 'lucide-react';
import { sound } from '../core/sound';

interface ShopModalProps {
  onClose: () => void;
}

type ShopCategory = 'all' | 'chess' | 'connect4' | 'checkers' | 'othello' | 'tables';

interface ShopShowcaseItem {
  id: string;
  category: Exclude<ShopCategory, 'all'>;
  gameLabel: string;
  name: string;
  description: string;
  swatchA: string;
  swatchB: string;
  icon: string;
}

const SHOP_ITEMS: ShopShowcaseItem[] = [
  // Chess Piece Skins
  {
    id: 'chess-obsidian-brass',
    category: 'chess',
    gameLabel: 'Chess Blitz',
    name: 'Obsidian & Brass Staunton',
    description: 'Sculpted matte obsidian kings paired with brushed antique brass highlights.',
    swatchA: '#18181B',
    swatchB: '#D4AF6A',
    icon: '♞',
  },
  {
    id: 'chess-frosted-glass',
    category: 'chess',
    gameLabel: 'Chess Blitz',
    name: 'Winter Frosted Glass',
    description: 'Translucent glacier ice white pieces against deep polar slate.',
    swatchA: '#BAE6FD',
    swatchB: '#334155',
    icon: '♛',
  },
  {
    id: 'chess-neon-wire',
    category: 'chess',
    gameLabel: 'Chess Blitz',
    name: 'Electric Lime & Carbon',
    description: 'High-contrast tournament pieces accented with signature ThePit lime.',
    swatchA: '#C6F135',
    swatchB: '#27272A',
    icon: '♜',
  },

  // Connect 4 Disc Skins
  {
    id: 'c4-ember-bullion',
    category: 'connect4',
    gameLabel: 'Connect 4',
    name: 'Lava Ember & Gold Bullion',
    description: 'Fiery crimson discs versus metallic satin gold coins.',
    swatchA: '#EF4444',
    swatchB: '#FACC15',
    icon: '🔴',
  },
  {
    id: 'c4-glacier-aurora',
    category: 'connect4',
    gameLabel: 'Connect 4',
    name: 'Glacier Ice & Aurora Mint',
    description: 'Winter-themed frosted cyan and luminous emerald tokens.',
    swatchA: '#38BDF8',
    swatchB: '#34D399',
    icon: '❄️',
  },
  {
    id: 'c4-carbon-lime',
    category: 'connect4',
    gameLabel: 'Connect 4',
    name: 'Graphite & Electric Lime',
    description: 'Minimalist matte graphite discs paired with vivid Pit lime.',
    swatchA: '#52525B',
    swatchB: '#C6F135',
    icon: '🟢',
  },

  // Checkers Piece Skins
  {
    id: 'checkers-mahogany-bone',
    category: 'checkers',
    gameLabel: 'Checkers',
    name: 'Mahogany & Carved Bone',
    description: 'Classic salon checkers with engraved crown medallions.',
    swatchA: '#9A3412',
    swatchB: '#F5F5F4',
    icon: '⛀',
  },
  {
    id: 'checkers-titanium-copper',
    category: 'checkers',
    gameLabel: 'Checkers',
    name: 'Brushed Titanium & Copper',
    description: 'Industrial metallic discs with machined edge rings.',
    swatchA: '#94A3B8',
    swatchB: '#C2410C',
    icon: '♛',
  },
  {
    id: 'checkers-frost-slate',
    category: 'checkers',
    gameLabel: 'Checkers',
    name: 'Frost Crystal & Night Slate',
    description: 'Icy sky-blue checkers with crisp winter sheen.',
    swatchA: '#7DD3FC',
    swatchB: '#1E293B',
    icon: '⛂',
  },

  // Othello Disc Skins
  {
    id: 'othello-crimson-ivory',
    category: 'othello',
    gameLabel: 'Othello',
    name: 'Crimson Club & Ivory',
    description: 'Deep ruby discs flipping into warm tournament ivory.',
    swatchA: '#DC2626',
    swatchB: '#FAF8F3',
    icon: '◉',
  },
  {
    id: 'othello-aurora-obsidian',
    category: 'othello',
    gameLabel: 'Othello',
    name: 'Aurora Violet & Pearl',
    description: 'Iridescent violet discs paired with clean pearl white.',
    swatchA: '#A855F7',
    swatchB: '#F4F4F6',
    icon: '◉',
  },

  // Card & Table Skins
  {
    id: 'table-winter-lodge',
    category: 'tables',
    gameLabel: 'Blackjack & Rummy',
    name: 'Winter Lodge Pine Felt',
    description: 'Deep evergreen wool felt with subtle frost-gold trim.',
    swatchA: '#14532D',
    swatchB: '#FDE047',
    icon: '🃏',
  },
  {
    id: 'table-midnight-velvet',
    category: 'tables',
    gameLabel: 'Blackjack & Rummy',
    name: 'Midnight Velvet & Silver',
    description: 'Dark indigo club surface with crisp silver card backs.',
    swatchA: '#1E1B4B',
    swatchB: '#CBD5E1',
    icon: '🀄',
  },
];

const CATEGORIES: Array<{ id: ShopCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'chess', label: 'Chess' },
  { id: 'connect4', label: 'Connect 4' },
  { id: 'checkers', label: 'Checkers' },
  { id: 'othello', label: 'Othello' },
  { id: 'tables', label: 'Tables' },
];

export const ShopModal: React.FC<ShopModalProps> = ({ onClose }) => {
  const [cat, setCat] = useState<ShopCategory>('all');
  const visible = cat === 'all' ? SHOP_ITEMS : SHOP_ITEMS.filter((i) => i.category === cat);

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="ThePit Cosmetic Shop">
      <div className="modal-card" style={{ maxWidth: 680, textAlign: 'left', padding: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: 11,
                background: 'var(--accent-muted)',
                border: '1px solid rgba(198, 241, 53, 0.4)',
                display: 'grid',
                placeItems: 'center',
                color: 'var(--accent)',
              }}
            >
              <ShoppingBag size={19} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.25rem' }}>
                ThePit Shop
              </h3>
              <div style={{ fontSize: '0.78rem', color: 'var(--ink-3)', marginTop: 2 }}>
                Cosmetic piece &amp; board skins · Preview catalog (zero gameplay advantage)
              </div>
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        {/* Category Filter Pills */}
        <div className="filter-pills" style={{ marginBottom: 16 }}>
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`filter-pill ${cat === c.id ? 'active' : ''}`}
              onClick={() => {
                sound.click();
                setCat(c.id);
              }}
            >
              {c.label}
            </button>
          ))}
        </div>

        {/* Cosmetic Showcase Grid (No prices / No currency) */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(195px, 1fr))',
            gap: 12,
            maxHeight: 410,
            overflowY: 'auto',
            paddingRight: 2,
          }}
        >
          {visible.map((item) => (
            <div
              key={item.id}
              style={{
                padding: 14,
                borderRadius: 12,
                background: 'var(--surface-subtle)',
                border: '1px solid var(--border)',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <span
                      style={{
                        width: 24,
                        height: 24,
                        borderRadius: '50%',
                        background: item.swatchA,
                        border: '1.5px solid rgba(255,255,255,0.22)',
                        display: 'grid',
                        placeItems: 'center',
                        fontSize: '0.75rem',
                      }}
                    >
                      {item.icon}
                    </span>
                    <span
                      style={{
                        width: 18,
                        height: 18,
                        borderRadius: '50%',
                        background: item.swatchB,
                        border: '1.5px solid rgba(255,255,255,0.2)',
                        marginLeft: -10,
                      }}
                    />
                  </div>
                  <span style={{ fontSize: '0.68rem', color: 'var(--ink-3)', fontWeight: 700 }}>
                    {item.gameLabel}
                  </span>
                </div>

                <div style={{ fontWeight: 700, fontSize: '0.88rem', color: 'var(--ink)', marginBottom: 4 }}>
                  {item.name}
                </div>
                <div style={{ fontSize: '0.76rem', color: 'var(--ink-2)', lineHeight: 1.45 }}>
                  {item.description}
                </div>
              </div>

              <div
                style={{
                  paddingTop: 8,
                  borderTop: '1px solid var(--border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  fontSize: '0.72rem',
                  color: 'var(--ink-3)',
                  fontWeight: 600,
                }}
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: 'var(--accent)' }}>
                  <Sparkles size={11} /> Coming Soon
                </span>
                <span>Cosmetic</span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
