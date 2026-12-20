export type EmojiCategoryId =
  | 'smileys'
  | 'people'
  | 'animals'
  | 'food'
  | 'activities'
  | 'travel'
  | 'objects'
  | 'symbols';

export interface EmojiEntry {
  char: string;
  name: string;
  shortcode: string;
  category: EmojiCategoryId;
  skinToneable?: boolean;
}

export const SKIN_TONES = [
  { id: 0, label: 'Default', modifier: '', swatch: '#F9C74F' },
  { id: 1, label: 'Light', modifier: '🏻', swatch: '#FADCBC' },
  { id: 2, label: 'Medium-Light', modifier: '🏼', swatch: '#E0BB95' },
  { id: 3, label: 'Medium', modifier: '🏽', swatch: '#BF8F68' },
  { id: 4, label: 'Medium-Dark', modifier: '🏾', swatch: '#9B643D' },
  { id: 5, label: 'Dark', modifier: '🏿', swatch: '#594539' },
] as const;

export const EMOJI_CATEGORIES: { id: EmojiCategoryId; label: string; icon: string }[] = [
  { id: 'smileys', label: 'Smileys', icon: '😀' },
  { id: 'people', label: 'Gestures & People', icon: '👋' },
  { id: 'animals', label: 'Nature', icon: '🌿' },
  { id: 'food', label: 'Food & Drink', icon: '🍕' },
  { id: 'activities', label: 'Activities', icon: '⚽' },
  { id: 'travel', label: 'Travel', icon: '✈️' },
  { id: 'objects', label: 'Objects', icon: '💡' },
  { id: 'symbols', label: 'Symbols & Flags', icon: '❤️' },
];

export const EMOJI_DATABASE: EmojiEntry[] = [
  // Smileys & Emotion
  { char: '😀', name: 'grinning face', shortcode: 'grinning', category: 'smileys' },
  { char: '😃', name: 'smiley happy face', shortcode: 'smiley', category: 'smileys' },
  { char: '😄', name: 'smile laughing eyes', shortcode: 'smile', category: 'smileys' },
  { char: '😁', name: 'grin beaming face', shortcode: 'grin', category: 'smileys' },
  { char: '😆', name: 'laughing squinting', shortcode: 'laughing', category: 'smileys' },
  { char: '😅', name: 'sweat smile relief', shortcode: 'sweat_smile', category: 'smileys' },
  { char: '🤣', name: 'rofl rolling laugh', shortcode: 'rofl', category: 'smileys' },
  { char: '😂', name: 'joy tears laugh', shortcode: 'joy', category: 'smileys' },
  { char: '🙂', name: 'slightly smiling', shortcode: 'slight_smile', category: 'smileys' },
  { char: '🙃', name: 'upside down face', shortcode: 'upside_down', category: 'smileys' },
  { char: '😉', name: 'wink face', shortcode: 'wink', category: 'smileys' },
  { char: '😊', name: 'blush warm smile', shortcode: 'blush', category: 'smileys' },
  { char: '😇', name: 'innocent angel halo', shortcode: 'innocent', category: 'smileys' },
  { char: '🥰', name: 'smiling hearts love', shortcode: 'smiling_hearts', category: 'smileys' },
  { char: '😍', name: 'heart eyes love', shortcode: 'heart_eyes', category: 'smileys' },
  { char: '🤩', name: 'star struck excited', shortcode: 'star_struck', category: 'smileys' },
  { char: '😘', name: 'kissing heart', shortcode: 'kiss', category: 'smileys' },
  { char: '😋', name: 'yum delicious', shortcode: 'yum', category: 'smileys' },
  { char: '😜', name: 'stuck out tongue wink', shortcode: 'wink_tongue', category: 'smileys' },
  { char: '🤪', name: 'zany goofy face', shortcode: 'zany', category: 'smileys' },
  { char: '😎', name: 'sunglasses cool', shortcode: 'sunglasses', category: 'smileys' },
  { char: '🤓', name: 'nerd glasses smart', shortcode: 'nerd', category: 'smileys' },
  { char: '🧐', name: 'monocle inspect', shortcode: 'monocle', category: 'smileys' },
  { char: '🥳', name: 'partying celebrate', shortcode: 'party', category: 'smileys' },
  { char: '🥹', name: 'holding back tears touched', shortcode: 'touched', category: 'smileys' },
  { char: '🤗', name: 'hugging warm hug', shortcode: 'hug', category: 'smileys' },
  { char: '🤔', name: 'thinking hmm', shortcode: 'thinking', category: 'smileys' },
  { char: '🤫', name: 'shushing quiet secret', shortcode: 'shush', category: 'smileys' },
  { char: '🤭', name: 'hand over mouth oops', shortcode: 'giggle', category: 'smileys' },
  { char: '😐', name: 'neutral straight face', shortcode: 'neutral', category: 'smileys' },
  { char: '🙄', name: 'eye roll whatever', shortcode: 'eyeroll', category: 'smileys' },
  { char: '😌', name: 'relieved peaceful', shortcode: 'relieved', category: 'smileys' },
  { char: '😴', name: 'sleeping zzz tired', shortcode: 'sleep', category: 'smileys' },
  { char: '🤯', name: 'mind blown shocked', shortcode: 'mind_blown', category: 'smileys' },
  { char: '😮', name: 'open mouth surprised', shortcode: 'surprised', category: 'smileys' },
  { char: '😢', name: 'crying sad tear', shortcode: 'cry', category: 'smileys' },
  { char: '😭', name: 'sob loud crying', shortcode: 'sob', category: 'smileys' },
  { char: '😤', name: 'triumph huff determined', shortcode: 'triumph', category: 'smileys' },
  { char: '😡', name: 'angry mad rage', shortcode: 'angry', category: 'smileys' },
  { char: '😈', name: 'smiling devil mischief', shortcode: 'imp', category: 'smileys' },

  // People & Gestures (skinToneable)
  { char: '👋', name: 'wave hello bye', shortcode: 'wave', category: 'people', skinToneable: true },
  { char: '🤚', name: 'raised back of hand', shortcode: 'raised_hand', category: 'people', skinToneable: true },
  { char: '✋', name: 'stop high five hand', shortcode: 'hand', category: 'people', skinToneable: true },
  { char: '👌', name: 'ok hand perfect', shortcode: 'ok_hand', category: 'people', skinToneable: true },
  { char: '🤌', name: 'pinched fingers', shortcode: 'pinched', category: 'people', skinToneable: true },
  { char: '✌️', name: 'peace victory', shortcode: 'peace', category: 'people', skinToneable: true },
  { char: '🤞', name: 'crossed fingers luck', shortcode: 'crossed_fingers', category: 'people', skinToneable: true },
  { char: '🫶', name: 'heart hands love', shortcode: 'heart_hands', category: 'people', skinToneable: true },
  { char: '👍', name: 'thumbs up yes like', shortcode: 'thumbsup', category: 'people', skinToneable: true },
  { char: '👎', name: 'thumbs down no dislike', shortcode: 'thumbsdown', category: 'people', skinToneable: true },
  { char: '✊', name: 'raised fist solidarity', shortcode: 'fist', category: 'people', skinToneable: true },
  { char: '👊', name: 'fist bump punch', shortcode: 'fist_bump', category: 'people', skinToneable: true },
  { char: '👏', name: 'clap applause congrats', shortcode: 'clap', category: 'people', skinToneable: true },
  { char: '🙌', name: 'raising hands hooray', shortcode: 'raised_hands', category: 'people', skinToneable: true },
  { char: '🤝', name: 'handshake deal', shortcode: 'handshake', category: 'people', skinToneable: true },
  { char: '🙏', name: 'pray please thanks', shortcode: 'pray', category: 'people', skinToneable: true },
  { char: '💪', name: 'muscle strong flex', shortcode: 'muscle', category: 'people', skinToneable: true },
  { char: '✍️', name: 'writing hand note', shortcode: 'writing', category: 'people', skinToneable: true },
  { char: '🙋', name: 'person raising hand', shortcode: 'raising_hand', category: 'people', skinToneable: true },
  { char: '🤦', name: 'facepalm', shortcode: 'facepalm', category: 'people', skinToneable: true },
  { char: '🤷', name: 'shrug idk', shortcode: 'shrug', category: 'people', skinToneable: true },
  { char: '💃', name: 'dancer party', shortcode: 'dancer', category: 'people', skinToneable: true },
  { char: '🕺', name: 'man dancing', shortcode: 'man_dancing', category: 'people', skinToneable: true },
  { char: '👀', name: 'eyes looking watch', shortcode: 'eyes', category: 'people' },
  { char: '🧠', name: 'brain smart idea', shortcode: 'brain', category: 'people' },

  // Animals & Nature
  { char: '🐶', name: 'dog puppy', shortcode: 'dog', category: 'animals' },
  { char: '🐱', name: 'cat kitty', shortcode: 'cat', category: 'animals' },
  { char: '🦁', name: 'lion bold', shortcode: 'lion', category: 'animals' },
  { char: '🦊', name: 'fox clever', shortcode: 'fox', category: 'animals' },
  { char: '🐻', name: 'bear', shortcode: 'bear', category: 'animals' },
  { char: '🐼', name: 'panda', shortcode: 'panda', category: 'animals' },
  { char: '🦋', name: 'butterfly', shortcode: 'butterfly', category: 'animals' },
  { char: '🐝', name: 'bee honey', shortcode: 'bee', category: 'animals' },
  { char: '🐢', name: 'turtle slow', shortcode: 'turtle', category: 'animals' },
  { char: '🦅', name: 'eagle', shortcode: 'eagle', category: 'animals' },
  { char: '🌸', name: 'cherry blossom flower', shortcode: 'blossom', category: 'animals' },
  { char: '🌹', name: 'rose flower', shortcode: 'rose', category: 'animals' },
  { char: '🌻', name: 'sunflower', shortcode: 'sunflower', category: 'animals' },
  { char: '🌿', name: 'herb leaf green', shortcode: 'herb', category: 'animals' },
  { char: '🌴', name: 'palm tree beach', shortcode: 'palm', category: 'animals' },
  { char: '☀️', name: 'sun sunny bright', shortcode: 'sun', category: 'animals' },
  { char: '🌙', name: 'moon night', shortcode: 'moon', category: 'animals' },
  { char: '⭐', name: 'star favorite', shortcode: 'star', category: 'animals' },
  { char: '🌈', name: 'rainbow', shortcode: 'rainbow', category: 'animals' },
  { char: '⚡', name: 'zap lightning fast', shortcode: 'zap', category: 'animals' },
  { char: '🔥', name: 'fire lit hot', shortcode: 'fire', category: 'animals' },
  { char: '🌊', name: 'ocean wave water', shortcode: 'wave_ocean', category: 'animals' },

  // Food & Drink
  { char: '🍎', name: 'apple fruit', shortcode: 'apple', category: 'food' },
  { char: '🍉', name: 'watermelon', shortcode: 'watermelon', category: 'food' },
  { char: '🍓', name: 'strawberry', shortcode: 'strawberry', category: 'food' },
  { char: '🥑', name: 'avocado', shortcode: 'avocado', category: 'food' },
  { char: '🍔', name: 'burger hamburger', shortcode: 'burger', category: 'food' },
  { char: '🍕', name: 'pizza slice', shortcode: 'pizza', category: 'food' },
  { char: '🌮', name: 'taco', shortcode: 'taco', category: 'food' },
  { char: '🍟', name: 'fries', shortcode: 'fries', category: 'food' },
  { char: '🍗', name: 'chicken leg', shortcode: 'chicken', category: 'food' },
  { char: '🍚', name: 'rice bowl', shortcode: 'rice', category: 'food' },
  { char: '🍜', name: 'noodles ramen', shortcode: 'ramen', category: 'food' },
  { char: '🍰', name: 'cake birthday dessert', shortcode: 'cake', category: 'food' },
  { char: '🍫', name: 'chocolate', shortcode: 'chocolate', category: 'food' },
  { char: '🍩', name: 'donut', shortcode: 'donut', category: 'food' },
  { char: '☕', name: 'coffee tea morning', shortcode: 'coffee', category: 'food' },
  { char: '🥤', name: 'cup drink soda', shortcode: 'drink', category: 'food' },
  { char: '🧃', name: 'juice box', shortcode: 'juice', category: 'food' },
  { char: '🥂', name: 'cheers toast', shortcode: 'cheers', category: 'food' },

  // Activities & Sports
  { char: '⚽', name: 'soccer football', shortcode: 'soccer', category: 'activities' },
  { char: '🏀', name: 'basketball', shortcode: 'basketball', category: 'activities' },
  { char: '🏈', name: 'football', shortcode: 'football', category: 'activities' },
  { char: '🎾', name: 'tennis', shortcode: 'tennis', category: 'activities' },
  { char: '🎮', name: 'video game controller', shortcode: 'game', category: 'activities' },
  { char: '🎯', name: 'target bullseye goal', shortcode: 'target', category: 'activities' },
  { char: '🏆', name: 'trophy win champion', shortcode: 'trophy', category: 'activities' },
  { char: '🥇', name: 'gold medal first', shortcode: 'medal', category: 'activities' },
  { char: '🎉', name: 'tada party confetti', shortcode: 'tada', category: 'activities' },
  { char: '🎊', name: 'confetti celebration', shortcode: 'confetti', category: 'activities' },
  { char: '🎁', name: 'gift present', shortcode: 'gift', category: 'activities' },
  { char: '🎵', name: 'music note', shortcode: 'music', category: 'activities' },
  { char: '🎧', name: 'headphones audio', shortcode: 'headphones', category: 'activities' },
  { char: '🎬', name: 'movie film clapper', shortcode: 'movie', category: 'activities' },
  { char: '🎨', name: 'art palette paint', shortcode: 'art', category: 'activities' },

  // Travel & Places
  { char: '🌍', name: 'globe earth africa europe', shortcode: 'earth', category: 'travel' },
  { char: '🌎', name: 'globe americas', shortcode: 'globe', category: 'travel' },
  { char: '✈️', name: 'airplane flight travel', shortcode: 'airplane', category: 'travel' },
  { char: '🚀', name: 'rocket launch fast', shortcode: 'rocket', category: 'travel' },
  { char: '🚗', name: 'car drive', shortcode: 'car', category: 'travel' },
  { char: '🚕', name: 'taxi cab', shortcode: 'taxi', category: 'travel' },
  { char: '🚌', name: 'bus', shortcode: 'bus', category: 'travel' },
  { char: '🚆', name: 'train', shortcode: 'train', category: 'travel' },
  { char: '🏠', name: 'home house', shortcode: 'home', category: 'travel' },
  { char: '🏢', name: 'office building', shortcode: 'office', category: 'travel' },
  { char: '📍', name: 'location pin map', shortcode: 'pin', category: 'travel' },
  { char: '🏖️', name: 'beach vacation', shortcode: 'beach', category: 'travel' },

  // Objects & Tech
  { char: '📱', name: 'phone mobile smartphone', shortcode: 'phone', category: 'objects' },
  { char: '💻', name: 'laptop computer work', shortcode: 'laptop', category: 'objects' },
  { char: '⌨️', name: 'keyboard', shortcode: 'keyboard', category: 'objects' },
  { char: '📸', name: 'camera flash photo', shortcode: 'camera', category: 'objects' },
  { char: '🎥', name: 'video camera', shortcode: 'video', category: 'objects' },
  { char: '🎙️', name: 'microphone voice', shortcode: 'mic', category: 'objects' },
  { char: '📞', name: 'telephone call', shortcode: 'call', category: 'objects' },
  { char: '💡', name: 'bulb idea light', shortcode: 'bulb', category: 'objects' },
  { char: '🔒', name: 'lock secure encrypted', shortcode: 'lock', category: 'objects' },
  { char: '🔑', name: 'key password', shortcode: 'key', category: 'objects' },
  { char: '📌', name: 'pushpin pinned', shortcode: 'pushpin', category: 'objects' },
  { char: '📝', name: 'memo note write', shortcode: 'memo', category: 'objects' },
  { char: '📅', name: 'calendar schedule date', shortcode: 'calendar', category: 'objects' },
  { char: '⏰', name: 'alarm clock time', shortcode: 'alarm', category: 'objects' },
  { char: '💰', name: 'money bag cash', shortcode: 'money', category: 'objects' },
  { char: '💳', name: 'credit card pay', shortcode: 'card', category: 'objects' },
  { char: '📦', name: 'package delivery box', shortcode: 'package', category: 'objects' },

  // Symbols & Flags
  { char: '❤️', name: 'red heart love', shortcode: 'heart', category: 'symbols' },
  { char: '🧡', name: 'orange heart', shortcode: 'orange_heart', category: 'symbols' },
  { char: '💛', name: 'yellow heart', shortcode: 'yellow_heart', category: 'symbols' },
  { char: '💚', name: 'green heart', shortcode: 'green_heart', category: 'symbols' },
  { char: '💙', name: 'blue heart', shortcode: 'blue_heart', category: 'symbols' },
  { char: '💜', name: 'purple heart', shortcode: 'purple_heart', category: 'symbols' },
  { char: '🖤', name: 'black heart', shortcode: 'black_heart', category: 'symbols' },
  { char: '🤍', name: 'white heart', shortcode: 'white_heart', category: 'symbols' },
  { char: '💔', name: 'broken heart', shortcode: 'broken_heart', category: 'symbols' },
  { char: '✨', name: 'sparkles magic ai', shortcode: 'sparkles', category: 'symbols' },
  { char: '💯', name: '100 hundred percent', shortcode: '100', category: 'symbols' },
  { char: '✅', name: 'check mark done yes', shortcode: 'check', category: 'symbols' },
  { char: '❌', name: 'cross cancel no', shortcode: 'x', category: 'symbols' },
  { char: '⚠️', name: 'warning alert', shortcode: 'warning', category: 'symbols' },
  { char: '❓', name: 'question mark', shortcode: 'question', category: 'symbols' },
  { char: '❗', name: 'exclamation mark', shortcode: 'exclamation', category: 'symbols' },
  { char: '🔔', name: 'bell notification', shortcode: 'bell', category: 'symbols' },
  { char: '🇳🇬', name: 'nigeria flag ng', shortcode: 'nigeria', category: 'symbols' },
  { char: '🇺🇸', name: 'usa flag us', shortcode: 'usa', category: 'symbols' },
  { char: '🇬🇧', name: 'uk flag gb', shortcode: 'uk', category: 'symbols' },
  { char: '🇬🇭', name: 'ghana flag gh', shortcode: 'ghana', category: 'symbols' },
  { char: '🇰🇪', name: 'kenya flag ke', shortcode: 'kenya', category: 'symbols' },
  { char: '🇿🇦', name: 'south africa flag za', shortcode: 'za', category: 'symbols' },
];

export function applySkinTone(entry: EmojiEntry, toneIndex: number): string {
  if (!entry.skinToneable || toneIndex <= 0 || toneIndex >= SKIN_TONES.length) {
    return entry.char;
  }
  const modifier = SKIN_TONES[toneIndex].modifier;
  // Strip variation selector FE0F before appending Fitzpatrick skin tone modifier
  const base = entry.char.replace(/\uFE0F/g, '');
  return `${base}${modifier}`;
}

export function searchEmojis(query: string, toneIndex = 0): (EmojiEntry & { rendered: string })[] {
  const q = query.trim().replace(/^:/, '').toLowerCase();
  const list = !q
    ? EMOJI_DATABASE
    : EMOJI_DATABASE.filter(
        (e) => e.shortcode.includes(q) || e.name.includes(q),
      );
  return list.map((e) => ({
    ...e,
    rendered: applySkinTone(e, toneIndex),
  }));
}

/**
 * Returns 1..3 if `text` contains exclusively 1 to 3 Unicode emojis (ignoring whitespace),
 * otherwise returns 0 so regular text renders at standard font size.
 */
export function countSoloEmojis(text: string): 0 | 1 | 2 | 3 {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 36) return 0;
  // Reject any plain ASCII letters or digits
  if (/[a-zA-Z0-9]/.test(trimmed)) return 0;

  const withoutSpace = trimmed.replace(/\s+/g, '');
  if (!withoutSpace) return 0;

  let graphemes: string[];
  if (typeof Intl !== 'undefined' && 'Segmenter' in Intl) {
    const seg = new Intl.Segmenter('en', { granularity: 'grapheme' });
    graphemes = Array.from(seg.segment(withoutSpace), (s) => s.segment);
  } else {
    graphemes = Array.from(withoutSpace);
  }

  if (graphemes.length < 1 || graphemes.length > 3) return 0;
  const emojiRegex = /\p{Extended_Pictographic}/u;
  const flagRegex = /^[\u{1F1E6}-\u{1F1FF}]{2}$/u;
  const allEmojis = graphemes.every((g) => emojiRegex.test(g) || flagRegex.test(g));
  if (!allEmojis) return 0;
  return graphemes.length as 1 | 2 | 3;
}
