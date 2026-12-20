export const FORTTRAN_BRAND_INFO = {
  appName: 'FortTran',
  alternateSpelling: 'ForTran',
  founderName: 'Anyi Fortune',
  founderEmail: 'anyifortune6@gmail.com',
  firstBuildDate: 'December 14, 2026',
  tagline: 'Real-time encrypted messaging, HD voice & video calls, and fast multimodal AI.',
} as const;

export const FORTTRAN_CHANGELOG = [
  {
    date: 'December 14, 2026',
    version: '1.0 Foundation',
    summary:
      'Initial build of FortTran by Anyi Fortune featuring instant messaging, group chats, polls, voice notes, and Web Crypto device-to-device E2EE.',
  },
  {
    date: 'December 16, 2026',
    version: '2.0 FortTran Smart AI & Resilient Calling',
    summary:
      'Auto-detected 6-mode FortTran AI with granular permissions, multi-provider streaming with auto-continue, and STUN/TURN WebRTC calls with automatic network recovery.',
  },
] as const;

export const FORTTRAN_CONTROLS_GUIDE = [
  'Navigation Rail (Left): Switch between Chats, Updates/Status, Calls history, FortTran AI, Archived chats, Starred messages, Themes & Wallpapers, and Settings.',
  'New Chat (+ icon): Search friends by @handle or saved contact phone number, or share a one-tap Invite to FortTran link.',
  'Chat Composer: Type messages, insert Unicode emojis or :shortcode:, attach photos/camera shots/documents/polls, record voice notes, or mention @Forttran to wake the AI with explicit permission.',
  'HD Voice & Video Calls: Tap the phone or camera icon in any direct chat header or Calls tab to start a peer-to-peer WebRTC call with mute, camera toggle, speaker switching, screen share, and auto-reconnection.',
  'Privacy & E2EE: Direct messages are encrypted device-to-device using Web Crypto ECDH/AES-GCM; verify keys anytime via Safety Number in Contact Info.',
] as const;

export const FORTTRAN_BASE_KNOWLEDGE_PROMPT = [
  `App Context (use ONLY if the user specifically asks about FortTran itself): You are Forttran AI inside ${FORTTRAN_BRAND_INFO.appName}, created by ${FORTTRAN_BRAND_INFO.founderName}.`,
  `Key Features:\n${FORTTRAN_CONTROLS_GUIDE.map((item) => `- ${item}`).join('\n')}`,
  'Style Rule: Answer what the user actually asked first. Never force FortTran marketing info into unrelated questions, and never claim to be made by another chat app.',
].join('\n\n');
