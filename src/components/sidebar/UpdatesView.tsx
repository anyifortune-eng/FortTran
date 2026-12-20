import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  Globe,
  Lock,
  MessageCircle,
  Pencil,
  Plus,
  Search,
  SendHorizontal,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { compressImageFile } from '../../lib/media';
import { BLUEPRINT_LIMITS } from '../../lib/validation';
import {
  lookupUserByHandleOrId,
  openOrCreateDirectChat,
  removeContact,
  saveContact,
  sendTextMessage,
} from '../../services/chatService';
import {
  deleteStatusUpdateById,
  markStatusSeen,
  postStatusUpdate,
  subscribeVisibleStatuses,
} from '../../services/statusService';
import { DEFAULT_COUNTRY_CODE } from '../../utils/phoneUtils';
import type {
  ContactEntry,
  InboxItem,
  PublicProfile,
  StatusUpdateRecord,
} from '../../types/chat';
import { Avatar } from '../Avatar';

interface UpdatesViewProps {
  contacts: ContactEntry[];
  inboxItems: InboxItem[];
  onStartChatWithContact: (contact: ContactEntry) => void;
  onMessageStatusAuthor?: (author: {
    uid: string;
    displayName: string;
    photoURL: string;
  }) => void;
}

const STATUS_COLORS = [
  '#3B5BDB',
  '#1D4ED8',
  '#0F766E',
  '#7C3AED',
  '#BE123C',
  '#1E293B',
];

function formatRelative(tsMs: number): string {
  const diffMin = Math.max(0, Math.floor((Date.now() - tsMs) / 60000));
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return 'Yesterday';
}

export function UpdatesView({
  contacts,
  inboxItems,
  onStartChatWithContact,
  onMessageStatusAuthor,
}: UpdatesViewProps) {
  const { profile, settings, systemConfig } = useAuth();
  const defaultVisibility: 'public' | 'contacts' | 'custom' =
    settings.privacyStatus === 'contacts'
      ? 'contacts'
      : settings.privacyStatus === 'nobody'
        ? 'custom'
        : 'public';
  const [statuses, setStatuses] = useState<StatusUpdateRecord[]>([]);
  const [composerOpen, setComposerOpen] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [bgColor, setBgColor] = useState(STATUS_COLORS[0]);
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [photoMime, setPhotoMime] = useState('image/webp');
  const [statusVisibility, setStatusVisibility] = useState<'public' | 'contacts' | 'custom'>(
    defaultVisibility,
  );
  const [customViewerUids, setCustomViewerUids] = useState<string[]>([]);
  const [posting, setPosting] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);
  const [storyQueue, setStoryQueue] = useState<{
    items: StatusUpdateRecord[];
    index: number;
  } | null>(null);
  const [showViewersList, setShowViewersList] = useState(false);
  const [storyReply, setStoryReply] = useState('');
  const [sendingStoryReply, setSendingStoryReply] = useState(false);
  const [storyReplySent, setStoryReplySent] = useState(false);
  const [addContactOpen, setAddContactOpen] = useState(false);
  const [contactQuery, setContactQuery] = useState('');
  const [searchingContact, setSearchingContact] = useState(false);
  const [foundContact, setFoundContact] = useState<PublicProfile | null>(null);
  const [contactMsg, setContactMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setStatusVisibility(defaultVisibility);
  }, [defaultVisibility]);

  useEffect(() => {
    if (!profile?.uid) {
      setStatuses([]);
      return;
    }
    return subscribeVisibleStatuses(profile.uid, setStatuses);
  }, [profile?.uid]);

  const myStatuses = useMemo(
    () => (profile ? statuses.filter((s) => s.authorUid === profile.uid) : []),
    [statuses, profile],
  );

  const peerGroups = useMemo(() => {
    if (!profile) return [];
    const map = new Map<
      string,
      {
        authorUid: string;
        authorName: string;
        authorPhotoURL: string;
        items: StatusUpdateRecord[];
        latestMs: number;
      }
    >();

    for (const st of statuses) {
      if (st.authorUid === profile.uid) continue;
      const tsMs = st.createdAt?.toMillis() ?? st.expiresAtMs - 24 * 60 * 60 * 1000;
      const existing = map.get(st.authorUid);
      if (existing) {
        existing.items.push(st);
        if (tsMs > existing.latestMs) {
          existing.latestMs = tsMs;
          existing.authorName = st.authorName;
          existing.authorPhotoURL = st.authorPhotoURL;
        }
      } else {
        map.set(st.authorUid, {
          authorUid: st.authorUid,
          authorName: st.authorName,
          authorPhotoURL: st.authorPhotoURL,
          items: [st],
          latestMs: tsMs,
        });
      }
    }

    return Array.from(map.values()).sort((a, b) => b.latestMs - a.latestMs);
  }, [statuses, profile]);

  if (!profile) return null;

  const handlePickPhoto = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setPostError(null);
    try {
      const compressed = await compressImageFile(file);
      setPhotoDataUrl(compressed.dataUrl);
      setPhotoMime(compressed.mimeType || 'image/webp');
      setComposerOpen(true);
    } catch (err) {
      setPostError(err instanceof Error ? err.message : 'Unable to read selected image.');
    }
  };

  const handlePostStatus = async () => {
    if (!systemConfig.allowStatusUpdates) {
      setPostError('Status updates are paused by an administrator.');
      return;
    }
    if (posting || (!statusText.trim() && !photoDataUrl)) return;
    setPosting(true);
    setPostError(null);
    try {
      await postStatusUpdate({
        author: profile,
        text: statusText.trim(),
        bgColor,
        imageUrl: photoDataUrl || undefined,
        imageMime: photoMime,
        expiryHours: systemConfig.statusExpiryHours,
        visibility: statusVisibility,
        customViewerUids,
        contacts,
        inboxItems,
      });
      setStatusText('');
      setPhotoDataUrl('');
      setComposerOpen(false);
    } catch (err) {
      setPostError(err instanceof Error ? err.message : 'Unable to post status right now.');
    } finally {
      setPosting(false);
    }
  };

  const handleFindContact = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = contactQuery.trim();
    if (!trimmed || searchingContact) return;
    setSearchingContact(true);
    setFoundContact(null);
    setContactMsg(null);
    try {
      const match = await lookupUserByHandleOrId(trimmed, DEFAULT_COUNTRY_CODE);
      if (!match) {
        setContactMsg('No FortTran account matched that phone number or @handle.');
      } else if (match.uid === profile.uid) {
        setContactMsg('That is your own account.');
      } else {
        setFoundContact(match);
      }
    } catch (err) {
      setContactMsg(err instanceof Error ? err.message : 'Lookup failed.');
    } finally {
      setSearchingContact(false);
    }
  };

  const activeStory = storyQueue ? storyQueue.items[storyQueue.index] ?? null : null;

  useEffect(() => {
    setStoryReply('');
    setStoryReplySent(false);
    setShowViewersList(false);
    if (!activeStory || !profile) return;
    if (activeStory.authorUid !== profile.uid && !activeStory.seenBy?.[profile.uid]) {
      void markStatusSeen(activeStory.id, profile.uid);
    }
  }, [activeStory?.id, activeStory?.authorUid, activeStory?.seenBy, profile]);

  const handleSendStoryReply = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeStory || !profile || !storyReply.trim() || sendingStoryReply) return;
    setSendingStoryReply(true);
    try {
      const peer: PublicProfile = {
        uid: activeStory.authorUid,
        displayName: activeStory.authorName,
        handle: activeStory.authorName.toLowerCase().replace(/\s+/g, '_'),
        photoURL: activeStory.authorPhotoURL,
        about: '',
        isOnline: false,
        lastSeen: null,
        createdAt: null,
        updatedAt: null,
      };
      const chatId = await openOrCreateDirectChat(profile, peer);
      const excerpt = (activeStory.text || 'Photo status').slice(0, 60);
      await sendTextMessage({
        chatId,
        sender: profile,
        text: `[Status reply: "${excerpt}"]\n${storyReply.trim()}`,
        members: [],
        peerUid: activeStory.authorUid,
      });
      setStoryReply('');
      setStoryReplySent(true);
      window.setTimeout(() => setStoryReplySent(false), 2200);
    } finally {
      setSendingStoryReply(false);
    }
  };

  return (
    <section
      aria-label="Status updates"
      className="relative w-full h-full flex flex-col bg-[var(--bg-sidebar)] border-r border-[var(--border-hairline)]"
    >
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        onChange={(e) => void handlePickPhoto(e)}
        className="hidden"
      />

      <header className="h-[60px] px-4 flex items-center justify-between gap-3 border-b border-[var(--border-hairline)] shrink-0">
        <h1 className="font-display text-xl font-bold tracking-tight text-[var(--text-primary)]">
          Updates
        </h1>
        {systemConfig.allowStatusUpdates && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              title="Add photo status"
              aria-label="Add photo status"
              className="w-10 h-10 rounded-xl flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
            >
              <Camera className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setPostError(null);
                setComposerOpen(true);
              }}
              title="Write status update"
              aria-label="Write status update"
              className="w-10 h-10 rounded-xl flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
            >
              <Pencil className="w-4.5 h-4.5" />
            </button>
          </div>
        )}
      </header>

      <div className="flex-1 overflow-y-auto chat-scroll p-3.5 pb-20 md:pb-4 space-y-5">
        {!systemConfig.allowStatusUpdates ? (
          <div className="p-3.5 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-xs text-[var(--text-secondary)]">
            Status updates are currently paused by an administrator.
          </div>
        ) : (
        <div>
          <p className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-2 px-1">
            My Status
          </p>

          <button
            type="button"
            onClick={() => {
              if (myStatuses.length > 0) {
                setStoryQueue({ items: [...myStatuses].reverse(), index: 0 });
              } else {
                setComposerOpen(true);
              }
            }}
            className="w-full p-2.5 rounded-xl hover:bg-[var(--surface-subtle)] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="relative">
                <div
                  className={`p-0.5 rounded-full ${
                    myStatuses.length > 0 ? 'ring-2 ring-[var(--accent)]' : ''
                  }`}
                >
                  <Avatar name={profile.displayName} photoURL={profile.photoURL} size="md" />
                </div>
                <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-[var(--accent)] text-white flex items-center justify-center ring-2 ring-[var(--bg-sidebar)]">
                  <Plus className="w-3 h-3" />
                </span>
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[var(--text-primary)]">My status</p>
                <p className="text-xs text-[var(--text-muted)] truncate">
                  {myStatuses.length > 0
                    ? `${myStatuses.length} update${myStatuses.length > 1 ? 's' : ''} · ${formatRelative(
                        myStatuses[0].createdAt?.toMillis() ?? Date.now(),
                      )}`
                    : 'Tap to add a status update'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setPostError(null);
                setComposerOpen(true);
              }}
              className="px-3 py-1.5 rounded-lg bg-[var(--surface-subtle)] hover:bg-[var(--accent-soft)] text-xs font-medium text-[var(--accent-text)] cursor-pointer shrink-0"
            >
              Add
            </button>
          </button>

          {myStatuses.length > 0 && (
            <div className="mt-2 space-y-1.5 px-1">
              {myStatuses.map((st, idx) => {
                const seenCount = Object.keys(st.seenBy || {}).filter(
                  (id) => id !== profile.uid,
                ).length;
                return (
                  <div
                    key={st.id}
                    onClick={() => setStoryQueue({ items: myStatuses, index: idx })}
                    className="p-2.5 rounded-xl bg-[var(--surface-subtle)] hover:bg-black/5 dark:hover:bg-white/10 flex items-center justify-between gap-3 cursor-pointer"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {st.imageUrl ? (
                        <img
                          src={st.imageUrl}
                          alt="Status thumbnail"
                          className="w-9 h-9 rounded-lg object-cover shrink-0"
                        />
                      ) : (
                        <span
                          className="w-9 h-9 rounded-lg shrink-0 flex items-center justify-center text-white text-xs font-bold"
                          style={{ backgroundColor: st.bgColor }}
                        >
                          Aa
                        </span>
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-[var(--text-primary)] truncate">
                          {st.text || 'Photo update'}
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)] flex items-center gap-2">
                          <span>{formatRelative(st.createdAt?.toMillis() ?? Date.now())}</span>
                          <span className="inline-flex items-center gap-1">
                            {st.visibility === 'contacts'
                              ? 'Contacts'
                              : st.visibility === 'custom'
                                ? 'Custom'
                                : 'Everyone'}
                          </span>
                          <span className="inline-flex items-center gap-1 font-mono-tabular">
                            <Eye className="w-3 h-3" />
                            {seenCount}
                          </span>
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void deleteStatusUpdateById(st.id);
                      }}
                      aria-label="Delete status"
                      className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:text-red-500 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
        )}

        {/* Horizontal Story Rings Strip */}
        {(myStatuses.length > 0 || peerGroups.length > 0) && (
          <div>
            <p className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-2 px-1">
              Stories
            </p>
            <div className="flex items-center gap-3 overflow-x-auto pb-1 no-scrollbar px-1">
              <button
                type="button"
                onClick={() => {
                  if (myStatuses.length > 0) {
                    setStoryQueue({ items: [...myStatuses].reverse(), index: 0 });
                  } else {
                    setComposerOpen(true);
                  }
                }}
                className="flex flex-col items-center gap-1.5 shrink-0 w-16 cursor-pointer"
              >
                <div
                  className={`p-0.5 rounded-full ${
                    myStatuses.length > 0
                      ? 'ring-2 ring-[var(--accent)]'
                      : 'ring-1 ring-[var(--border-strong)]'
                  }`}
                >
                  <Avatar name={profile.displayName} photoURL={profile.photoURL} size="md" />
                </div>
                <span className="text-[11px] font-medium text-[var(--text-primary)] truncate w-full text-center">
                  You
                </span>
              </button>

              {peerGroups.map((group) => {
                const hasUnseen = group.items.some((s) => !s.seenBy?.[profile.uid]);
                return (
                  <button
                    key={group.authorUid}
                    type="button"
                    onClick={() =>
                      setStoryQueue({
                        items: [...group.items].reverse(),
                        index: 0,
                      })
                    }
                    className="flex flex-col items-center gap-1.5 shrink-0 w-16 cursor-pointer"
                  >
                    <div
                      className={`p-0.5 rounded-full ${
                        hasUnseen
                          ? 'ring-2 ring-[var(--accent)]'
                          : 'ring-2 ring-[var(--border-strong)] opacity-80'
                      }`}
                    >
                      <Avatar name={group.authorName} photoURL={group.authorPhotoURL} size="md" />
                    </div>
                    <span className="text-[11px] font-medium text-[var(--text-primary)] truncate w-full text-center">
                      {group.authorName.split(' ')[0]}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Recent Updates from Contacts & Chat Peers */}
        <div>
          <p className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-2 px-1">
            Recent updates
          </p>
          {peerGroups.length === 0 ? (
            <p className="px-1 text-xs text-[var(--text-muted)]">
              Status updates from your contacts and chats appear here for 24 hours.
            </p>
          ) : (
            <ul className="space-y-1">
              {peerGroups.map((group) => {
                const newest = group.items[0];
                const hasUnseen = group.items.some((s) => !s.seenBy?.[profile.uid]);
                return (
                  <li key={group.authorUid}>
                    <button
                      type="button"
                      onClick={() =>
                        setStoryQueue({
                          items: [...group.items].reverse(),
                          index: 0,
                        })
                      }
                      className="w-full p-2.5 rounded-xl hover:bg-[var(--surface-subtle)] flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`p-0.5 rounded-full shrink-0 ${
                            hasUnseen
                              ? 'ring-2 ring-[var(--accent)]'
                              : 'ring-2 ring-[var(--border-strong)] opacity-80'
                          }`}
                        >
                          <Avatar
                            name={group.authorName}
                            photoURL={group.authorPhotoURL}
                            size="md"
                          />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                            {group.authorName}
                          </p>
                          <p className="text-xs text-[var(--text-muted)] truncate">
                            {formatRelative(group.latestMs)}
                            {group.items.length > 1 ? ` · ${group.items.length} updates` : ''}
                          </p>
                        </div>
                      </div>
                      {newest.imageUrl ? (
                        <img
                          src={newest.imageUrl}
                          alt=""
                          className="w-9 h-9 rounded-lg object-cover shrink-0 border border-[var(--border-hairline)]"
                        />
                      ) : (
                        <span
                          className="w-9 h-9 rounded-lg shrink-0 flex items-center justify-center text-white text-[10px] font-bold"
                          style={{ backgroundColor: newest.bgColor }}
                        >
                          Aa
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between gap-2 mb-2 px-1">
            <p className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider">
              Contacts ({contacts.length})
            </p>
            <button
              type="button"
              onClick={() => {
                setAddContactOpen((v) => !v);
                setContactMsg(null);
                setFoundContact(null);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--surface-subtle)] hover:bg-[var(--accent-soft)] text-[11px] font-medium text-[var(--accent-text)] cursor-pointer"
            >
              <UserPlus className="w-3 h-3" />
              {addContactOpen ? 'Close' : 'Add Contact'}
            </button>
          </div>

          {addContactOpen && (
            <div className="mb-3 p-3 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] space-y-2.5">
              <form onSubmit={(e) => void handleFindContact(e)} className="flex items-center gap-2">
                <div className="relative flex-1 min-w-0">
                  <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={contactQuery}
                    onChange={(e) => setContactQuery(e.target.value)}
                    placeholder="Phone or @handle"
                    className="w-full h-9 pl-8 pr-2.5 rounded-xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] text-xs text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={searchingContact || !contactQuery.trim()}
                  className="h-9 px-3 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white text-xs font-medium cursor-pointer shrink-0"
                >
                  {searchingContact ? '...' : 'Find'}
                </button>
              </form>

              {contactMsg && <p className="text-[11px] text-[var(--text-secondary)]">{contactMsg}</p>}

              {foundContact && (
                <div className="p-2.5 rounded-xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar
                      name={foundContact.displayName}
                      photoURL={foundContact.photoURL}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                        {foundContact.displayName}
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)] truncate">
                        @{foundContact.handle}
                      </p>
                    </div>
                  </div>
                  {contacts.some((c) => c.contactUid === foundContact.uid) ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[11px] font-medium shrink-0">
                      <Check className="w-3 h-3" />
                      Saved
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        void saveContact(profile.uid, foundContact).then(() => {
                          setContactMsg(`${foundContact.displayName} saved to your contacts.`);
                        });
                      }}
                      className="px-2.5 py-1 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[11px] font-medium cursor-pointer shrink-0"
                    >
                      Save Contact
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {contacts.length === 0 ? (
            <p className="px-1 text-xs text-[var(--text-muted)]">
              Your saved contacts appear here. Use Add Contact to save someone without messaging them first.
            </p>
          ) : (
            <ul className="space-y-1">
              {contacts.map((c) => (
                <li
                  key={c.contactUid}
                  className="p-2 rounded-xl hover:bg-[var(--surface-subtle)] flex items-center justify-between gap-2 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => onStartChatWithContact(c)}
                    className="flex-1 flex items-center gap-3 min-w-0 text-left cursor-pointer"
                  >
                    <Avatar name={c.displayName} photoURL={c.photoURL} size="md" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                        {c.displayName}
                      </p>
                      <p className="text-xs text-[var(--text-muted)] truncate">
                        {c.about || `@${c.handle}`}
                      </p>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => void removeContact(profile.uid, c.contactUid)}
                    aria-label={`Remove ${c.displayName} from contacts`}
                    title="Remove contact"
                    className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:text-red-500 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Create Status Modal */}
      {composerOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-2xl overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--border-hairline)] flex items-center justify-between">
              <h3 className="font-display font-semibold text-sm text-[var(--text-primary)]">
                New Status Update
              </h3>
              <button
                type="button"
                onClick={() => {
                  setComposerOpen(false);
                  setPhotoDataUrl('');
                  setPostError(null);
                }}
                aria-label="Close status composer"
                className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-muted)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div
              className="p-5 min-h-[200px] flex flex-col items-center justify-center gap-3 text-center transition-colors"
              style={{ backgroundColor: photoDataUrl ? '#0B1018' : bgColor }}
            >
              {photoDataUrl && (
                <img
                  src={photoDataUrl}
                  alt="Selected status"
                  className="max-h-48 rounded-xl object-contain"
                />
              )}
              <textarea
                rows={3}
                value={statusText}
                maxLength={BLUEPRINT_LIMITS.STATUS_TEXT_MAX}
                onChange={(e) => setStatusText(e.target.value)}
                placeholder={photoDataUrl ? 'Add a caption...' : 'Type a status update...'}
                className="w-full bg-transparent text-white placeholder:text-white/60 text-center text-base font-medium resize-none focus:outline-none"
              />
            </div>

            <div className="px-4 py-2.5 bg-[var(--surface-subtle)] border-t border-[var(--border-hairline)] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                  Who can see this
                </span>
                <div className="flex items-center gap-1">
                  {(
                    [
                      { id: 'public', label: 'Everyone', icon: Globe },
                      { id: 'contacts', label: 'Contacts', icon: Users },
                      { id: 'custom', label: 'Specific', icon: Lock },
                    ] as const
                  ).map((opt) => {
                    const Icon = opt.icon;
                    const active = statusVisibility === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setStatusVisibility(opt.id)}
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition-colors ${
                          active
                            ? 'bg-[var(--accent)] text-white'
                            : 'bg-[var(--surface-elevated)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        <Icon className="w-3 h-3" />
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {statusVisibility === 'custom' && (
                <div className="max-h-24 overflow-y-auto chat-scroll rounded-xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] p-2 space-y-1">
                  {contacts.length === 0 ? (
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Only you will see this unless you save contacts first.
                    </p>
                  ) : (
                    contacts.map((c) => {
                      const checked = customViewerUids.includes(c.contactUid);
                      return (
                        <label
                          key={c.contactUid}
                          className="flex items-center gap-2 text-xs text-[var(--text-primary)] cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setCustomViewerUids((prev) =>
                                prev.includes(c.contactUid)
                                  ? prev.filter((id) => id !== c.contactUid)
                                  : [...prev, c.contactUid],
                              )
                            }
                            className="accent-[var(--accent)]"
                          />
                          <span className="truncate">{c.displayName}</span>
                        </label>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            {postError && (
              <p className="px-4 pt-2 text-xs text-red-600 dark:text-red-400">{postError}</p>
            )}

            <div className="p-3.5 flex items-center justify-between gap-2 bg-[var(--surface-elevated)]">
              <div className="flex items-center gap-1.5">
                {STATUS_COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => setBgColor(color)}
                    aria-label={`Select color ${color}`}
                    className={`w-6 h-6 rounded-full cursor-pointer ${
                      bgColor === color ? 'ring-2 ring-offset-2 ring-[var(--accent)]' : ''
                    }`}
                    style={{ backgroundColor: color }}
                  />
                ))}
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  aria-label="Pick photo"
                  className="w-7 h-7 rounded-full bg-[var(--surface-subtle)] flex items-center justify-center text-[var(--text-secondary)] cursor-pointer ml-1"
                >
                  <Camera className="w-3.5 h-3.5" />
                </button>
              </div>
              <button
                type="button"
                onClick={() => void handlePostStatus()}
                disabled={posting || (!statusText.trim() && !photoDataUrl)}
                className="px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white text-xs font-medium cursor-pointer"
              >
                {posting ? 'Posting...' : 'Post Status'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Status Story Viewer Modal */}
      {storyQueue && activeStory && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-between p-4 sm:p-6 text-white"
          style={{ backgroundColor: activeStory.imageUrl ? '#090D16' : activeStory.bgColor }}
        >
          {/* Top Progress & Author Bar */}
          <div className="w-full max-w-lg space-y-3">
            <div className="flex items-center gap-1.5">
              {storyQueue.items.map((item, idx) => (
                <div
                  key={item.id}
                  className="h-1 flex-1 rounded-full bg-white/25 overflow-hidden"
                >
                  <div
                    className={`h-full rounded-full transition-all ${
                      idx <= storyQueue.index ? 'bg-white w-full' : 'w-0'
                    }`}
                  />
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Avatar
                  name={activeStory.authorName}
                  photoURL={activeStory.authorPhotoURL}
                  size="sm"
                />
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">
                    {activeStory.authorUid === profile.uid ? 'My status' : activeStory.authorName}
                  </p>
                  <p className="text-[11px] opacity-80">
                    {formatRelative(activeStory.createdAt?.toMillis() ?? Date.now())}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setStoryQueue(null)}
                aria-label="Close status"
                className="w-9 h-9 rounded-full bg-black/30 hover:bg-black/45 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Story Content + Prev/Next Controls */}
          <div className="relative w-full max-w-2xl flex-1 flex flex-col items-center justify-center my-4 px-8">
            {storyQueue.index > 0 && (
              <button
                type="button"
                onClick={() =>
                  setStoryQueue((prev) =>
                    prev ? { ...prev, index: Math.max(0, prev.index - 1) } : null,
                  )
                }
                aria-label="Previous status"
                className="absolute left-0 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/30 hover:bg-black/50 flex items-center justify-center cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}

            {activeStory.imageUrl && (
              <img
                src={activeStory.imageUrl}
                alt="Status"
                className="max-h-[60vh] rounded-2xl object-contain mb-4 shadow-2xl"
              />
            )}
            {activeStory.text && (
              <p className="text-xl sm:text-2xl font-display font-semibold text-center max-w-lg whitespace-pre-wrap">
                {activeStory.text}
              </p>
            )}

            {storyQueue.index < storyQueue.items.length - 1 && (
              <button
                type="button"
                onClick={() =>
                  setStoryQueue((prev) =>
                    prev
                      ? { ...prev, index: Math.min(prev.items.length - 1, prev.index + 1) }
                      : null,
                  )
                }
                aria-label="Next status"
                className="absolute right-0 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/30 hover:bg-black/50 flex items-center justify-center cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
          </div>

          {/* Bottom Inline Reply or Viewer Count Bar */}
          <div className="w-full max-w-lg pb-2">
            {activeStory.authorUid === profile.uid ? (() => {
              const viewerIds = Object.keys(activeStory.seenBy || {}).filter(
                (id) => id !== profile.uid,
              );
              return (
                <div className="flex flex-col items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowViewersList((v) => !v)}
                    className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-black/35 hover:bg-black/50 text-xs font-medium text-white/95 cursor-pointer"
                  >
                    <Eye className="w-4 h-4" />
                    <span>
                      Seen by {viewerIds.length} {viewerIds.length === 1 ? 'person' : 'people'} ·{' '}
                      {activeStory.visibility === 'contacts'
                        ? 'Contacts'
                        : activeStory.visibility === 'custom'
                          ? 'Selected people'
                          : 'Everyone'}
                    </span>
                  </button>
                  {showViewersList && (
                    <div className="w-full max-w-xs max-h-32 overflow-y-auto chat-scroll rounded-2xl bg-black/65 backdrop-blur-md border border-white/15 p-3 text-left space-y-1.5">
                      {viewerIds.length === 0 ? (
                        <p className="text-[11px] text-white/70 text-center">No views yet</p>
                      ) : (
                        viewerIds.map((vid) => {
                          const contactMatch = contacts.find((c) => c.contactUid === vid);
                          const inboxMatch = inboxItems.find((i) => i.peerUid === vid);
                          const label =
                            contactMatch?.displayName ||
                            inboxMatch?.title ||
                            `User ${vid.slice(0, 8)}`;
                          return (
                            <p key={vid} className="text-xs text-white truncate">
                              {label}
                            </p>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              );
            })() : (
              <div className="space-y-2">
                <form
                  onSubmit={(e) => void handleSendStoryReply(e)}
                  className="flex items-center gap-2 bg-black/45 backdrop-blur-md border border-white/20 rounded-2xl px-3 py-1.5"
                >
                  <input
                    type="text"
                    value={storyReply}
                    onChange={(e) => setStoryReply(e.target.value)}
                    placeholder={`Reply to ${activeStory.authorName}...`}
                    className="flex-1 min-w-0 bg-transparent text-sm text-white placeholder:text-white/60 focus:outline-none py-1.5"
                  />
                  <button
                    type="submit"
                    disabled={!storyReply.trim() || sendingStoryReply}
                    aria-label="Send story reply"
                    className="w-9 h-9 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-45 text-white flex items-center justify-center shrink-0 cursor-pointer"
                  >
                    <SendHorizontal className="w-4 h-4" />
                  </button>
                  {onMessageStatusAuthor && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = {
                          uid: activeStory.authorUid,
                          displayName: activeStory.authorName,
                          photoURL: activeStory.authorPhotoURL,
                        };
                        setStoryQueue(null);
                        onMessageStatusAuthor(target);
                      }}
                      title="Open direct chat"
                      aria-label="Open direct chat"
                      className="w-9 h-9 rounded-xl bg-white/15 hover:bg-white/25 text-white flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      <MessageCircle className="w-4 h-4" />
                    </button>
                  )}
                </form>
                {storyReplySent && (
                  <p className="text-center text-xs font-medium text-emerald-300 inline-flex items-center justify-center gap-1 w-full">
                    <Check className="w-3.5 h-3.5" />
                    Reply sent to {activeStory.authorName}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
