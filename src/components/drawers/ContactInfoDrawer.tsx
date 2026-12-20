import { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  BellOff,
  BellRing,
  ExternalLink,
  FileText,
  Flag,
  Flame,
  Heart,
  Image as ImageIcon,
  Link2,
  Lock,
  Palette,
  ShieldCheck,
  Star,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
} from 'firebase/firestore';
import { useAppearance } from '../../context/AppearanceContext';
import { useAuth } from '../../context/AuthContext';
import { db } from '../../firebase';
import { handleFirestoreError, OperationType } from '../../lib/firestoreError';
import { formatLastSeen, formatMessageTime } from '../../lib/formatTime';
import { BLUEPRINT_LIMITS } from '../../lib/validation';
import {
  addMemberToGroup,
  lookupUserByHandleOrId,
  removeContact,
  removeMemberFromGroup,
  saveContact,
  updateChatDisappearingTimer,
  updateGroupAdminOnly,
  updateGroupDetails,
  updateGroupMemberRole,
  updateInboxFlags,
} from '../../services/chatService';
import { deriveSharedAesKey } from '../../services/cryptoService';
import type {
  ChatDoc,
  ChatMember,
  ChatMessage,
  ContactEntry,
  InboxItem,
  PrivacyLevel,
  PublicProfile,
} from '../../types/chat';
import { Avatar } from '../Avatar';
import { ReportModal } from '../modals/ReportModal';
import { SafetyNumberModal } from '../modals/SafetyNumberModal';

interface ContactInfoDrawerProps {
  inboxItem: InboxItem;
  contacts?: ContactEntry[];
  onClose: () => void;
  onOpenWallpaper: () => void;
  onDeleteChat?: () => void;
}

function canSee(level: PrivacyLevel | undefined, isContact: boolean): boolean {
  if (!level || level === 'everyone') return true;
  if (level === 'nobody') return false;
  return isContact;
}

export function ContactInfoDrawer({
  inboxItem,
  contacts = [],
  onClose,
  onOpenWallpaper,
  onDeleteChat,
}: ContactInfoDrawerProps) {
  const { authReady, profile, settings, systemConfig, updateSettings } = useAuth();
  const { isFavoriteChat, toggleFavoriteChat, clearChatHistoryLocally } = useAppearance();
  const [chatDoc, setChatDoc] = useState<ChatDoc | null>(null);
  const [members, setMembers] = useState<ChatMember[]>([]);
  const [peerProfile, setPeerProfile] = useState<PublicProfile | null>(null);
  const [starred, setStarred] = useState<ChatMessage[]>([]);
  const [recentMessages, setRecentMessages] = useState<ChatMessage[]>([]);
  const [sharedAesKey, setSharedAesKey] = useState<CryptoKey | null>(null);
  const [showSafetyModal, setShowSafetyModal] = useState(false);
  const [showReportModal, setShowReportModal] = useState(false);
  const [editingGroup, setEditingGroup] = useState(false);
  const [groupTitle, setGroupTitle] = useState(inboxItem.title);
  const [groupDesc, setGroupDesc] = useState('');
  const [addQuery, setAddQuery] = useState('');
  const [addError, setAddError] = useState<string | null>(null);
  const [mediaTab, setMediaTab] = useState<'photos' | 'docs' | 'links'>('photos');
  const [confirmDeleteChat, setConfirmDeleteChat] = useState(false);

  useEffect(() => {
    if (!authReady || !profile) return;
    const unsubChat = onSnapshot(
      doc(db, 'chats', inboxItem.chatId),
      (snap) => {
        if (snap.exists()) {
          const data = { id: snap.id, ...(snap.data() as Omit<ChatDoc, 'id'>) };
          setChatDoc(data);
          setGroupTitle(data.title || inboxItem.title);
          setGroupDesc(data.description || '');
        }
      },
      (err) => {
        if ((err as { code?: string })?.code === 'permission-denied') {
          handleFirestoreError(err, OperationType.GET, `chats/${inboxItem.chatId}`);
        }
      },
    );

    const unsubMembers = onSnapshot(
      query(collection(db, 'chats', inboxItem.chatId, 'members'), limit(50)),
      (snap) => {
        setMembers(snap.docs.map((d) => d.data() as ChatMember));
      },
      (err) => {
        if ((err as { code?: string })?.code === 'permission-denied') {
          handleFirestoreError(err, OperationType.LIST, `chats/${inboxItem.chatId}/members`);
        }
      },
    );

    const unsubStarred = onSnapshot(
      query(
        collection(db, 'chats', inboxItem.chatId, 'messages'),
        where(`starredBy.${profile.uid}`, '==', true),
        limit(30),
      ),
      (snap) => {
        setStarred(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ChatMessage, 'id'>) })),
        );
      },
      (err) => {
        if ((err as { code?: string })?.code === 'permission-denied') {
          handleFirestoreError(err, OperationType.LIST, `chats/${inboxItem.chatId}/messages`);
        }
      },
    );

    const unsubRecent = onSnapshot(
      query(
        collection(db, 'chats', inboxItem.chatId, 'messages'),
        orderBy('createdAt', 'desc'),
        limit(80),
      ),
      (snap) => {
        setRecentMessages(
          snap.docs
            .map((d) => ({ id: d.id, ...(d.data() as Omit<ChatMessage, 'id'>) }))
            .reverse(),
        );
      },
      () => {},
    );

    return () => {
      unsubChat();
      unsubMembers();
      unsubStarred();
      unsubRecent();
    };
  }, [authReady, profile, inboxItem.chatId, inboxItem.title]);

  useEffect(() => {
    if (!authReady || inboxItem.type !== 'direct' || !inboxItem.peerUid) return;
    const unsub = onSnapshot(
      doc(db, 'publicProfiles', inboxItem.peerUid),
      (snap) => {
        if (snap.exists()) setPeerProfile(snap.data() as PublicProfile);
      },
      (err) => {
        if ((err as { code?: string })?.code === 'permission-denied') {
          handleFirestoreError(err, OperationType.GET, `publicProfiles/${inboxItem.peerUid}`);
        }
      },
    );
    return unsub;
  }, [authReady, inboxItem.type, inboxItem.peerUid]);

  useEffect(() => {
    let active = true;
    if (!profile?.uid || inboxItem.type !== 'direct' || !peerProfile?.publicKey) {
      setSharedAesKey(null);
      return;
    }
    void deriveSharedAesKey(profile.uid, peerProfile.publicKey).then((key) => {
      if (active) setSharedAesKey(key);
    });
    return () => {
      active = false;
    };
  }, [profile?.uid, inboxItem.type, peerProfile?.publicKey]);

  const sharedMedia = useMemo(() => {
    const photos: ChatMessage[] = [];
    const docs: ChatMessage[] = [];
    const links: { id: string; url: string; senderName: string; time: string }[] = [];
    for (const m of recentMessages) {
      if (m.isDeleted) continue;
      if (m.type === 'image' && m.mediaUrl) {
        photos.push(m);
      } else if (m.type === 'text' && m.mediaUrl) {
        docs.push(m);
      }
      if (m.text) {
        const matches = m.text.match(/https?:\/\/[^\s<]+/g);
        if (matches) {
          for (const url of matches.slice(0, 3)) {
            links.push({
              id: `${m.id}_${url}`,
              url,
              senderName: m.senderName,
              time: formatMessageTime(m.createdAt),
            });
          }
        }
      }
    }
    return {
      photos: photos.reverse().slice(0, 12),
      docs: docs.reverse().slice(0, 12),
      links: links.reverse().slice(0, 15),
    };
  }, [recentMessages]);

  if (!profile) return null;

  const isAdmin = members.some((m) => m.uid === profile.uid && m.role === 'admin');
  const favorite = isFavoriteChat(inboxItem.chatId);
  const isPeerContact = Boolean(
    inboxItem.peerUid && contacts.some((c) => c.contactUid === inboxItem.peerUid),
  );
  const canSeePhoto = canSee(peerProfile?.privacyPhoto, isPeerContact);
  const canSeeLastSeen = canSee(peerProfile?.privacyLastSeen, isPeerContact);
  const canSeeAbout = canSee(peerProfile?.privacyAbout, isPeerContact);
  const isBlocked = Boolean(
    inboxItem.type === 'direct' &&
      inboxItem.peerUid &&
      settings.blockedUids.includes(inboxItem.peerUid),
  );

  const handleToggleBlock = async () => {
    if (!inboxItem.peerUid) return;
    const next = isBlocked
      ? settings.blockedUids.filter((id) => id !== inboxItem.peerUid)
      : [...settings.blockedUids, inboxItem.peerUid];
    await updateSettings({ blockedUids: next });
  };

  const maxGroupSize = systemConfig.maxGroupSize || 100;

  const handleAddMember = async () => {
    setAddError(null);
    if (members.length >= maxGroupSize) {
      setAddError(`Group has reached the workspace limit of ${maxGroupSize} members.`);
      return;
    }
    const found = await lookupUserByHandleOrId(addQuery);
    if (!found) {
      setAddError('No user found with that phone number or handle.');
      return;
    }
    if (members.some((m) => m.uid === found.uid)) {
      setAddError('User is already in this group.');
      return;
    }
    await addMemberToGroup(inboxItem.chatId, chatDoc?.title || inboxItem.title, found);
    setAddQuery('');
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex justify-end">
      <div className="flex-1" onClick={onClose} />
      <aside className="w-full max-w-sm h-full bg-[var(--surface-elevated)] border-l border-[var(--border-hairline)] shadow-2xl flex flex-col">
        <header className="h-[60px] px-4 border-b border-[var(--border-hairline)] flex items-center justify-between shrink-0">
          <h2 className="font-display font-semibold text-base text-[var(--text-primary)]">
            {inboxItem.type === 'group' ? 'Group info' : 'Contact info'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close info drawer"
            className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto chat-scroll p-5 space-y-5">
          <div className="flex flex-col items-center text-center">
            <Avatar
              name={chatDoc?.title || inboxItem.title}
              photoURL={inboxItem.type === 'direct' && !canSeePhoto ? '' : inboxItem.photoURL}
              type={inboxItem.type}
              size="xl"
            />
            <h3 className="font-display font-semibold text-lg text-[var(--text-primary)] mt-3">
              {chatDoc?.title || inboxItem.title}
            </h3>
            {inboxItem.type === 'direct' && peerProfile && (
              <p className="text-xs text-[var(--text-muted)] mt-1">
                @{peerProfile.handle}
                {canSeeLastSeen && !isBlocked && (
                  <>
                    {' '}
                    ·{' '}
                    {peerProfile.isOnline &&
                    peerProfile.lastSeen &&
                    Date.now() - peerProfile.lastSeen.toMillis() <= 95_000
                      ? 'online'
                      : `last seen ${formatLastSeen(peerProfile.lastSeen)}`}
                  </>
                )}
              </p>
            )}
            {inboxItem.type === 'group' && (
              <p className="text-xs text-[var(--text-muted)] mt-1">
                Group · {members.length} {members.length === 1 ? 'participant' : 'participants'}
              </p>
            )}
          </div>

          {inboxItem.type === 'direct' && canSeeAbout && peerProfile?.about && (
            <div className="p-3.5 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)]">
              <p className="text-[11px] font-medium text-[var(--text-muted)] mb-1">About</p>
              <p className="text-sm text-[var(--text-primary)]">{peerProfile.about}</p>
            </div>
          )}

          {/* Chat Controls */}
          <div className="rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] divide-y divide-[var(--border-hairline)] overflow-hidden">
            {inboxItem.type === 'direct' && inboxItem.peerUid && (
              <button
                type="button"
                onClick={() => {
                  const target: PublicProfile = peerProfile ?? {
                    uid: inboxItem.peerUid,
                    displayName: inboxItem.title,
                    handle: inboxItem.title.toLowerCase().replace(/[^a-z0-9_]/g, '_') || 'user',
                    photoURL: inboxItem.photoURL,
                    about: '',
                    isOnline: false,
                    lastSeen: null,
                    createdAt: null,
                    updatedAt: null,
                  };
                  void (isPeerContact
                    ? removeContact(profile.uid, inboxItem.peerUid)
                    : saveContact(profile.uid, target));
                }}
                className="w-full px-3.5 py-2.5 flex items-center justify-between text-sm text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <UserPlus className={`w-4 h-4 ${isPeerContact ? 'text-emerald-500' : 'text-[var(--accent-text)]'}`} />
                  {isPeerContact ? 'Saved in Contacts' : 'Save to Contacts'}
                </span>
                <span className={`text-xs font-medium ${isPeerContact ? 'text-red-500' : 'text-[var(--accent-text)]'}`}>
                  {isPeerContact ? 'Remove' : 'Add'}
                </span>
              </button>
            )}

            {inboxItem.type === 'direct' && (
              <button
                type="button"
                onClick={() => setShowSafetyModal(true)}
                className="w-full px-3.5 py-2.5 flex items-center justify-between text-sm text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <Lock className="w-4 h-4 text-[var(--accent-text)]" />
                  Privacy &amp; verification
                </span>
                <span className="text-xs text-[var(--accent-text)]">Verify code</span>
              </button>
            )}

            <button
              type="button"
              onClick={onOpenWallpaper}
              className="w-full px-3.5 py-2.5 flex items-center justify-between text-sm text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <Palette className="w-4 h-4 text-[var(--accent-text)]" />
                Chat wallpaper
              </span>
              <span className="text-xs text-[var(--accent-text)]">Customize</span>
            </button>

            <button
              type="button"
              onClick={() => toggleFavoriteChat(inboxItem.chatId)}
              className="w-full px-3.5 py-2.5 flex items-center justify-between text-sm text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <Heart className={`w-4 h-4 ${favorite ? 'fill-rose-500 text-rose-500' : 'text-[var(--text-secondary)]'}`} />
                {favorite ? 'Remove from favorites' : 'Add to favorites'}
              </span>
              <span className="text-xs text-[var(--text-muted)]">{favorite ? 'On' : 'Off'}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                void updateInboxFlags(profile.uid, inboxItem.chatId, {
                  isMuted: !inboxItem.isMuted,
                })
              }
              className="w-full px-3.5 py-2.5 flex items-center justify-between text-sm text-[var(--text-primary)] hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                {inboxItem.isMuted ? (
                  <BellOff className="w-4 h-4 text-[var(--text-secondary)]" />
                ) : (
                  <BellRing className="w-4 h-4 text-[var(--text-secondary)]" />
                )}
                Mute notifications
              </span>
              <span className="text-xs text-[var(--text-muted)]">
                {inboxItem.isMuted ? 'Muted' : 'Off'}
              </span>
            </button>

            {systemConfig.allowDisappearingMessages && (
              <div className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-sm text-[var(--text-primary)]">
                <span className="flex items-center gap-2.5 min-w-0">
                  <Flame className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
                  <span className="truncate">Disappearing messages</span>
                </span>
                <select
                  aria-label="Disappearing message timer for this chat"
                  value={chatDoc?.disappearingTimerSec ?? 0}
                  disabled={inboxItem.type === 'group' && !isAdmin}
                  onChange={(e) => {
                    const sec = Number(e.target.value) as 0 | 86400 | 604800 | 7776000;
                    void updateChatDisappearingTimer(inboxItem.chatId, sec);
                  }}
                  className="h-8 px-2 rounded-lg bg-[var(--surface-elevated)] border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-[var(--accent)] cursor-pointer"
                >
                  <option value={0}>Off</option>
                  <option value={86400}>24 hours</option>
                  <option value={604800}>7 days</option>
                  <option value={7776000}>90 days</option>
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                clearChatHistoryLocally(inboxItem.chatId);
                onClose();
              }}
              className="w-full px-3.5 py-2.5 flex items-center gap-2.5 text-sm text-amber-600 dark:text-amber-400 hover:bg-amber-500/10 cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              Clear chat on this device
            </button>

            {onDeleteChat && (
              confirmDeleteChat ? (
                <div className="p-3 bg-red-500/10 space-y-2">
                  <p className="text-xs font-medium text-red-700 dark:text-red-300">
                    {inboxItem.type === 'group'
                      ? 'Leave group and delete this chat from your inbox?'
                      : 'Delete this chat from your inbox?'}
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteChat(false)}
                      className="flex-1 py-1.5 rounded-lg bg-[var(--surface-elevated)] border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDeleteChat(false);
                        onDeleteChat();
                        onClose();
                      }}
                      className="flex-1 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-xs font-semibold text-white cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteChat(true)}
                  className="w-full px-3.5 py-2.5 flex items-center gap-2.5 text-sm text-red-600 dark:text-red-400 hover:bg-red-500/10 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                  Delete chat
                </button>
              )
            )}

            {inboxItem.type === 'direct' && inboxItem.peerUid && (
              <>
                <button
                  type="button"
                  onClick={() => void handleToggleBlock()}
                  className="w-full px-3.5 py-2.5 flex items-center gap-2.5 text-sm text-red-600 dark:text-red-400 hover:bg-red-500/10 cursor-pointer"
                >
                  <Ban className="w-4 h-4" />
                  {isBlocked
                    ? `Unblock ${peerProfile?.displayName || inboxItem.title}`
                    : `Block ${peerProfile?.displayName || inboxItem.title}`}
                </button>

                <button
                  type="button"
                  onClick={() => setShowReportModal(true)}
                  className="w-full px-3.5 py-2.5 flex items-center gap-2.5 text-sm text-red-600 dark:text-red-400 hover:bg-red-500/10 cursor-pointer"
                >
                  <Flag className="w-4 h-4" />
                  Report {peerProfile?.displayName || inboxItem.title}
                </button>
              </>
            )}
          </div>

          {inboxItem.type === 'group' && (
            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)]">
                <div className="flex items-center justify-between mb-1">
                  <p className="text-[11px] font-medium text-[var(--text-muted)]">
                    Description
                  </p>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => setEditingGroup((v) => !v)}
                      className="text-xs font-medium text-[var(--accent-text)] cursor-pointer"
                    >
                      {editingGroup ? 'Cancel' : 'Edit'}
                    </button>
                  )}
                </div>

                {editingGroup ? (
                  <div className="space-y-2 mt-2">
                    <input
                      type="text"
                      value={groupTitle}
                      maxLength={BLUEPRINT_LIMITS.CHAT_TITLE_MAX}
                      onChange={(e) => setGroupTitle(e.target.value)}
                      className="w-full h-9 px-2.5 rounded-lg bg-[var(--surface-elevated)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                    />
                    <input
                      type="text"
                      value={groupDesc}
                      maxLength={BLUEPRINT_LIMITS.CHAT_DESC_MAX}
                      onChange={(e) => setGroupDesc(e.target.value)}
                      placeholder="Add group description..."
                      className="w-full h-9 px-2.5 rounded-lg bg-[var(--surface-elevated)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        await updateGroupDetails(
                          inboxItem.chatId,
                          groupTitle,
                          groupDesc,
                          members.map((m) => m.uid),
                        );
                        setEditingGroup(false);
                      }}
                      className="px-3 py-1.5 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                ) : (
                  <p className="text-sm text-[var(--text-primary)]">
                    {chatDoc?.description || 'No description set.'}
                  </p>
                )}
              </div>

              {isAdmin && (
                <div className="p-3.5 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[var(--text-primary)] flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                      Only admins can send messages
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                      Turn on for announcement groups.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={Boolean(chatDoc?.adminOnly)}
                    onClick={() =>
                      void updateGroupAdminOnly(inboxItem.chatId, !chatDoc?.adminOnly)
                    }
                    className={`w-10 h-6 rounded-full transition-colors relative shrink-0 cursor-pointer ${
                      chatDoc?.adminOnly ? 'bg-[var(--accent)]' : 'bg-black/20 dark:bg-white/20'
                    }`}
                  >
                    <span
                      className={`absolute top-1 left-1 w-4 h-4 rounded-full bg-white transition-transform ${
                        chatDoc?.adminOnly ? 'translate-x-4' : ''
                      }`}
                    />
                  </button>
                </div>
              )}

              {isAdmin && (
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                    Add participant by phone or @handle
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={addQuery}
                      onChange={(e) => setAddQuery(e.target.value)}
                      placeholder="+1 555... or @handle"
                      className="flex-1 h-9 px-3 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                    />
                    <button
                      type="button"
                      onClick={() => void handleAddMember()}
                      className="h-9 px-3 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium flex items-center gap-1 cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      Add
                    </button>
                  </div>
                  {addError && <p className="text-xs text-red-500 mt-1">{addError}</p>}
                </div>
              )}

              <div>
                <p className="text-xs font-medium text-[var(--text-secondary)] mb-2 flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5" />
                  Members ({members.length})
                </p>
                <div className="divide-y divide-[var(--border-hairline)]">
                  {members.map((m) => (
                    <div key={m.uid} className="py-2 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Avatar name={m.displayName} photoURL={m.photoURL} size="sm" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                            {m.uid === profile.uid ? `${m.displayName} (You)` : m.displayName}
                          </p>
                          <p className="text-[11px] text-[var(--text-muted)]">
                            {m.role === 'admin' ? 'Group admin' : 'Member'}
                          </p>
                        </div>
                      </div>
                      {isAdmin && m.uid !== profile.uid && (
                        <div className="flex items-center gap-2.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              void updateGroupMemberRole(
                                inboxItem.chatId,
                                m.uid,
                                m.role === 'admin' ? 'member' : 'admin',
                              )
                            }
                            className="text-xs font-medium text-[var(--accent-text)] hover:underline cursor-pointer whitespace-nowrap"
                          >
                            {m.role === 'admin' ? 'Dismiss admin' : 'Make admin'}
                          </button>
                          <button
                            type="button"
                            onClick={() => void removeMemberFromGroup(inboxItem.chatId, m.uid)}
                            className="text-xs text-red-600 dark:text-red-400 hover:underline cursor-pointer whitespace-nowrap"
                          >
                            Remove
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={async () => {
                  await removeMemberFromGroup(inboxItem.chatId, profile.uid);
                  onClose();
                }}
                className="w-full py-2.5 rounded-xl bg-red-500/10 hover:bg-red-500/15 text-xs font-medium text-red-600 dark:text-red-400 cursor-pointer"
              >
                Leave group
              </button>
            </div>
          )}

          {/* Shared Media, Documents & Links */}
          <div className="pt-3 border-t border-[var(--border-hairline)]">
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <p className="text-xs font-medium text-[var(--text-secondary)]">
                Shared files &amp; links
              </p>
              <div className="inline-flex rounded-lg bg-[var(--surface-subtle)] p-0.5 text-[11px]">
                <button
                  type="button"
                  onClick={() => setMediaTab('photos')}
                  className={`px-2 py-1 rounded-md inline-flex items-center gap-1 cursor-pointer ${
                    mediaTab === 'photos'
                      ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)] font-semibold shadow-xs'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  <ImageIcon className="w-3 h-3" />
                  {sharedMedia.photos.length}
                </button>
                <button
                  type="button"
                  onClick={() => setMediaTab('docs')}
                  className={`px-2 py-1 rounded-md inline-flex items-center gap-1 cursor-pointer ${
                    mediaTab === 'docs'
                      ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)] font-semibold shadow-xs'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  <FileText className="w-3 h-3" />
                  {sharedMedia.docs.length}
                </button>
                <button
                  type="button"
                  onClick={() => setMediaTab('links')}
                  className={`px-2 py-1 rounded-md inline-flex items-center gap-1 cursor-pointer ${
                    mediaTab === 'links'
                      ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)] font-semibold shadow-xs'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  <Link2 className="w-3 h-3" />
                  {sharedMedia.links.length}
                </button>
              </div>
            </div>

            {mediaTab === 'photos' && (
              sharedMedia.photos.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">No photos shared in recent messages.</p>
              ) : (
                <div className="grid grid-cols-3 gap-1.5">
                  {sharedMedia.photos.map((m) => (
                    <a
                      key={m.id}
                      href={m.mediaUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="aspect-square rounded-lg overflow-hidden bg-[var(--surface-subtle)] border border-[var(--border-hairline)] block"
                    >
                      <img
                        src={m.mediaUrl}
                        alt={m.text || 'Shared photo'}
                        className="w-full h-full object-cover"
                      />
                    </a>
                  ))}
                </div>
              )
            )}

            {mediaTab === 'docs' && (
              sharedMedia.docs.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">No documents shared in recent messages.</p>
              ) : (
                <div className="space-y-1.5">
                  {sharedMedia.docs.map((m) => (
                    <a
                      key={m.id}
                      href={m.mediaUrl}
                      download={m.text || 'document'}
                      className="p-2 rounded-xl bg-[var(--surface-subtle)] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <FileText className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                        <span className="truncate font-medium text-[var(--text-primary)]">
                          {m.text || 'Document'}
                        </span>
                      </span>
                      <span className="text-[10px] text-[var(--text-muted)] shrink-0">
                        {formatMessageTime(m.createdAt)}
                      </span>
                    </a>
                  ))}
                </div>
              )
            )}

            {mediaTab === 'links' && (
              sharedMedia.links.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)]">No links shared in recent messages.</p>
              ) : (
                <div className="space-y-1.5">
                  {sharedMedia.links.map((item) => (
                    <a
                      key={item.id}
                      href={item.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="p-2 rounded-xl bg-[var(--surface-subtle)] hover:bg-black/[0.06] dark:hover:bg-white/[0.08] flex items-center justify-between gap-2 text-xs"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-[var(--accent-text)]">
                          {item.url}
                        </span>
                        <span className="block text-[10px] text-[var(--text-muted)]">
                          {item.senderName} · {item.time}
                        </span>
                      </span>
                      <ExternalLink className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                    </a>
                  ))}
                </div>
              )
            )}
          </div>

          {/* Starred Messages in this chat */}
          <div className="pt-3 border-t border-[var(--border-hairline)]">
            <p className="text-xs font-medium text-[var(--text-secondary)] mb-2 flex items-center gap-1.5">
              <Star className="w-3.5 h-3.5" />
              Starred messages ({starred.length})
            </p>
            {starred.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)]">
                Star important messages in this chat to keep them handy here.
              </p>
            ) : (
              <div className="space-y-2">
                {starred.map((msg) => (
                  <div
                    key={msg.id}
                    className="p-2.5 rounded-xl bg-[var(--surface-subtle)] text-xs"
                  >
                    <div className="flex items-center justify-between text-[var(--text-muted)] mb-1">
                      <span className="font-medium text-[var(--accent-text)]">
                        {msg.senderName}
                      </span>
                      <span className="font-mono-tabular">
                        {formatMessageTime(msg.createdAt)}
                      </span>
                    </div>
                    <p className="text-[var(--text-primary)] line-clamp-3">
                      {msg.type === 'poll' ? `Poll: ${msg.pollQuestion}` : msg.text}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </aside>

      {showSafetyModal && inboxItem.type === 'direct' && (
        <SafetyNumberModal
          peerName={peerProfile?.displayName || inboxItem.title}
          myPublicKey={profile.publicKey ?? ''}
          peerPublicKey={peerProfile?.publicKey ?? ''}
          onClose={() => setShowSafetyModal(false)}
        />
      )}

      {showReportModal && inboxItem.peerUid && (
        <ReportModal
          reportedUid={inboxItem.peerUid}
          reportedName={peerProfile?.displayName || inboxItem.title}
          chatId={inboxItem.chatId}
          recentMessages={recentMessages}
          sharedAesKey={sharedAesKey}
          alreadyBlocked={isBlocked}
          onBlockUser={async () => {
            if (!isBlocked) {
              await handleToggleBlock();
            }
          }}
          onClose={() => setShowReportModal(false)}
        />
      )}
    </div>
  );
}
