import React, { useRef } from 'react';
import { Award, Check, Heart, Lock, Trash2, Upload } from 'lucide-react';
import {
  AVATAR_OPTIONS,
  BADGE_DEFS,
  BANNER_PATTERN_OPTIONS,
  type BoardSkinId,
  type CardDeckId,
  type CosmeticPreferences,
  FRAME_OPTIONS,
  getFrameById,
  getNameColorById,
  getRankTier,
  getTitleById,
  isDevAccount,
  type MatchCardThemeId,
  NAME_COLOR_OPTIONS,
  type PlayerProfile,
  type ProfileCustomization,
  type SoundPackId,
  type TileSetId,
  TITLE_OPTIONS,
} from '../core/ranking';
import { isShopCosmeticUnlocked, SHOP_COSMETICS, type VictoryEffectId } from '../core/cosmeticsCatalog';
import { sound } from '../core/sound';

interface ProfileViewProps {
  profile: PlayerProfile;
  onUpdateCustomization: (patch: Partial<ProfileCustomization>) => void;
  onUpdateCosmetics: (patch: Partial<CosmeticPreferences>) => void;
  onOpenSupport: () => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  profile,
  onUpdateCustomization,
  onUpdateCosmetics,
  onOpenSupport,
}) => {
  const { customization } = profile;
  const activeFrame = getFrameById(customization.frameId);
  const activeTitle = getTitleById(customization.titleId);
  const activeColor = getNameColorById(customization.nameColorId);
  const tier = getRankTier(profile.elo);
  const hasAllCosmetics = profile.supporterUnlocked || isDevAccount(profile);

  const patternClass =
    customization.bannerPatternId !== 'none'
      ? `pattern-${customization.bannerPatternId}`
      : '';

  const selectPatch = (patch: Partial<ProfileCustomization>) => {
    sound.click();
    onUpdateCustomization(patch);
  };

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 160;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const minSide = Math.min(img.width, img.height);
        const sx = (img.width - minSide) / 2;
        const sy = (img.height - minSide) / 2;
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
        sound.rollSelect();
        onUpdateCustomization({ customAvatarUrl: dataUrl });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const renderAvatarContent = () =>
    customization.customAvatarUrl ? (
      <img
        src={customization.customAvatarUrl}
        alt="Profile avatar"
        style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: 'inherit', display: 'block' }}
      />
    ) : (
      customization.avatar
    );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* Live Preview Banner */}
      <div
        className={`editorial-card ${patternClass}`}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 24,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div
            className="avatar-badge"
            style={{
              width: 60,
              height: 60,
              fontSize: '1.4rem',
              overflow: 'hidden',
              border: activeFrame.border,
              boxShadow: activeFrame.ring,
              background: activeFrame.bg,
              color: '#F4F4F6',
            }}
          >
            {renderAvatarContent()}
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span
                className={activeColor.cssClass}
                style={{
                  fontFamily: 'var(--font-display)',
                  fontSize: '1.4rem',
                  fontWeight: 800,
                  color: activeColor.cssClass ? undefined : activeColor.hex,
                  letterSpacing: '-0.02em',
                }}
              >
                {customization.displayName.trim() || 'Player'}
              </span>
              <span className="mono" style={{ fontSize: '0.9rem', fontWeight: 700, color: 'var(--accent)' }}>
                {profile.tag}
              </span>
              <span
                className={`tier-chip ${tier.isTopFlame ? 'rank-top-flame' : ''}`}
                style={{ background: tier.bg, color: tier.isTopFlame ? undefined : tier.color }}
              >
                {tier.isTopFlame ? '🔥 TOP' : tier.name} · {profile.elo}
              </span>
            </div>
            <div style={{ fontSize: '0.86rem', color: activeTitle.id === 'dev' ? 'var(--accent)' : 'var(--ink-2)', fontWeight: 700, marginTop: 2 }}>
              {activeTitle.id === 'dev' ? '[DEV]' : activeTitle.label}
            </div>
            {customization.bio.trim() && (
              <div style={{ fontSize: '0.84rem', color: 'var(--ink-3)', marginTop: 4 }}>
                {customization.bio}
              </div>
            )}
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {BADGE_DEFS.map((b) => {
            const has = profile.badges.includes(b.id);
            return (
              <span
                key={b.id}
                className="tier-chip"
                title={b.description}
                style={{
                  background: has ? 'var(--accent-muted)' : 'var(--surface-subtle)',
                  color: has ? 'var(--accent)' : 'var(--ink-3)',
                  border: '1px solid var(--border)',
                  opacity: has ? 1 : 0.65,
                }}
              >
                <Award size={12} /> {b.label}
              </span>
            );
          })}
        </div>
      </div>

      {/* Two-Column Customization Controls */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          gap: 24,
        }}
      >
        {/* Identity & Emblem */}
        <div className="editorial-card" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div>
            <h3 style={{ margin: '0 0 12px', fontFamily: 'var(--font-display)', fontSize: '1.05rem' }}>
              Identity
            </h3>
            <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--ink-2)', fontWeight: 600, marginBottom: 6 }}>
              Display Name
            </label>
            <input
              type="text"
              maxLength={20}
              className="text-input"
              value={customization.displayName}
              onChange={(e) => onUpdateCustomization({ displayName: e.target.value })}
              placeholder="Enter your handle"
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.8rem', color: 'var(--ink-2)', fontWeight: 600, marginBottom: 6 }}>
              Bio / Tagline
            </label>
            <input
              type="text"
              maxLength={72}
              className="text-input"
              value={customization.bio}
              onChange={(e) => onUpdateCustomization({ bio: e.target.value })}
              placeholder="Short motto for your profile card"
            />
          </div>

          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--ink-2)', fontWeight: 600 }}>
                Profile Photo or Preset Mark
              </span>
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={handlePhotoUpload}
                />
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload size={13} /> Upload Photo
                </button>
                {customization.customAvatarUrl && (
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={() => selectPatch({ customAvatarUrl: undefined })}
                    title="Remove custom photo"
                  >
                    <Trash2 size={13} />
                  </button>
                )}
              </div>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {AVATAR_OPTIONS.map((mark) => {
                const selected = !customization.customAvatarUrl && customization.avatar === mark;
                return (
                  <button
                    key={mark}
                    type="button"
                    onClick={() => selectPatch({ avatar: mark, customAvatarUrl: undefined })}
                    style={{
                      width: 42,
                      height: 42,
                      borderRadius: 10,
                      display: 'grid',
                      placeItems: 'center',
                      fontWeight: 700,
                      fontSize: '1.05rem',
                      background: selected ? '#F4F4F6' : 'var(--surface-subtle)',
                      color: selected ? '#0B0B0D' : 'var(--ink)',
                      border: selected ? '1px solid #F4F4F6' : '1px solid var(--border)',
                    }}
                  >
                    {mark}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div style={{ fontSize: '0.8rem', color: 'var(--ink-2)', fontWeight: 600, marginBottom: 8 }}>
              Card Surface Pattern
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {BANNER_PATTERN_OPTIONS.map((pat) => {
                const selected = customization.bannerPatternId === pat.id;
                return (
                  <button
                    key={pat.id}
                    type="button"
                    onClick={() => selectPatch({ bannerPatternId: pat.id })}
                    className={`btn btn-sm ${selected ? 'btn-primary' : 'btn-secondary'}`}
                  >
                    {pat.name}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Name Colors & Titles */}
        <div className="editorial-card" style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
          <div>
            <h3 style={{ margin: '0 0 12px', fontFamily: 'var(--font-display)', fontSize: '1.05rem' }}>
              Name Colors &amp; Animated Styles
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 8 }}>
              {NAME_COLOR_OPTIONS.map((c) => {
                const unlocked = c.isUnlocked(profile);
                const selected = customization.nameColorId === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    disabled={!unlocked}
                    onClick={() => unlocked && selectPatch({ nameColorId: c.id })}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'flex-start',
                      gap: 3,
                      padding: '9px 11px',
                      borderRadius: 9,
                      background: selected ? 'var(--surface-hover)' : 'var(--surface)',
                      border: selected ? '1.5px solid #F4F4F6' : '1px solid var(--border)',
                      fontSize: '0.82rem',
                      fontWeight: 700,
                      textAlign: 'left',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 7, width: '100%' }}>
                      <span
                        style={{
                          width: 12,
                          height: 12,
                          borderRadius: '50%',
                          background: c.hex,
                          flexShrink: 0,
                        }}
                      />
                      <span className={c.cssClass} style={{ color: c.cssClass ? undefined : c.hex }}>
                        {c.name}
                      </span>
                    </div>
                    {!unlocked && c.unlockHint ? (
                      <span style={{ fontSize: '0.7rem', color: 'var(--ink-3)', fontWeight: 500 }}>
                        <Lock size={10} style={{ verticalAlign: 'middle' }} /> {c.unlockHint}
                      </span>
                    ) : c.animated ? (
                      <span style={{ fontSize: '0.68rem', color: 'var(--accent)', fontWeight: 600 }}>
                        Animated
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <h3 style={{ margin: '0 0 12px', fontFamily: 'var(--font-display)', fontSize: '1.05rem' }}>
              Titles
            </h3>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {TITLE_OPTIONS.map((t) => {
                const unlocked = t.isUnlocked(profile);
                const selected = customization.titleId === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    disabled={!unlocked}
                    onClick={() => unlocked && selectPatch({ titleId: t.id })}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '9px 12px',
                      borderRadius: 9,
                      background: selected ? '#F4F4F6' : 'var(--surface-subtle)',
                      color: selected ? '#0B0B0D' : 'var(--ink)',
                      border: selected ? '1px solid #F4F4F6' : '1px solid var(--border)',
                      fontSize: '0.86rem',
                      fontWeight: 600,
                      textAlign: 'left',
                    }}
                  >
                    <span>{t.label}</span>
                    {unlocked ? (
                      selected ? <Check size={15} /> : null
                    ) : (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontSize: '0.75rem', color: 'var(--ink-3)' }}>
                        <Lock size={12} /> {t.unlockHint}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Supporter Pack Cosmetics & Skins */}
      <div className="editorial-card" style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <div>
            <h3 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.05rem' }}>
              Board Skins, Decks, Soundpacks &amp; Share Themes
            </h3>
            <div style={{ fontSize: '0.8rem', color: 'var(--ink-3)', marginTop: 2 }}>
              100% aesthetic customization · Zero gameplay advantage
            </div>
          </div>
          {!hasAllCosmetics && (
            <button type="button" className="btn btn-primary btn-sm" onClick={onOpenSupport}>
              <Heart size={13} /> Unlock Supporter Pack (€6.99)
            </button>
          )}
        </div>

        {/* Board & Table Skins */}
        <div>
          <div style={{ fontSize: '0.78rem', color: 'var(--ink-3)', fontWeight: 600, marginBottom: 8 }}>
            Board &amp; Table Skin
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {(
              [
                { id: 'obsidian', label: 'Obsidian Matte', free: true },
                { id: 'walnut', label: 'Walnut Salon', free: false },
                { id: 'high-contrast', label: 'High-Contrast Ink', free: false },
                { id: 'brass-felt', label: 'Brass & Felt', free: false },
              ] as Array<{ id: BoardSkinId; label: string; free: boolean }>
            ).map((opt) => {
              const unlocked = opt.free || hasAllCosmetics;
              const selected = profile.cosmetics.boardSkin === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={!unlocked}
                  className={`btn btn-sm ${selected ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => {
                    sound.click();
                    onUpdateCosmetics({ boardSkin: opt.id });
                  }}
                >
                  {!unlocked && <Lock size={12} />} {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Card Decks & Tile Sets */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16 }}>
          <div>
            <div style={{ fontSize: '0.78rem', color: 'var(--ink-3)', fontWeight: 600, marginBottom: 8 }}>
              Hold&apos;em Card Back
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {(
                [
                  { id: 'default', label: 'Default', free: true },
                  { id: 'geometric', label: 'Geometric', free: false },
                  { id: 'minimal', label: 'Minimalist', free: false },
                  { id: 'vintage', label: 'Vintage Brass', free: false },
                ] as Array<{ id: CardDeckId; label: string; free: boolean }>
              ).map((opt) => {
                const unlocked = opt.free || hasAllCosmetics;
                const selected = profile.cosmetics.cardDeck === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={!unlocked}
                    className={`btn btn-sm ${selected ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => {
                      sound.card();
                      onUpdateCosmetics({ cardDeck: opt.id });
                    }}
                  >
                    {!unlocked && <Lock size={12} />} {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div style={{ fontSize: '0.78rem', color: 'var(--ink-3)', fontWeight: 600, marginBottom: 8 }}>
              UNO Card Style
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {(
                [
                  { id: 'classic', label: 'Classic Ivory', free: true },
                  { id: 'high-contrast', label: 'High-Contrast', free: false },
                  { id: 'serif', label: 'Editorial Serif', free: false },
                ] as Array<{ id: TileSetId; label: string; free: boolean }>
              ).map((opt) => {
                const unlocked = opt.free || hasAllCosmetics;
                const selected = profile.cosmetics.tileSet === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={!unlocked}
                    className={`btn btn-sm ${selected ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => {
                      sound.move();
                      onUpdateCosmetics({ tileSet: opt.id });
                    }}
                  >
                    {!unlocked && <Lock size={12} />} {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Soundpacks & Match Card Themes */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16 }}>
          <div>
            <div style={{ fontSize: '0.78rem', color: 'var(--ink-3)', fontWeight: 600, marginBottom: 8 }}>
              Web Audio Soundpack
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {(
                [
                  { id: 'tactile-wood', label: 'Tactile Wood', free: true },
                  { id: 'minimal-synth', label: 'Minimal Synth', free: false },
                  { id: 'arcade-crisp', label: 'Arcade Crisp', free: false },
                ] as Array<{ id: SoundPackId; label: string; free: boolean }>
              ).map((opt) => {
                const unlocked = opt.free || hasAllCosmetics;
                const selected = profile.cosmetics.soundPack === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={!unlocked}
                    className={`btn btn-sm ${selected ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => {
                      sound.setPack(opt.id);
                      sound.move();
                      onUpdateCosmetics({ soundPack: opt.id });
                    }}
                  >
                    {!unlocked && <Lock size={12} />} {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <div style={{ fontSize: '0.78rem', color: 'var(--ink-3)', fontWeight: 600, marginBottom: 8 }}>
              Match Share Card Theme
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {(
                [
                  { id: 'minimal-dark', label: 'Minimal Dark', free: true },
                  { id: 'receipt', label: 'Receipt', free: false },
                  { id: 'club-ticket', label: 'Club Ticket', free: false },
                ] as Array<{ id: MatchCardThemeId; label: string; free: boolean }>
              ).map((opt) => {
                const unlocked = opt.free || hasAllCosmetics;
                const selected = profile.cosmetics.matchCardTheme === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={!unlocked}
                    className={`btn btn-sm ${selected ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => {
                      sound.click();
                      onUpdateCosmetics({ matchCardTheme: opt.id });
                    }}
                  >
                    {!unlocked && <Lock size={12} />} {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Shop Piece Skins & Victory Effects (Strictly Locked unless DEV or Redeemed) */}
        <div style={{ borderTop: '1px solid var(--border)', paddingTop: 18, display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div style={{ fontSize: '0.8rem', color: 'var(--ink-2)', fontWeight: 700 }}>
            Shop Piece Skins &amp; Victory Explosions {isDevAccount(profile) ? '(DEV — All Unlocked)' : '(Locked — Redeem Code or Shop Coming Soon)'}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 16 }}>
            {(
              [
                { slot: 'chessSkin', label: 'Chess Piece Skins', category: 'chess' },
                { slot: 'unoSkin', label: 'UNO Card Skins', category: 'uno' },
                { slot: 'connect4Skin', label: 'Connect 4 Disc Skins', category: 'connect4' },
                { slot: 'checkersSkin', label: 'Checkers Piece Skins', category: 'checkers' },
                { slot: 'othelloSkin', label: 'Othello Disc Skins', category: 'othello' },
              ] as const
            ).map((group) => {
              const items = SHOP_COSMETICS.filter((c) => c.category === group.category);
              const currentVal = (profile.cosmetics[group.slot] as string | undefined) || 'classic';
              return (
                <div key={group.slot}>
                  <div style={{ fontSize: '0.76rem', color: 'var(--ink-3)', fontWeight: 600, marginBottom: 8 }}>
                    {group.label}
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 7 }}>
                    <button
                      type="button"
                      className={`btn btn-sm ${currentVal === 'classic' ? 'btn-primary' : 'btn-secondary'}`}
                      onClick={() => {
                        sound.click();
                        onUpdateCosmetics({ [group.slot]: 'classic' });
                      }}
                    >
                      Classic (Default)
                    </button>
                    {items.map((item) => {
                      const unlocked = isShopCosmeticUnlocked(
                        isDevAccount(profile),
                        profile.redeemedCodes,
                        item
                      );
                      const selected = currentVal === item.slotValue;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          disabled={!unlocked}
                          className={`btn btn-sm ${selected ? 'btn-primary' : 'btn-secondary'}`}
                          onClick={() => {
                            sound.move();
                            onUpdateCosmetics({ [group.slot]: item.slotValue });
                          }}
                          title={unlocked ? item.description : 'Locked — redeem code in Settings or wait for Shop launch'}
                        >
                          {!unlocked && <Lock size={12} />} {item.icon} {item.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Victory Explosion Effects */}
          <div>
            <div style={{ fontSize: '0.76rem', color: 'var(--ink-3)', fontWeight: 600, marginBottom: 8 }}>
              Victory Screen Explosion Effect
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <button
                type="button"
                className={`btn btn-sm ${(profile.cosmetics.victoryEffect || 'none') === 'none' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => {
                  sound.click();
                  onUpdateCosmetics({ victoryEffect: 'none' });
                }}
              >
                None (Default)
              </button>
              {SHOP_COSMETICS.filter((c) => c.category === 'victory').map((item) => {
                const unlocked = isShopCosmeticUnlocked(
                  isDevAccount(profile),
                  profile.redeemedCodes,
                  item
                );
                const selected = profile.cosmetics.victoryEffect === item.slotValue;
                return (
                  <button
                    key={item.id}
                    type="button"
                    disabled={!unlocked}
                    className={`btn btn-sm ${selected ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => {
                      sound.win();
                      onUpdateCosmetics({ victoryEffect: item.slotValue as VictoryEffectId });
                    }}
                    title={unlocked ? item.description : 'Locked — redeem code in Settings or wait for Shop launch'}
                  >
                    {!unlocked && <Lock size={12} />} {item.icon} {item.name}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Avatar Frames */}
      <div className="editorial-card">
        <h3 style={{ margin: '0 0 14px', fontFamily: 'var(--font-display)', fontSize: '1.05rem' }}>
          Avatar Frames
        </h3>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(175px, 1fr))',
            gap: 14,
          }}
        >
          {FRAME_OPTIONS.map((frame) => {
            const unlocked = frame.isUnlocked(profile);
            const selected = customization.frameId === frame.id;
            return (
              <button
                key={frame.id}
                type="button"
                disabled={!unlocked}
                onClick={() => unlocked && selectPatch({ frameId: frame.id })}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 10,
                  padding: 18,
                  borderRadius: 12,
                  background: selected ? 'var(--surface-hover)' : 'var(--surface)',
                  border: selected ? '1.5px solid #F4F4F6' : '1px solid var(--border)',
                  textAlign: 'center',
                }}
              >
                <div
                  className="avatar-badge"
                  style={{
                    overflow: 'hidden',
                    border: frame.border,
                    boxShadow: frame.ring,
                    background: frame.bg,
                    color: '#F4F4F6',
                  }}
                >
                  {renderAvatarContent()}
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.88rem' }}>{frame.name}</div>
                  {!unlocked && frame.unlockHint ? (
                    <div style={{ fontSize: '0.74rem', color: 'var(--ink-3)', marginTop: 2 }}>
                      <Lock size={11} style={{ verticalAlign: 'middle' }} /> {frame.unlockHint}
                    </div>
                  ) : selected ? (
                    <div style={{ fontSize: '0.74rem', color: 'var(--success)', fontWeight: 600, marginTop: 2 }}>
                      Equipped
                    </div>
                  ) : (
                    <div style={{ fontSize: '0.74rem', color: 'var(--ink-3)', marginTop: 2 }}>
                      Available
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
