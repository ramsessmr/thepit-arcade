import React, { useMemo } from 'react';

interface Flake {
  id: number;
  leftPct: number;
  sizePx: number;
  durationSec: number;
  delaySec: number;
  opacity: number;
  driftPx: number;
}

export const WinterSnowfall: React.FC = () => {
  const flakes = useMemo<Flake[]>(() => {
    const list: Flake[] = [];
    for (let i = 0; i < 42; i++) {
      // Deterministic pseudo-random spread so flakes don't jump on re-render
      const s1 = Math.sin(i * 12.9898) * 43758.5453;
      const r1 = s1 - Math.floor(s1);
      const s2 = Math.sin(i * 78.233 + 1.7) * 24634.6345;
      const r2 = s2 - Math.floor(s2);
      const s3 = Math.sin(i * 45.164 + 3.1) * 19532.1234;
      const r3 = s3 - Math.floor(s3);

      list.push({
        id: i,
        leftPct: Math.round(r1 * 1000) / 10,
        sizePx: 2.5 + r2 * 4,
        durationSec: 11 + r3 * 13,
        delaySec: -(r1 * 22),
        opacity: 0.16 + r2 * 0.34,
        driftPx: (r3 - 0.5) * 46,
      });
    }
    return list;
  }, []);

  return (
    <div className="winter-snow-layer" aria-hidden="true">
      <div className="winter-frost-glow" />
      {flakes.map((f) => (
        <span
          key={f.id}
          className="winter-flake"
          style={
            {
              left: `${f.leftPct}%`,
              width: `${f.sizePx}px`,
              height: `${f.sizePx}px`,
              opacity: f.opacity,
              animationDuration: `${f.durationSec}s`,
              animationDelay: `${f.delaySec}s`,
              '--snow-drift': `${f.driftPx}px`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
};
