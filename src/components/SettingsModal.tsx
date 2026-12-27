import React, { useState } from 'react';
import {
  Bug,
  Check,
  Copy,
  FlaskConical,
  Gift,
  LogIn,
  LogOut,
  Mail,
  Plus,
  RotateCcw,
  Timer,
  UserCheck,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { REDEEM_CATALOG, type BugReportEntry, type PlayerProfile } from '../core/ranking';
import { isCloudEnabled } from '../core/supabase';
import { sound } from '../core/sound';

type SettingsTab = 'audio' | 'account' | 'redeem' | 'bug' | 'dev';

interface SettingsModalProps {
  profile: PlayerProfile;
  allAccounts: PlayerProfile[];
  bugReports: BugReportEntry[];
  onClose: () => void;
  onToggleSound: () => void;
  onChangeVolume: (vol: number) => void;
  onChangeTurnTimer: (sec: number) => void;
  onSwitchAccount: (accountId: string) => void;
  onCreateAccount: (displayName: string, provider: 'local' | 'google', email?: string) => void;
  onCloudSignUp: (email: string, password: string, displayName: string) => Promise<{ ok: boolean; message: string }>;
  onCloudSignIn: (email: string, password: string) => Promise<{ ok: boolean; message: string }>;
  onCloudSignOut: () => Promise<void>;
  onRedeemCode: (code: string) => { ok: boolean; message: string };
  onSubmitBug: (category: string, message: string) => void;
  onSimulateMatch: (kind: 'win' | 'loss' | 'levelup') => void;
  onResetAccount: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  profile,
  allAccounts,
  bugReports,
  onClose,
  onToggleSound,
  onChangeVolume,
  onChangeTurnTimer,
  onSwitchAccount,
  onCreateAccount,
  onCloudSignUp,
  onCloudSignIn,
  onCloudSignOut,
  onRedeemCode,
  onSubmitBug,
  onSimulateMatch,
  onResetAccount,
}) => {
  const [tab, setTab] = useState<SettingsTab>('audio');
  const [copiedTag, setCopiedTag] = useState(false);

  // Cloud Email/Password Auth state
  const [authMode, setAuthMode] = useState<'signin' | 'signup'>('signup');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authDisplayName, setAuthDisplayName] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authFeedback, setAuthFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  // Redeem code state
  const [redeemInput, setRedeemInput] = useState('');
  const [redeemFeedback, setRedeemFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  // Account creation forms
  const [newName, setNewName] = useState('');
  const [googleOpen, setGoogleOpen] = useState(false);
  const [googleEmail, setGoogleEmail] = useState('');
  const [googleName, setGoogleName] = useState('');

  // Bug form
  const [bugCategory, setBugCategory] = useState('Gameplay');
  const [bugMessage, setBugMessage] = useState('');
  const [bugSent, setBugSent] = useState(false);

  const handleCopyTag = () => {
    const full = `${profile.customization.displayName}${profile.tag}`;
    void navigator.clipboard?.writeText(full);
    sound.click();
    setCopiedTag(true);
    window.setTimeout(() => setCopiedTag(false), 1600);
  };

  const handleCreateLocal = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    sound.rollSelect();
    onCreateAccount(trimmed, 'local');
    setNewName('');
  };

  const handleCloudAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authEmail.trim() || authPassword.length < 6) {
      setAuthFeedback({ ok: false, message: 'Enter a valid email and a password (min 6 characters).' });
      return;
    }
    setAuthBusy(true);
    setAuthFeedback(null);
    const res =
      authMode === 'signup'
        ? await onCloudSignUp(authEmail, authPassword, authDisplayName)
        : await onCloudSignIn(authEmail, authPassword);
    setAuthBusy(false);
    setAuthFeedback(res);
    if (res.ok) {
      sound.rollSelect();
      setAuthPassword('');
    } else {
      sound.error();
    }
  };

  const handleGoogleSignIn = (e: React.FormEvent) => {
    e.preventDefault();
    const email = googleEmail.trim() || 'player@gmail.com';
    const derivedName = googleName.trim() || email.split('@')[0] || 'GooglePlayer';
    sound.rollSelect();
    onCreateAccount(derivedName, 'google', email);
    setGoogleOpen(false);
    setGoogleEmail('');
    setGoogleName('');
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
              Audio, accounts, bug reports &amp; local test tools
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
            className={`nav-tab ${tab === 'dev' ? 'active' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => setTab('dev')}
          >
            <FlaskConical size={14} /> Dev
          </button>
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
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => sound.move()}
                >
                  Test Piece Sound
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => sound.win()}
                >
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
                <Timer size={15} /> Turn Timer / AFK Guard (Local Duels)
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

        {/* TAB 2: ACCOUNTS & GOOGLE SIGN-IN */}
        {tab === 'account' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxHeight: 460, overflowY: 'auto' }}>
            {/* Active Account Identity + Copy Tag */}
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
                flexWrap: 'wrap',
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <strong>{profile.customization.displayName}</strong>
                  <span className="mono" style={{ color: 'var(--accent)', fontSize: '0.84rem', fontWeight: 700 }}>
                    {profile.tag}
                  </span>
                  {profile.authProvider === 'email' && (
                    <span className="tier-chip" style={{ background: 'var(--accent-muted)', color: 'var(--accent)' }}>
                      Cloud
                    </span>
                  )}
                  {profile.authProvider === 'google' && (
                    <span className="tier-chip" style={{ background: 'rgba(96, 165, 250, 0.16)', color: '#60A5FA' }}>
                      Google
                    </span>
                  )}
                  {profile.role === 'dev' && (
                    <span className="tier-chip" style={{ background: 'var(--accent-muted)', color: 'var(--accent)' }}>
                      DEV
                    </span>
                  )}
                </div>
                <div style={{ fontSize: '0.78rem', color: 'var(--ink-3)', marginTop: 2 }}>
                  {profile.email ? profile.email : 'Local ThePit Account'} · {profile.elo} ELO
                </div>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" className="btn btn-secondary btn-sm" onClick={handleCopyTag}>
                  {copiedTag ? <Check size={14} /> : <Copy size={14} />}
                  {copiedTag ? 'Copied' : 'Copy Tag'}
                </button>
                {profile.authProvider === 'email' && (
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => void onCloudSignOut()}
                  >
                    <LogOut size={13} /> Sign Out
                  </button>
                )}
              </div>
            </div>

            {/* Real Cloud Email & Password Auth (Supabase) */}
            {isCloudEnabled && profile.authProvider !== 'email' && (
              <form
                onSubmit={handleCloudAuthSubmit}
                style={{
                  padding: 14,
                  borderRadius: 12,
                  background: 'var(--surface-subtle)',
                  border: '1px solid var(--border-strong)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontWeight: 700, fontSize: '0.88rem', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <Mail size={14} style={{ color: 'var(--accent)' }} />
                    {authMode === 'signup' ? 'Create Cloud Account (Email & Password)' : 'Sign In (Email & Password)'}
                  </span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ padding: '4px 8px', fontSize: '0.76rem' }}
                    onClick={() => {
                      setAuthMode((m) => (m === 'signup' ? 'signin' : 'signup'));
                      setAuthFeedback(null);
                    }}
                  >
                    {authMode === 'signup' ? 'Have an account? Sign In' : 'New here? Sign Up'}
                  </button>
                </div>

                {authMode === 'signup' && (
                  <input
                    type="text"
                    maxLength={20}
                    className="text-input"
                    placeholder="Display Name (e.g. Ramses)"
                    value={authDisplayName}
                    onChange={(e) => setAuthDisplayName(e.target.value)}
                  />
                )}
                <input
                  type="email"
                  required
                  className="text-input"
                  placeholder="Email address"
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  className="text-input"
                  placeholder="Password (min 6 characters)"
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                />
                <button type="submit" className="btn btn-primary btn-sm" disabled={authBusy}>
                  {authBusy
                    ? 'Connecting...'
                    : authMode === 'signup'
                    ? 'Create Account & Sync to Cloud'
                    : 'Sign In to ThePit'}
                </button>
                {authFeedback && (
                  <div
                    style={{
                      fontSize: '0.8rem',
                      fontWeight: 600,
                      color: authFeedback.ok ? 'var(--success)' : 'var(--danger)',
                    }}
                  >
                    {authFeedback.message}
                  </div>
                )}
              </form>
            )}

            {/* Google Sign-In (Preferred) */}
            {!googleOpen ? (
              <button
                type="button"
                className="btn btn-primary"
                style={{ width: '100%' }}
                onClick={() => setGoogleOpen(true)}
              >
                <LogIn size={16} /> Continue with Google (Local Sync)
              </button>
            ) : (
              <form
                onSubmit={handleGoogleSignIn}
                style={{
                  padding: 14,
                  borderRadius: 12,
                  background: 'var(--surface-subtle)',
                  border: '1px solid var(--border-strong)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>
                  Sign in with Google (Simulated Local Profile)
                </div>
                <input
                  type="email"
                  required
                  className="text-input"
                  placeholder="you@gmail.com"
                  value={googleEmail}
                  onChange={(e) => setGoogleEmail(e.target.value)}
                />
                <input
                  type="text"
                  maxLength={20}
                  className="text-input"
                  placeholder="Display name (optional)"
                  value={googleName}
                  onChange={(e) => setGoogleName(e.target.value)}
                />
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="submit" className="btn btn-primary btn-sm">
                    Connect Google Account
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => setGoogleOpen(false)}>
                    Cancel
                  </button>
                </div>
              </form>
            )}

            {/* Create Local Account */}
            <form onSubmit={handleCreateLocal} style={{ display: 'flex', gap: 8 }}>
              <input
                type="text"
                maxLength={20}
                className="text-input"
                placeholder="Create new local account (auto #TAG)..."
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
              />
              <button type="submit" className="btn btn-secondary btn-sm" style={{ flexShrink: 0 }}>
                <Plus size={14} /> Create
              </button>
            </form>

            {/* Local Account Switcher */}
            <div>
              <div style={{ fontSize: '0.78rem', color: 'var(--ink-3)', fontWeight: 600, marginBottom: 8 }}>
                Local Account Switcher ({allAccounts.length})
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                {allAccounts.map((acc) => {
                  const isActive = acc.accountId === profile.accountId;
                  return (
                    <div
                      key={acc.accountId}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '9px 12px',
                        borderRadius: 10,
                        background: isActive ? 'rgba(198, 241, 53, 0.08)' : 'var(--surface-subtle)',
                        border: isActive ? '1px solid rgba(198, 241, 53, 0.4)' : '1px solid var(--border)',
                      }}
                    >
                      <div>
                        <span style={{ fontWeight: 700, fontSize: '0.88rem' }}>
                          {acc.customization.displayName}
                        </span>{' '}
                        <span className="mono" style={{ fontSize: '0.78rem', color: 'var(--ink-3)' }}>
                          {acc.tag}
                        </span>
                        <span className="mono" style={{ fontSize: '0.78rem', color: 'var(--ink-2)', marginLeft: 10 }}>
                          {acc.elo} ELO
                        </span>
                      </div>
                      {isActive ? (
                        <span style={{ fontSize: '0.76rem', color: 'var(--accent)', fontWeight: 700 }}>
                          Active
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => {
                            sound.click();
                            onSwitchAccount(acc.accountId);
                          }}
                        >
                          Switch
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* TAB: REDEEM CODES */}
        {tab === 'redeem' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ fontSize: '0.84rem', color: 'var(--ink-2)', lineHeight: 1.5 }}>
              Redeem exclusive ThePit codes to unlock special titles, avatar frames, and XP boosts on your active account.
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
                Redeemed on {profile.customization.displayName} ({profile.redeemedCodes.length})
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

        {/* TAB 3: BUG REPORT */}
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
                  Saved locally with ELO &amp; account context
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
                  Recent Local Reports ({bugReports.length})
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

        {/* TAB 4: DEV / TEST HELPER */}
        {tab === 'dev' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ fontSize: '0.84rem', color: 'var(--ink-2)', lineHeight: 1.5 }}>
              Quickly test rank promotions, quests, badges, and match summary modals locally without finishing a full game.
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onSimulateMatch('win')}
              >
                Simulate Win
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onSimulateMatch('loss')}
              >
                Simulate Loss
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onSimulateMatch('levelup')}
              >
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
                Reset active account ELO, XP &amp; match history
              </span>
              <button
                type="button"
                className="btn btn-danger btn-sm"
                onClick={() => {
                  sound.click();
                  onResetAccount();
                }}
              >
                <RotateCcw size={14} /> Reset Account
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
