import React, { useEffect, useState } from 'react';
import { Calendar, Check, Clock, Sparkles, X } from 'lucide-react';
import {
  type DailyProgressState,
  getDailyGamesForDate,
  getTodayDateKey,
} from '../core/daily';

interface DailyCalendarModalProps {
  daily: DailyProgressState;
  onStartDaily: () => void;
  onClose: () => void;
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function getUntilMidnight(): { formatted: string; todayKey: string; timeZone: string } {
  const now = new Date();
  const nextMidnight = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + 1,
    0,
    0,
    0,
    0
  );
  const diffSec = Math.max(0, Math.floor((nextMidnight.getTime() - now.getTime()) / 1000));
  const h = String(Math.floor(diffSec / 3600)).padStart(2, '0');
  const m = String(Math.floor((diffSec % 3600) / 60)).padStart(2, '0');
  const s = String(diffSec % 60).padStart(2, '0');
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local Time';
  return {
    formatted: `${h}:${m}:${s}`,
    todayKey: getTodayDateKey(now),
    timeZone: tz,
  };
}

export const DailyCalendarModal: React.FC<DailyCalendarModalProps> = ({
  daily,
  onStartDaily,
  onClose,
}) => {
  const [clock, setClock] = useState(() => getUntilMidnight());

  useEffect(() => {
    const id = window.setInterval(() => {
      setClock(getUntilMidnight());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  const todayKey = clock.todayKey;
  const monthLabel = now.toLocaleString('en-US', { month: 'long', year: 'numeric' });

  const firstDayOfMonth = new Date(year, month, 1);
  // Monday = 0 ... Sunday = 6
  const startOffset = (firstDayOfMonth.getDay() + 6) % 7;
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const [g1, g2] = getDailyGamesForDate(todayKey);
  const doneToday = daily.byDate[todayKey] || [];
  const g1Done = doneToday.includes(g1.id);
  const g2Done = doneToday.includes(g2.id);
  const completedCount = (g1Done ? 1 : 0) + (g2Done ? 1 : 0);
  const allDoneToday = completedCount === 2;

  const completedSet = new Set(daily.completedDates);

  const cells: Array<{ day: number | null; key: string }> = [];
  for (let i = 0; i < startOffset; i++) cells.push({ day: null, key: `pad-${i}` });
  for (let d = 1; d <= daysInMonth; d++) {
    const k = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    cells.push({ day: d, key: k });
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Daily Play Calendar">
      <div className="modal-card" style={{ maxWidth: 460, textAlign: 'left', padding: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 10,
                background: 'rgba(234, 179, 8, 0.16)',
                border: '1px solid rgba(250, 204, 21, 0.45)',
                display: 'grid',
                placeItems: 'center',
                color: '#FACC15',
              }}
            >
              <Calendar size={18} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.18rem' }}>
                Daily Play Calendar
              </h3>
              <div style={{ fontSize: '0.78rem', color: 'var(--ink-3)' }}>
                {monthLabel} · {daily.completedDates.length} golden day{daily.completedDates.length === 1 ? '' : 's'}
              </div>
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        {/* Local Timezone + Live Countdown Until Next Day (00:00 Local Rotation) */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            padding: '10px 14px',
            borderRadius: 11,
            background: 'rgba(234, 179, 8, 0.1)',
            border: '1px solid rgba(250, 204, 21, 0.35)',
            marginBottom: 14,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: '0.8rem', color: 'var(--ink-2)', fontWeight: 600 }}>
            <Clock size={14} style={{ color: '#FACC15' }} />
            <span>Until next day</span>
            <span style={{ fontSize: '0.72rem', color: 'var(--ink-3)' }}>({clock.timeZone})</span>
          </div>
          <span className="mono" style={{ fontSize: '0.96rem', fontWeight: 800, color: '#FDE047' }}>
            {clock.formatted}
          </span>
        </div>

        {/* Month Calendar Grid */}
        <div
          style={{
            padding: 14,
            borderRadius: 12,
            background: 'var(--surface-subtle)',
            border: '1px solid var(--border)',
            marginBottom: 16,
          }}
        >
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(7, 1fr)',
              gap: 6,
              marginBottom: 8,
              textAlign: 'center',
              fontSize: '0.7rem',
              fontWeight: 700,
              color: 'var(--ink-3)',
            }}
          >
            {WEEKDAYS.map((w) => (
              <div key={w}>{w}</div>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 6 }}>
            {cells.map((c) => {
              if (c.day === null) return <div key={c.key} />;
              const isGold = completedSet.has(c.key);
              const isToday = c.key === todayKey;
              return (
                <div
                  key={c.key}
                  className={`mono ${isGold ? 'daily-gold-day' : ''}`}
                  title={isGold ? `${c.key} — Daily Completed!` : c.key}
                  style={{
                    height: 36,
                    borderRadius: 8,
                    display: 'grid',
                    placeItems: 'center',
                    fontSize: '0.8rem',
                    fontWeight: isToday ? 800 : 600,
                    background: isGold ? undefined : 'var(--surface)',
                    color: isGold ? undefined : isToday ? 'var(--accent)' : 'var(--ink-2)',
                    border: isGold
                      ? undefined
                      : isToday
                      ? '1.5px solid var(--accent)'
                      : '1px solid var(--border)',
                  }}
                >
                  {c.day}
                </div>
              );
            })}
          </div>
        </div>

        {/* Today's 2 Daily Games */}
        <div
          style={{
            padding: 14,
            borderRadius: 12,
            background: 'var(--surface-subtle)',
            border: '1px solid var(--border)',
            marginBottom: 16,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
            <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--ink)' }}>
              Today&apos;s Daily Pair ({completedCount}/2)
            </span>
            <span style={{ fontSize: '0.72rem', color: '#FACC15', fontWeight: 700 }}>
              XP &amp; Achievements Only · No ELO Risk
            </span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            {[
              { game: g1, done: g1Done, step: 1 },
              { game: g2, done: g2Done, step: 2 },
            ].map(({ game, done, step }) => (
              <div
                key={game.id}
                style={{
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: done ? 'rgba(234, 179, 8, 0.14)' : 'var(--surface)',
                  border: done ? '1px solid rgba(250, 204, 21, 0.5)' : '1px solid var(--border)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: '1.15rem' }}>{game.icon}</span>
                  <div>
                    <div style={{ fontSize: '0.8rem', fontWeight: 700 }}>{game.title}</div>
                    <div style={{ fontSize: '0.68rem', color: 'var(--ink-3)' }}>Daily #{step}</div>
                  </div>
                </div>
                {done && <Check size={16} style={{ color: '#FACC15', flexShrink: 0 }} />}
              </div>
            ))}
          </div>
        </div>

        {allDoneToday ? (
          <div
            style={{
              padding: 12,
              borderRadius: 10,
              background: 'rgba(234, 179, 8, 0.16)',
              border: '1px solid rgba(250, 204, 21, 0.45)',
              color: '#FDE047',
              fontWeight: 700,
              fontSize: '0.86rem',
              textAlign: 'center',
            }}
          >
            ★ Today&apos;s Daily Play Complete! Your day is marked in gold.
          </div>
        ) : (
          <button
            type="button"
            className="btn btn-primary"
            style={{ width: '100%' }}
            onClick={() => {
              onClose();
              onStartDaily();
            }}
          >
            <Sparkles size={15} />
            {completedCount === 0
              ? 'Start Daily Play (0/2)'
              : `Play Remaining Daily Game (1/2 · ${g1Done ? g2.title : g1.title})`}
          </button>
        )}
      </div>
    </div>
  );
};
