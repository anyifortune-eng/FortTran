import { useMemo, useState } from 'react';
import {
  Check,
  Grid3X3,
  Heart,
  Link2,
  MoreVertical,
  Phone,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
  Search,
  ShieldCheck,
  Video,
  X,
} from 'lucide-react';
import { useAppearance } from '../../context/AppearanceContext';
import { useAuth } from '../../context/AuthContext';
import { useCall } from '../../context/CallContext';
import { formatInboxTime } from '../../lib/formatTime';
import { buildInviteUrl } from '../../lib/inviteUrl';
import { lookupUserByHandleOrId, makeDirectChatId } from '../../services/chatService';
import type { CallKind, ContactEntry, PublicProfile } from '../../types/chat';
import { Avatar } from '../Avatar';
import { CallDiagnosticsModal } from '../calls/CallDiagnosticsModal';

interface CallsViewProps {
  contacts: ContactEntry[];
  onOpenNewChat: () => void;
}

export function CallsView({ contacts, onOpenNewChat }: CallsViewProps) {
  const { profile, systemConfig } = useAuth();
  const { activeCall, recentCalls, startCall } = useCall();
  const { isFavoriteChat } = useAppearance();

  const [filter, setFilter] = useState<'all' | 'missed' | 'favorites'>('all');
  const [showSearch, setShowSearch] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [showMenu, setShowMenu] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showDiagnostics, setShowDiagnostics] = useState(false);

  const [showKeypad, setShowKeypad] = useState(false);
  const [dialInput, setDialInput] = useState('');
  const [dialing, setDialing] = useState(false);
  const [dialError, setDialError] = useState<string | null>(null);

  const filteredCalls = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return recentCalls.filter((call) => {
      const isCaller = call.callerUid === profile?.uid;
      const peerName = isCaller ? call.calleeName : call.callerName;
      if (q && !peerName.toLowerCase().includes(q)) return false;

      if (filter === 'missed') {
        return (
          call.status === 'missed' ||
          call.status === 'declined' ||
          (call.calleeUid === profile?.uid && call.status === 'ringing')
        );
      }
      if (filter === 'favorites') {
        return isFavoriteChat(call.chatId);
      }
      return true;
    });
  }, [recentCalls, filter, searchQuery, profile?.uid, isFavoriteChat]);

  const filteredContacts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return contacts.filter((c) => {
      if (q && !c.displayName.toLowerCase().includes(q) && !c.handle.toLowerCase().includes(q)) {
        return false;
      }
      if (filter === 'favorites' && profile) {
        return isFavoriteChat(makeDirectChatId(profile.uid, c.contactUid));
      }
      return true;
    });
  }, [contacts, searchQuery, filter, profile, isFavoriteChat]);

  const handleCallContact = async (contact: ContactEntry, kind: CallKind) => {
    if (!profile || activeCall) return;
    const peer: PublicProfile = {
      uid: contact.contactUid,
      displayName: contact.displayName,
      handle: contact.handle,
      photoURL: contact.photoURL,
      about: contact.about,
      isOnline: false,
      lastSeen: null,
      createdAt: null,
      updatedAt: null,
    };
    const chatId = makeDirectChatId(profile.uid, peer.uid);
    await startCall(peer, chatId, kind);
  };

  const handleCopyCallLink = async () => {
    if (!profile) return;
    const url = buildInviteUrl(profile.handle);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      if (typeof navigator.share === 'function') {
        await navigator
          .share({
            title: `Call ${profile.displayName} on FortTran`,
            url,
          })
          .catch(() => {});
      }
    }
  };

  const handleDialCall = async (kind: CallKind) => {
    if (!profile || !dialInput.trim() || dialing) return;
    setDialing(true);
    setDialError(null);
    try {
      const peer = await lookupUserByHandleOrId(dialInput.trim());
      if (!peer) {
        setDialError('No account found with that phone number or @handle.');
        return;
      }
      if (peer.uid === profile.uid) {
        setDialError('Enter a friend’s phone number or @handle to place a call.');
        return;
      }
      const chatId = makeDirectChatId(profile.uid, peer.uid);
      setShowKeypad(false);
      setDialInput('');
      await startCall(peer, chatId, kind);
    } catch (err) {
      setDialError(err instanceof Error ? err.message : 'Unable to start call.');
    } finally {
      setDialing(false);
    }
  };

  return (
    <section
      aria-label="Calls history"
      className="relative w-full h-full flex flex-col bg-[var(--bg-sidebar)] border-r border-[var(--border-hairline)]"
    >
      {/* Header matching WhatsApp Calls view */}
      <header className="relative h-[60px] px-4 flex items-center justify-between gap-3 shrink-0">
        <h1 className="font-display text-xl font-bold tracking-tight text-[var(--text-primary)]">
          Calls
        </h1>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => {
              setShowSearch((v) => !v);
              setSearchQuery('');
            }}
            title="Search calls"
            aria-label="Search calls"
            className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors cursor-pointer ${
              showSearch
                ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                : 'text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)]'
            }`}
          >
            <Search className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => setShowMenu((v) => !v)}
            title="Calls menu"
            aria-label="Calls options"
            className="w-10 h-10 rounded-xl flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <MoreVertical className="w-5 h-5" />
          </button>
        </div>

        {showMenu && (
          <>
            <div className="fixed inset-0 z-20" onClick={() => setShowMenu(false)} />
            <div className="absolute right-3 top-14 z-30 w-52 py-1.5 rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-xl text-sm">
              <button
                type="button"
                onClick={() => {
                  setShowMenu(false);
                  setFilter('all');
                }}
                className="w-full px-3.5 py-2.5 text-left text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
              >
                Show all calls
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowMenu(false);
                  setFilter('missed');
                }}
                className="w-full px-3.5 py-2.5 text-left text-[var(--text-primary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
              >
                Show missed calls
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowMenu(false);
                  onOpenNewChat();
                }}
                className="w-full px-3.5 py-2.5 text-left text-[var(--accent-text)] hover:bg-[var(--surface-subtle)] cursor-pointer"
              >
                Find new contact
              </button>
            </div>
          </>
        )}
      </header>

      {showSearch && (
        <div className="px-3.5 pb-3 shrink-0">
          <div className="relative flex items-center">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search recent calls or contacts..."
              autoFocus
              className="w-full h-9 pl-9 pr-8 rounded-xl bg-[var(--surface-subtle)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Clear call search"
                className="absolute right-2 text-[var(--text-muted)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      )}

      <div className="flex-1 overflow-y-auto chat-scroll px-3.5 pb-20 md:pb-4 space-y-5">
        {!systemConfig.allowCalls && (
          <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/25 text-xs text-amber-800 dark:text-amber-200">
            Voice &amp; video calls are currently paused by an administrator.
          </div>
        )}

        {/* Top 4-action Rounded Card */}
        <div className="p-3 rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] grid grid-cols-4 gap-2">
          <button
            type="button"
            onClick={onOpenNewChat}
            className="flex flex-col items-center gap-1.5 py-1 rounded-xl hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
          >
            <span className="w-11 h-11 rounded-full bg-[var(--surface-subtle)] flex items-center justify-center text-[var(--text-primary)]">
              <Phone className="w-4.5 h-4.5" />
            </span>
            <span className="text-[11.5px] font-medium text-[var(--text-secondary)]">Call</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopyCallLink()}
            className="flex flex-col items-center gap-1.5 py-1 rounded-xl hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
          >
            <span className="w-11 h-11 rounded-full bg-[var(--surface-subtle)] flex items-center justify-center text-[var(--text-primary)]">
              {copiedLink ? (
                <Check className="w-4.5 h-4.5 text-[var(--accent-text)]" />
              ) : (
                <Link2 className="w-4.5 h-4.5" />
              )}
            </span>
            <span className="text-[11.5px] font-medium text-[var(--text-secondary)]">
              {copiedLink ? 'Copied!' : 'Call Link'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              setDialError(null);
              setShowKeypad(true);
            }}
            className="flex flex-col items-center gap-1.5 py-1 rounded-xl hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
          >
            <span className="w-11 h-11 rounded-full bg-[var(--surface-subtle)] flex items-center justify-center text-[var(--text-primary)]">
              <Grid3X3 className="w-4.5 h-4.5" />
            </span>
            <span className="text-[11.5px] font-medium text-[var(--text-secondary)]">Keypad</span>
          </button>

          <button
            type="button"
            onClick={() => setFilter((prev) => (prev === 'favorites' ? 'all' : 'favorites'))}
            className="flex flex-col items-center gap-1.5 py-1 rounded-xl hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
          >
            <span
              className={`w-11 h-11 rounded-full flex items-center justify-center transition-colors ${
                filter === 'favorites'
                  ? 'bg-[var(--accent)] text-white'
                  : 'bg-[var(--surface-subtle)] text-[var(--text-primary)]'
              }`}
            >
              <Heart className="w-4.5 h-4.5" />
            </span>
            <span
              className={`text-[11.5px] font-medium ${
                filter === 'favorites' ? 'text-[var(--accent-text)]' : 'text-[var(--text-secondary)]'
              }`}
            >
              Favorite
            </span>
          </button>
        </div>

        {/* Filter tabs + Call Self-Test */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)]">
            {(['all', 'missed', 'favorites'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium capitalize whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                  filter === tab
                    ? 'bg-[var(--surface-elevated)] text-[var(--accent-text)] font-semibold shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowDiagnostics(true)}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[var(--surface-subtle)] hover:bg-[var(--surface-selected)] border border-[var(--border-hairline)] text-[11px] font-medium text-[var(--text-primary)] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent-text)]" />
            Test Audio &amp; Video
          </button>
        </div>

        {/* Recent Section */}
        <div>
          <h2 className="text-[15px] font-semibold text-[var(--text-primary)] mb-2">Recent</h2>
          {filteredCalls.length === 0 ? (
            <div className="p-5 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-center">
              <p className="text-sm font-medium text-[var(--text-primary)]">
                {filter === 'missed'
                  ? 'No missed calls'
                  : filter === 'favorites'
                    ? 'No favorite call logs'
                    : 'No recent calls yet'}
              </p>
              <p className="text-xs text-[var(--text-muted)] mt-1">
                Start a voice or video call from any chat or use Keypad above.
              </p>
            </div>
          ) : (
            <ul className="space-y-1">
              {filteredCalls.map((call) => {
                const isCaller = call.callerUid === profile?.uid;
                const peerUid = isCaller ? call.calleeUid : call.callerUid;
                const peerName = isCaller ? call.calleeName : call.callerName;
                const peerPhoto = isCaller ? call.calleePhotoURL : call.callerPhotoURL;
                const isMissed =
                  call.status === 'missed' || (call.status === 'declined' && !isCaller);

                const peerObj: PublicProfile = {
                  uid: peerUid,
                  displayName: peerName,
                  handle: peerName.toLowerCase().replace(/\s+/g, '_'),
                  photoURL: peerPhoto,
                  about: '',
                  isOnline: false,
                  lastSeen: null,
                  createdAt: null,
                  updatedAt: null,
                };

                return (
                  <li
                    key={call.callId}
                    className="min-h-[60px] px-2 py-2 rounded-xl flex items-center justify-between gap-3 hover:bg-[var(--surface-subtle)] transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar name={peerName} photoURL={peerPhoto} size="md" />
                      <div className="min-w-0">
                        <p
                          className={`text-[15px] font-medium truncate ${
                            isMissed
                              ? 'text-red-600 dark:text-red-400'
                              : 'text-[var(--text-primary)]'
                          }`}
                        >
                          {peerName}
                        </p>
                        <div className="flex items-center gap-1.5 text-[12.5px] text-[var(--text-muted)] mt-0.5">
                          {isMissed ? (
                            <PhoneMissed className="w-3.5 h-3.5 text-red-500 shrink-0" />
                          ) : isCaller ? (
                            <PhoneOutgoing className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                          ) : (
                            <PhoneIncoming className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                          )}
                          <span className="truncate">{formatInboxTime(call.createdAt)}</span>
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={Boolean(activeCall)}
                      onClick={() => void startCall(peerObj, call.chatId, call.kind)}
                      aria-label={`Call ${peerName} (${call.kind})`}
                      className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--text-primary)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent-text)] disabled:opacity-40 shrink-0 cursor-pointer"
                    >
                      {call.kind === 'video' ? (
                        <Video className="w-5 h-5" />
                      ) : (
                        <Phone className="w-5 h-5" />
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Saved Contacts Quick Dial */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <h2 className="text-[15px] font-semibold text-[var(--text-primary)]">Contacts</h2>
            <button
              type="button"
              onClick={onOpenNewChat}
              className="text-xs font-medium text-[var(--accent-text)] hover:underline cursor-pointer"
            >
              Find people
            </button>
          </div>
          {filteredContacts.length === 0 ? (
            <p className="text-xs text-[var(--text-muted)] py-1">
              Message someone to save them here for one-tap voice or video calls.
            </p>
          ) : (
            <ul className="space-y-1">
              {filteredContacts.map((c) => (
                <li
                  key={c.contactUid}
                  className="min-h-[56px] px-2 py-2 rounded-xl flex items-center justify-between gap-3 hover:bg-[var(--surface-subtle)] transition-colors"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar name={c.displayName} photoURL={c.photoURL} size="sm" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                        {c.displayName}
                      </p>
                      <p className="text-xs text-[var(--text-muted)] truncate">@{c.handle}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={Boolean(activeCall)}
                      onClick={() => void handleCallContact(c, 'voice')}
                      aria-label={`Voice call ${c.displayName}`}
                      className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--accent-text)] hover:bg-[var(--accent-soft)] disabled:opacity-40 cursor-pointer"
                    >
                      <Phone className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(activeCall)}
                      onClick={() => void handleCallContact(c, 'video')}
                      aria-label={`Video call ${c.displayName}`}
                      className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--accent-text)] hover:bg-[var(--accent-soft)] disabled:opacity-40 cursor-pointer"
                    >
                      <Video className="w-4 h-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Keypad Modal */}
      {showKeypad && (
        <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xs rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-2xl overflow-hidden">
            <div className="px-4 py-3.5 border-b border-[var(--border-hairline)] flex items-center justify-between">
              <h3 className="font-display font-semibold text-sm text-[var(--text-primary)]">
                Call by phone or @handle
              </h3>
              <button
                type="button"
                onClick={() => setShowKeypad(false)}
                aria-label="Close keypad"
                className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:bg-[var(--surface-subtle)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 space-y-3">
              <input
                type="text"
                value={dialInput}
                onChange={(e) => setDialInput(e.target.value)}
                placeholder="+1 555 234 5678 or @handle"
                className="w-full h-11 px-3 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-sm font-mono-tabular text-[var(--text-primary)] text-center focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
              />
              <div className="grid grid-cols-3 gap-2">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9', '+', '0', '⌫'].map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => {
                      if (key === '⌫') setDialInput((prev) => prev.slice(0, -1));
                      else setDialInput((prev) => prev + key);
                    }}
                    className="h-11 rounded-xl bg-[var(--surface-subtle)] hover:bg-black/10 dark:hover:bg-white/10 font-mono-tabular text-base font-semibold text-[var(--text-primary)] cursor-pointer"
                  >
                    {key}
                  </button>
                ))}
              </div>
              {dialError && <p className="text-xs text-red-500 text-center">{dialError}</p>}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  disabled={!dialInput.trim() || dialing}
                  onClick={() => void handleDialCall('voice')}
                  className="h-10 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Phone className="w-4 h-4" />
                  Voice Call
                </button>
                <button
                  type="button"
                  disabled={!dialInput.trim() || dialing}
                  onClick={() => void handleDialCall('video')}
                  className="h-10 rounded-xl bg-[var(--surface-subtle)] hover:bg-[var(--accent-soft)] disabled:opacity-50 text-[var(--accent-text)] text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Video className="w-4 h-4" />
                  Video Call
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {showDiagnostics && (
        <CallDiagnosticsModal onClose={() => setShowDiagnostics(false)} />
      )}
    </section>
  );
}
