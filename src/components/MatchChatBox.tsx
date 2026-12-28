import React, { useEffect, useRef, useState } from 'react';
import { MessageSquare, Send, Smile } from 'lucide-react';
import { supabase } from '../core/supabase';
import { sound } from '../core/sound';

const QUICK_EMOTES = [
  'gg',
  'lucky',
  'oops',
  'rematch',
  'skill issue',
  'bomboclat lucky',
  'ballright',
  'gooor aim',
] as const;

interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  text: string;
  ts: number;
  isEmote?: boolean;
}

interface MatchChatBoxProps {
  roomId: string;
  myId: string;
  myName: string;
}

export const MatchChatBox: React.FC<MatchChatBoxProps> = ({ roomId, myId, myName }) => {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [emoteCooldown, setEmoteCooldown] = useState(false);
  const [emoteToast, setEmoteToast] = useState<{ sender: string; text: string; isMe: boolean } | null>(null);
  const [chatOpen, setChatOpen] = useState(true);

  const channelRef = useRef<ReturnType<NonNullable<typeof supabase>['channel']> | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const showToast = (sender: string, text: string, isMe: boolean) => {
    setEmoteToast({ sender, text, isMe });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setEmoteToast(null), 3200);
  };

  useEffect(() => {
    if (!supabase || !roomId) return;
    const ch = supabase
      .channel(`match-chat:${roomId}`, { config: { broadcast: { self: false } } })
      .on('broadcast', { event: 'chat_msg' }, ({ payload }) => {
        if (!payload?.text) return;
        const msg: ChatMessage = {
          id: String(payload.id || `${Date.now()}-${Math.random()}`),
          senderId: String(payload.senderId || ''),
          senderName: String(payload.senderName || 'Player'),
          text: String(payload.text),
          ts: Number(payload.ts || Date.now()),
          isEmote: Boolean(payload.isEmote),
        };
        sound.click();
        setMessages((prev) => [...prev.slice(-49), msg]);
        if (msg.isEmote) {
          showToast(msg.senderName, msg.text, false);
        }
      })
      .subscribe();

    channelRef.current = ch;
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (supabase && channelRef.current) {
        void supabase.removeChannel(channelRef.current);
      }
      channelRef.current = null;
    };
  }, [roomId]);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages, chatOpen]);

  const sendPayload = (text: string, isEmote = false) => {
    const clean = text.trim();
    if (!clean) return;
    const msg: ChatMessage = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      senderId: myId,
      senderName: myName,
      text: clean.slice(0, 220),
      ts: Date.now(),
      isEmote,
    };
    setMessages((prev) => [...prev.slice(-49), msg]);
    if (isEmote) {
      showToast('You', msg.text, true);
    }
    if (channelRef.current) {
      void channelRef.current.send({
        type: 'broadcast',
        event: 'chat_msg',
        payload: msg,
      });
    }
  };

  const handleEmote = (em: string) => {
    if (emoteCooldown) return;
    sound.click();
    setEmoteCooldown(true);
    window.setTimeout(() => setEmoteCooldown(false), 1200);
    sendPayload(em, true);
  };

  const handleSendText = (e: React.FormEvent) => {
    e.preventDefault();
    if (!draft.trim()) return;
    sound.click();
    sendPayload(draft, false);
    setDraft('');
  };

  return (
    <>
      {/* Live Quick Emote Toast */}
      {emoteToast && (
        <div
          style={{
            position: 'fixed',
            bottom: 76,
            right: 22,
            zIndex: 900,
            padding: '10px 16px',
            borderRadius: 12,
            background: emoteToast.isMe ? 'var(--surface)' : 'rgba(198, 241, 53, 0.14)',
            border: emoteToast.isMe ? '1px solid var(--border-strong)' : '1.5px solid var(--accent)',
            boxShadow: '0 10px 26px rgba(0,0,0,0.45)',
            fontSize: '0.88rem',
            fontWeight: 700,
          }}
        >
          <span style={{ color: emoteToast.isMe ? 'var(--ink-3)' : 'var(--accent)', marginRight: 6 }}>
            {emoteToast.sender}:
          </span>
          <span>&ldquo;{emoteToast.text}&rdquo;</span>
        </div>
      )}

      <div
        style={{
          maxWidth: 860,
          margin: '16px auto 0',
          display: 'flex',
          flexDirection: 'column',
          gap: 10,
        }}
      >
        {/* Quick Emotes Strip */}
        <div
          style={{
            padding: '8px 12px',
            borderRadius: 12,
            background: 'var(--surface)',
            border: '1px solid var(--border)',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            flexWrap: 'wrap',
            justifyContent: 'center',
          }}
        >
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              fontSize: '0.74rem',
              color: 'var(--ink-3)',
              fontWeight: 700,
              marginRight: 4,
            }}
          >
            <Smile size={14} /> Quick Emotes:
          </span>
          {QUICK_EMOTES.map((em) => (
            <button
              key={em}
              type="button"
              disabled={emoteCooldown}
              onClick={() => handleEmote(em)}
              className="btn btn-secondary btn-sm"
              style={{ padding: '4px 10px', fontSize: '0.76rem', borderRadius: 999 }}
            >
              {em}
            </button>
          ))}
        </div>

        {/* Live Match Chat Box */}
        <div
          style={{
            borderRadius: 12,
            background: 'var(--surface)',
            border: '1px solid var(--border)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              padding: '7px 12px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              borderBottom: chatOpen ? '1px solid var(--border)' : 'none',
              background: 'var(--surface-subtle)',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.76rem', fontWeight: 700, color: 'var(--ink-2)' }}>
              <MessageSquare size={13} style={{ color: 'var(--accent)' }} />
              Match Chat ({messages.length})
            </span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ padding: '2px 8px', fontSize: '0.72rem' }}
              onClick={() => setChatOpen((o) => !o)}
            >
              {chatOpen ? 'Hide' : 'Show'}
            </button>
          </div>

          {chatOpen && (
            <div style={{ padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div
                ref={listRef}
                style={{
                  maxHeight: 112,
                  minHeight: 42,
                  overflowY: 'auto',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                  fontSize: '0.82rem',
                }}
              >
                {messages.length === 0 ? (
                  <div style={{ color: 'var(--ink-3)', fontSize: '0.78rem', fontStyle: 'italic' }}>
                    Say hi or send a quick emote...
                  </div>
                ) : (
                  messages.map((m) => {
                    const isMe = m.senderId === myId;
                    return (
                      <div key={m.id} style={{ lineHeight: 1.4 }}>
                        <strong style={{ color: isMe ? 'var(--accent)' : '#60A5FA', marginRight: 6 }}>
                          {isMe ? 'You' : m.senderName}:
                        </strong>
                        <span style={{ color: m.isEmote ? '#FDE047' : 'var(--ink)' }}>
                          {m.text}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>

              <form onSubmit={handleSendText} style={{ display: 'flex', gap: 8 }}>
                <input
                  type="text"
                  className="text-input"
                  placeholder="Write a message to match chat..."
                  value={draft}
                  maxLength={220}
                  onChange={(e) => setDraft(e.target.value)}
                  style={{ padding: '7px 11px', fontSize: '0.82rem' }}
                />
                <button type="submit" className="btn btn-primary btn-sm" style={{ flexShrink: 0 }}>
                  <Send size={13} /> Send
                </button>
              </form>
            </div>
          )}
        </div>
      </div>
    </>
  );
};
