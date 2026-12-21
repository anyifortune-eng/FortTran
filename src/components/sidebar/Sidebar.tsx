import { useCallback, useEffect, useMemo, useState } from 'react';
import { Archive, Lock, Megaphone, MessageSquarePlus, Phone, ShieldQuestion, Sparkles, X } from 'lucide-react';
import { useDeviceState } from '../../lib/deviceStore';
import { isMessageRequest } from '../../lib/messageRequests';
import { ChatFoldersModal } from '../modals/ChatFoldersModal';
import { useAppearance } from '../../context/AppearanceContext';
import { useAuth } from '../../context/AuthContext';
import type { ContactEntry, InboxFilter, InboxItem, SystemAnnouncement } from '../../types/chat';
import { ChatListItem } from './ChatListItem';
import { FilterPills } from './FilterPills';
import { SearchBar } from './SearchBar';
import { SidebarHeader } from './SidebarHeader';
import { FortTranLogo } from '../common/FortTranLogo';

interface SidebarProps {
  items: InboxItem[];
  contacts?: ContactEntry[];
  loading: boolean;
  activeChatId: string | null;
  isAiActive: boolean;
  filter: InboxFilter;
  announcements?: SystemAnnouncement[];
  onChangeFilter: (filter: InboxFilter) => void;
  onSelectChat: (chatId: string) => void;
  onOpenAi: (seedText?: string) => void;
  onOpenNewChat: () => void;
  onOpenNewGroup: () => void;
  onOpenAppearance: () => void;
  onOpenProfile: () => void;
  onOpenStarred: () => void;
  onOpenCommandPalette: () => void;
  onOpenAnnouncement?: (ann: SystemAnnouncement) => void;
  onDeleteChat?: (chatId: string) => void;
  onMarkAllRead?: () => void;
  onOpenAdmin?: () => void;
  onLockScreen?: () => void;
}

export function Sidebar({
  items,
  contacts = [],
  loading,
  activeChatId,
  isAiActive,
  filter,
  announcements = [],
  onChangeFilter,
  onSelectChat,
  onOpenAi,
  onOpenNewChat,
  onOpenNewGroup,
  onOpenAppearance,
  onOpenProfile,
  onOpenStarred,
  onOpenCommandPalette,
  onOpenAnnouncement,
  onDeleteChat,
  onMarkAllRead,
  onOpenAdmin,
  onLockScreen,
}: SidebarProps) {
  const { profile, phoneNumber, systemConfig } = useAuth();
  const { isFavoriteChat, toggleFavoriteChat } = useAppearance();
  const [search, setSearch] = useState('');
  const [menuOpenChatId, setMenuOpenChatId] = useState<string | null>(null);
  const [confirmDeleteItem, setConfirmDeleteItem] = useState<InboxItem | null>(null);
  const [dismissedAnnIds, setDismissedAnnIds] = useState<string[]>([]);
  const [pinNotice, setPinNotice] = useState<string | null>(null);
  const [archiveClockMs, setArchiveClockMs] = useState(() => Date.now());
  const [showFolders, setShowFolders] = useState(false);
  const deviceState = useDeviceState();
  const myUid = profile?.uid ?? '';
  const isRequest = useCallback(
    (item: InboxItem) => Boolean(myUid) && isMessageRequest(item, contacts, deviceState, myUid),
    [contacts, deviceState, myUid],
  );
  const activeFolder = filter.startsWith('folder:')
    ? deviceState.folders.find((f) => `folder:${f.id}` === filter) ?? null
    : null;

  // A deleted folder shouldn't leave the list stuck on an empty filter.
  useEffect(() => {
    if (filter.startsWith('folder:') && !activeFolder) onChangeFilter('all');
  }, [filter, activeFolder, onChangeFilter]);

  const autoArchiveDays = Math.max(0, systemConfig.autoArchiveInactiveDays || 0);
  const autoArchiveMs = autoArchiveDays * 86_400_000;

  useEffect(() => {
    if (autoArchiveMs <= 0) return;
    setArchiveClockMs(Date.now());
    const id = window.setInterval(() => setArchiveClockMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, [autoArchiveMs]);

  const isEffectivelyArchived = useCallback(
    (item: InboxItem): boolean => {
      if (item.isArchived) return true;
      if (autoArchiveMs <= 0 || item.isPinned || item.type === 'self' || item.unreadCount > 0) {
        return false;
      }
      const lastMs = item.lastMessageAt?.toMillis() ?? 0;
      return lastMs > 0 && archiveClockMs - lastMs > autoArchiveMs;
    },
    [autoArchiveMs, archiveClockMs],
  );

  const pinnedCount = useMemo(() => items.filter((i) => i.isPinned).length, [items]);
  const canPinMore = pinnedCount < systemConfig.maxPinnedChats;

  const activeAnnouncement = useMemo(
    () => announcements.find((a) => a.active && !dismissedAnnIds.includes(a.id)) ?? null,
    [announcements, dismissedAnnIds],
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matchesSearch = (item: InboxItem) =>
      !q ||
      item.title.toLowerCase().includes(q) ||
      item.lastMessageText.toLowerCase().includes(q);
    return items
      .filter((item) => {
        const archived = isEffectivelyArchived(item);
        const request = isRequest(item);
        if (filter === 'requests') return request && matchesSearch(item);
        if (request) return false;
        if (filter === 'archived') {
          if (!archived) return false;
        } else {
          if (archived) return false;
        }
        if (activeFolder && !activeFolder.chatIds.includes(item.chatId)) return false;
        if (filter === 'unread' && item.unreadCount <= 0) return false;
        if (filter === 'favorites' && !isFavoriteChat(item.chatId)) return false;
        if (filter === 'groups' && item.type !== 'group') return false;
        return matchesSearch(item);
      })
      .sort((a, b) => {
        if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
        const tA = a.lastMessageAt?.toMillis() ?? 0;
        const tB = b.lastMessageAt?.toMillis() ?? 0;
        return tB - tA;
      });
  }, [items, filter, search, isFavoriteChat, isEffectivelyArchived, isRequest, activeFolder]);

  const requestItems = useMemo(() => items.filter((i) => isRequest(i)), [items, isRequest]);

  const folderUnread = useMemo(() => {
    const out: Record<string, number> = {};
    for (const f of deviceState.folders) {
      out[f.id] = items.filter(
        (i) => f.chatIds.includes(i.chatId) && i.unreadCount > 0 && !isRequest(i),
      ).length;
    }
    return out;
  }, [deviceState.folders, items, isRequest]);

  const archivedCount = useMemo(
    () => items.filter((item) => !isRequest(item) && isEffectivelyArchived(item)).length,
    [items, isEffectivelyArchived, isRequest],
  );

  const filterCounts = useMemo(() => {
    let unread = 0;
    let favorites = 0;
    let groups = 0;
    for (const item of items) {
      if (isEffectivelyArchived(item) || isRequest(item)) continue;
      if (item.unreadCount > 0) unread += 1;
      if (isFavoriteChat(item.chatId)) favorites += 1;
      if (item.type === 'group') groups += 1;
    }
    return { unread, favorites, groups };
  }, [items, isFavoriteChat, isEffectivelyArchived, isRequest]);

  return (
    <section
      aria-label="Conversations"
      className="relative w-full h-full flex flex-col bg-[var(--bg-sidebar)] border-r border-[var(--border-hairline)]"
    >
      <SidebarHeader
        filter={filter}
        archivedCount={archivedCount}
        unreadCount={filterCounts.unread}
        onChangeFilter={onChangeFilter}
        onMarkAllRead={onMarkAllRead}
        onOpenNewChat={onOpenNewChat}
        onOpenNewGroup={onOpenNewGroup}
        onOpenStarred={onOpenStarred}
        onOpenAppearance={onOpenAppearance}
        onOpenProfile={onOpenProfile}
        onOpenCommandPalette={onOpenCommandPalette}
        onOpenAdmin={onOpenAdmin}
        onLockScreen={onLockScreen}
      />

      {/* Sticky Search & Filter Chips */}
      <div className="px-3.5 pb-3 space-y-2.5 border-b border-[var(--border-hairline)] shrink-0 bg-[var(--bg-sidebar)]">
        <SearchBar
          value={search}
          onChange={setSearch}
          onOpenAi={onOpenAi}
          hasMatches={filteredItems.length > 0}
        />
        <FilterPills
          filter={filter}
          onChangeFilter={onChangeFilter}
          counts={filterCounts}
          folders={deviceState.folders}
          folderUnread={folderUnread}
          onManageFolders={() => setShowFolders(true)}
        />
        {filter === 'requests' && (
          <div className="flex items-center justify-between gap-2 px-1">
            <p className="text-xs font-semibold text-[var(--text-primary)]">Message requests</p>
            <button
              type="button"
              onClick={() => onChangeFilter('all')}
              className="text-xs font-medium text-[var(--accent-text)] cursor-pointer"
            >
              Back to chats
            </button>
          </div>
        )}
      </div>

      {/* Live System Announcement Banner (opens full reader on tap) */}
      {activeAnnouncement && (
        <div
          className={`mx-3 mt-2.5 px-3 py-2.5 rounded-xl border flex items-start justify-between gap-2 shrink-0 ${
            activeAnnouncement.severity === 'critical'
              ? 'bg-red-500/12 border-red-500/30 text-red-700 dark:text-red-300'
              : activeAnnouncement.severity === 'warning'
                ? 'bg-amber-500/12 border-amber-500/30 text-amber-800 dark:text-amber-300'
                : 'bg-[var(--accent-soft)] border-[var(--accent)]/25 text-[var(--text-primary)]'
          }`}
        >
          <button
            type="button"
            onClick={() => onOpenAnnouncement?.(activeAnnouncement)}
            className="flex items-start gap-2 min-w-0 flex-1 text-left cursor-pointer group"
          >
            <Megaphone className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <p className="text-xs font-semibold truncate">{activeAnnouncement.title}</p>
              <p className="text-[11px] opacity-85 line-clamp-1">{activeAnnouncement.body}</p>
              <span className="inline-block text-[11px] font-semibold underline mt-0.5">
                Read full announcement
              </span>
            </div>
          </button>
          <button
            type="button"
            onClick={() => setDismissedAnnIds((prev) => [...prev, activeAnnouncement.id])}
            aria-label="Dismiss announcement"
            className="w-6 h-6 rounded-full flex items-center justify-center hover:bg-black/10 shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {pinNotice && (
        <div className="mx-3 mt-2.5 px-3 py-2 rounded-xl bg-amber-500/12 border border-amber-500/25 flex items-center justify-between gap-2 text-xs text-amber-800 dark:text-amber-300 shrink-0">
          <span>{pinNotice}</span>
          <button
            type="button"
            onClick={() => setPinNotice(null)}
            aria-label="Dismiss notice"
            className="w-5 h-5 rounded-full flex items-center justify-center hover:bg-black/10 cursor-pointer shrink-0"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Gentle phone link prompt if missing */}
      {profile && !phoneNumber && filter !== 'archived' && (
        <div className="mx-3 mt-2.5 px-3 py-2 rounded-xl bg-[var(--accent-soft)] border border-[var(--accent)]/15 flex items-center justify-between gap-2.5 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Phone className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
            <p className="text-xs text-[var(--text-primary)] truncate">
              Add your phone number so friends find you
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenProfile}
            className="px-2.5 py-1 rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer"
          >
            Add
          </button>
        </div>
      )}

      {/* Independently Scrollable Conversation List */}
      <div
        className="flex-1 overflow-y-auto chat-scroll py-1.5 pb-20 md:pb-3"
        onClick={() => setMenuOpenChatId(null)}
      >
        {filter === 'archived' && autoArchiveDays > 0 && (
          <p className="mx-3 mt-1 mb-1.5 px-3 py-2 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-muted)]">
            Chats inactive for {autoArchiveDays}+ days are auto-archived here.
          </p>
        )}

        {filter === 'requests' && (
          <p className="mx-3 mt-1 mb-1.5 px-3 py-2 rounded-xl bg-[var(--surface-subtle)] border border-[var(--border-hairline)] text-[11px] text-[var(--text-muted)] leading-relaxed">
            People not in your contacts land here. They can’t see that you read their messages,
            and their media stays hidden until you accept.
          </p>
        )}

        {filter === 'all' && !search.trim() && requestItems.length > 0 && (
          <div className="px-2 mb-0.5">
            <button
              type="button"
              onClick={() => onChangeFilter('requests')}
              className="w-full px-3 py-2.5 rounded-xl flex items-center justify-between gap-3 hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--text-secondary)]">
                  <ShieldQuestion className="w-4 h-4" />
                </span>
                <span className="text-sm font-medium text-[var(--text-primary)]">Message requests</span>
              </span>
              <span className="text-xs font-mono-tabular font-semibold text-[var(--accent-text)]">
                {requestItems.length}
              </span>
            </button>
          </div>
        )}

        {filter === 'all' && !search.trim() && archivedCount > 0 && (
          <div className="px-2 mb-0.5">
            <button
              type="button"
              onClick={() => onChangeFilter('archived')}
              className="w-full px-3 py-2.5 rounded-xl flex items-center justify-between gap-3 hover:bg-[var(--surface-subtle)] transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-3 min-w-0">
                <span className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--text-secondary)]">
                  <Archive className="w-4 h-4" />
                </span>
                <span className="text-sm font-medium text-[var(--text-primary)]">Archived</span>
              </span>
              <span className="text-xs font-mono-tabular font-semibold text-[var(--accent-text)]">
                {archivedCount}
              </span>
            </button>
          </div>
        )}

        {filter === 'all' && !search.trim() && (
          <div className="px-2 mb-1">
            <button
              type="button"
              onClick={() => onOpenAi()}
              className={`w-full px-3 py-2.5 rounded-xl flex items-center gap-3 text-left transition-colors cursor-pointer ${
                isAiActive ? 'bg-[var(--surface-selected)]' : 'hover:bg-[var(--surface-subtle)]'
              }`}
            >
              <FortTranLogo size={40} variant="ai" />
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2 mb-0.5">
                  <span className="text-[14.5px] font-semibold text-[var(--text-primary)] truncate">
                    FortTran AI Assistant
                  </span>
                  <span className="text-[11px] font-medium text-[var(--accent-text)] shrink-0">
                    AI
                  </span>
                </div>
                <p className="text-[13px] text-[var(--text-secondary)] truncate">
                  Ask anything, create images, or analyze voice &amp; photos
                </p>
              </div>
            </button>
          </div>
        )}

        {loading && items.length === 0 ? (
          <div className="px-2 space-y-0.5 py-1.5">
            {[1, 2, 3, 4, 5].map((n) => (
              <div
                key={n}
                className="min-h-[66px] px-3 py-2.5 rounded-xl flex items-center gap-3"
              >
                <div className="w-11 h-11 rounded-full skeleton-shimmer shrink-0" />
                <div className="flex-1 space-y-2">
                  <div className="h-3.5 w-32 rounded-md skeleton-shimmer" />
                  <div className="h-3 w-48 rounded-md skeleton-shimmer" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-semibold text-[var(--text-primary)] mb-1">
              {search
                ? 'No matching chats'
                : filter === 'unread'
                  ? 'All caught up'
                  : filter === 'favorites'
                    ? 'No favorite chats yet'
                    : filter === 'groups'
                      ? 'No groups yet'
                      : filter === 'archived'
                        ? 'No archived chats'
                        : filter === 'requests'
                          ? 'No message requests'
                          : activeFolder
                            ? `“${activeFolder.name}” is empty`
                            : 'Start a conversation'}
            </p>
            <p className="text-xs text-[var(--text-muted)] mb-5">
              {filter === 'favorites'
                ? 'Open any chat menu and tap Add to Favorites.'
                : activeFolder
                  ? 'Tap the folder icon next to the filters to add chats.'
                : 'Message anyone using their phone number, @handle, or invite link.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              {search.trim() && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenAi(search.trim());
                    setSearch('');
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--surface-subtle)] text-xs font-medium text-[var(--accent-text)] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Ask FortTran AI
                </button>
              )}
              <button
                type="button"
                onClick={onOpenNewChat}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
              >
                <MessageSquarePlus className="w-4 h-4" />
                New Chat
              </button>
            </div>
          </div>
        ) : (
          <>
            <ul className="px-2 space-y-0.5">
              {profile &&
                filteredItems.map((item) => (
                  <ChatListItem
                    key={item.chatId}
                    item={item}
                    currentUid={profile.uid}
                    isSelected={!isAiActive && item.chatId === activeChatId}
                    isFavorite={isFavoriteChat(item.chatId)}
                    menuOpen={menuOpenChatId === item.chatId}
                    canPinMore={canPinMore}
                    onPinLimitReached={() => {
                      setPinNotice(`Pin limit reached (max ${systemConfig.maxPinnedChats} pinned chats).`);
                      window.setTimeout(() => setPinNotice(null), 3500);
                    }}
                    onToggleMenu={() =>
                      setMenuOpenChatId((curr) => (curr === item.chatId ? null : item.chatId))
                    }
                    onCloseMenu={() => setMenuOpenChatId(null)}
                    onSelect={() => onSelectChat(item.chatId)}
                    onToggleFavorite={() => toggleFavoriteChat(item.chatId)}
                    onRequestDelete={onDeleteChat ? () => setConfirmDeleteItem(item) : undefined}
                  />
                ))}
            </ul>

            <p className="px-4 pt-5 pb-3 flex items-center justify-center gap-1.5 text-[11px] text-[var(--text-muted)] text-center">
              <Lock className="w-3 h-3 shrink-0" />
              <span>Real-time cloud sync enabled</span>
            </p>
          </>
        )}
      </div>

      {/* Primary Mobile New Chat FAB */}
      <button
        type="button"
        onClick={onOpenNewChat}
        aria-label="Start new chat"
        className="md:hidden absolute right-4 bottom-4 z-20 w-14 h-14 rounded-2xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white shadow-lg flex items-center justify-center cursor-pointer active:scale-95 transition-transform"
      >
        <MessageSquarePlus className="w-6 h-6" />
      </button>

      {showFolders && (
        <ChatFoldersModal
          folders={deviceState.folders}
          items={items}
          onClose={() => setShowFolders(false)}
          onOpenFolder={(id) => onChangeFilter(`folder:${id}`)}
        />
      )}

      {confirmDeleteItem && onDeleteChat && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-2xl p-5 space-y-4">
            <h3 className="font-display font-semibold text-base text-[var(--text-primary)]">
              {confirmDeleteItem.type === 'group' ? 'Leave & Delete Group Chat' : 'Delete Chat'}
            </h3>
            <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
              {confirmDeleteItem.type === 'group'
                ? `Leave "${confirmDeleteItem.title}" and remove it from your chat list?`
                : `Remove "${confirmDeleteItem.title}" from your chat list? You can always message them again later.`}
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteItem(null)}
                className="px-4 py-2 rounded-xl text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = confirmDeleteItem.chatId;
                  setConfirmDeleteItem(null);
                  onDeleteChat(id);
                }}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-semibold cursor-pointer"
              >
                {confirmDeleteItem.type === 'group' ? 'Leave & Delete' : 'Delete Chat'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
