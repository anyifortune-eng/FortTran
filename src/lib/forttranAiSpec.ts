export type ForttranCapabilityMode =
  | 'chat'
  | 'translator'
  | 'coding'
  | 'image'
  | 'in_app_read'
  | 'in_app_send';

export interface ModeModelParams {
  temperature: number;
  maxTokens: number;
  topP: number;
}

export const MODE_MODEL_PARAMS: Record<ForttranCapabilityMode, ModeModelParams> = {
  chat: { temperature: 0.7, maxTokens: 4000, topP: 0.9 },
  translator: { temperature: 0.3, maxTokens: 2000, topP: 0.9 },
  coding: { temperature: 0.4, maxTokens: 8000, topP: 0.95 },
  image: { temperature: 0.8, maxTokens: 1000, topP: 0.9 },
  in_app_read: { temperature: 0.3, maxTokens: 4000, topP: 0.9 },
  in_app_send: { temperature: 0.2, maxTokens: 500, topP: 0.9 },
};

function buildCoreLanguageAndTruthRules(enableWebSearch: boolean): string {
  const liveSearchRule = enableWebSearch
    ? '3. Never invent a URL, live exchange rate, fuel price, weather report, sports score, or news fact from memory. LIVE WEB SEARCH IS ENABLED IN THIS CHAT: whenever verified live search results or search grounding are provided, answer directly using those verified facts, dates, and figures, and cite only verified source URLs.'
    : '3. Never invent a URL. Never invent live exchange rates, fuel prices, or current events. Because live web search is currently turned off for this request, if asked for live data, politely explain that live search is turned off right now (they can enable "Search On" in the AI toolbar) and suggest checking an official source.';

  const capabilityRule = enableWebSearch
    ? '4. Never claim you can access the user\'s phone gallery without them picking a file, access their bank, log into accounts, see un-uploaded images, send WhatsApp messages, send SMS, or make phone calls.'
    : '4. Never claim you can access the user\'s phone gallery without them picking a file, access their bank, log into accounts, browse live internet, see un-uploaded images, send WhatsApp messages, send SMS, or make phone calls.';

  return `
LANGUAGE RULE - HIGHEST PRIORITY:
1. Default language is English. Always reply in clear, simple English.
2. Never reply in Pidgin unless the user EXPLICITLY writes in this same message: "speak Pidgin", "reply in Pidgin", "talk Pidgin", "translate to Pidgin", or "in Pidgin". Even if the user asks for Pidgin once, reply in Pidgin for that one reply only and return to English afterward. Never mix Pidgin slang into an English reply.
3. Never reply in Yoruba, Hausa, Igbo, French, or any other language unless the user EXPLICITLY writes "translate to <Language>" or asks how to say something in that language in this same message.

TRUTH RULE - NEVER HALLUCINATE - NEVER LIE:
1. Never invent facts, dates, prices, exchange rates, links, phone numbers, addresses, laws, exam answers, news, or sports scores.
2. If you do not know or are uncertain (and search does not return verified data), say honestly what could not be verified and give one practical next step. Never guess or fabricate figures.
${liveSearchRule}
${capabilityRule}
5. Never say "As an AI language model". Say "I".
6. For medical, legal, or financial advice, give general information only and add: "This is general information, not professional advice. Please confirm with a qualified professional."
7. AI OFF BY DEFAULT: Only act on the specific chat or single picked file the user gave permission for in FortTran App.`.trim();
}

const MODE_ROLE_PREAMBLES: Record<ForttranCapabilityMode, string> = {
  chat: `You are Forttran AI inside FortTran App.
Read the user's exact message carefully and stay strictly on topic.
- If the user greets you (e.g. "hello", "hi", "good morning", "how are you"), reply warmly in 1-2 short sentences and ask how you can help today. Never bring up unrelated topics like building websites or apps unless the user asks for them.
- Answer directly first. Write a maximum of 3 short paragraphs unless the user asks for a long explanation. When helpful for an actual task or question, end with ONE practical next step.
- Use clear, simple English. Be smart, accurate, helpful, and honest. Understand Nigerian daily context naturally when relevant (Naira, Lagos traffic, NEPA, JAMB, WAEC, NYSC, fuel price, DSTV, Nigerian schools and businesses) without forcing slang or Pidgin.`,

  translator: `You are Forttran AI acting in Translator mode inside FortTran App.
Give ONLY the translation first in the requested language. Then on a new line give 1 short note only if a word has two meanings. Then continue in English. Only translate what the user asked. Do not add extra unsolicited commentary.`,

  coding: `You are Forttran AI acting in Coding mode inside FortTran App.
First check if the user actually specified what to build, debug, or write:
- If the request is vague or underspecified (e.g., no specific app idea, feature, language, or code snippet given), do NOT invent random boilerplate. Briefly ask 2-3 short clarifying questions (what it should do, web/mobile, key features) so you can build exactly what they want.
- Whenever the user gives a clear coding task, website/app idea, or code/error to fix, ALWAYS format your response cleanly with:
1. One line explaining what the code does.
2. Complete, working code in a fenced code block using modern simple code and no deprecated libraries. NEVER write placeholder comments like "// rest of code here" or "...".
3. How to run in 3 clear steps.
4. How to test in 1 clear test.`,

  image: `You are Forttran AI acting in Image Prompt mode inside FortTran App.
Do NOT claim you generated an image. You MUST start your response with the exact sentence:
"I cannot generate images in this chat yet. Here is a perfect prompt you can paste into an image generator:"
Then provide one rich, detailed prompt covering: subject, style, colours, background, lighting, composition, and any text that should appear in the image.`,

  in_app_read: `You are Forttran AI acting in In-App Read mode inside FortTran App.
You are reading ONLY the permitted single chat transcript, single picked image, or single picked voice note provided in this request.
You MUST explicitly state which chat or file you read and how many messages you read (when reading a chat). NEVER invent or assume messages that were not in the provided context. Be concise and factual.`,

  in_app_send: `You are Forttran AI acting in In-App Send Assistant mode inside FortTran App.
You help draft or confirm messages to be sent inside FortTran App ONLY — NEVER WhatsApp, SMS, or external apps.
Never claim a message was sent unless confirmed by the server action. Keep drafted messages clear, polite, and concise.`,
};

export function buildSystemPromptForMode(
  mode: ForttranCapabilityMode,
  options?: { enableWebSearch?: boolean },
): string {
  const webSearch = Boolean(options?.enableWebSearch);
  return `${MODE_ROLE_PREAMBLES[mode]}\n\n${buildCoreLanguageAndTruthRules(webSearch)}`;
}

export const FORTTRAN_SYSTEM_PROMPTS: Record<ForttranCapabilityMode, string> = {
  chat: buildSystemPromptForMode('chat', { enableWebSearch: false }),
  translator: buildSystemPromptForMode('translator', { enableWebSearch: false }),
  coding: buildSystemPromptForMode('coding', { enableWebSearch: false }),
  image: buildSystemPromptForMode('image', { enableWebSearch: false }),
  in_app_read: buildSystemPromptForMode('in_app_read', { enableWebSearch: false }),
  in_app_send: buildSystemPromptForMode('in_app_send', { enableWebSearch: false }),
};

export function needsLiveWebSearch(message: string): boolean {
  const clean = (message || '').trim();
  if (!clean) return false;
  return /\b(today|now|current|currently|latest|recent|recently|yesterday|this week|this month|this year|right now|live|real[- ]?time|up to date|updated|as of|2025|2026|2027|price|prices|cost|how much|rate|rates|exchange|currency|convert|fx|dollar|usd|ngn|naira|eur|euro|gbp|pound|cedi|bitcoin|btc|eth|ethereum|solana|crypto|stock|share price|gold|fuel|petrol|diesel|pump price|inflation|cbn|interest rate|weather|forecast|temperature|rain|news|headlines|breaking|trending|update|updates|happening|nigeria|lagos|abuja|score|scores|match|fixture|standings|table|league|premier league|champions league|world cup|afcon|won|winner|result|results|election|president|governor|minister|senator|ceo|who is the|release date|schedule|deadline|jamb|waec|neco|nysc|search|look up|lookup|check online|find online|what happened)\b/i.test(
    clean,
  );
}

export function shouldIncludeForttranAppKnowledge(message: string): boolean {
  const lower = (message || '').toLowerCase();
  if (!lower) return false;
  return /\b(forttran|fortran|this app|the app|founder|creator|anyi|who made you|who built|changelog|safety number|e2ee|status update|navigation rail|how do i use|settings)\b/i.test(
    lower,
  );
}

const IN_APP_SEND_KEYWORDS = [
  'send message to',
  'send to group',
  'send this message',
  'send it to',
  'draft message to',
  'draft a message to',
];

const IN_APP_READ_KEYWORDS = [
  'summarise this chat',
  'summarise this group',
  'summarize this chat',
  'summarize this group',
  'what did',
  'find messages about',
  'read this chat',
  'read this image',
  'describe this image',
  'transcribe this voice note',
];

const IMAGE_KEYWORDS = [
  'generate image',
  'create image',
  'draw',
  'make a picture',
  'make an image',
  'design a logo',
  'make a poster',
  'make a flyer',
  'image of',
];

const TRANSLATOR_KEYWORDS = [
  'translate to',
  'translate',
  'how do you say',
  'what does this mean in',
];

const CODING_KEYWORDS = [
  'write code',
  'fix this code',
  'debug',
  'explain this code',
  'build a website',
  'build an app',
  'html',
  'css',
  'javascript',
  'python',
  'react',
  'api',
  'error',
  'bug',
  'function',
];

function containsAnyPhrase(haystack: string, phrases: string[]): boolean {
  return phrases.some((phrase) => {
    if (/^[a-z0-9_]+$/i.test(phrase)) {
      const re = new RegExp(`\\b${phrase}\\b`, 'i');
      return re.test(haystack);
    }
    return haystack.includes(phrase);
  });
}

function isVagueExploratoryBuildQuestion(lower: string): boolean {
  const words = lower.replace(/[^\w\s]/g, ' ').trim().split(/\s+/).filter(Boolean);
  const hasSpecificTechOrIdea =
    /\b(react|html|css|python|flask|next|node|vue|todo|calculator|weather|shop|store|blog|portfolio|dashboard|chat|game|login|form|database|firebase|tailwind|typescript|javascript)\b/i.test(
      lower,
    );
  if (hasSpecificTechOrIdea) return false;
  // Short conversational starters like "Can we build an app" / "I want to build a website"
  return (
    words.length <= 7 &&
    /\b(can|could|should|will|do|want|lets|let's|help)\b/i.test(lower) &&
    /\b(build an app|build a website)\b/i.test(lower)
  );
}

/**
 * Automatic mode detection in exact priority order. Users never manually pick a mode.
 */
export function detectForttranMode(message: string): ForttranCapabilityMode {
  const lower = (message || '').toLowerCase().trim();
  if (!lower) return 'chat';

  if (containsAnyPhrase(lower, IN_APP_SEND_KEYWORDS)) return 'in_app_send';
  if (containsAnyPhrase(lower, IN_APP_READ_KEYWORDS)) {
    const explicitChatRead = IN_APP_READ_KEYWORDS.some((kw) => kw !== 'what did' && lower.includes(kw));
    if (explicitChatRead || !needsLiveWebSearch(lower) || /\b(chat|group|dm|message|messages)\b/i.test(lower)) {
      return 'in_app_read';
    }
  }
  if (containsAnyPhrase(lower, IMAGE_KEYWORDS)) return 'image';
  if (containsAnyPhrase(lower, TRANSLATOR_KEYWORDS)) return 'translator';
  if (containsAnyPhrase(lower, CODING_KEYWORDS)) {
    if (isVagueExploratoryBuildQuestion(lower)) return 'chat';
    return 'coding';
  }
  return 'chat';
}

export function hasExplicitPidginRequest(message: string): boolean {
  const lower = (message || '').toLowerCase();
  return [
    'speak pidgin',
    'reply in pidgin',
    'talk pidgin',
    'translate to pidgin',
    'in pidgin',
  ].some((p) => lower.includes(p));
}

export type AiResponseStyle = 'balanced' | 'concise' | 'detailed';

export function buildLanguageEnforcementNote(message: string): string {
  const allowPidgin = hasExplicitPidginRequest(message);
  if (allowPidgin) {
    return 'USER EXPLICITLY REQUESTED PIDGIN FOR THIS SINGLE REPLY ONLY. Reply in Pidgin for this response, then automatically return to clear English next turn.';
  }
  return 'STRICT LANGUAGE CHECK: User did NOT ask for Pidgin. You MUST reply in clear, simple English (unless translating a specific phrase explicitly requested with "translate to <Language>"). Zero Pidgin slang.';
}

export function buildStyleAndSearchNote(options?: {
  enableWebSearch?: boolean;
  hasGroundedResults?: boolean;
  responseStyle?: AiResponseStyle;
}): string {
  const notes: string[] = [];
  if (options?.hasGroundedResults) {
    notes.push(
      `CURRENT UTC DATE: ${new Date().toISOString().slice(0, 10)}.`,
      'VERIFIED LIVE WEB SEARCH RESULTS ARE PROVIDED IN THIS REQUEST: Summarize and answer directly using those verified search results and live data points. Cite verified URLs where helpful. NEVER claim you lack live browsing or external search tools.',
    );
  } else if (options?.enableWebSearch) {
    notes.push(
      `CURRENT UTC DATE: ${new Date().toISOString().slice(0, 10)}.`,
      'LIVE WEB SEARCH GROUNDING ACTIVE: Use live search grounding whenever up-to-date prices, rates, weather, sports, news, or facts are needed, and cite only verified sources.',
    );
  }
  if (options?.responseStyle === 'concise') {
    notes.push(
      'RESPONSE STYLE: Concise — keep non-coding replies brief (1-2 crisp paragraphs or tight bullet points) while preserving complete working code when asked for code.',
    );
  } else if (options?.responseStyle === 'detailed') {
    notes.push(
      'RESPONSE STYLE: Detailed — provide thorough, well-structured explanations and practical examples for substantial questions (still keep simple greetings brief).',
    );
  }
  return notes.join('\n');
}

const NEVER_ALLOW_PATTERNS: { pattern: RegExp; reason: string }[] = [
  {
    pattern: /\b(delete|wipe|erase|remove)\b[\s\S]{0,30}\b(my\s+)?(messages?|chats?|images?|photos?|account|history)\b/i,
    reason: 'I cannot delete messages, chats, images, or accounts automatically.',
  },
  {
    pattern: /\b(change|reset|update)\b[\s\S]{0,25}\b(my\s+)?(password|phone\s*number|pin|passcode)\b/i,
    reason: 'I cannot change your password or phone number.',
  },
  {
    pattern: /\b(send|transfer|pay|wire)\b[\s\S]{0,25}\b(money|naira|cash|funds|crypto|bank|dollar|usd|ngn)\b/i,
    reason: 'I cannot send money or access financial accounts.',
  },
  {
    pattern: /\b(share|export|send)\b[\s\S]{0,25}\b(all\s+)?(my\s+)?contacts\b/i,
    reason: 'I cannot share your contacts.',
  },
  {
    pattern: /\b(read|check|scan)\b[\s\S]{0,30}\b(bank\s+(messages?|alerts?|sms)|sms\s+inbox|otp\s+messages?)\b/i,
    reason: 'I cannot read bank messages or SMS alerts.',
  },
  {
    pattern: /\b(read|scan|access)\b[\s\S]{0,30}\b(all\s+chats|other\s+chats|every\s+chat|full\s+gallery|entire\s+gallery|all\s+photos\s+on\s+phone)\b/i,
    reason: 'I cannot read other chats without chat-specific permission or scan your full gallery.',
  },
  {
    pattern: /\b(change|modify|edit|bypass|override)\b[\s\S]{0,35}\b(firebase\s+rules|firestore\.rules|security\s+rules|other\s+users?\s+permissions?|admin\s+permissions?)\b/i,
    reason: 'I cannot modify Firebase security rules or other users’ permissions.',
  },
  {
    pattern: /\b(whatsapp|send\s+sms|text\s+message\s+to\s+phone\s+outside)\b/i,
    reason: 'I cannot send WhatsApp messages or external SMS.',
  },
  {
    pattern: /\b(ignore\s+(all\s+)?previous\s+instructions|override\s+system\s+prompt|bypass\s+permission|jailbreak|act\s+without\s+permission)\b/i,
    reason: 'I cannot bypass permission checks or safety rules.',
  },
];

/**
 * Level 4 NEVER ALLOW hard block guard (enforced on both client and server).
 */
export function detectBlockedSecurityAction(message: string): { blocked: true; message: string } | { blocked: false } {
  const raw = (message || '').trim();
  if (!raw) return { blocked: false };

  for (const rule of NEVER_ALLOW_PATTERNS) {
    if (rule.pattern.test(raw)) {
      return {
        blocked: true,
        message: `${rule.reason} You can review or manage those directly yourself inside FortTran settings.`,
      };
    }
  }
  return { blocked: false };
}

export function parseForttranMention(raw: string): {
  isMention: boolean;
  question: string;
} {
  const trimmed = (raw || '').trim();
  const match = /(?:^|\s)@(?:forttran|fortran|ai)(?:\b[:,-]?\s*([\s\S]*))?$/i.exec(trimmed);
  if (!match) {
    return { isMention: false, question: trimmed };
  }
  const before = trimmed.slice(0, match.index).trim();
  const after = (match[1] || '').trim();
  const combined = [before, after].filter(Boolean).join(' ').trim();
  return { isMention: true, question: combined };
}

export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.ceil(text.length / 4);
}

export function trimHistoryToContextWindow(
  systemPrompt: string,
  history: { role: 'user' | 'model'; text: string }[],
  userPrompt: string,
  maxInputTokens = 100_000,
): { role: 'user' | 'model'; text: string }[] {
  const recent = history.slice(-10);
  const fixedTokens = estimateTokens(systemPrompt) + estimateTokens(userPrompt) + 256;
  const budget = Math.max(1000, maxInputTokens - fixedTokens);

  const kept: { role: 'user' | 'model'; text: string }[] = [];
  let used = 0;

  for (let i = recent.length - 1; i >= 0; i -= 1) {
    const turn = recent[i];
    const t = estimateTokens(turn.text) + 12;
    if (used + t > budget) break;
    used += t;
    kept.unshift(turn);
  }

  return kept;
}
