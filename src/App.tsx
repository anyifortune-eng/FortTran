import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { LogOut, RefreshCw, ShieldBan, Wrench } from 'lucide-react';
import { ActiveChatPane } from './components/chat/ActiveChatPane';
import type { AiSeedPayload } from './components/chat/MessageBubble';
import { AppLockOverlay } from './components/common/AppLockOverlay';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppShell } from './components/layout/AppShell';
import type { WorkspaceSection } from './components/layout/NavigationRail';
import { Sidebar } from './components/sidebar/Sidebar';
import { SignInScreen } from './components/SignInScreen';
import { SplashScreen } from './components/SplashScreen';
import { WorkspaceSkeleton } from './components/loading/WorkspaceSkeleton';
import { FirstVisitAdModal } from './components/ads/FirstVisitAdModal';
import { AppearanceProvider } from './context/AppearanceContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { CallProvider } from './context/CallContext';
import { db } from './firebase';
import {
  clearCachedActiveChatId,
  loadCachedActiveChatId,
  loadCachedContacts,
  loadCachedInbox,
  saveCachedActiveChatId,
  saveCachedContacts,
  saveCachedInbox,
} from './lib/cache';
import { handleFirestoreError, OperationType } from './lib/firestoreError';
import { capturePendingInviteFromUrl, clearPendingInvite } from './lib/inviteUrl';
import { safeGetStorage, safeSetStorage } from './lib/safeStorage';
import { seedAcceptedPeers, setDeviceStoreUser } from './lib/deviceStore';
import { useBackgroundJobs } from './hooks/useBackgroundJobs';
import { subscribeActiveAnnouncements } from './services/adminAndReportService';
import {
  deleteChatFromInbox,
  lookupUserByHandleOrId,
  markAllChatsAsRead,
  openOrCreateDirectChat,
} from './services/chatService';
import type {
  ContactEntry,
  InboxFilter,
  InboxItem,
  PublicProfile,
  SystemAnnouncement,
} from './types/chat';

const CallOverlay = lazy(() =>
  import('./components/CallOverlay').then((m) => ({ default: m.CallOverlay })),
);
const CallsView = lazy(() =>
  import('./components/sidebar/CallsView').then((m) => ({ default: m.CallsView })),
);
const UpdatesView = lazy(() =>
  import('./components/sidebar/UpdatesView').then((m) => ({ default: m.UpdatesView })),
);
const ForTranAiPane = lazy(() =>
  import('./components/ForTranAiPane').then((m) => ({ default: m.ForTranAiPane })),
);
const CommandPaletteModal = lazy(() =>
  import('./components/modals/CommandPaletteModal').then((m) => ({
    default: m.CommandPaletteModal,
  })),
);
const StarredOverviewModal = lazy(() =>
  import('./components/modals/StarredOverviewModal').then((m) => ({
    default: m.StarredOverviewModal,
  })),
);
const NewChatDrawer = lazy(() =>
  import('./components/drawers/NewChatDrawer').then((m) => ({ default: m.NewChatDrawer })),
);
const SettingsDrawer = lazy(() =>
  import('./components/settings/SettingsDrawer').then((m) => ({ default: m.SettingsDrawer })),
);
const ProfileSetupModal = lazy(() =>
  import('./components/auth/ProfileSetupModal').then((m) => ({
    default: m.ProfileSetupModal,
  })),
);
const AdminDashboard = lazy(() =>
  import('./components/admin/AdminDashboard').then((m) => ({ default: m.AdminDashboard })),
);
const AuthActionScreen = lazy(() =>
  import('./components/auth/AuthActionScreen').then((m) => ({
    default: m.AuthActionScreen,
  })),
);
const ContactInfoDrawer = lazy(() =>
  import('./components/drawers/ContactInfoDrawer').then((m) => ({
    default: m.ContactInfoDrawer,
  })),
);
const ThemeWallpaperDrawer = lazy(() =>
  import('./components/drawers/ThemeWallpaperDrawer').then((m) => ({
    default: m.ThemeWallpaperDrawer,
  })),
);
const AnnouncementModal = lazy(() =>
  import('./components/modals/AnnouncementModal').then((m) => ({
    default: m.AnnouncementModal,
  })),
);

function announcementReadToken(ann: SystemAnnouncement): string {
  const ts = ann.updatedAt?.toMillis() ?? ann.createdAt?.toMillis() ?? 1;
  return `${ann.id}:${ts}`;
}

function loadReadAnnouncementTokens(uid: string | null): string[] {
  if (!uid) return [];
  const raw = safeGetStorage(`fortran_read_announcements_${uid}`);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function ChatWorkspace() {
  const {
    authReady,
    user,
    profile,
    phoneNumber,
    settings,
    accountStatus,
    isAdmin,
    systemConfig,
    signOutUser,
    authError,
    isOnline,
    isReconnecting,
    retrySync,
  } = useAuth();
  const uid = profile?.uid ?? null;

  useLayoutEffect(() => {
    setDeviceStoreUser(uid);
  }, [uid]);

  const { dueReminders, dismissReminder } = useBackgroundJobs(profile);

  const [inbox, setInbox] = useState<InboxItem[]>(() => (uid ? (loadCachedInbox(uid) ?? []) : []));
  const [inboxLoading, setInboxLoading] = useState(false);
  const [contacts, setContacts] = useState<ContactEntry[]>(() =>
    uid ? loadCachedContacts(uid) : [],
  );
  const [activeChatId, setActiveChatId] = useState<string | null>(() =>
    uid && typeof window !== 'undefined' && window.innerWidth >= 768
      ? loadCachedActiveChatId(uid)
      : null,
  );
  const [activeSection, setActiveSection] = useState<WorkspaceSection>('chats');
  const [isAiActive, setIsAiActive] = useState(false);
  const [aiSeedInput, setAiSeedInput] = useState<string | AiSeedPayload | null>(null);
  const [mobileShowChat, setMobileShowChat] = useState(false);
  const [focusMode, setFocusMode] = useState(false);
  const [filter, setFilter] = useState<InboxFilter>('all');

  const [newChatMode, setNewChatMode] = useState<'direct' | 'group' | null>(null);
  const [showProfile, setShowProfile] = useState(false);
  const [isAppLocked, setIsAppLocked] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [showStarred, setShowStarred] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [showProfileSetup, setShowProfileSetup] = useState(false);
  const [showAdminRoute, setShowAdminRoute] = useState(
    () => typeof window !== 'undefined' && window.location.pathname === '/admin',
  );
  const [showAuthAction, setShowAuthAction] = useState(() => {
    if (typeof window === 'undefined') return false;
    if (window.location.pathname === '/auth/action') return true;
    const params = new URLSearchParams(window.location.search);
    const mode = params.get('mode');
    const oobCode = params.get('oobCode');
    return Boolean(
      oobCode &&
        (mode === 'resetPassword' || mode === 'verifyEmail' || mode === 'recoverEmail'),
    );
  });
  const [appearanceDrawerState, setAppearanceDrawerState] = useState<{
    open: boolean;
    chatId: string | null;
  }>({ open: false, chatId: null });

  const [announcements, setAnnouncements] = useState<SystemAnnouncement[]>([]);
  const [readAnnouncementTokens, setReadAnnouncementTokens] = useState<string[]>(() =>
    loadReadAnnouncementTokens(uid),
  );
  const [manualAnnouncement, setManualAnnouncement] = useState<SystemAnnouncement | null>(null);

  const [initialInboxSynced, setInitialInboxSynced] = useState(() =>
    Boolean(uid && loadCachedInbox(uid)),
  );
  const [splashBeatDone, setSplashBeatDone] = useState(false);
  const inviteHandledRef = useRef(false);
  const defaultFilterAppliedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!uid) {
      defaultFilterAppliedRef.current = null;
      return;
    }
    if (defaultFilterAppliedRef.current === uid) return;
    defaultFilterAppliedRef.current = uid;
    if (settings.defaultChatFilter && settings.defaultChatFilter !== 'all') {
      setFilter(settings.defaultChatFilter);
    }
  }, [uid, settings.defaultChatFilter]);

  useEffect(() => {
    const timer = window.setTimeout(() => setSplashBeatDone(true), 420);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    setReadAnnouncementTokens(loadReadAnnouncementTokens(uid));
  }, [uid]);

  useEffect(() => {
    if (!authReady || !uid) {
      setAnnouncements([]);
      return;
    }
    return subscribeActiveAnnouncements(setAnnouncements);
  }, [authReady, uid]);

  const markAnnouncementRead = useCallback(
    (ann: SystemAnnouncement) => {
      if (!uid) return;
      const token = announcementReadToken(ann);
      setReadAnnouncementTokens((prev) => {
        if (prev.includes(token)) return prev;
        const next = [...prev.slice(-40), token];
        safeSetStorage(`fortran_read_announcements_${uid}`, JSON.stringify(next));
        return next;
      });
    },
    [uid],
  );

  const unreadAnnouncements = useMemo(
    () =>
      announcements.filter(
        (a) => a.active && !readAnnouncementTokens.includes(announcementReadToken(a)),
      ),
    [announcements, readAnnouncementTokens],
  );

  useEffect(() => {
    const onPopState = () => {
      setShowAdminRoute(window.location.pathname === '/admin');
      setShowAuthAction(window.location.pathname === '/auth/action');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (!authReady || !uid || phoneNumber) {
      setShowProfileSetup(false);
      return;
    }
    const dismissed = safeGetStorage(`fortran_phone_setup_dismissed_${uid}`);
    if (!dismissed) {
      setShowProfileSetup(true);
    }
  }, [authReady, uid, phoneNumber]);

  const navigateToAdmin = useCallback(() => {
    setShowAdminRoute(true);
    if (window.location.pathname !== '/admin') {
      window.history.pushState({}, '', '/admin');
    }
  }, []);

  const navigateToChats = useCallback(() => {
    setShowAdminRoute(false);
    if (window.location.pathname === '/admin') {
      window.history.pushState({}, '', '/');
    }
  }, []);

  // Instant SWR hydration when UID becomes available
  useEffect(() => {
    if (!uid) return;
    const cachedInbox = loadCachedInbox(uid);
    if (cachedInbox) {
      setInbox(cachedInbox);
      setInitialInboxSynced(true);
    }
    const cachedContacts = loadCachedContacts(uid);
    if (cachedContacts.length > 0) {
      setContacts(cachedContacts);
    }
    if (!activeChatId && window.innerWidth >= 768) {
      const savedChat = loadCachedActiveChatId(uid);
      if (savedChat) setActiveChatId(savedChat);
    }
  }, [uid, activeChatId]);

  useEffect(() => {
    if (uid && activeChatId) {
      saveCachedActiveChatId(uid, activeChatId);
    }
  }, [uid, activeChatId]);

  useEffect(() => {
    const handleGlobalKeys = (e: globalThis.KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowCommandPalette((v) => !v);
      } else if (e.altKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        setIsAppLocked(true);
      }
    };
    window.addEventListener('keydown', handleGlobalKeys);
    return () => window.removeEventListener('keydown', handleGlobalKeys);
  }, []);

  useEffect(() => {
    if (!authReady || !uid) {
      setInbox([]);
      setInboxLoading(false);
      setInitialInboxSynced(false);
      return;
    }

    const cached = loadCachedInbox(uid);
    if (cached) {
      setInbox(cached);
      setInboxLoading(false);
      setInitialInboxSynced(true);
    } else {
      setInboxLoading(true);
    }

    const safetyTimer = window.setTimeout(() => setInitialInboxSynced(true), 650);
    const path = `userChats/${uid}/inbox`;
    const q = query(
      collection(db, 'userChats', uid, 'inbox'),
      orderBy('lastMessageAt', 'desc'),
      limit(60),
    );
    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const items = snap.docs.map((d) => d.data() as InboxItem);
        if (!snap.metadata.fromCache) {
          // First real sync on this device: existing chats are not "requests".
          seedAcceptedPeers(items.filter((i) => i.type === 'direct').map((i) => i.peerUid));
        }
        setInbox(items);
        saveCachedInbox(uid, items);
        setInboxLoading(false);
        setInitialInboxSynced(true);
      },
      (error) => {
        setInboxLoading(false);
        setInitialInboxSynced(true);
        const code = (error as { code?: string })?.code;
        if (code === 'permission-denied') {
          handleFirestoreError(error, OperationType.LIST, path);
        } else {
          console.warn('Transient inbox sync error:', error);
        }
      },
    );
    return () => {
      window.clearTimeout(safetyTimer);
      unsubscribe();
    };
  }, [authReady, uid]);

  useEffect(() => {
    if (!authReady || !uid) {
      setContacts([]);
      return;
    }
    const path = `contacts/${uid}/entries`;
    const q = query(collection(db, 'contacts', uid, 'entries'), limit(50));
    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as ContactEntry);
        setContacts(list);
        saveCachedContacts(uid, list);
      },
      (error) => {
        const code = (error as { code?: string })?.code;
        if (code === 'permission-denied') {
          handleFirestoreError(error, OperationType.LIST, path);
        } else {
          console.warn('Transient contacts sync error:', error);
        }
      },
    );
    return unsubscribe;
  }, [authReady, uid]);

  useEffect(() => {
    if (!authReady || !profile || inviteHandledRef.current) return;
    const chatTarget = capturePendingInviteFromUrl();
    if (!chatTarget) return;

    inviteHandledRef.current = true;
    void (async () => {
      const peer = await lookupUserByHandleOrId(chatTarget);
      if (peer) {
        const chatId = await openOrCreateDirectChat(profile, peer);
        setIsAiActive(false);
        setActiveSection('chats');
        setActiveChatId(chatId);
        setMobileShowChat(true);
      }
      clearPendingInvite();
      if (window.location.search.includes('chat=')) {
        window.history.replaceState({}, '', window.location.pathname);
      }
    })();
  }, [authReady, profile]);

  useEffect(() => {
    if (!isAiActive && !activeChatId && inbox.length > 0 && window.innerWidth >= 768) {
      setActiveChatId(inbox[0].chatId);
    }
  }, [isAiActive, activeChatId, inbox]);

  const activeInboxItem = useMemo(
    () => inbox.find((item) => item.chatId === activeChatId) ?? null,
    [inbox, activeChatId],
  );

  const unreadTotal = useMemo(
    () =>
      inbox.reduce((sum, item) => (item.isArchived ? sum : sum + (item.unreadCount || 0)), 0),
    [inbox],
  );

  const handleOpenAi = useCallback((seed?: string | AiSeedPayload) => {
    if (seed) setAiSeedInput(seed);
    setIsAiActive(true);
    setShowInfo(false);
    setMobileShowChat(true);
  }, []);

  const clearSeed = useCallback(() => setAiSeedInput(null), []);

  const handleSelectChat = useCallback((chatId: string) => {
    setIsAiActive(false);
    setActiveSection('chats');
    setActiveChatId(chatId);
    setMobileShowChat(true);
    setShowInfo(false);
  }, []);

  const handleDeleteChat = useCallback(
    async (chatId: string) => {
      if (!uid) return;
      const target = inbox.find((i) => i.chatId === chatId);
      setInbox((prev) => {
        const next = prev.filter((i) => i.chatId !== chatId);
        saveCachedInbox(uid, next);
        return next;
      });
      if (activeChatId === chatId) {
        setActiveChatId(null);
        clearCachedActiveChatId(uid);
        setShowInfo(false);
        setMobileShowChat(false);
      }
      await deleteChatFromInbox(uid, chatId, { leaveGroup: target?.type === 'group' });
    },
    [uid, inbox, activeChatId],
  );

  const handleMarkAllRead = useCallback(async () => {
    if (!uid) return;
    const unreadIds = inbox.filter((i) => i.unreadCount > 0).map((i) => i.chatId);
    if (unreadIds.length === 0) return;
    setInbox((prev) => {
      const next = prev.map((i) => (i.unreadCount > 0 ? { ...i, unreadCount: 0 } : i));
      saveCachedInbox(uid, next);
      return next;
    });
    await markAllChatsAsRead(uid, unreadIds);
  }, [uid, inbox]);

  const handleStartChatWithContact = useCallback(
    async (contact: ContactEntry) => {
      if (!profile) return;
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
      const chatId = await openOrCreateDirectChat(profile, peer);
      handleSelectChat(chatId);
    },
    [profile, handleSelectChat],
  );

  const handleMessageStatusAuthor = useCallback(
    async (author: { uid: string; displayName: string; photoURL: string }) => {
      if (!profile) return;
      const peer: PublicProfile = {
        uid: author.uid,
        displayName: author.displayName,
        handle: author.displayName.toLowerCase().replace(/\s+/g, '_'),
        photoURL: author.photoURL,
        about: '',
        isOnline: false,
        lastSeen: null,
        createdAt: null,
        updatedAt: null,
      };
      const chatId = await openOrCreateDirectChat(profile, peer);
      handleSelectChat(chatId);
    },
    [profile, handleSelectChat],
  );

  const waitingForInitialSync = Boolean(
    authReady && user && (!authError || profile) && (!profile || !initialInboxSynced),
  );

  if (showAuthAction) {
    return (
      <Suspense
        fallback={
          <div className="h-dvh w-screen bg-[var(--bg-primary)] flex items-center justify-center">
            <div className="w-7 h-7 rounded-full border-2 border-[var(--accent)]/25 border-t-[var(--accent)] animate-spin" />
          </div>
        }
      >
        <AuthActionScreen
          onDone={() => {
            setShowAuthAction(false);
            window.history.replaceState({}, '', '/');
          }}
        />
      </Suspense>
    );
  }

  // Stage 1: Minimal Chat/Social-style brand launch screen with exact FortTran logo
  if (!authReady || !splashBeatDone) {
    return (
      <SplashScreen
        brandName={systemConfig.platformName}
        tagline={systemConfig.companyTagline}
        enableSound={systemConfig.playStartupSound}
      />
    );
  }

  // Stage 2: Structural Workspace Skeleton + subtle sync strip while initial inbox hydrates
  if (waitingForInitialSync) {
    return <WorkspaceSkeleton brandName={systemConfig.platformName} />;
  }

  if (!user || !profile) {
    return <SignInScreen />;
  }

  if (accountStatus === 'suspended' && !isAdmin) {
    return (
      <div className="h-dvh w-screen bg-[var(--bg-primary)] flex items-center justify-center p-6">
        <div className="max-w-md w-full p-8 rounded-3xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-xl text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-red-500/15 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto">
            <ShieldBan className="w-6 h-6" />
          </div>
          <h1 className="font-display font-bold text-xl text-[var(--text-primary)]">
            Account Suspended
          </h1>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
            Your FortTran account has been suspended by a moderator for violating platform safety guidelines.
          </p>
          <button
            type="button"
            onClick={() => void signOutUser()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white text-sm font-semibold cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Sign out
          </button>
        </div>
      </div>
    );
  }

  if (showAdminRoute) {
    return (
      <Suspense
        fallback={
          <div className="h-dvh w-screen bg-[var(--bg-primary)] flex items-center justify-center">
            <div className="w-7 h-7 rounded-full border-2 border-[var(--accent)]/25 border-t-[var(--accent)] animate-spin" />
          </div>
        }
      >
        <AdminDashboard onBackToChats={navigateToChats} />
      </Suspense>
    );
  }

  if (systemConfig.maintenanceMode && !isAdmin) {
    return (
      <div className="h-dvh w-screen bg-[var(--bg-primary)] flex items-center justify-center p-6">
        <div className="max-w-md w-full p-8 rounded-3xl bg-[var(--surface-elevated)] border border-[var(--border-hairline)] shadow-xl text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400 flex items-center justify-center mx-auto">
            <Wrench className="w-6 h-6" />
          </div>
          <h1 className="font-display font-bold text-xl text-[var(--text-primary)]">
            Scheduled Maintenance
          </h1>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
            {systemConfig.maintenanceMessage}
          </p>
          {systemConfig.supportEmail && (
            <p className="text-xs text-[var(--text-muted)]">
              Support: <span className="font-medium text-[var(--text-primary)]">{systemConfig.supportEmail}</span>
            </p>
          )}
          <button
            type="button"
            onClick={() => void signOutUser()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--surface-subtle)] hover:bg-[var(--surface-selected)] text-[var(--text-primary)] text-sm font-semibold cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Sign out
          </button>
        </div>
      </div>
    );
  }

  const sidebarContent =
    activeSection === 'calls' ? (
      <Suspense
        fallback={
          <div className="w-full h-full bg-[var(--bg-sidebar)] border-r border-[var(--border-hairline)]" />
        }
      >
        <CallsView contacts={contacts} onOpenNewChat={() => setNewChatMode('direct')} />
      </Suspense>
    ) : activeSection === 'updates' ? (
      <Suspense
        fallback={
          <div className="w-full h-full bg-[var(--bg-sidebar)] border-r border-[var(--border-hairline)]" />
        }
      >
        <UpdatesView
          contacts={contacts}
          inboxItems={inbox}
          onStartChatWithContact={(contact) => void handleStartChatWithContact(contact)}
          onMessageStatusAuthor={(author) => void handleMessageStatusAuthor(author)}
        />
      </Suspense>
    ) : (
      <Sidebar
        items={inbox}
        contacts={contacts}
        loading={inboxLoading}
        activeChatId={activeChatId}
        isAiActive={isAiActive}
        filter={filter}
        announcements={announcements}
        onChangeFilter={setFilter}
        onSelectChat={handleSelectChat}
        onOpenAi={(seed) => handleOpenAi(seed)}
        onOpenNewChat={() => setNewChatMode('direct')}
        onOpenNewGroup={() => setNewChatMode('group')}
        onOpenAppearance={() =>
          setAppearanceDrawerState({ open: true, chatId: activeChatId })
        }
        onOpenProfile={() => setShowProfile(true)}
        onOpenStarred={() => setShowStarred(true)}
        onOpenCommandPalette={() => setShowCommandPalette(true)}
        onOpenAnnouncement={(ann) => setManualAnnouncement(ann)}
        onDeleteChat={(chatId) => void handleDeleteChat(chatId)}
        onMarkAllRead={() => void handleMarkAllRead()}
        onOpenAdmin={isAdmin ? navigateToAdmin : undefined}
        onLockScreen={() => setIsAppLocked(true)}
      />
    );

  const mainContent = isAiActive ? (
    <Suspense
      fallback={
        <div className="flex-1 h-full chat-canvas-grid flex items-center justify-center">
          <div className="w-6 h-6 rounded-full border-2 border-[var(--accent)]/25 border-t-[var(--accent)] animate-spin" />
        </div>
      }
    >
      <ForTranAiPane
        onBackMobile={() => setMobileShowChat(false)}
        seedInput={aiSeedInput}
        onClearSeed={clearSeed}
        inboxItems={inbox}
        onSentImageToChat={(chatId) => handleSelectChat(chatId)}
      />
    </Suspense>
  ) : (
    <ActiveChatPane
      inboxItem={activeInboxItem}
      inboxItems={inbox}
      contacts={contacts}
      focusMode={focusMode}
      onToggleFocusMode={() => setFocusMode((v) => !v)}
      onBackMobile={() => setMobileShowChat(false)}
      onOpenInfo={() => setShowInfo(true)}
      onOpenNewChat={() => setNewChatMode('direct')}
      onOpenWallpaper={(chatId) => setAppearanceDrawerState({ open: true, chatId })}
      onOpenAi={handleOpenAi}
      onSelectChat={handleSelectChat}
      onDeleteChat={(chatId) => void handleDeleteChat(chatId)}
    />
  );

  const appearanceTargetTitle = appearanceDrawerState.chatId
    ? inbox.find((i) => i.chatId === appearanceDrawerState.chatId)?.title ?? null
    : null;

  const overlays = (
    <>
      <Suspense fallback={null}>
        <CallOverlay />
      </Suspense>

      {dueReminders.length > 0 && (
        <div className="fixed top-3 left-1/2 -translate-x-1/2 z-[60] w-[min(92vw,380px)] space-y-2">
          {dueReminders.map((r) => (
            <div
              key={r.id}
              role="alert"
              className="p-3 rounded-2xl bg-[var(--surface-elevated)] border border-[var(--accent)]/30 shadow-xl"
            >
              <p className="text-[11px] font-semibold text-[var(--accent-text)]">
                Reminder · {r.chatTitle}
              </p>
              <p className="text-sm text-[var(--text-primary)] line-clamp-2 mt-0.5">{r.preview}</p>
              <div className="flex justify-end gap-2 mt-2">
                <button
                  type="button"
                  onClick={() => dismissReminder(r.id)}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-subtle)] cursor-pointer"
                >
                  Dismiss
                </button>
                <button
                  type="button"
                  onClick={() => {
                    dismissReminder(r.id);
                    handleSelectChat(r.chatId);
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-[var(--accent)] hover:bg-[var(--accent-hover)] cursor-pointer"
                >
                  Open chat
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showCommandPalette && (
        <Suspense fallback={null}>
          <CommandPaletteModal
            items={inbox}
            focusMode={focusMode}
            onClose={() => setShowCommandPalette(false)}
            onSelectChat={handleSelectChat}
            onOpenAi={() => handleOpenAi()}
            onOpenNewChat={() => setNewChatMode('direct')}
            onOpenNewGroup={() => setNewChatMode('group')}
            onOpenStarred={() => setShowStarred(true)}
            onOpenAppearance={() =>
              setAppearanceDrawerState({ open: true, chatId: activeChatId })
            }
            onToggleFocusMode={() => setFocusMode((v) => !v)}
          />
        </Suspense>
      )}

      {newChatMode && (
        <Suspense fallback={null}>
          <NewChatDrawer
            initialMode={newChatMode}
            contacts={contacts}
            onClose={() => setNewChatMode(null)}
            onChatOpened={handleSelectChat}
          />
        </Suspense>
      )}

      {showProfile && (
        <Suspense fallback={null}>
          <SettingsDrawer
            onClose={() => setShowProfile(false)}
            onOpenAppearance={() =>
              setAppearanceDrawerState({ open: true, chatId: activeChatId })
            }
            onOpenAdmin={isAdmin ? navigateToAdmin : undefined}
            onLockScreen={() => setIsAppLocked(true)}
          />
        </Suspense>
      )}

      {showProfileSetup && (
        <Suspense fallback={null}>
          <ProfileSetupModal
            onDismiss={() => {
              if (uid) {
                safeSetStorage(`fortran_phone_setup_dismissed_${uid}`, '1');
              }
              setShowProfileSetup(false);
            }}
          />
        </Suspense>
      )}

      {showInfo && activeInboxItem && !isAiActive && (
        <Suspense fallback={null}>
          <ContactInfoDrawer
            inboxItem={activeInboxItem}
            contacts={contacts}
            onClose={() => setShowInfo(false)}
            onOpenWallpaper={() => {
              setShowInfo(false);
              setAppearanceDrawerState({ open: true, chatId: activeInboxItem.chatId });
            }}
            onDeleteChat={() => void handleDeleteChat(activeInboxItem.chatId)}
          />
        </Suspense>
      )}

      {appearanceDrawerState.open && (
        <Suspense fallback={null}>
          <ThemeWallpaperDrawer
            targetChatId={appearanceDrawerState.chatId}
            targetChatTitle={appearanceTargetTitle}
            onClose={() => setAppearanceDrawerState({ open: false, chatId: null })}
          />
        </Suspense>
      )}

      {showStarred && (
        <Suspense fallback={null}>
          <StarredOverviewModal
            activeChat={activeInboxItem}
            onClose={() => setShowStarred(false)}
            onOpenNewChat={() => setNewChatMode('direct')}
          />
        </Suspense>
      )}

      {unreadAnnouncements.length > 0 ? (
        <Suspense fallback={null}>
          <AnnouncementModal
            announcements={unreadAnnouncements}
            requireConfirm={systemConfig.enforceAnnouncementConfirm}
            onMarkRead={markAnnouncementRead}
            onClose={() => {
              if (!systemConfig.enforceAnnouncementConfirm && unreadAnnouncements[0]) {
                markAnnouncementRead(unreadAnnouncements[0]);
              }
            }}
          />
        </Suspense>
      ) : manualAnnouncement ? (
        <Suspense fallback={null}>
          <AnnouncementModal
            announcements={[manualAnnouncement]}
            onMarkRead={markAnnouncementRead}
            onClose={() => setManualAnnouncement(null)}
          />
        </Suspense>
      ) : null}

      <Suspense fallback={null}>
        <FirstVisitAdModal
          suppress={unreadAnnouncements.length > 0 || Boolean(manualAnnouncement)}
        />
      </Suspense>

      {isOnline && isReconnecting && (
        <div
          role="status"
          className="fixed top-3 left-1/2 -translate-x-1/2 z-[90] flex items-center gap-2.5 rounded-full bg-[var(--surface-elevated)] border border-[var(--border-hairline)] text-[var(--text-primary)] px-3.5 py-1.5 text-xs font-medium shadow-lg"
        >
          <span>Sync interrupted</span>
          <button
            type="button"
            onClick={retrySync}
            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-[11px] font-semibold cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            Retry sync
          </button>
        </div>
      )}
      {isAppLocked && (
        <AppLockOverlay
          displayName={profile.displayName}
          handle={profile.handle}
          photoURL={profile.photoURL}
          hasPin={Boolean(safeGetStorage(`fortran_app_lock_pin_${profile.uid}`))}
          onVerifyPin={(candidate) =>
            candidate === (safeGetStorage(`fortran_app_lock_pin_${profile.uid}`) ?? '')
          }
          onUnlock={() => setIsAppLocked(false)}
          onSignOut={() => {
            setIsAppLocked(false);
            void signOutUser();
          }}
        />
      )}
    </>
  );

  return (
    <AppShell
      focusMode={focusMode}
      mobileShowChat={mobileShowChat}
      activeSection={activeSection}
      activeFilter={filter}
      isAiActive={isAiActive}
      unreadTotal={unreadTotal}
      onSelectChats={(nextFilter) => {
        setIsAiActive(false);
        setActiveSection('chats');
        setFilter(nextFilter);
      }}
      onSelectUpdates={() => {
        setIsAiActive(false);
        setActiveSection('updates');
      }}
      onSelectCalls={() => {
        setIsAiActive(false);
        setActiveSection('calls');
      }}
      onOpenAi={() => handleOpenAi()}
      onOpenAppearance={() =>
        setAppearanceDrawerState({ open: true, chatId: activeChatId })
      }
      onOpenProfile={() => setShowProfile(true)}
      onOpenStarred={() => setShowStarred(true)}
      onOpenAdmin={isAdmin ? navigateToAdmin : undefined}
      onLockScreen={() => setIsAppLocked(true)}
      sidebarContent={sidebarContent}
      mainContent={mainContent}
      overlays={overlays}
    />
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <AppearanceProvider>
          <CallProvider>
            <ChatWorkspace />
          </CallProvider>
        </AppearanceProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
