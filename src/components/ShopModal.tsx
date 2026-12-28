import React, { useState } from 'react';
import { Check, Lock, RotateCcw, ShoppingBag, Sparkles, X } from 'lucide-react';
import { isDevAccount, type PlayerProfile } from '../core/ranking';
import {
  isShopCosmeticUnlocked,
  SHOP_COSMETICS,
  type ShopCategory,
  type ShopCosmeticItem,
  type VictoryEffectId,
} from '../core/cosmeticsCatalog';
import { VictoryEffectsOverlay } from './VictoryEffectsOverlay';
import { sound } from '../core/sound';

interface ShopModalProps {
  profile: PlayerProfile;
  onClose: () => void;
}

const CATEGORIES: Array<{ id: ShopCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'chess', label: 'Chess' },
  { id: 'uno', label: 'UNO' },
  { id: 'connect4', label: 'Connect 4' },
  { id: 'checkers', label: 'Checkers' },
  { id: 'othello', label: 'Othello' },
  { id: 'tables', label: 'Tables' },
  { id: 'victory', label: 'Victory FX' },
];

export const ShopModal: React.FC<ShopModalProps> = ({ profile, onClose }) => {
  const [cat, setCat] = useState<ShopCategory>('all');
  const [selected, setSelected] = useState<ShopCosmeticItem>(SHOP_COSMETICS[0]);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [fxReplay, setFxReplay] = useState(0);
  const devUser = isDevAccount(profile);

  const visible = cat === 'all' ? SHOP_COSMETICS : SHOP_COSMETICS.filter((i) => i.category === cat);

  const handleSelectItem = (item: ShopCosmeticItem) => {
    sound.click();
    setSelected(item);
    if (item.category === 'victory') {
      setFxReplay((k) => k + 1);
      sound.win();
    }
  };

  const renderLiveMiniStage = (item: ShopCosmeticItem) => {
    if (item.category === 'chess') {
      const light = item.boardLight || '#EFECE4';
      const dark = item.boardDark || '#B5A287';
      const layout = [
        '♜', '', '♞', '♛',
        '', '♟', '', '',
        '', '', '♙', '',
        '♖', '♘', '', '♔',
      ];
      return (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 34px)',
            gridTemplateRows: 'repeat(4, 34px)',
            borderRadius: 9,
            overflow: 'hidden',
            border: `1.5px solid ${item.swatchB}`,
          }}
        >
          {layout.map((piece, idx) => {
            const r = Math.floor(idx / 4);
            const c = idx % 4;
            const isLightSq = (r + c) % 2 === 0;
            const isWhitePiece = r >= 2;
            return (
              <div
                key={idx}
                style={{
                  background: isLightSq ? light : dark,
                  display: 'grid',
                  placeItems: 'center',
                  fontSize: '1.2rem',
                  color: isWhitePiece ? item.swatchA : item.swatchB,
                  textShadow: '0 1px 2px rgba(0,0,0,0.45)',
                }}
              >
                {piece}
              </div>
            );
          })}
        </div>
      );
    }

    if (item.category === 'connect4') {
      const grid = [
        0, 0, 1, 0,
        0, 2, 1, 0,
        2, 1, 2, 1,
      ];
      return (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 30px)',
            gap: 6,
            padding: 10,
            borderRadius: 11,
            background: item.boardDark || '#1C1C23',
            border: '1px solid var(--border-strong)',
          }}
        >
          {grid.map((cell, idx) => (
            <div
              key={idx}
              style={{
                width: 30,
                height: 30,
                borderRadius: '50%',
                background:
                  cell === 1 ? item.swatchA : cell === 2 ? item.swatchB : '#0B0B0F',
                boxShadow: cell === 0 ? 'inset 0 2px 5px rgba(0,0,0,0.7)' : 'inset 0 -2px 4px rgba(0,0,0,0.28)',
              }}
            />
          ))}
        </div>
      );
    }

    if (item.category === 'checkers') {
      const light = item.boardLight || '#3A3A44';
      const dark = item.boardDark || '#23232B';
      const pieces: Record<number, { side: 1 | 2; king?: boolean }> = {
        1: { side: 2 },
        6: { side: 2, king: true },
        9: { side: 1 },
        14: { side: 1, king: true },
      };
      return (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 34px)',
            gridTemplateRows: 'repeat(4, 34px)',
            borderRadius: 9,
            overflow: 'hidden',
            border: '1px solid var(--border-strong)',
          }}
        >
          {Array.from({ length: 16 }).map((_, idx) => {
            const r = Math.floor(idx / 4);
            const c = idx % 4;
            const isDarkSq = (r + c) % 2 === 1;
            const p = pieces[idx];
            return (
              <div
                key={idx}
                style={{
                  background: isDarkSq ? dark : light,
                  display: 'grid',
                  placeItems: 'center',
                }}
              >
                {p && (
                  <div
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: '50%',
                      background: p.side === 1 ? item.swatchA : item.swatchB,
                      border: '2px solid rgba(255,255,255,0.28)',
                      display: 'grid',
                      placeItems: 'center',
                      fontSize: '0.72rem',
                      color: p.side === 1 ? '#FFFFFF' : '#111111',
                      fontWeight: 800,
                    }}
                  >
                    {p.king ? '♛' : ''}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      );
    }

    if (item.category === 'othello') {
      const cells = [
        0, 0, 0, 0,
        0, 1, 2, 0,
        0, 2, 1, 0,
        0, 0, 1, 0,
      ];
      return (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(4, 30px)',
            gap: 4,
            padding: 8,
            borderRadius: 11,
            background: item.boardDark || '#12221B',
            border: '1px solid var(--border-strong)',
          }}
        >
          {cells.map((c, idx) => (
            <div
              key={idx}
              style={{
                width: 30,
                height: 30,
                borderRadius: 5,
                background: 'rgba(255,255,255,0.04)',
                display: 'grid',
                placeItems: 'center',
              }}
            >
              {c !== 0 && (
                <div
                  style={{
                    width: 22,
                    height: 22,
                    borderRadius: '50%',
                    background: c === 1 ? item.swatchA : item.swatchB,
                  }}
                />
              )}
            </div>
          ))}
        </div>
      );
    }

    if (item.category === 'uno' || item.category === 'tables') {
      return (
        <div
          style={{
            padding: '14px 20px',
            borderRadius: 12,
            background: item.boardDark || '#14261C',
            border: `1.5px solid ${item.swatchB}`,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <div
            style={{
              width: 46,
              height: 64,
              borderRadius: 8,
              background: item.category === 'uno' ? item.swatchA : '#FAF8F3',
              color: item.category === 'uno' ? item.swatchB : '#111111',
              fontWeight: 900,
              fontSize: '0.95rem',
              display: 'grid',
              placeItems: 'center',
              border: `1.5px solid ${item.swatchB}`,
            }}
          >
            {item.category === 'uno' ? '+2' : 'A♠'}
          </div>
          <div
            style={{
              width: 46,
              height: 64,
              borderRadius: 8,
              background: item.swatchA,
              color: item.swatchB,
              fontWeight: 900,
              fontSize: '1.1rem',
              display: 'grid',
              placeItems: 'center',
              border: `1.5px solid ${item.swatchB}`,
            }}
          >
            {item.category === 'uno' ? '⇄' : '✦'}
          </div>
          <div
            style={{
              width: 46,
              height: 64,
              borderRadius: 8,
              background: 'linear-gradient(135deg, #DC2626, #CA8A04, #16A34A, #2563EB)',
              color: '#FFFFFF',
              fontWeight: 900,
              fontSize: '0.9rem',
              display: 'grid',
              placeItems: 'center',
              border: `1.5px solid ${item.swatchB}`,
            }}
          >
            +4
          </div>
        </div>
      );
    }

    // Victory Effect Live Explosion Preview!
    return (
      <div
        style={{
          position: 'relative',
          width: 210,
          height: 124,
          borderRadius: 12,
          background: '#0F1014',
          border: `1.5px solid ${item.swatchA}`,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 6,
          overflow: 'hidden',
        }}
      >
        <VictoryEffectsOverlay
          effect={item.slotValue as VictoryEffectId}
          contained
          replayKey={fxReplay}
        />
        <div style={{ fontSize: '1.35rem', fontWeight: 800, color: item.swatchA, zIndex: 2 }}>
          VICTORY!
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          style={{ zIndex: 2, padding: '3px 9px', fontSize: '0.7rem' }}
          onClick={(e) => {
            e.stopPropagation();
            sound.win();
            setFxReplay((k) => k + 1);
          }}
        >
          <RotateCcw size={11} /> Replay Burst
        </button>
      </div>
    );
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="ThePit Cosmetic Shop">
      <div className="modal-card" style={{ maxWidth: 740, textAlign: 'left', padding: 24 }}>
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
                ThePit Shop · Live Preview
              </h3>
              <div style={{ fontSize: '0.78rem', color: 'var(--ink-3)', marginTop: 2 }}>
                Click any skin for a live mini-board/FX preview · Hover for piece example
              </div>
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        {/* LIVE INTERACTIVE PREVIEW STAGE */}
        <div
          style={{
            padding: '16px 18px',
            borderRadius: 14,
            background: 'var(--surface-subtle)',
            border: '1px solid var(--border-strong)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 18,
            flexWrap: 'wrap',
            marginBottom: 16,
          }}
        >
          <div style={{ flex: 1, minWidth: 210 }}>
            <div style={{ fontSize: '0.7rem', color: 'var(--accent)', fontWeight: 800, letterSpacing: '0.06em', textTransform: 'uppercase' }}>
              LIVE PREVIEW · {selected.gameLabel}
            </div>
            <div style={{ fontFamily: 'var(--font-display)', fontSize: '1.18rem', fontWeight: 800, marginTop: 3 }}>
              {selected.name}
            </div>
            <div style={{ fontSize: '0.82rem', color: 'var(--ink-2)', marginTop: 4, lineHeight: 1.45 }}>
              {selected.description}
            </div>
            <div style={{ marginTop: 10, display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.74rem', color: 'var(--ink-3)' }}>
              <Sparkles size={12} style={{ color: 'var(--accent)' }} />
              Equip owned items in <strong>Profile → Cosmetics</strong>
            </div>
          </div>

          <div style={{ flexShrink: 0 }}>{renderLiveMiniStage(selected)}</div>
        </div>

        {/* Category Filter Pills */}
        <div className="filter-pills" style={{ marginBottom: 14 }}>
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

        {/* Cosmetic Showcase Grid (Click = Live Preview, Hover = Sample Piece Pop-up, Zero Prices) */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(195px, 1fr))',
            gap: 12,
            maxHeight: 340,
            overflowY: 'auto',
            paddingRight: 2,
          }}
        >
          {visible.map((item) => {
            const isSel = selected.id === item.id;
            const isHov = hoveredId === item.id;
            const unlocked = isShopCosmeticUnlocked(devUser, profile.redeemedCodes, item);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectItem(item)}
                onMouseEnter={() => setHoveredId(item.id)}
                onMouseLeave={() => setHoveredId((cur) => (cur === item.id ? null : cur))}
                style={{
                  position: 'relative',
                  padding: 14,
                  borderRadius: 12,
                  textAlign: 'left',
                  background: isSel ? 'rgba(198, 241, 53, 0.08)' : 'var(--surface-subtle)',
                  border: isSel ? '1.5px solid var(--accent)' : '1px solid var(--border)',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: 10,
                  transition: 'border-color 0.14s ease, transform 0.14s ease',
                }}
              >
                {/* Hover Piece Example Mini Pop-up */}
                {isHov && (
                  <div
                    style={{
                      position: 'absolute',
                      top: 8,
                      right: 8,
                      zIndex: 4,
                      padding: '5px 8px',
                      borderRadius: 8,
                      background: '#111116',
                      border: `1px solid ${item.swatchA}`,
                      boxShadow: '0 6px 18px rgba(0,0,0,0.55)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: '0.68rem',
                      fontWeight: 700,
                      color: 'var(--ink)',
                    }}
                  >
                    <span
                      style={{
                        width: 22,
                        height: 22,
                        borderRadius: '50%',
                        background: `linear-gradient(135deg, ${item.swatchA}, ${item.swatchB})`,
                        display: 'grid',
                        placeItems: 'center',
                        fontSize: '0.78rem',
                      }}
                    >
                      {item.icon}
                    </span>
                    <span>{item.pieceExampleLabel}</span>
                  </div>
                )}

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
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: unlocked ? 'var(--success)' : 'var(--ink-3)' }}>
                    {unlocked ? <Check size={11} /> : <Lock size={11} />}
                    {unlocked ? 'Owned' : 'Locked'}
                  </span>
                  <span>{isSel ? 'Previewing' : 'Preview'}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
