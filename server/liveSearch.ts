export interface AiReferenceImage {
  title: string;
  imageUrl: string;
  sourceUrl?: string;
  sourceName?: string;
}

export interface LiveSearchSource {
  title: string;
  url: string;
  snippet?: string;
  publishedAt?: string;
  sourceName?: string;
  imageUrl?: string;
}

export interface LiveSearchBundle {
  contextText: string;
  sources: LiveSearchSource[];
  images: AiReferenceImage[];
}

const FETCH_TIMEOUT_MS = 3200;

function decodeHtmlEntities(input: string): string {
  if (!input) return '';
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (_, num: string) => {
      const code = Number(num);
      return Number.isFinite(code) ? String.fromCharCode(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCharCode(code) : '';
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function extractTag(block: string, tagName: string): string {
  const escapedTag = tagName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`<${escapedTag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escapedTag}>`, 'i');
  const m = re.exec(block);
  return m ? decodeHtmlEntities(m[1]) : '';
}

function unwrapBingArticleUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl);
    const inner = parsed.searchParams.get('url');
    if (inner && /^https?:\/\//i.test(inner)) {
      return inner;
    }
  } catch {
    // ignore
  }
  return rawUrl;
}

function normalizeBingNewsImageUrl(rawUrl: string): string {
  if (!rawUrl) return '';
  let clean = rawUrl.trim().replace(/^http:\/\//i, 'https://');
  if (!/^https:\/\//i.test(clean)) return '';
  if (clean.includes('bing.com/th') && !/[?&]w=/.test(clean)) {
    clean += `${clean.includes('?') ? '&' : '?'}w=560&h=320&c=14`;
  }
  return clean;
}

function cleanSearchQuery(raw: string): string {
  return (raw || '')
    .trim()
    .replace(
      /^(please\s+)?(can you\s+)?(could you\s+)?(search(\s+the\s+web|\s+online|\s+google)?(\s+for)?|look\s+up|find(\s+out)?(\s+about)?|check(\s+online)?(\s+for)?|browse(\s+for)?|tell\s+me(\s+about)?|what\s+is(\s+the)?|what\s+are(\s+the)?|who\s+is(\s+the)?|who\s+was(\s+the)?|explain(\s+to\s+me)?|describe|give\s+me(\s+the)?)\s+/i,
      '',
    )
    .replace(/[?!.]+$/g, '')
    .trim();
}

function cleanVisualSubject(raw: string): string {
  return cleanSearchQuery(raw)
    .replace(
      /\b(in\s+detail|clearly|briefly|simply|today|currently|right\s+now|tdy|latest|current|breaking|please)\b/gi,
      ' ',
    )
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeNewsQuery(raw: string): string {
  let cleaned = cleanSearchQuery(raw)
    .replace(
      /\b(check|search|find|get|give\s+me|show\s+me|current|currently|latest|breaking|today'?s|today|tdy|now|right\s+now|update|updates|headlines?|please|what\s+is\s+the)\b/gi,
      ' ',
    )
    .replace(/\s+/g, ' ')
    .trim();

  cleaned = cleaned.replace(/\bnigerian\b/gi, 'Nigeria').trim();
  if (!cleaned) return 'Nigeria news';
  if (!/\bnews\b/i.test(cleaned)) {
    return `${cleaned} news`;
  }
  return cleaned;
}

function normalizeBingImageDedupKey(url: string): string {
  try {
    const parsed = new URL(url);
    const id = parsed.searchParams.get('id');
    if (id) return `bing:${id}`;
  } catch {
    // ignore
  }
  return url;
}

async function isReachableImageUrl(url: string): Promise<boolean> {
  if (!url || !/^https:\/\//i.test(url)) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1400);
  try {
    let res = await fetch(url, {
      method: 'HEAD',
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; FortTranApp/1.0; +https://forttran.app)',
      },
    });
    if (res.status === 405 || res.status === 501) {
      res = await fetch(url, {
        method: 'GET',
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; FortTranApp/1.0; +https://forttran.app)',
          Range: 'bytes=0-1023',
        },
      });
    }
    if (!res.ok) return false;
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    return !contentType || contentType.startsWith('image/');
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

async function verifyLiveImageUrls(images: AiReferenceImage[], limit = 3): Promise<AiReferenceImage[]> {
  if (images.length === 0) return [];
  const candidates = images.slice(0, Math.min(limit + 2, 5));
  const checks = await Promise.all(candidates.map((img) => isReachableImageUrl(img.imageUrl)));
  return candidates.filter((_, idx) => checks[idx]).slice(0, limit);
}

async function fetchWithTimeout(url: string, accept = '*/*', timeoutMs = FETCH_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; FortTranApp/1.0; +https://forttran.app)',
        Accept: accept,
      },
    });
  } finally {
    clearTimeout(timer);
  }
}

function parseRssItems(xml: string, limit: number): LiveSearchSource[] {
  const items: LiveSearchSource[] = [];
  const itemMatches = xml.match(/<item\b[\s\S]*?<\/item>/gi) || [];
  for (const rawItem of itemMatches) {
    if (items.length >= limit) break;
    const title = extractTag(rawItem, 'title');
    const rawLink = extractTag(rawItem, 'link');
    const url = unwrapBingArticleUrl(rawLink);
    const snippet = extractTag(rawItem, 'description');
    const publishedAt = extractTag(rawItem, 'pubDate');
    const sourceName = extractTag(rawItem, 'News:Source') || extractTag(rawItem, 'source');
    const rawImage = extractTag(rawItem, 'News:Image');
    const imageUrl = normalizeBingNewsImageUrl(rawImage);
    if (!title || !url || !/^https?:\/\//i.test(url)) continue;
    items.push({
      title,
      url,
      snippet: snippet && snippet !== title ? snippet.slice(0, 260) : undefined,
      publishedAt: publishedAt || undefined,
      sourceName: sourceName || undefined,
      imageUrl: imageUrl || undefined,
    });
  }
  return items;
}

async function fetchBingWebSearch(query: string, limit = 6): Promise<LiveSearchSource[]> {
  try {
    const url = `https://www.bing.com/search?q=${encodeURIComponent(query)}&format=rss`;
    const res = await fetchWithTimeout(url, 'application/rss+xml, application/xml, text/xml');
    if (!res.ok) return [];
    const xml = await res.text();
    return parseRssItems(xml, limit);
  } catch {
    return [];
  }
}

async function fetchBingNewsRss(query: string, limit = 6): Promise<LiveSearchSource[]> {
  try {
    const url = `https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss`;
    const res = await fetchWithTimeout(url, 'application/rss+xml, application/xml, text/xml');
    if (!res.ok) return [];
    const xml = await res.text();
    return parseRssItems(xml, limit);
  } catch {
    return [];
  }
}

async function fetchGoogleNewsRss(query: string, isNigeriaRelevant: boolean, limit = 6): Promise<LiveSearchSource[]> {
  try {
    const locale = isNigeriaRelevant
      ? 'hl=en-NG&gl=NG&ceid=NG:en'
      : 'hl=en-US&gl=US&ceid=US:en';
    const isBroadNigeriaNews =
      isNigeriaRelevant &&
      /^(nigeria('?s)?(\s+current|\s+latest|\s+breaking|\s+today'?s|\s+tdy)?\s*news|news(\s+in)?\s+nigeria|nigeria\s+headlines)$/i.test(
        query.trim(),
      );
    const url = isBroadNigeriaNews
      ? `https://news.google.com/rss?${locale}`
      : `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&${locale}`;
    const res = await fetchWithTimeout(url, 'application/rss+xml, application/xml, text/xml');
    if (!res.ok) return [];
    const xml = await res.text();
    return parseRssItems(xml, limit);
  } catch {
    return [];
  }
}

async function fetchFxRatesContext(): Promise<string> {
  try {
    const res = await fetchWithTimeout('https://open.er-api.com/v6/latest/USD', 'application/json');
    if (!res.ok) return '';
    const data = (await res.json()) as {
      result?: string;
      time_last_update_utc?: string;
      rates?: Record<string, number>;
    };
    if (data?.result !== 'success' || !data.rates) return '';
    const r = data.rates;
    const pairs = [
      r.NGN ? `1 USD = ${r.NGN.toFixed(2)} NGN` : '',
      r.GBP ? `1 USD = ${r.GBP.toFixed(4)} GBP` : '',
      r.EUR ? `1 USD = ${r.EUR.toFixed(4)} EUR` : '',
      r.CAD ? `1 USD = ${r.CAD.toFixed(4)} CAD` : '',
      r.GHS ? `1 USD = ${r.GHS.toFixed(2)} GHS` : '',
      r.NGN && r.GBP ? `1 GBP ≈ ${(r.NGN / r.GBP).toFixed(2)} NGN` : '',
      r.NGN && r.EUR ? `1 EUR ≈ ${(r.NGN / r.EUR).toFixed(2)} NGN` : '',
    ].filter(Boolean);
    if (pairs.length === 0) return '';
    return `LIVE EXCHANGE RATES (open.er-api.com, updated ${data.time_last_update_utc || 'today'}): ${pairs.join(' | ')}`;
  } catch {
    return '';
  }
}

async function fetchCryptoPricesContext(): Promise<string> {
  try {
    const res = await fetchWithTimeout(
      'https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,solana,binancecoin&vs_currencies=usd,ngn',
      'application/json',
    );
    if (!res.ok) return '';
    const data = (await res.json()) as Record<string, { usd?: number; ngn?: number }>;
    const lines: string[] = [];
    for (const [coin, vals] of Object.entries(data || {})) {
      if (vals?.usd) {
        lines.push(
          `${coin.toUpperCase()}: $${vals.usd.toLocaleString('en-US')}${
            vals.ngn ? ` (₦${vals.ngn.toLocaleString('en-US')})` : ''
          }`,
        );
      }
    }
    if (lines.length === 0) return '';
    return `LIVE CRYPTO PRICES (CoinGecko): ${lines.join(' | ')}`;
  } catch {
    return '';
  }
}

function describeWeatherCode(code?: number): string {
  if (code === undefined || code === null) return 'Unknown';
  if (code === 0) return 'Clear sky';
  if (code <= 3) return 'Partly cloudy';
  if (code <= 48) return 'Foggy';
  if (code <= 57) return 'Drizzle';
  if (code <= 67) return 'Rain';
  if (code <= 77) return 'Snow';
  if (code <= 82) return 'Rain showers';
  if (code >= 95) return 'Thunderstorm';
  return 'Mixed conditions';
}

async function fetchWeatherContext(prompt: string): Promise<string> {
  try {
    const cityMatch = /\b(?:weather|forecast|temperature|rain)\s+(?:in|for|at)\s+([a-zA-Z\s-]{2,30})/i.exec(
      prompt,
    );
    const city = (cityMatch?.[1] || 'Lagos').trim();
    const geoRes = await fetchWithTimeout(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`,
      'application/json',
    );
    if (!geoRes.ok) return '';
    const geoJson = (await geoRes.json()) as {
      results?: Array<{ name: string; country?: string; latitude: number; longitude: number }>;
    };
    const loc = geoJson.results?.[0];
    if (!loc) return '';

    const wxRes = await fetchWithTimeout(
      `https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m&timezone=auto`,
      'application/json',
    );
    if (!wxRes.ok) return '';
    const wxJson = (await wxRes.json()) as {
      current?: {
        time?: string;
        temperature_2m?: number;
        relative_humidity_2m?: number;
        weather_code?: number;
        wind_speed_10m?: number;
      };
    };
    const cur = wxJson.current;
    if (!cur) return '';
    return `LIVE WEATHER (Open-Meteo for ${loc.name}${loc.country ? `, ${loc.country}` : ''} at ${cur.time || 'now'}): ${cur.temperature_2m}°C, ${describeWeatherCode(cur.weather_code)}, humidity ${cur.relative_humidity_2m}%, wind ${cur.wind_speed_10m} km/h.`;
  } catch {
    return '';
  }
}

async function fetchWikipediaSummary(query: string): Promise<LiveSearchSource[]> {
  try {
    const res = await fetchWithTimeout(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(query)}&format=json&srlimit=3`,
      'application/json',
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      query?: { search?: Array<{ title?: string; snippet?: string }> };
    };
    return (data.query?.search || [])
      .filter((item) => item.title)
      .map((item) => ({
        title: `${item.title} - Wikipedia`,
        url: `https://en.wikipedia.org/wiki/${encodeURIComponent((item.title || '').replace(/\s+/g, '_'))}`,
        snippet: decodeHtmlEntities(item.snippet || ''),
        sourceName: 'Wikipedia',
      }));
  } catch {
    return [];
  }
}

function isNewsVisualPrompt(prompt: string): boolean {
  return /\b(news|headline|headlines|breaking|current\s+events|what\s+happened|trending|match\s+result|afcon|champions\s+league|premier\s+league|world\s+cup)\b/i.test(
    prompt,
  );
}

export function shouldFetchVisualReferenceImages(prompt: string, mode: string): boolean {
  if (mode !== 'chat') return false;
  const clean = (prompt || '').trim();
  if (clean.length < 4 || clean.length > 220) return false;

  // 1. Always skip greetings, small talk, and meta AI conversation
  if (
    /^(hi|hello|hey|yo|sup|how\s+are\s+you|how\s+far|what's\s+up|good\s*(morning|afternoon|evening|night)|thanks|thank\s*you|ok|okay|bye|who\s+are\s+you|what\s+can\s+you\s+do)\b/i.test(
      clean,
    )
  ) {
    return false;
  }

  // 2. Always skip numbers, FX rates, crypto, weather, math, and unit conversions
  if (
    /\b(exchange\s+rate|usd\s+to\s+naira|dollar\s+to\s+naira|naira\s+rate|convert\s+\d+|calculate|solve|equation|percentage|bitcoin\s+price|crypto\s+price|weather|forecast|temperature|humidity|rain\s+today|salary|tax|loan|interest\s+rate)\b/i.test(
      clean,
    )
  ) {
    return false;
  }

  // 3. Always skip coding, writing, drafting, advice, planning, medical/legal, and abstract prompts
  if (
    /\b(write\s+(a|an|me)|draft|compose|email|letter|essay|speech|poem|story|joke|advice|tips|business\s+plan|interview|cv|resume|study|exam|jamb|waec|nysc|symptoms|treatment|medication|dosage|legal|lawsuit|contract|visa\s+requirements|meaning\s+of|synonym|antonym|grammar|forttran|fortran)\b/i.test(
      clean,
    )
  ) {
    return false;
  }

  // 4. Current news / headlines genuinely benefit from article photos
  if (isNewsVisualPrompt(clean)) {
    return true;
  }

  // 5. Explicit visual curiosity ("what does X look like", "photo of X", "show me X")
  if (
    /\b(what\s+does\b[\s\S]{1,40}\blook\s+like|photo\s+of|picture\s+of|image\s+of|show\s+me\s+(a|an|the)?|appearance\s+of|flag\s+of|logo\s+of)\b/i.test(
      clean,
    )
  ) {
    return true;
  }

  // 6. Real-world culinary, landmark, geographical, person, wildlife, astronomy, or product subjects
  const hasVisualEntitySignal =
    /\b(who\s+(is|was)|tell\s+me\s+about|describe|what\s+is\s+(a|an|the))\b/i.test(clean);
  const hasConcreteVisualDomain =
    /\b(jollof|suya|egusi|amala|pounded\s+yam|akara|puff\s+puff|moi\s+moi|pizza|burger|dish|food|fruit|meal|cook|recipe|city|country|capital|island|bridge|waterfall|mountain|rock|lake|river|stadium|airport|palace|tower|monument|landmark|museum|mosque|church|beach|forest|animal|bird|snake|lion|elephant|pangolin|eagle|fish|tree|flower|planet|galaxy|volcano|president|governor|king|queen|singer|musician|actor|footballer|athlete|iphone|phone|car|aircraft|train|ship|camera|refinery)\b/i.test(
      clean,
    );

  if (hasConcreteVisualDomain) {
    return true;
  }

  // Allow clear entity lookups ("who is <Name>", "tell me about <Place/Thing>") as long as it's not a "how do I / why" question
  if (
    hasVisualEntitySignal &&
    !/\b(how\s+(do|can|to)|why\s+(do|does|is|are)|should\s+i)\b/i.test(clean)
  ) {
    return true;
  }

  // Allow short standalone noun-phrase lookups (1-4 words, e.g. "Olumo Rock", "Victoria Island Lagos")
  const words = clean.replace(/[^\w\s-]/g, ' ').trim().split(/\s+/).filter(Boolean);
  if (
    words.length >= 1 &&
    words.length <= 4 &&
    !/\b(how|why|when|should|can|could|would|please|help|do|does|did|is|are|was|were)\b/i.test(clean)
  ) {
    return true;
  }

  return false;
}

const IMAGE_QUERY_STOPWORDS = new Set([
  'the',
  'and',
  'for',
  'with',
  'from',
  'that',
  'this',
  'what',
  'when',
  'where',
  'how',
  'who',
  'why',
  'about',
  'tell',
  'explain',
  'describe',
  'show',
  'give',
  'current',
  'latest',
  'today',
  'tdy',
  'news',
  'headlines',
  'search',
  'find',
  'check',
  'please',
  'does',
  'look',
  'like',
  'work',
  'mean',
  'history',
  'facts',
]);

async function fetchWikipediaReferenceImages(query: string, limit = 2): Promise<AiReferenceImage[]> {
  const subject = cleanVisualSubject(query);
  if (!subject || subject.length < 2) return [];

  const tokens = subject
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !IMAGE_QUERY_STOPWORDS.has(t));

  const wantsGraphic = /\b(logo|flag|coat\s+of\s+arms|emblem|seal|map)\b/i.test(query);

  try {
    const res = await fetchWithTimeout(
      `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(subject)}&gsrlimit=6&prop=pageimages|info&pithumbsize=520&inprop=url&format=json`,
      'application/json',
      2200,
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      query?: {
        pages?: Record<
          string,
          {
            title?: string;
            fullurl?: string;
            index?: number;
            thumbnail?: { source?: string; width?: number; height?: number };
          }
        >;
      };
    };

    const pages = Object.values(data.query?.pages || {});
    const scored: { score: number; item: AiReferenceImage }[] = [];

    for (const p of pages) {
      const title = (p.title || '').trim();
      const thumb = (p.thumbnail?.source || '').trim();
      const width = p.thumbnail?.width ?? 0;
      const height = p.thumbnail?.height ?? 0;
      if (!title || !thumb || !/^https:\/\//i.test(thumb)) continue;
      if (/disambiguation|^list of\b/i.test(title)) continue;
      if (width > 0 && width < 180) continue;
      if (height > 0 && height < 120) continue;
      if (width > 0 && height > 0) {
        const aspect = width / height;
        if (aspect < 0.45 || aspect > 2.8) continue;
      }
      if (/\.gif(\?|$)/i.test(thumb)) continue;

      const lowerTitle = title.toLowerCase();
      const lowerThumb = thumb.toLowerCase();
      if (!wantsGraphic) {
        if (/\.svg\.png(\?|$)/i.test(lowerThumb)) continue;
        if (
          /(flag_of_|coat_of_arms|locator_map|blank_map|diagram|chart|icon|commons-logo|question_book|ambox)/i.test(
            lowerThumb,
          )
        ) {
          continue;
        }
      }
      if (/^(19|20)\d\d\b/.test(lowerTitle) && !query.includes(lowerTitle.slice(0, 4))) {
        continue;
      }

      let matchedTokens = 0;
      for (const tok of tokens) {
        if (lowerTitle.includes(tok)) matchedTokens += 1;
      }
      if (tokens.length > 0 && matchedTokens === 0) continue;
      if (tokens.length >= 2 && matchedTokens < Math.ceil(tokens.length * 0.6)) continue;

      const exactBonus =
        lowerTitle === subject.toLowerCase()
          ? 12
          : lowerTitle.includes(subject.toLowerCase())
            ? 5
            : 0;
      const orderBonus = Math.max(0, 6 - (p.index ?? 5)) * 0.25;

      scored.push({
        score: exactBonus + matchedTokens * 2.5 + orderBonus,
        item: {
          title,
          imageUrl: thumb,
          sourceUrl: p.fullurl,
          sourceName: 'Wikipedia',
        },
      });
    }

    if (scored.length === 0) return [];
    scored.sort((a, b) => b.score - a.score);
    const topScore = scored[0].score;
    // Keep only crisp high-confidence matches; avoid padding an exact subject with weak neighbors
    const tight = scored.filter((s) => s.score >= topScore - 3);
    return tight.slice(0, limit).map((s) => s.item);
  } catch {
    return [];
  }
}

export async function fetchReferenceImagesOnly(userPrompt: string, mode = 'chat'): Promise<AiReferenceImage[]> {
  if (!shouldFetchVisualReferenceImages(userPrompt, mode)) {
    return [];
  }
  const isNewsLike = isNewsVisualPrompt(userPrompt);
  const cleanedQuery = cleanSearchQuery(userPrompt) || userPrompt.trim();

  if (isNewsLike) {
    const newsItems = await fetchBingNewsRss(normalizeNewsQuery(userPrompt), 6);
    const seenKeys = new Set<string>();
    const rawImages: AiReferenceImage[] = [];
    for (const n of newsItems) {
      if (!n.imageUrl) continue;
      const dedupKey = normalizeBingImageDedupKey(n.imageUrl);
      if (seenKeys.has(dedupKey)) continue;
      seenKeys.add(dedupKey);
      rawImages.push({
        title: n.title,
        imageUrl: n.imageUrl,
        sourceUrl: n.url,
        sourceName: n.sourceName || 'News',
      });
      if (rawImages.length >= 4) break;
    }
    return verifyLiveImageUrls(rawImages, 3);
  }

  const wikiImages = await fetchWikipediaReferenceImages(cleanedQuery, 2);
  return verifyLiveImageUrls(wikiImages, 2);
}

function isRelevantSource(item: LiveSearchSource, query: string): boolean {
  const stopWords = new Set([
    'the',
    'and',
    'for',
    'what',
    'when',
    'where',
    'how',
    'who',
    'current',
    'latest',
    'today',
    'tdy',
    'live',
    'now',
    'news',
    'rate',
    'price',
    'search',
    'find',
  ]);
  const tokens = query
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !stopWords.has(w));
  if (tokens.length === 0) return true;
  const hay = `${item.title} ${item.snippet || ''} ${item.sourceName || ''}`.toLowerCase();
  return tokens.some((t) => hay.includes(t));
}

export async function fetchLiveWebSearch(userPrompt: string): Promise<LiveSearchBundle> {
  const cleanedQuery = cleanSearchQuery(userPrompt) || userPrompt.trim();
  const lower = userPrompt.toLowerCase();

  const isNewsLike = isNewsVisualPrompt(userPrompt);
  const isNigeriaRelevant =
    /\b(nigeria|nigerian|lagos|abuja|naira|ngn|cbn|tinubu|jamb|waec|neco|nysc|nepa|phcn|efcc|nnpc|super eagles)\b/i.test(
      lower,
    );
  const isFxLike =
    /\b(dollar|usd|ngn|naira|eur|euro|gbp|pound|cedi|exchange|rate|rates|fx|currency|convert)\b/i.test(
      lower,
    );
  const isCryptoLike =
    /\b(bitcoin|btc|eth|ethereum|solana|sol|bnb|crypto|cryptocurrency)\b/i.test(lower);
  const isWeatherLike =
    /\b(weather|forecast|temperature|rain|humidity)\b/i.test(lower);

  const allowVisualImages = shouldFetchVisualReferenceImages(userPrompt, 'chat');
  const bingNewsQuery = isNewsLike ? normalizeNewsQuery(userPrompt) : cleanedQuery;

  const [googleNewsItems, bingNewsItems, rawWebItems, fxText, cryptoText, weatherText, wikiImages] =
    await Promise.all([
      isNewsLike ? fetchGoogleNewsRss(cleanedQuery, isNigeriaRelevant, 5) : Promise.resolve([]),
      isNewsLike ? fetchBingNewsRss(bingNewsQuery, 6) : Promise.resolve([]),
      fetchBingWebSearch(cleanedQuery, 6),
      isFxLike ? fetchFxRatesContext() : Promise.resolve(''),
      isCryptoLike ? fetchCryptoPricesContext() : Promise.resolve(''),
      isWeatherLike ? fetchWeatherContext(userPrompt) : Promise.resolve(''),
      allowVisualImages && !isNewsLike
        ? fetchWikipediaReferenceImages(cleanedQuery, 2)
        : Promise.resolve([]),
    ]);

  const webItems = rawWebItems.filter((item) => isRelevantSource(item, cleanedQuery));

  let combinedSources: LiveSearchSource[] = [];
  const seenUrls = new Set<string>();
  const addUnique = (list: LiveSearchSource[]) => {
    for (const item of list) {
      const key = item.url.trim();
      if (!key || seenUrls.has(key)) continue;
      seenUrls.add(key);
      combinedSources.push(item);
    }
  };

  if (fxText) {
    addUnique([
      {
        title: 'ExchangeRate-API Live USD Exchange Rates',
        url: 'https://open.er-api.com/v6/latest/USD',
        sourceName: 'ExchangeRate-API',
      },
    ]);
  }
  if (cryptoText) {
    addUnique([
      {
        title: 'CoinGecko Live Cryptocurrency Prices',
        url: 'https://www.coingecko.com/',
        sourceName: 'CoinGecko',
      },
    ]);
  }
  if (weatherText) {
    addUnique([
      {
        title: 'Open-Meteo Live Weather Forecast',
        url: 'https://open-meteo.com/',
        sourceName: 'Open-Meteo',
      },
    ]);
  }

  if (isNewsLike) {
    // Prefer direct Bing News publisher URLs with thumbnails first, plus Google News Nigeria RSS
    addUnique(bingNewsItems);
    addUnique(googleNewsItems);
    addUnique(webItems);
  } else {
    addUnique(webItems);
    addUnique(bingNewsItems);
    addUnique(googleNewsItems);
  }

  if (combinedSources.length === 0 && !fxText && !cryptoText && !weatherText) {
    const wikiItems = await fetchWikipediaSummary(cleanedQuery);
    addUnique(wikiItems);
  }

  combinedSources = combinedSources.slice(0, 8);

  // Collect reasonable, verified, deduplicated reference images (never pad news with Wikipedia charts)
  let images: AiReferenceImage[] = [];
  if (allowVisualImages) {
    const seenImgKeys = new Set<string>();
    const rawCandidates: AiReferenceImage[] = [];
    for (const src of combinedSources) {
      if (!src.imageUrl) continue;
      const dedupKey = normalizeBingImageDedupKey(src.imageUrl);
      if (seenImgKeys.has(dedupKey)) continue;
      seenImgKeys.add(dedupKey);
      rawCandidates.push({
        title: src.title,
        imageUrl: src.imageUrl,
        sourceUrl: src.url,
        sourceName: src.sourceName || 'News',
      });
      if (rawCandidates.length >= 4) break;
    }
    if (!isNewsLike && rawCandidates.length === 0) {
      for (const w of wikiImages) {
        const dedupKey = normalizeBingImageDedupKey(w.imageUrl);
        if (!seenImgKeys.has(dedupKey)) {
          seenImgKeys.add(dedupKey);
          rawCandidates.push(w);
        }
        if (rawCandidates.length >= 2) break;
      }
    }
    images = await verifyLiveImageUrls(rawCandidates, isNewsLike ? 3 : 2);
  }

  const sections: string[] = [];
  const nowUtc = new Date().toUTCString();
  sections.push(`VERIFIED LIVE WEB SEARCH & DATA RESULTS (Fetched at ${nowUtc}):`);
  sections.push(
    'Instructions for answering: Use the verified live results below to answer the user directly and accurately in clear plain English. Mention outlet names naturally (e.g., "according to Africanews") without pasting raw or shortened URLs or 【1】 tags in prose, because verified source links and reference images will be shown cleanly below your answer.',
  );

  if (fxText) sections.push(fxText);
  if (cryptoText) sections.push(cryptoText);
  if (weatherText) sections.push(weatherText);

  if (combinedSources.length > 0) {
    sections.push('Live Search Results:');
    combinedSources.forEach((src, i) => {
      const metaParts = [src.sourceName, src.publishedAt].filter(Boolean).join(' · ');
      const metaLabel = metaParts ? ` (${metaParts})` : '';
      const snippetPart = src.snippet ? ` — ${src.snippet}` : '';
      sections.push(`[${i + 1}] ${src.title}${metaLabel}${snippetPart}\nURL: ${src.url}`);
    });
  }

  if (!fxText && !cryptoText && !weatherText && combinedSources.length === 0) {
    return { contextText: '', sources: [], images };
  }

  return {
    contextText: sections.join('\n'),
    sources: combinedSources.slice(0, 4),
    images,
  };
}
