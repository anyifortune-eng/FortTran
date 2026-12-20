import { useState, type ReactNode } from 'react';
import { Check, Copy, ExternalLink, Globe, Image as ImageIcon } from 'lucide-react';
import { getProxiedImageUrl } from '../../lib/imageProxy';
import { sanitizeSafeUrl } from '../../lib/sanitize';
import type { AiReferenceImage } from '../../services/aiService';

interface AiMarkdownRendererProps {
  text: string;
  isUser?: boolean;
  isStreaming?: boolean;
  references?: AiReferenceImage[];
  showLinkPreviews?: boolean;
  onInspectImage?: (img: AiReferenceImage) => void;
}

interface ExtractedSource {
  title: string;
  url: string;
  publisher?: string;
  domain: string;
}

function getHostname(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return 'source';
  }
}

function splitHeadlineAndPublisher(rawTitle: string, url: string): {
  headline: string;
  publisher?: string;
  domain: string;
} {
  const domain = getHostname(url);
  const cleaned = rawTitle.replace(/\s+/g, ' ').trim();
  const dashSplit = /^([\s\S]+?)\s+[-–—|]\s+([^–—|]{2,52})$/.exec(cleaned);
  if (dashSplit && dashSplit[1].length >= 14) {
    return {
      headline: dashSplit[1].trim(),
      publisher: dashSplit[2].trim(),
      domain,
    };
  }
  return {
    headline: cleaned || domain,
    domain,
  };
}

function formatCompactUrlLabel(url: string): string {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./i, '');
    const cleanPath = parsed.pathname === '/' ? '' : parsed.pathname;
    const combined = `${host}${cleanPath}`;
    if (combined.length <= 36) return combined;
    return `${host}${cleanPath.slice(0, 14)}…`;
  } catch {
    return url.length > 36 ? `${url.slice(0, 33)}…` : url;
  }
}

function stripBracketNoise(segment: string): string {
  return segment.replace(/【\d+(?:†[^】]*)?】/g, '');
}

function stripTrailingUrlPunctuation(rawUrl: string): { url: string; trailing: string } {
  let url = rawUrl;
  let trailing = '';
  while (url.length > 0) {
    const ch = url[url.length - 1];
    if (/[.,;:!?]/.test(ch)) {
      trailing = ch + trailing;
      url = url.slice(0, -1);
      continue;
    }
    if (ch === ')') {
      const opens = (url.match(/\(/g) || []).length;
      const closes = (url.match(/\)/g) || []).length;
      if (closes > opens) {
        trailing = ch + trailing;
        url = url.slice(0, -1);
        continue;
      }
    }
    break;
  }
  return { url, trailing };
}

function renderInlineFormatting(
  line: string,
  keyPrefix: string,
  depth = 0,
  showLinkPreviews = true,
): ReactNode[] {
  if (depth > 3) return [line];
  const cleanLine = stripBracketNoise(line);
  const tokens: ReactNode[] = [];
  const linkClass = showLinkPreviews
    ? 'inline cursor-pointer px-1.5 py-0.5 mx-0.5 rounded-md bg-[var(--accent-soft)] border border-[var(--accent)]/35 text-[var(--accent-text)] font-semibold underline decoration-[var(--accent)] underline-offset-2 hover:bg-[var(--accent)]/20 transition-colors [overflow-wrap:anywhere] break-words'
    : 'inline cursor-pointer text-[var(--accent-text)] underline underline-offset-2 hover:opacity-80 [overflow-wrap:anywhere] break-words';
  // Match ![alt](url), [label](url), bare https://... URL, `inline code`, **bold**, or *italic*
  const pattern =
    /(!?\[[^\]\n]+\]\(https?:\/\/(?:[^\s()]+|\([^\s()]*\))+\)|https?:\/\/[^\s<>]+|`[^`]+`|\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = pattern.exec(cleanLine)) !== null) {
    if (match.index > lastIdx) {
      tokens.push(cleanLine.slice(lastIdx, match.index));
    }
    const raw = match[0];

    if (raw.startsWith('![') && raw.includes('](')) {
      const imgMatch = /^!\[([^\]\n]*)\]\((https?:\/\/(?:[^\s()]+|\([^\s()]*\))+)\)$/.exec(raw);
      const safeHref = imgMatch ? sanitizeSafeUrl(imgMatch[2]) : '';
      if (imgMatch && safeHref) {
        tokens.push(
          <a
            key={`${keyPrefix}_imglnk_${idx++}`}
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className={linkClass}
          >
            <span>{imgMatch[1] || 'View image'}</span>
            {showLinkPreviews && (
              <ExternalLink className="inline-block w-3 h-3 ml-1 -mt-0.5 align-middle opacity-85" />
            )}
          </a>,
        );
      }
    } else if (raw.startsWith('[') && raw.includes('](')) {
      const mdLink = /^\[([^\]\n]+)\]\((https?:\/\/(?:[^\s()]+|\([^\s()]*\))+)\)$/.exec(raw);
      const safeHref = mdLink ? sanitizeSafeUrl(mdLink[2]) : '';
      if (mdLink && safeHref) {
        tokens.push(
          <a
            key={`${keyPrefix}_lnk_${idx++}`}
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className={linkClass}
          >
            <span>{mdLink[1]}</span>
            {showLinkPreviews && (
              <ExternalLink className="inline-block w-3 h-3 ml-1 -mt-0.5 align-middle opacity-85" />
            )}
          </a>,
        );
      } else {
        tokens.push(raw);
      }
    } else if (raw.startsWith('http://') || raw.startsWith('https://')) {
      const { url: trimmedUrl, trailing: trailingPunct } = stripTrailingUrlPunctuation(raw);
      const safeHref = sanitizeSafeUrl(trimmedUrl);
      if (safeHref) {
        tokens.push(
          <a
            key={`${keyPrefix}_url_${idx++}`}
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            title={safeHref}
            className={linkClass}
          >
            <span>{formatCompactUrlLabel(safeHref)}</span>
            {showLinkPreviews && (
              <ExternalLink className="inline-block w-3 h-3 ml-1 -mt-0.5 align-middle opacity-85" />
            )}
          </a>,
        );
        if (trailingPunct) {
          tokens.push(trailingPunct);
        }
      } else {
        tokens.push(raw);
      }
    } else if (raw.startsWith('`') && raw.endsWith('`')) {
      tokens.push(
        <code
          key={`${keyPrefix}_c_${idx++}`}
          className="px-1.5 py-0.5 rounded-md bg-black/10 dark:bg-white/15 font-mono text-[13px] [overflow-wrap:anywhere]"
        >
          {raw.slice(1, -1)}
        </code>,
      );
    } else if (raw.startsWith('**') && raw.endsWith('**')) {
      tokens.push(
        <strong key={`${keyPrefix}_b_${idx++}`} className="font-semibold">
          {renderInlineFormatting(raw.slice(2, -2), `${keyPrefix}_bi_${idx}`, depth + 1, showLinkPreviews)}
        </strong>,
      );
    } else if (raw.startsWith('*') && raw.endsWith('*')) {
      tokens.push(
        <em key={`${keyPrefix}_i_${idx++}`} className="italic">
          {renderInlineFormatting(raw.slice(1, -1), `${keyPrefix}_ii_${idx}`, depth + 1, showLinkPreviews)}
        </em>,
      );
    } else {
      tokens.push(raw);
    }
    lastIdx = match.index + raw.length;
  }

  if (lastIdx < cleanLine.length) {
    tokens.push(cleanLine.slice(lastIdx));
  }
  return tokens;
}

function parseSourceLine(trimmed: string): ExtractedSource | null {
  const cleanedLine = trimmed.replace(/^(?:(?:[-*•]|\d+\.)\s+)/, '').trim();
  if (!cleanedLine) return null;

  // 1. Any markdown link [Label](https://...) on the line (even with bolding, prefix, or publisher suffix)
  const mdRegex = /\[([^\]\n]+)\]\((https?:\/\/(?:[^\s()]+|\([^\s()]*\))+)\)/;
  const mdMatch = mdRegex.exec(cleanedLine);
  if (mdMatch) {
    const safeHref = sanitizeSafeUrl(mdMatch[2]);
    if (!safeHref) return null;

    const rawLabel = mdMatch[1].replace(/\*\*/g, '').trim();
    const before = cleanedLine
      .slice(0, mdMatch.index)
      .replace(/\*\*/g, '')
      .replace(/[:\-–—|(\s]+$/, '')
      .trim();
    const after = cleanedLine
      .slice(mdMatch.index + mdMatch[0].length)
      .replace(/\*\*/g, '')
      .replace(/^[\s:\-–—|·•()]+/, '')
      .replace(/[)]+$/, '')
      .trim();

    const isGenericLabel = /^(source|link|read more|article|here|view|open|full story)$/i.test(rawLabel);
    const meta = splitHeadlineAndPublisher(
      isGenericLabel && before ? before : rawLabel,
      safeHref,
    );
    const publisher = meta.publisher || (after || (isGenericLabel ? rawLabel : before) || undefined);

    return {
      title: meta.headline,
      publisher: publisher && publisher !== meta.headline ? publisher : undefined,
      domain: meta.domain,
      url: safeHref,
    };
  }

  // 2. Any bare URL on the line (optionally preceded by a headline/label)
  const urlMatch = /(https?:\/\/[^\s<>]+)/.exec(cleanedLine);
  if (urlMatch) {
    const { url: rawCleanUrl } = stripTrailingUrlPunctuation(urlMatch[1]);
    const safeHref = sanitizeSafeUrl(rawCleanUrl);
    if (!safeHref) return null;

    const domain = getHostname(safeHref);
    const before = cleanedLine
      .slice(0, urlMatch.index)
      .replace(/\*\*/g, '')
      .replace(/[:\-–—|(\s]+$/, '')
      .trim();

    if (before && before.length >= 2) {
      const meta = splitHeadlineAndPublisher(before, safeHref);
      return {
        title: meta.headline,
        publisher: meta.publisher,
        domain: meta.domain,
        url: safeHref,
      };
    }

    return {
      title: domain,
      domain,
      url: safeHref,
    };
  }

  return null;
}

export function extractSourcesSection(rawText: string): {
  bodyText: string;
  sources: ExtractedSource[];
} {
  const headerRegex =
    /(?:^|\n)[ \t]*(?:\*\*(?:Verified\s+|Related\s+)?(?:Sources(?:\s*&\s*Links)?|References)(?::)?\*\*|#{1,3}[ \t]*(?:Verified\s+|Related\s+)?(?:Sources(?:\s*&\s*Links)?|References)(?::)?|(?:Verified\s+|Related\s+)?(?:Sources(?:\s*&\s*Links)?|References):)[ \t]*(?:\n|$)/i;
  const match = headerRegex.exec(rawText);
  if (!match) {
    return { bodyText: rawText, sources: [] };
  }

  const beforeHeader = rawText.slice(0, match.index).trimEnd();
  const afterHeader = rawText.slice(match.index + match[0].length);
  const lines = afterHeader.split('\n');

  const sources: ExtractedSource[] = [];
  const seenUrls = new Set<string>();
  const remainingLines: string[] = [];
  let stillInSourceList = true;

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (!stillInSourceList) remainingLines.push(line);
      continue;
    }

    if (stillInSourceList) {
      const parsed = parseSourceLine(trimmed);
      if (parsed) {
        if (!seenUrls.has(parsed.url)) {
          seenUrls.add(parsed.url);
          sources.push(parsed);
        }
        continue;
      }

      // Stop collecting only if this looks like a real trailing paragraph rather than a bulleted label
      if (!/^[-*•]\s+/.test(trimmed)) {
        stillInSourceList = false;
      } else {
        remainingLines.push(line);
        continue;
      }
    }

    remainingLines.push(line);
  }

  if (sources.length === 0) {
    return { bodyText: rawText, sources: [] };
  }

  const tail = remainingLines.join('\n').trim();
  const bodyText = tail ? `${beforeHeader}\n\n${tail}` : beforeHeader;
  return { bodyText, sources };
}

function ReferenceImagesStrip({
  references,
  onInspectImage,
}: {
  references?: AiReferenceImage[];
  onInspectImage?: (img: AiReferenceImage) => void;
}) {
  // 0 = proxied URL, 1 = direct URL fallback, 2 = failed (hidden)
  const [stageByUrl, setStageByUrl] = useState<Record<string, number>>({});
  if (!references || references.length === 0) return null;

  const valid = references.filter(
    (item) =>
      item.imageUrl &&
      (stageByUrl[item.imageUrl] ?? 0) < 2 &&
      Boolean(sanitizeSafeUrl(item.imageUrl)),
  );
  if (valid.length === 0) return null;

  const gridColsClass =
    valid.length === 1
      ? 'grid-cols-1 max-w-sm'
      : valid.length === 2
        ? 'grid-cols-1 sm:grid-cols-2'
        : 'grid-cols-1 sm:grid-cols-3';

  return (
    <div className="mt-3 pt-2.5 border-t border-[var(--border-hairline)] w-full min-w-0">
      <div className="flex items-center gap-1.5 mb-2">
        <ImageIcon className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
        <span className="text-xs font-semibold text-[var(--text-primary)]">Reference photos</span>
        <span className="text-xs text-[var(--text-muted)] font-mono-tabular">
          · {valid.length}
        </span>
      </div>

      <div className={`grid ${gridColsClass} gap-2 w-full min-w-0`}>
        {valid.map((item) => {
          const safeImg = sanitizeSafeUrl(item.imageUrl);
          const safeSource = item.sourceUrl ? sanitizeSafeUrl(item.sourceUrl) : '';
          if (!safeImg) return null;
          const stage = stageByUrl[item.imageUrl] ?? 0;
          const displaySrc = stage === 0 ? getProxiedImageUrl(safeImg) : safeImg;

          const cardInner = (
            <>
              <img
                src={displaySrc}
                alt={item.title}
                referrerPolicy="no-referrer"
                loading="lazy"
                onError={() =>
                  setStageByUrl((prev) => {
                    const current = prev[item.imageUrl] ?? 0;
                    const next =
                      current === 0 && displaySrc !== safeImg ? 1 : 2;
                    return { ...prev, [item.imageUrl]: next };
                  })
                }
                className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent p-2.5 flex flex-col justify-end">
                <p className="text-[11px] font-semibold text-white leading-snug line-clamp-2 [overflow-wrap:anywhere]">
                  {item.title}
                </p>
                {item.sourceName && (
                  <p className="text-[10px] text-white/80 truncate mt-0.5">{item.sourceName}</p>
                )}
              </div>
            </>
          );

          if (onInspectImage) {
            return (
              <button
                key={item.imageUrl}
                type="button"
                onClick={() => onInspectImage(item)}
                className="group relative aspect-[16/10] w-full min-w-0 rounded-xl overflow-hidden border border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-left cursor-pointer"
              >
                {cardInner}
              </button>
            );
          }

          return (
            <a
              key={item.imageUrl}
              href={safeSource || safeImg}
              target="_blank"
              rel="noopener noreferrer"
              className="group relative block aspect-[16/10] w-full min-w-0 rounded-xl overflow-hidden border border-[var(--border-hairline)] bg-[var(--surface-subtle)] text-left cursor-pointer"
            >
              {cardInner}
            </a>
          );
        })}
      </div>
    </div>
  );
}

export function VerifiedSourcesGrid({
  sources,
  compact = false,
}: {
  sources: ExtractedSource[];
  compact?: boolean;
}) {
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);
  const validSources = sources
    .map((src) => ({ ...src, safeUrl: sanitizeSafeUrl(src.url) }))
    .filter((src): src is ExtractedSource & { safeUrl: string } => Boolean(src.safeUrl));

  if (validSources.length === 0) return null;

  const handleCopyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(url);
      window.setTimeout(() => setCopiedUrl((curr) => (curr === url ? null : curr)), 1600);
    } catch {
      // ignore clipboard errors in restricted contexts
    }
  };

  if (compact) {
    return (
      <div className="mt-2.5 pt-2 border-t border-[var(--border-hairline)] w-full min-w-0 space-y-1">
        <p className="text-[11px] font-semibold text-[var(--text-muted)]">Sources</p>
        <ul className="space-y-1 text-xs min-w-0">
          {validSources.map((src, idx) => (
            <li key={src.safeUrl} className="min-w-0 truncate">
              <a
                href={src.safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[var(--accent-text)] underline underline-offset-2 hover:opacity-80 [overflow-wrap:anywhere]"
              >
                {idx + 1}. {src.title}
              </a>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div className="mt-3 pt-2.5 border-t border-[var(--border-hairline)] w-full min-w-0 relative z-10">
      <div className="flex items-center gap-1.5 mb-2">
        <Globe className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
        <span className="text-xs font-semibold text-[var(--text-primary)]">Sources</span>
        <span className="text-xs text-[var(--text-muted)] font-mono-tabular">
          · {validSources.length} {validSources.length === 1 ? 'link' : 'links'}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full min-w-0">
        {validSources.map((src, idx) => (
          <div
            key={src.safeUrl}
            className="group flex items-stretch w-full min-w-0 overflow-hidden rounded-xl bg-[var(--accent-soft)]/55 hover:bg-[var(--accent-soft)] border border-[var(--accent)]/25 hover:border-[var(--accent)]/55 transition-colors"
          >
            <a
              href={src.safeUrl}
              target="_blank"
              rel="noopener noreferrer"
              title={`Open ${src.safeUrl}`}
              className="flex items-start gap-2.5 flex-1 min-w-0 p-2.5 text-left cursor-pointer no-underline"
            >
              <span className="w-6 h-6 rounded-lg bg-[var(--accent)] text-white text-[11px] font-semibold font-mono-tabular flex items-center justify-center shrink-0 mt-0.5">
                {idx + 1}
              </span>
              <div className="min-w-0 flex-1 overflow-hidden">
                <p className="text-[12.5px] font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-text)] leading-snug line-clamp-2 [overflow-wrap:anywhere] transition-colors">
                  {src.title}
                </p>
                <div className="mt-1 flex items-center gap-1 text-[11px] font-medium text-[var(--accent-text)] min-w-0">
                  <span className="truncate">
                    {src.publisher ? `${src.publisher} · ${src.domain}` : src.domain}
                  </span>
                  <ExternalLink className="w-3 h-3 shrink-0 opacity-85 group-hover:opacity-100" />
                </div>
              </div>
            </a>
            <button
              type="button"
              onClick={() => void handleCopyUrl(src.safeUrl)}
              title={copiedUrl === src.safeUrl ? 'Link copied' : 'Copy source link'}
              aria-label={`Copy link for ${src.title}`}
              className="px-2.5 flex items-center justify-center border-l border-[var(--accent)]/15 text-[var(--accent-text)] hover:bg-[var(--accent)]/15 shrink-0 cursor-pointer transition-colors"
            >
              {copiedUrl === src.safeUrl ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Copy className="w-3.5 h-3.5 opacity-80" />
              )}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

function CodeBlockCard({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore
    }
  };

  return (
    <div className="my-2.5 rounded-xl overflow-hidden border border-white/10 bg-[#171615] text-[#F5F2EB] shadow-sm w-full min-w-0">
      <div className="px-3 py-1.5 bg-white/5 border-b border-white/10 flex items-center justify-between gap-2 text-[11px]">
        <span className="font-mono uppercase tracking-wider text-[#E08A6B]">
          {lang || 'code'}
        </span>
        <button
          type="button"
          onClick={() => void handleCopyCode()}
          className="inline-flex items-center gap-1 text-[#C8C2B6] hover:text-white cursor-pointer"
        >
          {copied ? (
            <>
              <Check className="w-3 h-3 text-emerald-400" />
              Copied
            </>
          ) : (
            <>
              <Copy className="w-3 h-3" />
              Copy code
            </>
          )}
        </button>
      </div>
      <pre className="p-3 overflow-x-auto text-[12.5px] leading-relaxed font-mono max-w-full">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function renderProseBlock(block: string, blockKey: string, showLinkPreviews = true) {
  const lines = block.split('\n');
  const nodes: ReactNode[] = [];
  let listItems: { ordered: boolean; text: string }[] = [];

  const flushList = (keySuffix: number) => {
    if (listItems.length === 0) return;
    const isOrdered = listItems[0].ordered;
    const Tag = isOrdered ? 'ol' : 'ul';
    nodes.push(
      <Tag
        key={`${blockKey}_list_${keySuffix}`}
        className={`my-1.5 pl-5 space-y-1 text-[14.5px] leading-[1.55] min-w-0 [overflow-wrap:anywhere] ${
          isOrdered ? 'list-decimal' : 'list-disc'
        }`}
      >
        {listItems.map((item, i) => (
          <li key={`${blockKey}_li_${keySuffix}_${i}`} className="min-w-0 [overflow-wrap:anywhere]">
            {renderInlineFormatting(item.text, `${blockKey}_li_${keySuffix}_${i}`, 0, showLinkPreviews)}
          </li>
        ))}
      </Tag>,
    );
    listItems = [];
  };

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      flushList(idx);
      return;
    }

    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      flushList(idx);
      nodes.push(
        <p
          key={`${blockKey}_h_${idx}`}
          className="font-display font-semibold text-[15px] mt-2 mb-1 [overflow-wrap:anywhere]"
        >
          {renderInlineFormatting(headingMatch[2], `${blockKey}_h_${idx}`, 0, showLinkPreviews)}
        </p>,
      );
      return;
    }

    const orderedMatch = /^\d+\.\s+(.+)$/.exec(trimmed);
    if (orderedMatch) {
      if (listItems.length > 0 && !listItems[0].ordered) flushList(idx);
      listItems.push({ ordered: true, text: orderedMatch[1] });
      return;
    }

    const bulletMatch = /^[-*•]\s+(.+)$/.exec(trimmed);
    if (bulletMatch) {
      if (listItems.length > 0 && listItems[0].ordered) flushList(idx);
      listItems.push({ ordered: false, text: bulletMatch[1] });
      return;
    }

    flushList(idx);
    nodes.push(
      <p
        key={`${blockKey}_p_${idx}`}
        className="text-[14.5px] leading-[1.55] my-1 [overflow-wrap:anywhere] break-words"
      >
        {renderInlineFormatting(rawLine, `${blockKey}_p_${idx}`, 0, showLinkPreviews)}
      </p>,
    );
  });

  flushList(lines.length);
  return nodes;
}

export function AiMarkdownRenderer({
  text,
  isUser = false,
  isStreaming = false,
  references,
  showLinkPreviews = true,
  onInspectImage,
}: AiMarkdownRendererProps) {
  if (isUser) {
    return (
      <p className="text-[14.5px] leading-[1.5] whitespace-pre-wrap [overflow-wrap:anywhere] break-words">
        {text}
      </p>
    );
  }

  const { bodyText, sources } = extractSourcesSection(text);

  // Split into prose and fenced code segments (supports unclosed trailing fence while streaming)
  const segments: { type: 'prose' | 'code'; content: string; lang?: string }[] = [];
  const fenceRegex = /```([a-zA-Z0-9_-]*)[ \t]*\n?([\s\S]*?)(?:```|$)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = fenceRegex.exec(bodyText)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: 'prose', content: bodyText.slice(lastIndex, match.index) });
    }
    segments.push({
      type: 'code',
      lang: match[1] || '',
      content: match[2].replace(/\n$/, ''),
    });
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < bodyText.length) {
    segments.push({ type: 'prose', content: bodyText.slice(lastIndex) });
  }

  return (
    <div className="space-y-1 min-w-0 max-w-full overflow-hidden">
      {segments.map((seg, i) =>
        seg.type === 'code' ? (
          <CodeBlockCard key={`seg_${i}`} lang={seg.lang || ''} code={seg.content} />
        ) : (
          <div key={`seg_${i}`} className="min-w-0">
            {renderProseBlock(seg.content, `seg_${i}`, showLinkPreviews)}
          </div>
        ),
      )}
      {isStreaming && (
        <span
          aria-hidden="true"
          className="inline-block w-1.5 h-4 align-middle bg-[var(--accent)] animate-pulse rounded-xs"
        />
      )}
      <ReferenceImagesStrip references={references} onInspectImage={onInspectImage} />
      <VerifiedSourcesGrid sources={sources} compact={!showLinkPreviews} />
    </div>
  );
}
