import React, { useMemo } from 'react';
import type { VictoryEffectId } from '../core/cosmeticsCatalog';

interface VictoryEffectsOverlayProps {
  effect: VictoryEffectId;
  contained?: boolean; // true inside Shop preview stage, false = full screen over Victory modal
  replayKey?: number;
}

interface BurstParticle {
  id: number;
  tx: number;
  ty: number;
  rot: number;
  scale: number;
  delayMs: number;
  durationMs: number;
  glyph: string;
  color: string;
}

const EFFECT_META: Record<
  Exclude<VictoryEffectId, 'none'>,
  { glyphs: string[]; colors: string[] }
> = {
  snow_burst: {
    glyphs: ['❄️', '❅', '✦', '•'],
    colors: ['#FFFFFF', '#E0F2FE', '#7DD3FC', '#38BDF8'],
  },
  gold_confetti: {
    glyphs: ['◆', '★', '■', '✦'],
    colors: ['#FDE047', '#FACC15', '#FEF08A', '#D97706'],
  },
  lime_sparks: {
    glyphs: ['⚡', '✦', '◆', '•'],
    colors: ['#C6F135', '#A3E635', '#4ADE80', '#FFFFFF'],
  },
  crimson_flame: {
    glyphs: ['🔥', '✦', '◆', '•'],
    colors: ['#EF4444', '#F97316', '#FACC15', '#FB923C'],
  },
};

export const VictoryEffectsOverlay: React.FC<VictoryEffectsOverlayProps> = ({
  effect,
  contained = false,
  replayKey = 0,
}) => {
  const particles = useMemo<BurstParticle[]>(() => {
    if (effect === 'none') return [];
    const cfg = EFFECT_META[effect];
    const count = contained ? 28 : 42;
    const spreadX = contained ? 145 : 340;
    const spreadY = contained ? 90 : 250;

    return Array.from({ length: count }, (_, i) => {
      const angle = (i / count) * Math.PI * 2 + ((i % 3) * 0.14);
      const radiusFactor = 0.45 + ((i * 37) % 100) / 115;
      return {
        id: i,
        tx: Math.round(Math.cos(angle) * spreadX * radiusFactor),
        ty: Math.round(Math.sin(angle) * spreadY * radiusFactor),
        rot: ((i * 73) % 360) - 180,
        scale: 0.75 + ((i * 29) % 70) / 100,
        delayMs: (i % 7) * 35,
        durationMs: 1200 + (i % 5) * 180,
        glyph: cfg.glyphs[i % cfg.glyphs.length],
        color: cfg.colors[i % cfg.colors.length],
      };
    });
  }, [effect, contained, replayKey]);

  if (effect === 'none') return null;

  return (
    <div
      key={`${effect}-${replayKey}`}
      style={{
        position: contained ? 'absolute' : 'fixed',
        inset: 0,
        pointerEvents: 'none',
        overflow: 'hidden',
        zIndex: contained ? 10 : 1300,
      }}
      aria-hidden="true"
    >
      {particles.map((p) => (
        <span
          key={p.id}
          className="victory-burst-particle"
          style={
            {
              left: '50%',
              top: '50%',
              color: p.color,
              fontSize: contained ? '1rem' : '1.35rem',
              animationDelay: `${p.delayMs}ms`,
              animationDuration: `${p.durationMs}ms`,
              '--vx': `${p.tx}px`,
              '--vy': `${p.ty}px`,
              '--vrot': `${p.rot}deg`,
              '--vscale': p.scale,
            } as React.CSSProperties
          }
        >
          {p.glyph}
        </span>
      ))}
    </div>
  );
};
