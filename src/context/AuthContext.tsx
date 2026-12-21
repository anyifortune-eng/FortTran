import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  RecaptchaVerifier,
  browserPopupRedirectResolver,
  createUserWithEmailAndPassword,
  getRedirectResult,
  isSignInWithEmailLink,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  sendSignInLinkToEmail,
  signInAnonymously,
  signInWithEmailAndPassword,
  signInWithEmailLink,
  signInWithPhoneNumber,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
  type ConfirmationResult,
  type User,
} from 'firebase/auth';
import { auth, googleProvider } from '../firebase';
import { loadCachedUserSession, saveCachedUserSession } from '../lib/cache';
import { safeGetStorage, safeSetStorage } from '../lib/safeStorage';
import { setSoundEnabled } from '../lib/sound';
import { isPrimaryAdmin as checkIsPrimaryAdmin } from '../config/adminWhitelist';
import {
  DEFAULT_AI_KNOWLEDGE,
  DEFAULT_SYSTEM_CONFIG,
  subscribeAiKnowledge,
  fetchSystemConfigOnce,
  subscribeSystemConfig,
  verifyAdminAccess,
} from '../services/adminAndReportService';
import { aiRouterService } from '../services/aiRouterService';
import {
  provisionUserAndSelfChat,
  setPresence,
  updateThemePreference,
} from '../services/chatService';
import { ensureIdentityKeyPair } from '../services/cryptoService';
import {
  DEFAULT_USER_SETTINGS,
  publishPublicKey,
  updateUserSettings as persistUserSettings,
} from '../services/userService';
import type {
  AiKnowledgeConfig,
  PublicProfile,
  SystemConfig,
  ThemeMode,
  UserSettings,
} from '../types/chat';

export type GlassPreset = 'cobalt' | 'aurora' | 'graphite';
const MAGIC_LINK_EMAIL_KEY = 'fortran_magic_link_email';

interface AuthContextValue {
  authReady: boolean;
  user: User | null;
  profile: PublicProfile | null;
  setProfile: (profile: PublicProfile) => void;
  phoneNumber: string;
  setPhoneNumber: (phone: string) => void;
  settings: UserSettings;
  updateSettings: (partial: Partial<UserSettings>) => Promise<void>;
  accountStatus: 'active' | 'suspended';
  isAdmin: boolean;
  isPrimaryAdmin: boolean;
  systemConfig: SystemConfig;
  aiKnowledge: AiKnowledgeConfig;
  theme: ThemeMode;
  toggleTheme: () => void;
  glassPreset: GlassPreset;
  setGlassPreset: (preset: GlassPreset) => void;
  signInWithGoogle: () => Promise<void>;
  signInWithGoogleRedirect: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (email: string, password: string, displayName: string) => Promise<void>;
  sendEmailMagicLink: (email: string) => Promise<void>;
  completeEmailMagicLink: (email: string) => Promise<void>;
  needsMagicLinkEmailConfirm: boolean;
  resetEmailPassword: (email: string) => Promise<void>;
  sendPhoneOtp: (e164Phone: string, recaptchaContainerId: string) => Promise<void>;
  confirmPhoneOtp: (code: string, displayName?: string) => Promise<void>;
  resetPhoneOtp: () => void;
  signInAsGuest: () => Promise<void>;
  signOutUser: () => Promise<void>;
  authError: string | null;
  authSuggestedFallback: 'google' | null;
  clearAuthError: () => void;
  popupBlocked: boolean;
  isSigningIn: boolean;
  isOnline: boolean;
  isReconnecting: boolean;
  retrySync: () => void;
  identityKeyStatus: 'initializing' | 'synced' | 'mismatch';
  keySyncNonce: number;
  syncThisDeviceKey: (overridePublicKey?: string) => Promise<boolean>;
  refreshIdentityKeyStatus: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function applyThemeToDom(theme: ThemeMode) {
  const root = document.documentElement;
  if (theme === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
  safeSetStorage('fortran_theme', theme);
}

function applyPresetToDom(preset: GlassPreset) {
  const root = document.documentElement;
  root.classList.remove('ambient-aurora', 'ambient-graphite');
  if (preset === 'aurora') root.classList.add('ambient-aurora');
  if (preset === 'graphite') root.classList.add('ambient-graphite');
  safeSetStorage('fortran_glass_preset', preset);
}

function applyChatFontSize(fontSize: UserSettings['fontSize']) {
  const px = fontSize === 'small' ? '13.5px' : fontSize === 'large' ? '16px' : '14.5px';
  document.documentElement.style.setProperty('--chat-font-size', px);
}

function mapFriendlyAuthError(err: unknown, fallback: string): string {
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code?: unknown }).code)
      : '';
  switch (code) {
    case 'auth/operation-not-allowed':
      return 'That sign-in option is not active for this project yet. You can continue instantly with Google below.';
    case 'auth/unauthorized-domain':
      return 'This preview domain is not authorized for that sign-in popup yet. Try Google Redirect or open in a new tab.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try signing in instead.';
    case 'auth/weak-password':
      return 'Password should be at least 6 characters long.';
    case 'auth/invalid-phone-number':
      return 'Enter a valid mobile number with your country code (for example +2348012345678).';
    case 'auth/missing-phone-number':
      return 'Enter your mobile number first.';
    case 'auth/invalid-verification-code':
      return 'That 6-digit verification code is incorrect. Please check and try again.';
    case 'auth/code-expired':
      return 'Your SMS verification code expired. Request a new code.';
    case 'auth/captcha-check-failed':
      return 'Security verification failed. Please retry sending the SMS code.';
    case 'auth/quota-exceeded':
      return 'SMS verification quota reached briefly. Try Google or Email sign-in below.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a minute before trying again.';
    default:
      return err instanceof Error ? err.message : fallback;
  }
}

function getAuthErrorCode(err: unknown): string {
  return err && typeof err === 'object' && 'code' in err
    ? String((err as { code?: unknown }).code)
    : '';
}

function isRunningInIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfileState] = useState<PublicProfile | null>(null);
  const [phoneNumber, setPhoneNumberState] = useState('');
  const [settings, setSettingsState] = useState<UserSettings>({ ...DEFAULT_USER_SETTINGS });
  const [accountStatus, setAccountStatus] = useState<'active' | 'suspended'>('active');
  const [isAdmin, setIsAdmin] = useState(false);
  const [isPrimaryAdmin, setIsPrimaryAdmin] = useState(false);
  const [systemConfig, setSystemConfig] = useState<SystemConfig>({ ...DEFAULT_SYSTEM_CONFIG });
  const [aiKnowledge, setAiKnowledge] = useState<AiKnowledgeConfig>({ ...DEFAULT_AI_KNOWLEDGE });
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = safeGetStorage('fortran_theme');
    return saved === 'dark' ? 'dark' : 'light';
  });
  const [glassPreset, setGlassPresetState] = useState<GlassPreset>(() => {
    const saved = safeGetStorage('fortran_glass_preset');
    return saved === 'aurora' || saved === 'graphite' ? saved : 'cobalt';
  });
  const [authError, setAuthError] = useState<string | null>(null);
  const [authSuggestedFallback, setAuthSuggestedFallback] = useState<'google' | null>(null);
  const [popupBlocked, setPopupBlocked] = useState(false);
  const [isSigningIn, setIsSigningIn] = useState(false);
  const [needsMagicLinkEmailConfirm, setNeedsMagicLinkEmailConfirm] = useState(false);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  );
  const [isReconnecting, setIsReconnecting] = useState(false);
  const syncFailuresRef = useRef(0);
  const [syncNonce, setSyncNonce] = useState(0);
  const [identityKeyStatus, setIdentityKeyStatus] = useState<
    'initializing' | 'synced' | 'mismatch'
  >('initializing');
  const [keySyncNonce, setKeySyncNonce] = useState(0);
  const phoneConfirmRef = useRef<ConfirmationResult | null>(null);
  const recaptchaVerifierRef = useRef<RecaptchaVerifier | null>(null);

  const refreshIdentityKeyStatus = useCallback(() => {
    setKeySyncNonce((n) => n + 1);
  }, []);

  const syncThisDeviceKey = useCallback(
    async (overridePublicKey?: string): Promise<boolean> => {
      if (!user) return false;
      const targetPub =
        overridePublicKey || (await ensureIdentityKeyPair(user.uid))?.publicKeyJwkString || '';
      if (!targetPub) return false;
      await publishPublicKey(user.uid, targetPub);
      setProfileState((prev) => (prev ? { ...prev, publicKey: targetPub } : prev));
      setIdentityKeyStatus('synced');
      setKeySyncNonce((n) => n + 1);
      return true;
    },
    [user],
  );

  const retrySync = useCallback(() => {
    setSyncNonce((n) => n + 1);
  }, []);

  const clearAuthError = useCallback(() => {
    setAuthError(null);
    setAuthSuggestedFallback(null);
  }, []);

  useEffect(() => {
    applyThemeToDom(theme);
  }, [theme]);

  useEffect(() => {
    applyPresetToDom(glassPreset);
  }, [glassPreset]);

  useEffect(() => {
    applyChatFontSize(settings.fontSize);
    setSoundEnabled(settings.notificationSounds);
  }, [settings.fontSize, settings.notificationSounds]);

  useEffect(() => {
    aiRouterService.syncConfig(systemConfig.activeAiProvider, {
      enableWebSearch: systemConfig.allowAiWebSearch,
      responseStyle: systemConfig.aiResponseStyle,
    });
  }, [
    systemConfig.activeAiProvider,
    systemConfig.allowAiWebSearch,
    systemConfig.aiResponseStyle,
  ]);

  useEffect(() => {
    aiRouterService.syncKnowledge(aiKnowledge.content);
  }, [aiKnowledge.content]);

  useEffect(() => {
    void getRedirectResult(auth).catch((err) => {
      const code = getAuthErrorCode(err);
      if (code && code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        setAuthError(mapFriendlyAuthError(err, 'Redirect sign-in failed.'));
      }
    });

    if (typeof window !== 'undefined' && isSignInWithEmailLink(auth, window.location.href)) {
      const savedEmail = safeGetStorage(MAGIC_LINK_EMAIL_KEY);
      if (savedEmail) {
        setIsSigningIn(true);
        void signInWithEmailLink(auth, savedEmail, window.location.href)
          .then(() => {
            safeSetStorage(MAGIC_LINK_EMAIL_KEY, '');
            window.history.replaceState({}, '', window.location.pathname);
          })
          .catch((err) => {
            setAuthError(mapFriendlyAuthError(err, 'Email magic link expired or is invalid.'));
          })
          .finally(() => setIsSigningIn(false));
      } else {
        setNeedsMagicLinkEmailConfirm(true);
      }
    }
  }, []);

  const setProfile = useCallback(
    (next: PublicProfile) => {
      setProfileState(next);
      saveCachedUserSession(next.uid, { profile: next, phoneNumber });
    },
    [phoneNumber],
  );

  const setPhoneNumber = useCallback(
    (phone: string) => {
      setPhoneNumberState(phone);
      if (profile) {
        saveCachedUserSession(profile.uid, { profile, phoneNumber: phone });
      }
    },
    [profile],
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onOnline = () => {
      setIsOnline(true);
      setSyncNonce((n) => n + 1);
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    let active = true;
    // Never trap users on the Stage 1 splash screen if Firebase Auth or network hangs
    const authBootSafety = window.setTimeout(() => {
      if (active) setAuthReady(true);
    }, 3200);

    const withBoundedTimeout = <T,>(promise: Promise<T>, ms: number, label: string): Promise<T> =>
      Promise.race([
        promise,
        new Promise<never>((_, reject) => {
          window.setTimeout(() => reject(new Error(`${label} timed out`)), ms);
        }),
      ]);

    const buildFallbackProfile = (fbUser: User): PublicProfile => {
      const cleanName =
        fbUser.displayName?.trim() ||
        fbUser.email?.split('@')[0] ||
        'FortTran User';
      const fallbackHandle = `u_${fbUser.uid.slice(0, 8).toLowerCase().replace(/[^a-z0-9]/g, 'x')}`;
      return {
        uid: fbUser.uid,
        displayName: cleanName.slice(0, 60),
        handle: fallbackHandle,
        photoURL: fbUser.photoURL || '',
        about: 'Hey there! I am using FortTran.',
        isOnline: false,
        lastSeen: null,
        createdAt: null,
        updatedAt: null,
        accountStatus: 'active',
      };
    };

    const hydrateUser = async (firebaseUser: User) => {
      setPopupBlocked(false);
      setAuthError(null);

      const cached = loadCachedUserSession(firebaseUser.uid);
      if (cached) {
        setProfileState(cached.profile);
        setPhoneNumberState(cached.phoneNumber);
        setAuthReady(true);
      }

      try {
        const [adminFlag, initialConfig] = await Promise.all([
          withBoundedTimeout(
            verifyAdminAccess(
              firebaseUser.uid,
              firebaseUser.email,
              firebaseUser.phoneNumber,
              firebaseUser.emailVerified,
            ),
            3500,
            'verifyAdminAccess',
          ).catch(() => isBootstrapAdminEmailSafe(firebaseUser.email, firebaseUser.phoneNumber)),
          withBoundedTimeout(fetchSystemConfigOnce(), 3500, 'fetchSystemConfigOnce').catch(
            () => ({ ...DEFAULT_SYSTEM_CONFIG }),
          ),
        ]);
        if (!active) return;
        setSystemConfig(initialConfig);

        const result = await withBoundedTimeout(
          provisionUserAndSelfChat(firebaseUser, {
            allowSignups: initialConfig.allowSignups,
            isAdmin: adminFlag,
          }),
          20000,
          'provisionUserAndSelfChat',
        );
        if (!active) return;

        const resolvedAdmin =
          adminFlag ||
          (await withBoundedTimeout(
            verifyAdminAccess(
              firebaseUser.uid,
              firebaseUser.email,
              result.phoneNumber,
              firebaseUser.emailVerified,
            ),
            2500,
            'verifyAdminAccess',
          ).catch(() => false));
        const resolvedPrimary =
          (firebaseUser.emailVerified && checkIsPrimaryAdmin(firebaseUser.email, null)) ||
          checkIsPrimaryAdmin(null, firebaseUser.phoneNumber || result.phoneNumber);

        if (!active) return;
        syncFailuresRef.current = 0;
        setIsReconnecting(false);
        setProfileState(result.profile);
        setPhoneNumberState(result.phoneNumber);
        setSettingsState(result.settings);
        setAccountStatus(result.accountStatus);
        setIsAdmin(resolvedAdmin);
        setIsPrimaryAdmin(resolvedPrimary);
        saveCachedUserSession(firebaseUser.uid, {
          profile: result.profile,
          phoneNumber: result.phoneNumber,
        });
        setTheme(result.theme);
        applyThemeToDom(result.theme);

        // Initialize E2EE keypair non-blockingly and detect cross-device key mismatches
        void ensureIdentityKeyPair(firebaseUser.uid).then((record) => {
          if (!record) return;
          if (!result.profile.publicKey) {
            void publishPublicKey(firebaseUser.uid, record.publicKeyJwkString);
            setProfileState((prev) =>
              prev ? { ...prev, publicKey: record.publicKeyJwkString } : prev,
            );
            setIdentityKeyStatus('synced');
          } else if (result.profile.publicKey === record.publicKeyJwkString) {
            setIdentityKeyStatus('synced');
          } else {
            setIdentityKeyStatus('mismatch');
          }
          setKeySyncNonce((n) => n + 1);
        });
      } catch (err) {
        if (!active) return;
        const msg = err instanceof Error ? err.message : 'Unable to initialize your profile.';
        console.warn('[FortTran] Profile sync failed:', msg);
        if (msg.includes('registrations are temporarily paused')) {
          await signOut(auth).catch(() => {});
          setUser(null);
          setProfileState(null);
          setIsReconnecting(false);
          setAuthError(msg);
        } else {
          // Slow networks are normal: retry quietly a couple of times before
          // showing the "Sync interrupted" banner, and keep retrying after.
          syncFailuresRef.current += 1;
          const failures = syncFailuresRef.current;
          if (failures >= 3) setIsReconnecting(true);
          window.setTimeout(
            () => setSyncNonce((n) => n + 1),
            Math.min(60_000, 2_000 * 2 ** Math.min(failures, 5)),
          );
          if (!cached) {
            const fallback = buildFallbackProfile(firebaseUser);
            const fallbackPrimary = isBootstrapAdminEmailSafe(
              firebaseUser.email,
              firebaseUser.phoneNumber,
            );
            setProfileState(fallback);
            setIsAdmin(fallbackPrimary);
            setIsPrimaryAdmin(fallbackPrimary);
          }
        }
      } finally {
        if (active) setAuthReady(true);
      }
    };

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      window.clearTimeout(authBootSafety);
      if (!active) return;
      setUser(firebaseUser);
      if (!firebaseUser) {
        setProfileState(null);
        setPhoneNumberState('');
        setSettingsState({ ...DEFAULT_USER_SETTINGS });
        setAccountStatus('active');
        setIsAdmin(false);
        setIsPrimaryAdmin(false);
        setIsReconnecting(false);
        setAuthReady(true);
        return;
      }
      await hydrateUser(firebaseUser);
    });

    return () => {
      active = false;
      window.clearTimeout(authBootSafety);
      unsubscribe();
    };
  }, [syncNonce]);

  function isBootstrapAdminEmailSafe(email?: string | null, phone?: string | null): boolean {
    if (!email && !phone) return false;
    return (
      email?.toLowerCase() === 'anyifortune33@gmail.com' ||
      email?.toLowerCase() === 'anyifortune6@gmail.com'
    );
  }

  useEffect(() => {
    if (!user) {
      setSystemConfig({ ...DEFAULT_SYSTEM_CONFIG });
      setAiKnowledge({ ...DEFAULT_AI_KNOWLEDGE });
      return;
    }
    const unsubConfig = subscribeSystemConfig(setSystemConfig);
    const unsubKnowledge = subscribeAiKnowledge(setAiKnowledge);
    return () => {
      unsubConfig();
      unsubKnowledge();
    };
  }, [user]);

  useEffect(() => {
    if (!user || accountStatus === 'suspended') return;
    const uid = user.uid;

    const syncPresence = () => {
      const active = document.visibilityState === 'visible' && navigator.onLine;
      void setPresence(uid, active);
    };

    const handleOffline = () => {
      void setPresence(uid, false);
    };

    syncPresence();
    const heartbeatId = window.setInterval(() => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        void setPresence(uid, true);
      }
    }, 45_000);

    document.addEventListener('visibilitychange', syncPresence);
    window.addEventListener('online', syncPresence);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('pagehide', handleOffline);
    window.addEventListener('beforeunload', handleOffline);
    return () => {
      window.clearInterval(heartbeatId);
      document.removeEventListener('visibilitychange', syncPresence);
      window.removeEventListener('online', syncPresence);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('pagehide', handleOffline);
      window.removeEventListener('beforeunload', handleOffline);
      void setPresence(uid, false);
    };
  }, [user, accountStatus]);

  const updateSettings = useCallback(
    async (partial: Partial<UserSettings>) => {
      if (!user) return;
      const next: UserSettings = { ...settings, ...partial };
      setSettingsState(next);
      await persistUserSettings(user.uid, next);
    },
    [user, settings],
  );

  const signInWithGoogle = useCallback(async () => {
    clearAuthError();
    setPopupBlocked(false);
    setIsSigningIn(true);
    try {
      await signInWithPopup(auth, googleProvider, browserPopupRedirectResolver);
    } catch (err) {
      const code = getAuthErrorCode(err);
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        if (!isRunningInIframe()) {
          try {
            await signInWithRedirect(auth, googleProvider);
            return;
          } catch (redirErr) {
            setAuthError(mapFriendlyAuthError(redirErr, 'Google sign-in redirect failed.'));
            return;
          }
        }
        setPopupBlocked(true);
        setAuthError(
          'Popups are blocked in this embedded preview window. Click "Open in Full Tab" below to sign in with Google, or use Email / Phone OTP.',
        );
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        setAuthError('Sign-in popup was closed before completing.');
      } else {
        setAuthError(mapFriendlyAuthError(err, 'Sign-in was cancelled or failed.'));
      }
    } finally {
      setIsSigningIn(false);
    }
  }, [clearAuthError]);

  const signInWithGoogleRedirect = useCallback(async () => {
    clearAuthError();
    setIsSigningIn(true);
    try {
      await signInWithRedirect(auth, googleProvider);
    } catch (err) {
      setIsSigningIn(false);
      setAuthError(mapFriendlyAuthError(err, 'Redirect sign-in failed.'));
    }
  }, [clearAuthError]);

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      clearAuthError();
      setPopupBlocked(false);
      setIsSigningIn(true);
      try {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      } catch (err) {
        if (getAuthErrorCode(err) === 'auth/operation-not-allowed') {
          setAuthSuggestedFallback('google');
        }
        setAuthError(mapFriendlyAuthError(err, 'Email sign-in failed.'));
      } finally {
        setIsSigningIn(false);
      }
    },
    [clearAuthError],
  );

  const signUpWithEmail = useCallback(
    async (email: string, password: string, displayName: string) => {
      clearAuthError();
      setPopupBlocked(false);
      setIsSigningIn(true);
      try {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (displayName.trim()) {
          await updateProfile(cred.user, { displayName: displayName.trim().slice(0, 60) });
        }
        await sendEmailVerification(cred.user, {
          url: `${window.location.origin}/`,
        }).catch(() => {});
      } catch (err) {
        if (getAuthErrorCode(err) === 'auth/operation-not-allowed') {
          setAuthSuggestedFallback('google');
        }
        setAuthError(mapFriendlyAuthError(err, 'Could not create account.'));
      } finally {
        setIsSigningIn(false);
      }
    },
    [clearAuthError],
  );

  const sendEmailMagicLink = useCallback(
    async (email: string) => {
      clearAuthError();
      const trimmed = email.trim();
      try {
        await sendSignInLinkToEmail(auth, trimmed, {
          url: window.location.origin + window.location.pathname,
          handleCodeInApp: true,
        });
        safeSetStorage(MAGIC_LINK_EMAIL_KEY, trimmed);
      } catch (err) {
        if (getAuthErrorCode(err) === 'auth/operation-not-allowed') {
          setAuthSuggestedFallback('google');
        }
        throw new Error(mapFriendlyAuthError(err, 'Unable to send magic sign-in link.'));
      }
    },
    [clearAuthError],
  );

  const completeEmailMagicLink = useCallback(
    async (email: string) => {
      clearAuthError();
      setIsSigningIn(true);
      try {
        await signInWithEmailLink(auth, email.trim(), window.location.href);
        safeSetStorage(MAGIC_LINK_EMAIL_KEY, '');
        setNeedsMagicLinkEmailConfirm(false);
        window.history.replaceState({}, '', window.location.pathname);
      } catch (err) {
        throw new Error(mapFriendlyAuthError(err, 'Invalid or expired magic link.'));
      } finally {
        setIsSigningIn(false);
      }
    },
    [clearAuthError],
  );

  const resetEmailPassword = useCallback(
    async (email: string) => {
      clearAuthError();
      try {
        await sendPasswordResetEmail(auth, email.trim(), {
          url: `${window.location.origin}/`,
        });
      } catch (err) {
        throw new Error(mapFriendlyAuthError(err, 'Could not send reset email.'));
      }
    },
    [clearAuthError],
  );

  const resetPhoneOtp = useCallback(() => {
    phoneConfirmRef.current = null;
    if (recaptchaVerifierRef.current) {
      try {
        recaptchaVerifierRef.current.clear();
      } catch {
        // ignore clear errors
      }
      recaptchaVerifierRef.current = null;
    }
  }, []);

  const sendPhoneOtp = useCallback(
    async (e164Phone: string, recaptchaContainerId: string) => {
      clearAuthError();
      setIsSigningIn(true);
      try {
        resetPhoneOtp();
        const verifier = new RecaptchaVerifier(auth, recaptchaContainerId, {
          size: 'invisible',
        });
        recaptchaVerifierRef.current = verifier;
        const confirmation = await signInWithPhoneNumber(auth, e164Phone, verifier);
        phoneConfirmRef.current = confirmation;
      } catch (err) {
        resetPhoneOtp();
        if (getAuthErrorCode(err) === 'auth/operation-not-allowed') {
          setAuthSuggestedFallback('google');
        }
        const msg = mapFriendlyAuthError(err, 'Unable to send verification SMS.');
        setAuthError(msg);
        throw new Error(msg);
      } finally {
        setIsSigningIn(false);
      }
    },
    [clearAuthError, resetPhoneOtp],
  );

  const confirmPhoneOtp = useCallback(
    async (code: string, displayName?: string) => {
      clearAuthError();
      if (!phoneConfirmRef.current) {
        const msg = 'Verification session expired. Request a new SMS code.';
        setAuthError(msg);
        throw new Error(msg);
      }
      setIsSigningIn(true);
      try {
        const cred = await phoneConfirmRef.current.confirm(code.trim());
        if (displayName && displayName.trim() && !cred.user.displayName) {
          await updateProfile(cred.user, {
            displayName: displayName.trim().slice(0, 60),
          }).catch(() => {});
        }
        resetPhoneOtp();
      } catch (err) {
        const msg = mapFriendlyAuthError(err, 'Invalid SMS verification code.');
        setAuthError(msg);
        throw new Error(msg);
      } finally {
        setIsSigningIn(false);
      }
    },
    [clearAuthError, resetPhoneOtp],
  );

  const signInAsGuest = useCallback(async () => {
    clearAuthError();
    setIsSigningIn(true);
    try {
      await signInAnonymously(auth);
    } catch (err) {
      if (getAuthErrorCode(err) === 'auth/operation-not-allowed') {
        setAuthSuggestedFallback('google');
      }
      setAuthError(mapFriendlyAuthError(err, 'Guest sign-in failed.'));
    } finally {
      setIsSigningIn(false);
    }
  }, [clearAuthError]);

  const signOutUser = useCallback(async () => {
    if (user) {
      await setPresence(user.uid, false);
    }
    await signOut(auth);
    setProfileState(null);
    setPhoneNumberState('');
    setSettingsState({ ...DEFAULT_USER_SETTINGS });
    setAccountStatus('active');
    setIsAdmin(false);
    setIsPrimaryAdmin(false);
  }, [user]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: ThemeMode = prev === 'light' ? 'dark' : 'light';
      applyThemeToDom(next);
      if (user) {
        void updateThemePreference(user.uid, next);
      }
      return next;
    });
  }, [user]);

  const setGlassPreset = useCallback((preset: GlassPreset) => {
    setGlassPresetState(preset);
    applyPresetToDom(preset);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        authReady,
        user,
        profile,
        setProfile,
        phoneNumber,
        setPhoneNumber,
        settings,
        updateSettings,
        accountStatus,
        isAdmin,
        isPrimaryAdmin,
        systemConfig,
        aiKnowledge,
        theme,
        toggleTheme,
        glassPreset,
        setGlassPreset,
        signInWithGoogle,
        signInWithGoogleRedirect,
        signInWithEmail,
        signUpWithEmail,
        sendEmailMagicLink,
        completeEmailMagicLink,
        needsMagicLinkEmailConfirm,
        resetEmailPassword,
        sendPhoneOtp,
        confirmPhoneOtp,
        resetPhoneOtp,
        signInAsGuest,
        signOutUser,
        authError,
        authSuggestedFallback,
        clearAuthError,
        popupBlocked,
        isSigningIn,
        isOnline,
        isReconnecting,
        retrySync,
        identityKeyStatus,
        keySyncNonce,
        syncThisDeviceKey,
        refreshIdentityKeyStatus,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
