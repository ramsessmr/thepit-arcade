import React, { useEffect, useState } from 'react';
import { Dices, Play, X } from 'lucide-react';
import type { GameModule } from '../core/types';
import { GAMES, pickRandomGame } from '../games/registry';
import { sound } from '../core/sound';

interface RouletteModalProps {
  mode: 'instant' | 'preview';
  excludeGameId?: string;
  onLaunch: (game: GameModule) => void;
  onCancel: () => void;
}

export const RouletteModal: React.FC<RouletteModalProps> = ({
  mode,
  excludeGameId,
  onLaunch,
  onCancel,
}) => {
  const [rolling, setRolling] = useState(true);
  const [displayGame, setDisplayGame] = useState<GameModule>(() => GAMES[0]);
  const [selectedGame, setSelectedGame] = useState<GameModule | null>(null);
  const [spinNonce, setSpinNonce] = useState(0);

  useEffect(() => {
    setRolling(true);
    setSelectedGame(null);

    const target = pickRandomGame(excludeGameId);
    const totalTicks = 13;
    let tick = 0;
    let timerId: number;

    const step = () => {
      tick += 1;
      if (tick < totalTicks) {
        const nextIdx = (tick + Math.floor(Math.random() * GAMES.length)) % GAMES.length;
        setDisplayGame(GAMES[nextIdx]);
        sound.rollTick(tick);
        const delay = 55 + tick * 12;
        timerId = window.setTimeout(step, delay);
      } else {
        setDisplayGame(target);
        setSelectedGame(target);
        setRolling(false);
        sound.rollSelect();

        if (mode === 'instant') {
          timerId = window.setTimeout(() => {
            onLaunch(target);
          }, 520);
        }
      }
    };

    timerId = window.setTimeout(step, 55);
    return () => window.clearTimeout(timerId);
  }, [spinNonce, mode, excludeGameId]);

  const handleReroll = () => {
    sound.click();
    setSpinNonce((n) => n + 1);
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Rolling random game">
      <div className="modal-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span style={{ fontSize: '0.82rem', fontWeight: 600, color: 'var(--ink-3)' }}>
            {rolling ? 'Rolling game...' : mode === 'instant' ? 'Launching match' : 'Ready to play'}
          </span>
          <button type="button" className="icon-btn" onClick={onCancel} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="roulette-slot">
          <div className="roulette-icon">{displayGame.icon}</div>
          <h3 className="roulette-title">{displayGame.title}</h3>
          <div style={{ fontSize: '0.86rem', color: 'var(--ink-2)' }}>
            {displayGame.category} · {displayGame.estimatedTime}
          </div>
        </div>

        {rolling ? (
          <p style={{ margin: '6px 0 0', fontSize: '0.86rem', color: 'var(--ink-3)' }}>
            Selecting a random challenge from the pool...
          </p>
        ) : mode === 'instant' ? (
          <p style={{ margin: '6px 0 0', fontSize: '0.88rem', color: 'var(--ink)', fontWeight: 600 }}>
            Opening {displayGame.title}...
          </p>
        ) : (
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center', marginTop: 14, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => selectedGame && onLaunch(selectedGame)}
            >
              <Play size={15} fill="currentColor" /> Start Match
            </button>
            <button type="button" className="btn btn-secondary" onClick={handleReroll}>
              <Dices size={15} /> Reroll
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
