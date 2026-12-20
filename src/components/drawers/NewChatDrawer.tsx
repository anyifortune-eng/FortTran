import { useEffect, useState } from 'react';
import {
  Check,
  Link2,
  MessageSquarePlus,
  Search,
  Share2,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { COUNTRY_CODES } from '../../data/themesAndWallpapers';
import { buildInviteUrl } from '../../lib/inviteUrl';
import { BLUEPRINT_LIMITS, looksLikePhoneQuery } from '../../lib/validation';
import {
  createGroupChat,
  ensureSelfChat,
  lookupUserByHandleOrId,
  openOrCreateDirectChat,
  removeContact,
  saveContact,
} from '../../services/chatService';
import type { ContactEntry, PublicProfile } from '../../types/chat';
import {
  buildPhoneInvitePayload,
  DEFAULT_COUNTRY_CODE,
  formatPhoneDisplay,
  isValidE164Phone,
  normalizePhoneToE164,
} from '../../utils/phoneUtils';
import { Avatar } from '../Avatar';

interface NewChatDrawerProps {
  initialMode: 'direct' | 'group';
  contacts: ContactEntry[];
  onClose: () => void;
  onChatOpened: (chatId: string) => void;
}

export function NewChatDrawer({
  initialMode,
  contacts,
  onClose,
  onChatOpened,
}: NewChatDrawerProps) {
  const { profile, systemConfig } = useAuth();
  const canCreateGroups = systemConfig.allowGroupCreation;
  const maxGroupPeers = Math.max(1, (systemConfig.maxGroupSize || 100) - 1);
  const [mode, setMode] = useState<'direct' | 'group'>(
    canCreateGroups ? initialMode : 'direct',
  );
  const [countryCode, setCountryCode] = useState(DEFAULT_COUNTRY_CODE);
  const [lookupInput, setLookupInput] = useState('');
  const [searching, setSearching] = useState(false);
  const [lookupResult, setLookupResult] = useState<PublicProfile | null>(null);
  const [notFoundPhone, setNotFoundPhone] = useState<string | null>(null);
  const [notFoundHandle, setNotFoundHandle] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);

  const [groupTitle, setGroupTitle] = useState('');
  const [groupDescription, setGroupDescription] = useState('');
  const [selectedPeers, setSelectedPeers] = useState<PublicProfile[]>([]);
  const [creatingGroup, setCreatingGroup] = useState(false);

  useEffect(() => {
    if (!canCreateGroups && mode === 'group') {
      setMode('direct');
    }
  }, [canCreateGroups, mode]);

  // Instant automatic lookup as user types a valid phone number or @handle
  useEffect(() => {
    const trimmed = lookupInput.trim();
    setNotFoundPhone(null);
    setNotFoundHandle(false);

    if (!trimmed) {
      setLookupResult(null);
      setSearching(false);
      return;
    }

    const isPhone = looksLikePhoneQuery(trimmed);
    const e164 = isPhone ? normalizePhoneToE164(trimmed, countryCode) : '';
    const isValidPhoneInput = isPhone && isValidE164Phone(e164);
    const isHandleReady = !isPhone && trimmed.replace(/^@/, '').length >= 3;

    if (!isValidPhoneInput && !isHandleReady) {
      setLookupResult(null);
      setSearching(false);
      return;
    }

    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const found = await lookupUserByHandleOrId(trimmed, countryCode);
        if (cancelled) return;
        if (found) {
          setLookupResult(found);
          setNotFoundPhone(null);
          setNotFoundHandle(false);
        } else {
          setLookupResult(null);
          if (isValidPhoneInput) {
            setNotFoundPhone(e164);
          } else {
            setNotFoundHandle(true);
          }
        }
      } catch {
        if (!cancelled) {
          setLookupResult(null);
        }
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 280);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [lookupInput, countryCode]);

  if (!profile) return null;

  const handleManualLookup = async () => {
    const trimmed = lookupInput.trim();
    if (!trimmed) return;
    setSearching(true);
    setNotFoundPhone(null);
    setNotFoundHandle(false);
    try {
      const found = await lookupUserByHandleOrId(trimmed, countryCode);
      if (found) {
        setLookupResult(found);
      } else {
        setLookupResult(null);
        const e164 = normalizePhoneToE164(trimmed, countryCode);
        if (looksLikePhoneQuery(trimmed) && isValidE164Phone(e164)) {
          setNotFoundPhone(e164);
        } else {
          setNotFoundHandle(true);
        }
      }
    } finally {
      setSearching(false);
    }
  };

  const handleStartDirectWith = async (target: PublicProfile) => {
    const chatId = await openOrCreateDirectChat(profile, target);
    onChatOpened(chatId);
    onClose();
  };

  const handleStartDirectWithContact = async (c: ContactEntry) => {
    const asProfile: PublicProfile = {
      uid: c.contactUid,
      displayName: c.displayName,
      handle: c.handle,
      photoURL: c.photoURL,
      about: c.about,
      isOnline: false,
      lastSeen: null,
      createdAt: null,
      updatedAt: null,
    };
    await handleStartDirectWith(asProfile);
  };

  const togglePeerForGroup = (peer: PublicProfile) => {
    if (peer.uid === profile.uid) return;
    setSelectedPeers((prev) => {
      if (prev.some((p) => p.uid === peer.uid)) {
        return prev.filter((p) => p.uid !== peer.uid);
      }
      if (prev.length >= maxGroupPeers) {
        return prev;
      }
      return [...prev, peer];
    });
  };

  const handleCreateGroup = async () => {
    if (!canCreateGroups || !groupTitle.trim()) return;
    setCreatingGroup(true);
    try {
      const chatId = await createGroupChat(
        profile,
        groupTitle,
        groupDescription,
        selectedPeers,
      );
      onChatOpened(chatId);
      onClose();
    } finally {
      setCreatingGroup(false);
    }
  };

  const invitePayload = buildPhoneInvitePayload(
    profile.displayName,
    profile.handle,
    notFoundPhone ?? undefined,
  );

  const handleCopyInvite = async (customUrl?: string) => {
    const url = customUrl || buildInviteUrl(profile.handle);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      if (typeof navigator.share === 'function') {
        await navigator
          .share({
            title: `Chat with ${profile.displayName} on FortTran`,
            text: invitePayload.shareText,
            url,
          })
          .catch(() => {});
      }
    }
  };

  const isOwnResult = Boolean(lookupResult && lookupResult.uid === profile.uid);

  return (
    <div className="fixed inset-0 z-50 bg-black/45 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-[var(--surface-elevated)] border border-[var(--border-hairline)] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[88dvh]">
        <div className="px-5 py-4 border-b border-[var(--border-hairline)] flex items-center justify-between">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[var(--surface-subtle)]">
            <button
              type="button"
              onClick={() => setMode('direct')}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                mode === 'direct'
                  ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              New Chat
            </button>
            {canCreateGroups && (
              <button
                type="button"
                onClick={() => setMode('group')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  mode === 'group'
                    ? 'bg-[var(--surface-elevated)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                New Group
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto chat-scroll space-y-5 flex-1">
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Enter phone number or @handle
            </label>
            <div className="flex items-center gap-2">
              <select
                value={countryCode}
                onChange={(e) => setCountryCode(e.target.value)}
                aria-label="Default country code"
                className="h-10 px-2 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-xs font-mono-tabular text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)] shrink-0"
              >
                {COUNTRY_CODES.map((c) => (
                  <option key={c.code} value={c.code} className="bg-white dark:bg-[#161C2B]">
                    {c.flag} {c.code}
                  </option>
                ))}
              </select>
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={lookupInput}
                  onChange={(e) => setLookupInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleManualLookup();
                  }}
                  placeholder="0801 234 5678 or @handle"
                  className="w-full h-10 pl-9 pr-3 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                />
              </div>
              <button
                type="button"
                onClick={() => void handleManualLookup()}
                disabled={searching || !lookupInput.trim()}
                className="h-10 px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
              >
                {searching ? 'Checking...' : 'Find'}
              </button>
            </div>
            {searching && (
              <p className="text-[11px] text-[var(--text-muted)] mt-1.5">
                Looking up registered account securely...
              </p>
            )}
          </div>

          {lookupResult && (
            <div className="p-3.5 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--accent)]/25 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <Avatar
                  name={lookupResult.displayName}
                  photoURL={lookupResult.photoURL}
                  size="md"
                />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[var(--text-primary)] truncate">
                    {isOwnResult ? `${lookupResult.displayName} (You)` : lookupResult.displayName}
                  </p>
                  <p className="text-xs text-[var(--text-muted)] truncate">
                    @{lookupResult.handle} · {lookupResult.about}
                  </p>
                </div>
              </div>
              {mode === 'direct' ? (
                <div className="flex items-center gap-1.5 shrink-0">
                  {!isOwnResult && (() => {
                    const alreadySaved = contacts.some((c) => c.contactUid === lookupResult.uid);
                    return (
                      <button
                        type="button"
                        onClick={() =>
                          void (alreadySaved
                            ? removeContact(profile.uid, lookupResult.uid)
                            : saveContact(profile.uid, lookupResult))
                        }
                        className={`inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border text-xs font-medium whitespace-nowrap cursor-pointer ${
                          alreadySaved
                            ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                            : 'bg-[var(--surface-elevated)] border-[var(--border-hairline)] text-[var(--text-primary)] hover:bg-[var(--accent-soft)]'
                        }`}
                      >
                        {alreadySaved ? <Check className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
                        {alreadySaved ? 'Saved' : 'Save'}
                      </button>
                    );
                  })()}
                  <button
                    type="button"
                    onClick={() => void handleStartDirectWith(lookupResult)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium whitespace-nowrap cursor-pointer"
                  >
                    <MessageSquarePlus className="w-3.5 h-3.5" />
                    {isOwnResult ? 'Notes' : 'Message'}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => togglePeerForGroup(lookupResult)}
                  className="px-3.5 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {selectedPeers.some((p) => p.uid === lookupResult.uid) ? 'Added' : 'Add'}
                </button>
              )}
            </div>
          )}

          {notFoundPhone && (
            <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/25 space-y-3">
              <div>
                <p className="text-sm font-semibold text-[var(--text-primary)]">
                  {formatPhoneDisplay(notFoundPhone)} is not on FortTran yet
                </p>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5 leading-relaxed">
                  Send them a direct invite link so they can sign up and open this chat automatically.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyInvite(invitePayload.url)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium cursor-pointer"
                >
                  {copiedInvite ? <Check className="w-3.5 h-3.5" /> : <UserPlus className="w-3.5 h-3.5" />}
                  {copiedInvite ? 'Invite link copied!' : 'Invite to FortTran'}
                </button>
                <a
                  href={invitePayload.smsHref}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--surface-subtle)]"
                >
                  Send SMS Invite
                </a>
                {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                  <button
                    type="button"
                    onClick={() => {
                      void navigator
                        .share({
                          title: `Join ${profile.displayName} on FortTran`,
                          text: invitePayload.shareText,
                          url: invitePayload.url,
                        })
                        .catch(() => {});
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] text-xs font-medium text-[var(--text-primary)] cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    Share
                  </button>
                )}
              </div>
            </div>
          )}

          {notFoundHandle && (
            <div className="p-3.5 rounded-2xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-xs text-[var(--text-secondary)]">
              No account matched that @handle yet. Ask them for their registered phone number or send your invite link below.
            </div>
          )}

          {mode === 'group' && (
            <div className="space-y-3 pt-2 border-t border-[var(--border-hairline)]">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Group name
                </label>
                <input
                  type="text"
                  value={groupTitle}
                  maxLength={BLUEPRINT_LIMITS.CHAT_TITLE_MAX}
                  onChange={(e) => setGroupTitle(e.target.value)}
                  placeholder="e.g. Weekend Trip or Product Team"
                  className="w-full h-10 px-3 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  Description (optional)
                </label>
                <input
                  type="text"
                  value={groupDescription}
                  maxLength={BLUEPRINT_LIMITS.CHAT_DESC_MAX}
                  onChange={(e) => setGroupDescription(e.target.value)}
                  placeholder="Topic or guidelines"
                  className="w-full h-10 px-3 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-sm text-[var(--text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]"
                />
              </div>
              {selectedPeers.length > 0 && (
                <div>
                  <p className="text-xs font-medium text-[var(--text-secondary)] mb-1.5 font-mono-tabular">
                    Selected members ({selectedPeers.length} / {maxGroupPeers})
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedPeers.map((p) => (
                      <button
                        key={p.uid}
                        type="button"
                        onClick={() => togglePeerForGroup(p)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-[var(--surface-selected)] text-xs text-[var(--accent-text)] font-medium cursor-pointer"
                      >
                        <span>{p.displayName}</span>
                        <X className="w-3 h-3" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Message Yourself + Saved Contacts */}
          <div className="space-y-2 pt-2 border-t border-[var(--border-hairline)]">
            <p className="text-xs font-medium text-[var(--text-secondary)]">
              {mode === 'direct' ? 'Contacts' : 'Add from contacts'}
            </p>

            {mode === 'direct' && (
              <button
                type="button"
                onClick={async () => {
                  const id = await ensureSelfChat(profile);
                  onChatOpened(id);
                  onClose();
                }}
                className="w-full px-3 py-2.5 rounded-xl hover:bg-[var(--surface-subtle)] flex items-center gap-3 text-left transition-colors cursor-pointer"
              >
                <Avatar name={profile.displayName} type="self" size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-[var(--text-primary)]">
                    Message Yourself (You)
                  </p>
                  <p className="text-xs text-[var(--text-muted)]">
                    Personal notes, links &amp; reminders
                  </p>
                </div>
              </button>
            )}

            {contacts.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-2">
                No saved contacts yet. Enter a friend&apos;s phone number or @handle above.
              </p>
            ) : (
              <div className="divide-y divide-[var(--border-hairline)]">
                {contacts.map((c) => {
                  const isPicked = selectedPeers.some((p) => p.uid === c.contactUid);
                  return (
                    <div
                      key={c.contactUid}
                      className="py-2 flex items-center justify-between gap-3"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          if (mode === 'direct') {
                            void handleStartDirectWithContact(c);
                          } else {
                            togglePeerForGroup({
                              uid: c.contactUid,
                              displayName: c.displayName,
                              handle: c.handle,
                              photoURL: c.photoURL,
                              about: c.about,
                              isOnline: false,
                              lastSeen: null,
                              createdAt: null,
                              updatedAt: null,
                            });
                          }
                        }}
                        className="flex-1 flex items-center gap-3 min-w-0 text-left hover:opacity-85 cursor-pointer"
                      >
                        <Avatar name={c.displayName} photoURL={c.photoURL} size="sm" />
                        <div className="min-w-0">
                          <p className="text-sm font-medium text-[var(--text-primary)] truncate">
                            {c.displayName}
                          </p>
                          <p className="text-xs text-[var(--text-muted)] truncate">
                            @{c.handle}
                          </p>
                        </div>
                      </button>

                      {mode === 'group' ? (
                        <button
                          type="button"
                          onClick={() =>
                            togglePeerForGroup({
                              uid: c.contactUid,
                              displayName: c.displayName,
                              handle: c.handle,
                              photoURL: c.photoURL,
                              about: c.about,
                              isOnline: false,
                              lastSeen: null,
                              createdAt: null,
                              updatedAt: null,
                            })
                          }
                          className={`w-8 h-8 rounded-xl flex items-center justify-center border cursor-pointer ${
                            isPicked
                              ? 'bg-[var(--accent)] border-[var(--accent)] text-white'
                              : 'border-[var(--border-hairline)] text-transparent'
                          }`}
                          aria-label={`Select ${c.displayName}`}
                        >
                          <Check className="w-4 h-4" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void removeContact(profile.uid, c.contactUid)}
                          aria-label={`Remove ${c.displayName} from contacts`}
                          className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-muted)] hover:text-red-500 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="p-3.5 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs font-medium text-[var(--text-primary)]">
                Invite anyone to FortTran
              </p>
              <p className="text-[11px] text-[var(--text-muted)] truncate">
                @{profile.handle} · Opens a direct chat with you
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleCopyInvite()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] text-xs font-medium text-[var(--accent-text)] whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedInvite ? <Check className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5" />}
              {copiedInvite ? 'Copied' : 'Copy Invite'}
            </button>
          </div>
        </div>

        {mode === 'group' && (
          <div className="px-5 py-3.5 bg-[var(--surface-subtle)] border-t border-[var(--border-hairline)] flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-sm font-medium text-[var(--text-secondary)] hover:bg-black/5 dark:hover:bg-white/5 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleCreateGroup()}
              disabled={!groupTitle.trim() || creatingGroup}
              className="px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] disabled:opacity-50 text-white text-sm font-medium cursor-pointer"
            >
              {creatingGroup ? 'Creating...' : 'Create Group'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
