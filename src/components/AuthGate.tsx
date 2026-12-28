import React, { useState } from 'react';
import { Lock, LogIn, Mail, User, UserPlus } from 'lucide-react';
import { sound } from '../core/sound';
import { WinterSnowfall } from './WinterSnowfall';

interface AuthGateProps {
  onSignIn: (
    email: string,
    password: string,
    rememberMe: boolean
  ) => Promise<{ ok: boolean; message: string }>;
  onSignUp: (
    email: string,
    password: string,
    displayName: string,
    rememberMe: boolean
  ) => Promise<{ ok: boolean; message: string }>;
}

export const AuthGate: React.FC<AuthGateProps> = ({ onSignIn, onSignUp }) => {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || password.length < 6) {
      sound.error();
      setFeedback({ ok: false, message: 'Enter a valid email and a password (at least 6 characters).' });
      return;
    }

    setBusy(true);
    setFeedback(null);
    const res =
      mode === 'signup'
        ? await onSignUp(email, password, displayName, rememberMe)
        : await onSignIn(email, password, rememberMe);
    setBusy(false);

    if (res.ok) {
      sound.rollSelect();
      setFeedback(res);
    } else {
      sound.error();
      setFeedback(res);
    }
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        padding: 16,
        position: 'relative',
      }}
    >
      <WinterSnowfall />
      <div
        className="editorial-card"
        style={{
          width: '100%',
          maxWidth: 430,
          display: 'flex',
          flexDirection: 'column',
          gap: 20,
          position: 'relative',
          zIndex: 2,
        }}
      >
        {/* Brand Header */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 12 }}>
          <img
            src="/thepit-logo.jpg"
            alt="ThePit"
            className="brand-logo-img"
            style={{ width: 64, height: 64 }}
          />
          <div>
            <h1
              style={{
                margin: 0,
                fontFamily: 'var(--font-display)',
                fontSize: '1.65rem',
                fontWeight: 800,
                letterSpacing: '-0.03em',
              }}
            >
              ThePit
            </h1>
            <p style={{ margin: '4px 0 0', fontSize: '0.86rem', color: 'var(--ink-2)' }}>
              1v1 ELO &amp; Arcade Launcher · Sign in to enter the arena
            </p>
          </div>
        </div>

        {/* Mode Switcher */}
        <div className="nav-tabs" style={{ width: '100%' }}>
          <button
            type="button"
            className={`nav-tab ${mode === 'signin' ? 'active' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => {
              setMode('signin');
              setFeedback(null);
            }}
          >
            <LogIn size={14} /> Sign In
          </button>
          <button
            type="button"
            className={`nav-tab ${mode === 'signup' ? 'active' : ''}`}
            style={{ flex: 1, justifyContent: 'center' }}
            onClick={() => {
              setMode('signup');
              setFeedback(null);
            }}
          >
            <UserPlus size={14} /> Create Account
          </button>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {mode === 'signup' && (
            <div style={{ position: 'relative' }}>
              <User
                size={15}
                style={{
                  position: 'absolute',
                  left: 12,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--ink-3)',
                  pointerEvents: 'none',
                }}
              />
              <input
                type="text"
                maxLength={20}
                required
                className="text-input"
                style={{ paddingLeft: 36 }}
                placeholder="Display Name (e.g. Ramses)"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
              />
            </div>
          )}

          <div style={{ position: 'relative' }}>
            <Mail
              size={15}
              style={{
                position: 'absolute',
                left: 12,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--ink-3)',
                pointerEvents: 'none',
              }}
            />
            <input
              type="email"
              required
              className="text-input"
              style={{ paddingLeft: 36 }}
              placeholder="Email address"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </div>

          <div style={{ position: 'relative' }}>
            <Lock
              size={15}
              style={{
                position: 'absolute',
                left: 12,
                top: '50%',
                transform: 'translateY(-50%)',
                color: 'var(--ink-3)',
                pointerEvents: 'none',
              }}
            />
            <input
              type="password"
              required
              minLength={6}
              className="text-input"
              style={{ paddingLeft: 36 }}
              placeholder="Password (min 6 characters)"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              fontSize: '0.84rem',
              color: 'var(--ink-2)',
              cursor: 'pointer',
              userSelect: 'none',
              marginTop: 2,
            }}
          >
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              style={{ accentColor: '#C6F135', width: 15, height: 15 }}
            />
            Remember me on this device
          </label>

          <button
            type="submit"
            className="btn btn-play-primary"
            style={{ width: '100%', marginTop: 6 }}
            disabled={busy}
          >
            {busy
              ? 'Please wait...'
              : mode === 'signup'
              ? 'Create Account & Enter ThePit'
              : 'Sign In to ThePit'}
          </button>

          {feedback && (
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                fontSize: '0.82rem',
                fontWeight: 600,
                background: feedback.ok ? 'var(--success-bg)' : 'var(--danger-bg)',
                color: feedback.ok ? 'var(--success)' : 'var(--danger)',
              }}
            >
              {feedback.message}
            </div>
          )}
        </form>
      </div>
    </div>
  );
};
