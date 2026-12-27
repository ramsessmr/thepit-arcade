import React, { useMemo, useState } from 'react';
import { Check, Copy, Dices, Swords, Trash2, UserPlus, X } from 'lucide-react';
import {
  type DuelMode,
  type FriendEntry,
  generatePlayerTag,
  getFrameById,
  getNameColorById,
  getRankTier,
  type PlayerProfile,
} from '../core/ranking';
import type { GameModule } from '../core/types';
import { GAMES, pickRandomGame } from '../games/registry';
import { sound } from '../core/sound';

export interface ActiveDuelConfig {
  friend: FriendEntry;
  mode: DuelMode;
  gamesQueue: GameModule[];
  currentIndex: number;
  playerScore: number;
  friendScore: number;
  blindRevealed?: boolean;
}

interface FriendsViewProps {
  profile: PlayerProfile;
  allAccounts: PlayerProfile[];
  onAddFriend: (friend: FriendEntry) => void;
  onRemoveFriend: (friendId: string) => void;
  onStartDuel: (duel: ActiveDuelConfig) => void;
}

export const FriendsView: React.FC<FriendsViewProps> = ({
  profile,
  allAccounts,
  onAddFriend,
  onRemoveFriend,
  onStartDuel,
}) => {
  const [inputVal, setInputVal] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [copiedTag, setCopiedTag] = useState(false);

  // Duel modal state
  const [duelTarget, setDuelTarget] = useState<FriendEntry | null>(null);
  const [duelMode, setDuelMode] = useState<DuelMode>('single');
  const [pickedGameId, setPickedGameId] = useState<string>(GAMES[0].id);
  const [draftResult, setDraftResult] = useState<{
    playerPick: GameModule;
    friendPick: GameModule;
    winner: GameModule;
  } | null>(null);
  const [blindGame, setBlindGame] = useState<GameModule | null>(null);

  const friendLeaderboard = useMemo(() => {
    const me = {
      id: profile.accountId,
      displayName: profile.customization.displayName,
      tag: profile.tag,
      elo: profile.elo,
      isMe: true,
      avatar: profile.customization.avatar,
      frameId: profile.customization.frameId,
      nameColorId: profile.customization.nameColorId,
      status: 'online' as const,
    };
    const all = [
      me,
      ...profile.friends.map((f) => ({
        ...f,
        isMe: false,
      })),
    ].sort((a, b) => b.elo - a.elo);
    return all;
  }, [profile]);

  const closestRival = useMemo(() => {
    if (profile.friends.length === 0) return null;
    let best = profile.friends[0];
    let minDiff = Math.abs(best.elo - profile.elo);
    for (const f of profile.friends) {
      const d = Math.abs(f.elo - profile.elo);
      if (d < minDiff) {
        minDiff = d;
        best = f;
      }
    }
    return { friend: best, diff: best.elo - profile.elo };
  }, [profile]);

  const handleCopyTag = () => {
    void navigator.clipboard?.writeText(`${profile.customization.displayName}${profile.tag}`);
    sound.click();
    setCopiedTag(true);
    window.setTimeout(() => setCopiedTag(false), 1600);
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = inputVal.trim();
    if (!raw) return;

    const lower = raw.toLowerCase();
    // Check if matches another local account by name or #TAG
    const matchedLocal = allAccounts.find(
      (a) =>
        a.accountId !== profile.accountId &&
        (a.customization.displayName.toLowerCase() === lower ||
          a.tag.toLowerCase() === lower ||
          `${a.customization.displayName}${a.tag}`.toLowerCase() === lower)
    );

    if (matchedLocal) {
      if (profile.friends.some((f) => f.id === matchedLocal.accountId || f.tag === matchedLocal.tag)) {
        sound.error();
        setFeedback(`${matchedLocal.customization.displayName} is already in your friends list.`);
        return;
      }
      sound.rollSelect();
      onAddFriend({
        id: matchedLocal.accountId,
        displayName: matchedLocal.customization.displayName,
        tag: matchedLocal.tag,
        avatar: matchedLocal.customization.avatar,
        frameId: matchedLocal.customization.frameId,
        nameColorId: matchedLocal.customization.nameColorId,
        elo: matchedLocal.elo,
        status: 'online',
        favoriteGame: 'Chess Blitz',
        isLocalAccount: true,
      });
      setInputVal('');
      setFeedback(`Added local account ${matchedLocal.customization.displayName}${matchedLocal.tag}!`);
      return;
    }

    // Parse "Name#TAG" or plain Name / #TAG
    let displayName = raw;
    let tag = generatePlayerTag();
    if (raw.includes('#')) {
      const [n, t] = raw.split('#');
      displayName = n.trim() || `PitRival_${t.slice(0, 3)}`;
      tag = `#${t.trim().toUpperCase() || generatePlayerTag().slice(1)}`;
    }

    if (profile.friends.some((f) => f.displayName.toLowerCase() === displayName.toLowerCase() || f.tag === tag)) {
      sound.error();
      setFeedback('That friend or tag is already added.');
      return;
    }

    sound.rollSelect();
    const eloOffset = Math.round((Math.random() - 0.45) * 260);
    onAddFriend({
      id: `friend-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      displayName,
      tag,
      avatar: ['♞', '♠', '◆', '⚡', '★', '◎'][Math.floor(Math.random() * 6)],
      frameId: ['lime', 'vermilion', 'cobalt', 'gold', 'minimal'][Math.floor(Math.random() * 5)],
      nameColorId: ['ink', 'lime', 'vermilion', 'cobalt', 'ochre'][Math.floor(Math.random() * 5)],
      elo: Math.max(850, profile.elo + eloOffset),
      status: Math.random() > 0.35 ? 'online' : 'in-match',
      favoriteGame: pickRandomGame().title,
    });
    setInputVal('');
    setFeedback(`Added ${displayName}${tag} to your friends!`);
  };

  const openDuelModal = (friend: FriendEntry) => {
    sound.click();
    setDuelTarget(friend);
    setDuelMode('single');
    setPickedGameId(GAMES[0].id);
    setDraftResult(null);
    setBlindGame(null);
  };

  const handleLaunchDuel = () => {
    if (!duelTarget) return;

    if (duelMode === 'single') {
      const chosen = GAMES.find((g) => g.id === pickedGameId) || pickRandomGame();
      sound.rollSelect();
      onStartDuel({
        friend: duelTarget,
        mode: 'single',
        gamesQueue: [chosen],
        currentIndex: 0,
        playerScore: 0,
        friendScore: 0,
      });
      setDuelTarget(null);
      return;
    }

    if (duelMode === 'bo3') {
      const first = GAMES.find((g) => g.id === pickedGameId) || GAMES[0];
      const second = pickRandomGame(first.id);
      const third = pickRandomGame(second.id);
      sound.rollSelect();
      onStartDuel({
        friend: duelTarget,
        mode: 'bo3',
        gamesQueue: [first, second, third],
        currentIndex: 0,
        playerScore: 0,
        friendScore: 0,
      });
      setDuelTarget(null);
      return;
    }

    if (duelMode === 'draft') {
      if (!draftResult) {
        sound.dice();
        const playerPick = GAMES.find((g) => g.id === pickedGameId) || GAMES[0];
        const friendPick = pickRandomGame(playerPick.id);
        const winner = Math.random() < 0.5 ? playerPick : friendPick;
        setDraftResult({ playerPick, friendPick, winner });
        return;
      }
      sound.rollSelect();
      onStartDuel({
        friend: duelTarget,
        mode: 'draft',
        gamesQueue: [draftResult.winner],
        currentIndex: 0,
        playerScore: 0,
        friendScore: 0,
      });
      setDuelTarget(null);
      return;
    }

    if (duelMode === 'blind') {
      if (!blindGame) {
        sound.rollSelect();
        setBlindGame(pickRandomGame());
        return;
      }
      onStartDuel({
        friend: duelTarget,
        mode: 'blind',
        gamesQueue: [blindGame],
        currentIndex: 0,
        playerScore: 0,
        friendScore: 0,
        blindRevealed: true,
      });
      setDuelTarget(null);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
      {/* Top Row: Your Tag + Add Friend */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          gap: 20,
        }}
      >
        <div className="editorial-card" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 14 }}>
          <div>
            <div style={{ fontSize: '0.78rem', color: 'var(--ink-3)', fontWeight: 600 }}>Your ThePit Tag</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 6, flexWrap: 'wrap' }}>
              <span style={{ fontFamily: 'var(--font-display)', fontSize: '1.45rem', fontWeight: 800 }}>
                {profile.customization.displayName}
              </span>
              <span className="mono" style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--accent)' }}>
                {profile.tag}
              </span>
            </div>
            <div style={{ fontSize: '0.82rem', color: 'var(--ink-2)', marginTop: 4 }}>
              Share your unique tag or switch local accounts in Settings to test duels.
            </div>
          </div>
          <div>
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleCopyTag}>
              {copiedTag ? <Check size={14} /> : <Copy size={14} />}
              {copiedTag ? 'Copied!' : 'Copy Tag'}
            </button>
          </div>
        </div>

        <div className="editorial-card">
          <div style={{ fontSize: '0.78rem', color: 'var(--ink-3)', fontWeight: 600, marginBottom: 8 }}>
            Add Friend by Name or #TAG
          </div>
          <form onSubmit={handleAddSubmit} style={{ display: 'flex', gap: 8 }}>
            <input
              type="text"
              className="text-input"
              placeholder="e.g. Alex#F88X or RivalName"
              value={inputVal}
              onChange={(e) => {
                setInputVal(e.target.value);
                setFeedback(null);
              }}
            />
            <button type="submit" className="btn btn-primary btn-sm" style={{ flexShrink: 0 }}>
              <UserPlus size={15} /> Add
            </button>
          </form>
          {feedback && (
            <div style={{ marginTop: 10, fontSize: '0.82rem', color: 'var(--accent)', fontWeight: 600 }}>
              {feedback}
            </div>
          )}
          <div style={{ marginTop: 10, fontSize: '0.76rem', color: 'var(--ink-3)' }}>
            Tip: Any local account you create in Settings can be added directly via its #TAG.
          </div>
        </div>
      </div>

      {/* Closest ELO Rival Highlight */}
      {closestRival && (
        <div
          className="editorial-card"
          style={{
            padding: '18px 24px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
            flexWrap: 'wrap',
            borderColor: 'rgba(198, 241, 53, 0.35)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <span className="tier-chip" style={{ background: 'var(--accent-muted)', color: 'var(--accent)' }}>
              Closest ELO Rival
            </span>
            <span style={{ fontWeight: 700 }}>{closestRival.friend.displayName}</span>
            <span className="mono" style={{ fontSize: '0.82rem', color: 'var(--ink-3)' }}>
              {closestRival.friend.tag} · {closestRival.friend.elo} ELO (
              {closestRival.diff >= 0 ? `+${closestRival.diff}` : closestRival.diff} vs you)
            </span>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => openDuelModal(closestRival.friend)}
          >
            <Swords size={14} /> Duel Rival
          </button>
        </div>
      )}

      {/* Main Split: Friends List + Friend Leaderboard */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: '1.35fr 0.85fr',
          gap: 20,
          alignItems: 'start',
        }}
      >
        {/* Friends Roster */}
        <div className="editorial-card">
          <div className="section-head" style={{ marginBottom: 14 }}>
            <h3>Friends ({profile.friends.length})</h3>
            <span style={{ fontSize: '0.8rem', color: 'var(--ink-3)' }}>
              {profile.friends.filter((f) => f.status === 'online').length} online
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {profile.friends.length === 0 ? (
              <div
                style={{
                  padding: '28px 16px',
                  borderRadius: 12,
                  background: 'var(--surface-subtle)',
                  border: '1px dashed var(--border-strong)',
                  textAlign: 'center',
                  color: 'var(--ink-3)',
                  fontSize: '0.86rem',
                }}
              >
                No friends added yet. Add a player by name or <span className="mono">#TAG</span> above to start 1v1 duels.
              </div>
            ) : (
              profile.friends.map((friend) => {
              const frame = getFrameById(friend.frameId);
              const color = getNameColorById(friend.nameColorId);
              const tier = getRankTier(friend.elo);
              return (
                <div
                  key={friend.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    padding: '12px 14px',
                    borderRadius: 12,
                    background: 'var(--surface-subtle)',
                    border: '1px solid var(--border)',
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <div
                      className="avatar-badge sm"
                      style={{
                        border: frame.border,
                        background: frame.bg,
                        color: '#F4F4F6',
                      }}
                    >
                      {friend.avatar}
                    </div>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                        <span className={`presence-dot presence-${friend.status}`} title={friend.status} />
                        <span style={{ fontWeight: 700, color: color.hex }}>{friend.displayName}</span>
                        <span className="mono" style={{ fontSize: '0.76rem', color: 'var(--ink-3)' }}>
                          {friend.tag}
                        </span>
                        {friend.isLocalAccount && (
                          <span className="tier-chip" style={{ background: '#23232B', color: 'var(--ink-2)' }}>
                            Local
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: '0.78rem', color: 'var(--ink-3)', marginTop: 2 }}>
                        <span style={{ color: tier.color, fontWeight: 600 }}>{tier.name}</span>{' '}
                        <span className="mono">{friend.elo}</span> · {friend.status === 'in-match' ? `In ${friend.favoriteGame}` : friend.status}
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => openDuelModal(friend)}
                    >
                      <Swords size={14} /> Duel
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      style={{ width: 32, height: 32 }}
                      aria-label={`Remove ${friend.displayName}`}
                      onClick={() => {
                        sound.click();
                        onRemoveFriend(friend.id);
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              );
            })
            )}
          </div>
        </div>

        {/* Friend Leaderboard */}
        <div className="editorial-card">
          <div className="section-head" style={{ marginBottom: 12 }}>
            <h3>Friend Ladder</h3>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {friendLeaderboard.map((entry, idx) => {
              const tier = getRankTier(entry.elo);
              return (
                <div
                  key={entry.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '9px 12px',
                    borderRadius: 10,
                    background: entry.isMe ? 'rgba(198, 241, 53, 0.08)' : 'var(--surface-subtle)',
                    border: entry.isMe ? '1px solid rgba(198, 241, 53, 0.35)' : '1px solid var(--border)',
                    fontSize: '0.86rem',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span className="mono" style={{ width: 22, color: 'var(--ink-3)', fontWeight: 700 }}>
                      #{idx + 1}
                    </span>
                    <span style={{ fontWeight: 700 }}>
                      {entry.displayName} {entry.isMe ? '(You)' : ''}
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <span style={{ fontSize: '0.74rem', color: tier.color, fontWeight: 600 }}>{tier.badge}</span>
                    <span className="mono" style={{ fontWeight: 700 }}>{entry.elo}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Duel Mode Setup Modal */}
      {duelTarget && (
        <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Configure Duel">
          <div className="modal-card" style={{ maxWidth: 500, textAlign: 'left' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
              <div>
                <h3 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: '1.2rem' }}>
                  Duel vs {duelTarget.displayName}
                </h3>
                <div className="mono" style={{ fontSize: '0.8rem', color: 'var(--ink-3)' }}>
                  {duelTarget.tag} · {duelTarget.elo} ELO
                </div>
              </div>
              <button type="button" className="icon-btn" onClick={() => setDuelTarget(null)} aria-label="Close">
                <X size={16} />
              </button>
            </div>

            {/* Mode Selector */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 16 }}>
              {(
                [
                  { id: 'single', label: 'Single Match', sub: '1 game, winner takes ELO' },
                  { id: 'bo3', label: 'Best of 3', sub: '3 rotating games, first to 2' },
                  { id: 'draft', label: 'Draft / Coin-Flip', sub: 'Each picks 1, coin decides' },
                  { id: 'blind', label: 'Blind Pick', sub: 'Mystery game revealed on accept' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => {
                    sound.click();
                    setDuelMode(m.id);
                    setDraftResult(null);
                    setBlindGame(null);
                  }}
                  style={{
                    padding: 12,
                    borderRadius: 10,
                    textAlign: 'left',
                    background: duelMode === m.id ? 'var(--accent-muted)' : 'var(--surface-subtle)',
                    border: duelMode === m.id ? '1.5px solid var(--accent)' : '1px solid var(--border)',
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: '0.88rem', color: duelMode === m.id ? 'var(--accent)' : 'var(--ink)' }}>
                    {m.label}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: 'var(--ink-3)', marginTop: 2 }}>{m.sub}</div>
                </button>
              ))}
            </div>

            {/* Game Picker (for Single, Bo3 Game 1, Draft) */}
            {duelMode !== 'blind' && (
              <div style={{ marginBottom: 16 }}>
                <div style={{ fontSize: '0.78rem', color: 'var(--ink-3)', fontWeight: 600, marginBottom: 8 }}>
                  {duelMode === 'draft'
                    ? 'Your Draft Pick'
                    : duelMode === 'bo3'
                    ? 'Game 1 Selection (Games 2 & 3 auto-rotate)'
                    : 'Choose Arena'}
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {GAMES.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      className={`btn btn-sm ${pickedGameId === g.id ? 'btn-primary' : 'btn-secondary'}`}
                      onClick={() => {
                        sound.click();
                        setPickedGameId(g.id);
                        setDraftResult(null);
                      }}
                    >
                      {g.icon} {g.title}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Draft Coin-Flip Reveal */}
            {duelMode === 'draft' && draftResult && (
              <div
                style={{
                  padding: 14,
                  borderRadius: 11,
                  background: 'var(--surface-subtle)',
                  border: '1px solid var(--accent)',
                  marginBottom: 16,
                  fontSize: '0.86rem',
                }}
              >
                <div>
                  Your pick: <strong>{draftResult.playerPick.title}</strong> · {duelTarget.displayName}&apos;s pick:{' '}
                  <strong>{draftResult.friendPick.title}</strong>
                </div>
                <div style={{ marginTop: 6, color: 'var(--accent)', fontWeight: 700 }}>
                  Coin-Flip Winner: {draftResult.winner.icon} {draftResult.winner.title}
                </div>
              </div>
            )}

            {/* Blind Pick Reveal */}
            {duelMode === 'blind' && (
              <div
                style={{
                  padding: 18,
                  borderRadius: 12,
                  background: 'var(--surface-subtle)',
                  border: '1px solid var(--border)',
                  textAlign: 'center',
                  marginBottom: 16,
                }}
              >
                {blindGame ? (
                  <>
                    <div style={{ fontSize: '2rem' }}>{blindGame.icon}</div>
                    <div style={{ fontWeight: 800, fontSize: '1.1rem', color: 'var(--accent)' }}>
                      Revealed: {blindGame.title}
                    </div>
                  </>
                ) : (
                  <div style={{ color: 'var(--ink-2)', fontSize: '0.88rem' }}>
                    Mystery game locked in. Press Accept to reveal the arena!
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              className="btn btn-primary"
              style={{ width: '100%' }}
              onClick={handleLaunchDuel}
            >
              {duelMode === 'draft' && !draftResult ? (
                <>
                  <Dices size={16} /> Flip Coin &amp; Draft
                </>
              ) : duelMode === 'blind' && !blindGame ? (
                <>
                  <Dices size={16} /> Accept &amp; Reveal Game
                </>
              ) : (
                <>
                  <Swords size={16} /> Enter ThePit Duel
                </>
              )}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
