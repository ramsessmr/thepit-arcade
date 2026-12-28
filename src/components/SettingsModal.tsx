import React, { useEffect, useState } from 'react';
import {
  Bug,
  Check,
  Lightbulb,
  Copy,
  FlaskConical,
  Gift,
  LogOut,
  RotateCcw,
  Timer,
  UserCheck,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { REDEEM_CATALOG, type BugReportEntry, type PlayerProfile } from '../core/ranking';
import { sound } from '../core/sound';
import { supabase } from '../core/supabase';

type SettingsTab = 'audio' | 'account' | 'redeem' | 'bug' | 'ideas' | 'dev';

interface SuggestionRow {
  id: string;
  display_name: string | null;
  tag: string | null;
  category: string;
  message: string;
  created_at: string;
}

interface SettingsModalProps {
  profile: PlayerProfile;
  bugReports: BugReportEntry[];
  onClose: () => void;
  onToggleSound: () => void;
  onChangeVolume: (vol: number) => void;
  onChangeTurnTimer: (sec: number) => void;
  onCloudSignOut: () => Promise<void>;
  onRedeemCode: (code: string) => { ok: boolean; message: string };
  onSubmitBug: (category: string, message: string) => void;
  onSimulateMatch: (kind: 'win' | 'loss' | 'levelup') => void;
  onResetAccount: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  profile,
  bugReports,
  onClose,
  onToggleSound,
  onChangeVolume,
  onChangeTurnTimer,
  onCloudSignOut,
  onRedeemCode,
  onSubmitBug,
  onSimulateMatch,
  onResetAccount,
}) => {
  const [tab, setTab] = useState<SettingsTab>('audio');
  const [copiedTag, setCopiedTag] = useState(false);

  const [redeemInput, setRedeemInput] = useState('');
  const [redeemFeedback, setRedeemFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  const [bugCategory, setBugCategory] = useState('Gameplay');
  const [bugMessage, setBugMessage] = useState('');
  const [bugSent, setBugSent] = useState(false);

  const [ideaCategory, setIdeaCategory] = useState('New Game');
  const [ideaMessage, setIdeaMessage] = useState('');
  const [ideaBusy, setIdeaBusy] = useState(false);
  const [ideaFeedback, setIdeaFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [suggestions, setSuggestions] = useState<SuggestionRow[]>([]);

  const loadSuggestions = async () => {
    if (!supabase) return;
    const { data } = await supabase
      .from('player_suggestions')
      .select('id, display_name, tag, category, message, created_at')
      .order('created_at', { ascending: false })
      .limit(30);
    if (data) setSuggestions(data as SuggestionRow[]);
  };

  useEffect(() => {
    if (tab === 'ideas') void loadSuggestions();
  }, [tab]);

  const handleIdeaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const msg = ideaMessage.trim();
    if (msg.length < 3 || ideaBusy || !supabase) return;
    setIdeaBusy(true);
    setIdeaFeedback(null);
    const { error } = await supabase.from('player_suggestions').insert({
      user_id: profile.accountId,
      display_name: profile.customization.displayName,
      tag: profile.tag,
      category: ideaCategory,
      message: msg.slice(0, 1000),
    });
    setIdeaBusy(false);
    if (error) {
      sound.error();
      setIdeaFeedback({ ok: false, message: 'Could not send suggestion. Please try again.' });
      return;
    }
    sound.win();
    setIdeaMessage('');
    setIdeaFeedback({ ok: true, message: 'Suggestion sent! Thanks for helping shape ThePit.' });
    void loadSuggestions();
  };

  const isDev =
    profile.role === 'dev' || profile.redeemedCodes.includes('PIT-DEV-9X4K-7Q2M-2026');

  const handleCopyTag = () => {
    const full = `${profile.customization.displayName}${profile.tag}`;
    void navigator.clipboard?.writeText(full);
    sound.click();
    setCopiedTag(true);
    window.setTimeout(() => setCopiedTag(false), 1600);
  };

  const handleRedeemSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = onRedeemCode(redeemInput);
    if (res.ok) {
      sound.win();
      setRedeemInput('');
    } else {
      sound.error();
    }
    setRedeemFeedback(res);
  };

  const handleBugSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bugMessage.trim()) return;
    sound.move();
    onSubmitBug(bugCategory, bugMessage.trim());
    setBugMessage('');
    setBugSent(true);
    window.setTimeout(() => setBugSent(false), 2500);
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="ThePit Settings">
      <div className="modal-card" style={{ maxWidth: 580, textAlign: 'left', padding: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <div>
            <h3 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.2rem' }}>
              ThePit Settings
            </h3>
            <div style={{ fontSize: '0.78rem', color: 'var(--ink-3)', marginTop: 2 }}>
              Audio, account, redeem codes, bug reports &amp; suggestions
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close settings">
            <X size={16} />
          </button>
        </div>

        {/* Settings Tabs */}
        <div className="nav-tabs" style={{ marginBottom: 20, width: '100%', justifyContent: 'space-between' }}>
          <button
            type="button"
            className={`nav-tab ${tab === 'audio' ? 'active' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => setTab('audio')}
          >
            <Volume2 size={14} /> Audio
          </button>
          <button
            type="button"
            className={`nav-tab ${tab === 'account' ? 'active' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => setTab('account')}
          >
            <UserCheck size={14} /> Account
          </button>
          <button
            type="button"
            className={`nav-tab ${tab === 'redeem' ? 'active' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => setTab('redeem')}
          >
            <Gift size={14} /> Redeem
          </button>
          <button
            type="button"
            className={`nav-tab ${tab === 'bug' ? 'active' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => setTab('bug')}
          >
            <Bug size={14} /> Bug
          </button>
          <button
            type="button"
            className={`nav-tab ${tab === 'ideas' ? 'active' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => setTab('ideas')}
          >
            <Lightbulb size={14} /> Ideas
          </button>
          {isDev && (
            <button
              type="button"
              className={`nav-tab ${tab === 'dev' ? 'active' : ''}`}
              style={{ flex: 1, justifyContent: 'center' }}
              onClick={() => setTab('dev')}
            >
              <FlaskConical size={14} /> DEV
            </button>
          )}
        </div>

        {/* TAB 1: AUDIO & TIMER */}
        {tab === 'audio' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: 14,
                borderRadius: 12,
                background: 'var(--surface-subtle)',
                border: '1px solid var(--border)',
              }}
            >
              <div>
                <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>Sound Effects</div>
                <div style={{ fontSize: '0.8rem', color: 'var(--ink-3)' }}>
                  Acoustic wood, card slide, and Rhodes chime SFX
                </div>
              </div>
              <button
                type="button"
                className={`btn btn-sm ${profile.soundEnabled ? 'btn-primary' : 'btn-secondary'}`}
                onClick={onToggleSound}
              >
                {profile.soundEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
                {profile.soundEnabled ? 'Enabled' : 'Muted'}
              </button>
            </div>

            <div
              style={{
                padding: 14,
                borderRadius: 12,
                background: 'var(--surface-subtle)',
                border: '1px solid var(--border)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8, fontSize: '0.86rem' }}>
                <span style={{ fontWeight: 600 }}>Master Volume</span>
                <span className="mono">{Math.round(profile.soundVolume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(profile.soundVolume * 100)}
                onChange={(e) => onChangeVolume(Number(e.target.value) / 100)}
                style={{ width: '100%', accentColor: '#C6F135' }}
              />
              <div style={{ marginTop: 10, display: 'flex', gap: 8 }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => sound.move()}>
                  Test Piece Sound
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => sound.win()}>
                  Test Win Chime
                </button>
              </div>
            </div>

            <div
              style={{
                padding: 14,
                borderRadius: 12,
                background: 'var(--surface-subtle)',
                border: '1px solid var(--border)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontWeight: 700, fontSize: '0.9rem', marginBottom: 4 }}>
                <Timer size={15} /> Turn Timer / AFK Guard (Duels)
              </div>
              <div style={{ fontSize: '0.78rem', color: 'var(--ink-3)', marginBottom: 10 }}>
                Optional per-turn countdown during friend duels so matches never stall.
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {[0, 20, 30, 45].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    className={`btn btn-sm ${profile.turnTimerSec === sec ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => {
                      sound.click();
                      onChangeTurnTimer(sec);
                    }}
                  >
                    {sec === 0 ? 'Off' : `${sec}s`}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: ACCOUNT (Single Real Signed-In Account) */}
        {tab === 'account' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div
              style={{
                padding: 16,
                borderRadius: 12,
                background: 'var(--surface-subtle)',
                border: '1px solid var(--border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
                flexWrap: 'wrap',
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: '1rem' }}>{profile.customization.displayName}</strong>
                  <span className="mono" style={{ color: 'var(--accent)', fontSize: '0.86rem', fontWeight: 700 }}>
                    {profile.tag}
                  </span>
                  {profile.role === 'dev' && (
                    <span className="tier-chip" style={{ background: 'var(--accent-muted)', color: 'var(--accent)' }}>
                      DEV
                    </span>
                  )}
                  {profile.supporterUnlocked && (
                    <span className="tier-chip" style={{ background: 'rgba(197, 160, 89, 0.16)', color: '#D4AF6A' }}>
                      Supporter
                    </span>
                  )}
                </div>
                <div style={{ fontSize: '0.8rem', color: 'var(--ink-3)', marginTop: 4 }}>
                  {profile.email || 'Cloud Account'} · {profile.elo} ELO · Level {profile.level}
                </div>
              </div>
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleCopyTag}>
                {copiedTag ? <Check size={14} /> : <Copy size={14} />}
                {copiedTag ? 'Copied' : 'Copy Tag'}
              </button>
            </div>

            <div
              style={{
                padding: 14,
                borderRadius: 12,
                background: 'var(--surface-subtle)',
                border: '1px solid var(--border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 12,
              }}
            >
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>Session &amp; Sign Out</div>
                <div style={{ fontSize: '0.78rem', color: 'var(--ink-3)' }}>
                  Your rating, cosmetics, and match history are synced to ThePit Cloud.
                </div>
              </div>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => {
                  onClose();
                  void onCloudSignOut();
                }}
              >
                <LogOut size={14} /> Sign Out
              </button>
            </div>
          </div>
        )}

        {/* TAB 3: REDEEM CODES */}
        {tab === 'redeem' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ fontSize: '0.84rem', color: 'var(--ink-2)', lineHeight: 1.5 }}>
              Redeem exclusive ThePit codes to unlock special titles, avatar frames, and XP boosts on your account.
            </div>

            <form onSubmit={handleRedeemSubmit} style={{ display: 'flex', gap: 8 }}>
              <input
                type="text"
                className="text-input mono"
                placeholder="Enter code (e.g. PIT-XXXX-XXXX)..."
                value={redeemInput}
                onChange={(e) => {
                  setRedeemInput(e.target.value);
                  setRedeemFeedback(null);
                }}
                style={{ textTransform: 'uppercase', letterSpacing: '0.04em' }}
              />
              <button type="submit" className="btn btn-primary btn-sm" style={{ flexShrink: 0 }}>
                <Gift size={14} /> Redeem
              </button>
            </form>

            {redeemFeedback && (
              <div
                style={{
                  padding: '10px 12px',
                  borderRadius: 10,
                  fontSize: '0.84rem',
                  fontWeight: 600,
                  background: redeemFeedback.ok ? 'var(--success-bg)' : 'var(--danger-bg)',
                  color: redeemFeedback.ok ? 'var(--success)' : 'var(--danger)',
                }}
              >
                {redeemFeedback.message}
              </div>
            )}

            <div style={{ borderTop: '1px solid var(--border)', paddingTop: 14 }}>
              <div style={{ fontSize: '0.78rem', color: 'var(--ink-3)', fontWeight: 600, marginBottom: 8 }}>
                Redeemed Codes ({profile.redeemedCodes.length})
              </div>
              {profile.redeemedCodes.length === 0 ? (
                <div style={{ fontSize: '0.82rem', color: 'var(--ink-3)' }}>
                  No codes redeemed yet on this account.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {profile.redeemedCodes.map((code) => {
                    const info = REDEEM_CATALOG.find((c) => c.code === code);
                    return (
                      <div
                        key={code}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '9px 12px',
                          borderRadius: 9,
                          background: 'var(--surface-subtle)',
                          border: '1px solid var(--border)',
                          fontSize: '0.82rem',
                        }}
                      >
                        <strong style={{ color: 'var(--accent)' }}>{info?.label || code}</strong>
                        <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-3)' }}>
                          Redeemed ✓
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: BUG REPORT */}
        {tab === 'bug' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <form onSubmit={handleBugSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {['Gameplay', 'UI / Visual', 'Audio', 'Ranking', 'Other'].map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className={`filter-pill ${bugCategory === cat ? 'active' : ''}`}
                    onClick={() => setBugCategory(cat)}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              <textarea
                rows={4}
                required
                className="text-input"
                style={{ resize: 'vertical', fontFamily: 'inherit' }}
                placeholder="Describe what happened, which game you were playing, and steps to reproduce..."
                value={bugMessage}
                onChange={(e) => setBugMessage(e.target.value)}
              />
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <span style={{ fontSize: '0.76rem', color: 'var(--ink-3)' }}>
                  Saved with account &amp; ELO context
                </span>
                <button type="submit" className="btn btn-primary btn-sm">
                  <Bug size={14} /> Submit Bug Report
                </button>
              </div>
            </form>

            {bugSent && (
              <div style={{ fontSize: '0.84rem', color: 'var(--success)', fontWeight: 600 }}>
                Bug report logged! Thank you for helping improve ThePit.
              </div>
            )}

            {bugReports.length > 0 && (
              <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
                <div style={{ fontSize: '0.78rem', color: 'var(--ink-3)', marginBottom: 8, fontWeight: 600 }}>
                  Recent Reports ({bugReports.length})
                </div>
                <div style={{ maxHeight: 130, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {bugReports.slice(0, 5).map((r) => (
                    <div
                      key={r.id}
                      style={{
                        padding: '8px 10px',
                        borderRadius: 8,
                        background: 'var(--surface-subtle)',
                        border: '1px solid var(--border)',
                        fontSize: '0.8rem',
                      }}
                    >
                      <strong style={{ color: 'var(--accent)' }}>[{r.category}]</strong> {r.message}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 5: SUGGESTIONS / IDEAS */}
        {tab === 'ideas' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ fontSize: '0.84rem', color: 'var(--ink-2)', lineHeight: 1.5 }}>
              Have an idea for a new game, a fun game mode, or a way to play with friends? Send it straight to the ThePit team.
            </div>
            <form onSubmit={(e) => void handleIdeaSubmit(e)} style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {['New Game', 'Game Mode', 'Party / Friends', 'Rewards & Cosmetics', 'Other'].map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className={`filter-pill ${ideaCategory === cat ? 'active' : ''}`}
                    onClick={() => setIdeaCategory(cat)}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              <textarea
                rows={4}
                required
                maxLength={1000}
                className="text-input"
                style={{ resize: 'vertical', fontFamily: 'inherit' }}
                placeholder="e.g. Add Dominoes 1v1, a 2v2 Blackjack mode, a tournament bracket for friends..."
                value={ideaMessage}
                onChange={(e) => {
                  setIdeaMessage(e.target.value);
                  setIdeaFeedback(null);
                }}
              />
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                <span className="mono" style={{ fontSize: '0.74rem', color: 'var(--ink-3)' }}>
                  {ideaMessage.length}/1000
                </span>
                <button type="submit" className="btn btn-primary btn-sm" disabled={ideaBusy || ideaMessage.trim().length < 3}>
                  <Lightbulb size={14} /> {ideaBusy ? 'Sending...' : 'Submit Suggestion'}
                </button>
              </div>
            </form>

            {ideaFeedback && (
              <div style={{ fontSize: '0.84rem', fontWeight: 600, color: ideaFeedback.ok ? 'var(--success)' : 'var(--danger)' }}>
                {ideaFeedback.message}
              </div>
            )}

            {suggestions.length > 0 && (
              <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12 }}>
                <div style={{ fontSize: '0.78rem', color: 'var(--ink-3)', marginBottom: 8, fontWeight: 600 }}>
                  {isDev ? `All Player Suggestions (${suggestions.length})` : `Your Suggestions (${suggestions.length})`}
                </div>
                <div style={{ maxHeight: 170, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {suggestions.map((s) => (
                    <div
                      key={s.id}
                      style={{
                        padding: '8px 10px',
                        borderRadius: 8,
                        background: 'var(--surface-subtle)',
                        border: '1px solid var(--border)',
                        fontSize: '0.8rem',
                        lineHeight: 1.45,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, marginBottom: 2 }}>
                        <strong style={{ color: 'var(--accent)' }}>[{s.category}]</strong>
                        <span className="mono" style={{ fontSize: '0.7rem', color: 'var(--ink-3)' }}>
                          {isDev && s.display_name ? `${s.display_name}${s.tag || ''} · ` : ''}
                          {new Date(s.created_at).toLocaleDateString()}
                        </span>
                      </div>
                      <span style={{ whiteSpace: 'pre-wrap' }}>{s.message}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 6: DEV TOOLS (DEV ONLY) */}
        {tab === 'dev' && isDev && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ fontSize: '0.84rem', color: 'var(--ink-2)', lineHeight: 1.5 }}>
              Quickly test rank transitions, quests, badges, and match summary modals.
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => onSimulateMatch('win')}>
                Simulate Win
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => onSimulateMatch('loss')}>
                Simulate Loss
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => onSimulateMatch('levelup')}>
                Simulate Level Up
              </button>
            </div>

            <div
              style={{
                marginTop: 8,
                paddingTop: 14,
                borderTop: '1px solid var(--border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <span style={{ fontSize: '0.82rem', color: 'var(--ink-3)' }}>
                Reset ELO, XP &amp; match history on this account
              </span>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => {
                  sound.click();
                  onResetAccount();
                }}
              >
                <RotateCcw size={14} /> Reset Stats
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
