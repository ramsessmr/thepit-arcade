import React, { useState } from 'react';
import { Check, Gift, Heart, Sparkles, X } from 'lucide-react';
import type { PlayerProfile } from '../core/ranking';
import { sound } from '../core/sound';

interface SupportModalProps {
  profile: PlayerProfile;
  onClose: () => void;
  onPurchaseSupporterPack: () => void;
  onRedeemCode: (code: string) => { ok: boolean; message: string };
}

const PACK_SECTIONS = [
  {
    title: 'Board & Table Skins',
    items: [
      'Obsidian Matte (Free default)',
      'Walnut Salon — warm salon wood for Chess, Checkers, Connect 4 & Rummy',
      'High-Contrast Ink — crisp B&W accessibility finish',
      'Brass & Felt — antique brass & deep club felt matching ThePit medallion',
    ],
  },
  {
    title: 'Card Decks & Tile Sets',
    items: [
      'Texas Hold\'em card backs: Geometric, Minimalist & Vintage Brass',
      'Tile Rummy sets: High-Contrast Bold & Editorial Serif ivory tiles',
    ],
  },
  {
    title: 'Profile Frames, Avatars & Badges',
    items: [
      'Discreet Supporter Brass & Pit Regular avatar frames (no loud glow)',
      'Exclusive Founder supporter badge & classic table token emblems',
    ],
  },
  {
    title: 'Web Audio Soundpacks',
    items: ['Tactile Wood (default), Minimal Synth & Arcade Crisp soundpacks'],
  },
  {
    title: 'Match Card Share Themes',
    items: ['Minimal Dark (default), Thermal Receipt & VIP Club Ticket PNG exports'],
  },
];

export const SupportModal: React.FC<SupportModalProps> = ({
  profile,
  onClose,
  onRedeemCode,
}) => {
  const [showCodeBox, setShowCodeBox] = useState(false);
  const [codeInput, setCodeInput] = useState('');
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  const handleCodeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = onRedeemCode(codeInput);
    if (res.ok) {
      sound.win();
      setCodeInput('');
    } else {
      sound.error();
    }
    setFeedback(res);
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Support ThePit">
      <div className="modal-card" style={{ maxWidth: 560, textAlign: 'left', padding: 26 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <img src="/thepit-logo.jpg" alt="ThePit" className="brand-logo-img" />
            <div>
              <h3 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.25rem' }}>
                ThePit Supporter Pack
              </h3>
              <div style={{ fontSize: '0.8rem', color: 'var(--ink-3)', marginTop: 2 }}>
                100% cosmetic pack · Zero gameplay advantage · One-time support
              </div>
            </div>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        {/* Pack Contents */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 12,
            maxHeight: 330,
            overflowY: 'auto',
            paddingRight: 4,
            marginBottom: 18,
          }}
        >
          {PACK_SECTIONS.map((sec) => (
            <div
              key={sec.title}
              style={{
                padding: '12px 14px',
                borderRadius: 11,
                background: 'var(--surface-subtle)',
                border: '1px solid var(--border)',
              }}
            >
              <div style={{ fontWeight: 700, fontSize: '0.86rem', color: '#D4AF6A', marginBottom: 6 }}>
                {sec.title}
              </div>
              <ul style={{ margin: 0, paddingLeft: 16, fontSize: '0.81rem', color: 'var(--ink-2)', lineHeight: 1.55 }}>
                {sec.items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        {profile.supporterUnlocked ? (
          <div
            style={{
              padding: 14,
              borderRadius: 12,
              background: 'var(--success-bg)',
              border: '1px solid rgba(52, 211, 153, 0.3)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: 'var(--success)', fontWeight: 700, fontSize: '0.9rem' }}>
              <Check size={17} /> Supporter Pack Active — Thank you for backing ThePit!
            </div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
              Equip in Profile
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-primary"
                style={{ flex: 1 }}
                onClick={() => {
                  sound.click();
                  setFeedback({
                    ok: false,
                    message: 'This purchase option is not available yet.',
                  });
                }}
              >
                <Heart size={15} /> Support ThePit — €6.99
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowCodeBox((s) => !s)}
              >
                <Gift size={15} /> Have a Code?
              </button>
            </div>

            {showCodeBox && (
              <form onSubmit={handleCodeSubmit} style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                <input
                  type="text"
                  className="text-input mono"
                  placeholder="Enter Supporter activation code..."
                  value={codeInput}
                  onChange={(e) => {
                    setCodeInput(e.target.value);
                    setFeedback(null);
                  }}
                  style={{ textTransform: 'uppercase' }}
                />
                <button type="submit" className="btn btn-primary btn-sm" style={{ flexShrink: 0 }}>
                  <Sparkles size={14} /> Activate
                </button>
              </form>
            )}

            {feedback && (
              <div
                style={{
                  fontSize: '0.82rem',
                  fontWeight: 600,
                  color: feedback.ok ? 'var(--success)' : 'var(--danger)',
                }}
              >
                {feedback.message}
              </div>
            )}

            <div style={{ fontSize: '0.74rem', color: 'var(--ink-3)', textAlign: 'center' }}>
              100% cosmetic · Zero gameplay advantage · Direct checkout coming soon
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
