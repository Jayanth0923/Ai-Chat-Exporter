import type { IncomingMessage, ServerResponse } from 'node:http';

export interface ShareFetchSuccess {
  ok: true;
  sourceUrl: string;
  kind: 'conversation-json' | 'html';
  /** Raw conversation object (`title`, `mapping` or `linear_conversation`, etc.) when JSON was extracted. */
  conversation?: Record<string, unknown>;
  /** Raw HTML fallback for DOM parsing if structured JSON wasn't found. */
  html?: string;
}

export interface ShareFetchFailure {
  ok: false;
  code:
    | 'INVALID_URL'
    | 'NOT_FOUND'
    | 'BLOCKED_BY_CHALLENGE'
    | 'LOGIN_REQUIRED'
    | 'NO_CONVERSATION_FOUND'
    | 'NETWORK_ERROR';
  message: string;
  status: number;
}

export type ShareFetchResult = ShareFetchSuccess | ShareFetchFailure;

const ALLOWED_HOSTS = new Set(['chatgpt.com', 'www.chatgpt.com', 'chat.openai.com', 'www.chat.openai.com']);
const SHARE_PATH_RE = /^\/share\/(?:e\/)?([a-zA-Z0-9-]{8,})\/?$/;

/**
 * Strictly validate that the input is a public ChatGPT share link (prevents SSRF).
 */
export function validateChatGptShareUrl(raw: string): { ok: true; url: URL } | { ok: false; message: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: false, message: 'Please paste a ChatGPT share link (e.g. https://chatgpt.com/share/...).' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, message: 'That does not look like a valid URL.' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, message: 'Only HTTPS ChatGPT share links are supported.' };
  }
  if (!ALLOWED_HOSTS.has(parsed.hostname.toLowerCase())) {
    return {
      ok: false,
      message: 'Only public ChatGPT share URLs (chatgpt.com/share/... or chat.openai.com/share/...) are supported.',
    };
  }
  if (!SHARE_PATH_RE.test(parsed.pathname)) {
    return {
      ok: false,
      message: 'URL must point to a public share link like https://chatgpt.com/share/<id>.',
    };
  }
  // Rebuild clean canonical URL with no credentials or unexpected query params
  const canonical = new URL(`https://chatgpt.com${parsed.pathname.replace(/\/$/, '')}`);
  return { ok: true, url: canonical };
}

/**
 * Detect Cloudflare / anti-bot / login challenge pages so we report honestly instead of trying to bypass them.
 */
export function detectBlockPage(status: number, headers: Headers | null, html: string): ShareFetchFailure | null {
  const cfMitigated = headers?.get('cf-mitigated')?.toLowerCase() || '';
  const lower = html.slice(0, 8000).toLowerCase();

  if (
    cfMitigated.includes('challenge') ||
    lower.includes('just a moment...') ||
    lower.includes('cf-browser-verification') ||
    lower.includes('__cf_chl_') ||
    lower.includes('verify you are human') ||
    lower.includes('attention required! | cloudflare') ||
    (status === 403 && lower.includes('cloudflare'))
  ) {
    return {
      ok: false,
      code: 'BLOCKED_BY_CHALLENGE',
      status: 502,
      message:
        'ChatGPT protected this page with an anti-bot verification check, so automated fetching is blocked. Open the link in your browser, press Ctrl+A then Ctrl+C, and paste it in the "Paste from ChatGPT" tab (or save the page as .html and upload it).',
    };
  }

  if (status === 404 || status === 410) {
    return {
      ok: false,
      code: 'NOT_FOUND',
      status: 404,
      message: 'This share link was not found. It may have been deleted, revoked, or made private.',
    };
  }

  if (status === 401) {
    return {
      ok: false,
      code: 'LOGIN_REQUIRED',
      status: 403,
      message: 'This conversation requires signing in and cannot be read as a public link.',
    };
  }

  if (status === 403 || status === 429) {
    return {
      ok: false,
      code: 'BLOCKED_BY_CHALLENGE',
      status: 502,
      message:
        `ChatGPT refused the automated request (HTTP ${status}). Open the share link in your browser, copy the conversation (Ctrl+A, Ctrl+C), and paste it in the "Paste from ChatGPT" tab.`,
    };
  }

  return null;
}

/**
 * Decode React Router v7 / Remix "turbo-stream" flattened array payloads.
 * Example shape: [{ "_1": 2 }, "title", "My Chat", ...] where keys like "_1" refer
 * to property name at index 1 and integer values refer to entries at that index.
 */
function decodeTurboStreamValue(pool: unknown[], rootIdx: number, maxDepth = 40): unknown {
  const memo = new Map<number, unknown>();

  function resolve(val: unknown, depth: number): unknown {
    if (depth > maxDepth) return undefined;
    if (typeof val === 'number') {
      // Negative numbers are special turbo-stream sentinels (-5 undefined, -7 NaN, etc.)
      if (val < 0) return undefined;
      if (val >= 0 && val < pool.length) {
        if (memo.has(val)) return memo.get(val);
        const raw = pool[val];
        if (raw === null || typeof raw === 'boolean' || typeof raw === 'string' || typeof raw === 'number') {
          return raw;
        }
        if (Array.isArray(raw)) {
          const out: unknown[] = [];
          memo.set(val, out);
          for (const item of raw) {
            out.push(resolve(item, depth + 1));
          }
          return out;
        }
        if (typeof raw === 'object') {
          const out: Record<string, unknown> = {};
          memo.set(val, out);
          for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
            let keyName = k;
            if (/^_\d+$/.test(k)) {
              const keyIdx = Number(k.slice(1));
              const resolvedKey = pool[keyIdx];
              if (typeof resolvedKey !== 'string') continue;
              keyName = resolvedKey;
            }
            out[keyName] = resolve(v, depth + 1);
          }
          return out;
        }
      }
      return val;
    }
    return val;
  }

  return resolve(rootIdx, 0);
}

/**
 * Recursively look for a ChatGPT conversation payload (`mapping` or `linear_conversation`).
 */
function findConversationObject(node: unknown, depth = 0, seen = new Set<object>()): Record<string, unknown> | null {
  if (!node || typeof node !== 'object' || depth > 14) return null;
  if (seen.has(node as object)) return null;
  seen.add(node as object);

  if (!Array.isArray(node)) {
    const rec = node as Record<string, unknown>;
    const hasLinear = Array.isArray(rec.linear_conversation) && rec.linear_conversation.length > 0;
    const hasMapping =
      rec.mapping !== null && typeof rec.mapping === 'object' && !Array.isArray(rec.mapping);
    if (hasLinear || hasMapping) {
      return rec;
    }
    for (const val of Object.values(rec)) {
      const found = findConversationObject(val, depth + 1, seen);
      if (found) return found;
    }
  } else {
    for (const item of node) {
      const found = findConversationObject(item, depth + 1, seen);
      if (found) return found;
    }
  }
  return null;
}

/**
 * Clean OpenAI Octane markdown extensions:
 * - Unwrap `:::writing{... subject="..."} ... :::` blocks into clean readable Markdown
 * - Unescape stray `\:` produced by DIL fallbackMarkdown
 * - Strip trailing inline followup widget markers
 */
function cleanOctaneMarkdown(md: string): string {
  if (!md) return '';
  let out = md.replace(/\r\n/g, '\n');

  // Unwrap :::writing{...} ... ::: containers
  out = out.replace(/:::writing(?:\{([^}]*)\})?\s*\n([\s\S]*?)\n:::/g, (_match, attrs: string | undefined, body: string) => {
    const subjectMatch = attrs?.match(/subject="([^"]+)"/);
    const subjectLine = subjectMatch?.[1] ? `**Subject:** ${subjectMatch[1].trim()}\n\n` : '';
    const cleanedBody = body.trim();
    // Wrap writing blocks cleanly in a blockquote so they stand out nicely in PDF/HTML/MD
    const quoted = `${subjectLine}${cleanedBody}`
      .split('\n')
      .map((line) => (line.trim() ? `> ${line}` : '>'))
      .join('\n');
    return `\n\n${quoted}\n\n`;
  });

  // Remove any other :::directive{...} fences left over
  out = out.replace(/^:::[a-zA-Z0-9_-]*(?:\{[^}]*\})?\s*$/gm, '');

  // Unescape markdown-escaped colons/periods/exclamation from DIL fallbackMarkdown
  out = out.replace(/\\([:!?.])/g, '$1');

  // Remove private-use citation markers
  out = out.replace(/\ue200[\s\S]*?\ue201/g, '').replace(/[\ue200-\ue20f]/g, '');

  return out.replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * Extract conversation data from ChatGPT's Octane (`lightweight_web`) share page script:
 * `<script id="octane-conversation-transcript" type="application/json">...</script>`
 */
function extractOctaneTranscript(html: string): Record<string, unknown> | null {
  const match = html.match(
    /<script[^>]*id=["']octane-conversation-transcript["'][^>]*>([\s\S]*?)<\/script>/i
  );
  if (!match?.[1]) return null;

  try {
    const parsed = JSON.parse(match[1]) as {
      rows?: Array<{
        key?: string;
        frame?: {
          id?: string;
          role?: string;
          text?: string;
          attachments?: Array<{ name?: string; url?: string; alt?: string }>;
        };
        source?: {
          markdown?: string;
          dil?: {
            fallbackMarkdown?: string;
            constants?: Record<string, unknown>;
          };
          references?: Array<{
            data?: {
              category?: string;
              data?: { content?: string; subject?: string };
            };
          }>;
        };
      }>;
    };

    if (!Array.isArray(parsed.rows) || parsed.rows.length === 0) return null;

    const linear: Array<{
      id: string;
      message: {
        id: string;
        author: { role: string };
        content: { content_type: string; parts: string[] };
      };
    }> = [];

    for (let i = 0; i < parsed.rows.length; i++) {
      const row = parsed.rows[i];
      const role = row.frame?.role;
      if (role !== 'user' && role !== 'assistant') continue;

      const id = row.frame?.id || row.key || `octane-${i}`;
      let text = '';

      if (role === 'user') {
        text = typeof row.frame?.text === 'string' ? row.frame.text.trim() : '';
      } else {
        const md = typeof row.source?.markdown === 'string' ? row.source.markdown.trim() : '';
        const fb =
          typeof row.source?.dil?.fallbackMarkdown === 'string'
            ? row.source.dil.fallbackMarkdown.trim()
            : '';

        if (md) {
          text = cleanOctaneMarkdown(md);
        } else if (fb) {
          text = cleanOctaneMarkdown(fb);
        } else if (Array.isArray(row.source?.references)) {
          const widgetTexts = row.source!.references
            .map((ref) => {
              const content = ref.data?.data?.content;
              if (!content) return '';
              const subj = ref.data?.data?.subject;
              return subj ? `**Subject:** ${subj}\n\n${content}` : content;
            })
            .filter(Boolean);
          text = cleanOctaneMarkdown(widgetTexts.join('\n\n'));
        }
      }

      if (!text) continue;

      linear.push({
        id,
        message: {
          id,
          author: { role },
          content: { content_type: 'text', parts: [text] },
        },
      });
    }

    if (linear.length === 0) return null;

    const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const rawTitle = titleMatch?.[1]
      ?.replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/\s*[-|•]\s*ChatGPT\s*$/i, '')
      .trim();

    const title = rawTitle && rawTitle.toLowerCase() !== 'check out this chat' ? rawTitle : 'Shared ChatGPT Conversation';

    return {
      title,
      linear_conversation: linear,
    };
  } catch {
    return null;
  }
}

/**
 * Extract the public conversation JSON object from ChatGPT share page HTML.
 */
export function extractConversationFromShareHtml(html: string): Record<string, unknown> | null {
  // Strategy 0: ChatGPT Octane (`octane-conversation-transcript`) format
  const octane = extractOctaneTranscript(html);
  if (octane) return octane;

  // Strategy 1: Next.js __NEXT_DATA__ script tag
  const nextMatch = html.match(/<script[^>]*id=["']__NEXT_DATA__["'][^>]*>([\s\S]*?)<\/script>/i);
  if (nextMatch?.[1]) {
    try {
      const data = JSON.parse(nextMatch[1]);
      const found = findConversationObject(data);
      if (found) return found;
    } catch {
      // continue to next strategy
    }
  }

  // Strategy 2: React Router / Remix streamController.enqueue("...") JSON payloads
  const enqueueRe = /streamController\.enqueue\(("(?:\\.|[^"\\])*")\)/g;
  let match: RegExpExecArray | null;
  while ((match = enqueueRe.exec(html)) !== null) {
    try {
      const decodedStr = JSON.parse(match[1]) as unknown;
      if (typeof decodedStr !== 'string') continue;
      if (!decodedStr.includes('linear_conversation') && !decodedStr.includes('"mapping"')) continue;

      const parsed = JSON.parse(decodedStr) as unknown;
      if (Array.isArray(parsed)) {
        // Turbo-stream flattened pool — try decoding entries that are objects referencing conversation data
        const direct = findConversationObject(parsed);
        if (direct) {
          // Verify it's already plain objects (not integer indices)
          const maybeLinear = direct.linear_conversation;
          const maybeMapping = direct.mapping;
          const isPlain =
            (Array.isArray(maybeLinear) && maybeLinear.some((x) => typeof x === 'object' && x !== null)) ||
            (maybeMapping &&
              typeof maybeMapping === 'object' &&
              Object.values(maybeMapping as Record<string, unknown>).some(
                (v) => typeof v === 'object' && v !== null
              ));
          if (isPlain) return direct;
        }

        // Decode turbo-stream pool indices
        for (let i = 0; i < parsed.length; i++) {
          const item = parsed[i];
          if (item && typeof item === 'object' && !Array.isArray(item)) {
            const valuesStr = JSON.stringify(item);
            if (!valuesStr.includes('"linear_conversation"') && !valuesStr.includes('"mapping"')) {
              const keys = Object.keys(item as Record<string, unknown>);
              const resolvesToConv = keys.some((k) => {
                if (!/^_\d+$/.test(k)) return false;
                const ref = parsed[Number(k.slice(1))];
                return ref === 'linear_conversation' || ref === 'mapping';
              });
              if (!resolvesToConv) continue;
            }
            const decodedObj = decodeTurboStreamValue(parsed, i);
            const found = findConversationObject(decodedObj);
            if (found) return found;
          }
        }
      } else {
        const found = findConversationObject(parsed);
        if (found) return found;
      }
    } catch {
      // continue searching other enqueue calls
    }
  }

  // Strategy 3: Any application/json script block containing mapping / linear_conversation
  const jsonScriptRe = /<script[^>]*type=["']application\/json["'][^>]*>([\s\S]*?)<\/script>/gi;
  while ((match = jsonScriptRe.exec(html)) !== null) {
    if (!match[1].includes('linear_conversation') && !match[1].includes('"mapping"')) continue;
    try {
      const parsed = JSON.parse(match[1]);
      const found = findConversationObject(parsed);
      if (found) return found;
    } catch {
      // ignore malformed json
    }
  }

  return null;
}

/**
 * Fetch and extract a public ChatGPT share URL cleanly.
 */
export async function fetchChatGptShare(rawUrl: string): Promise<ShareFetchResult> {
  const valid = validateChatGptShareUrl(rawUrl);
  if (!valid.ok) {
    return { ok: false, code: 'INVALID_URL', status: 400, message: valid.message };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);

  try {
    const res = await fetch(valid.url.toString(), {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.9',
        'Sec-Fetch-Dest': 'document',
        'Sec-Fetch-Mode': 'navigate',
        'Sec-Fetch-Site': 'none',
        'Sec-Fetch-User': '?1',
        'Upgrade-Insecure-Requests': '1',
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      },
    });

    const html = await res.text();
    const blockError = detectBlockPage(res.status, res.headers, html);
    if (blockError) return blockError;

    if (!res.ok) {
      return {
        ok: false,
        code: 'NETWORK_ERROR',
        status: 502,
        message: `ChatGPT returned HTTP ${res.status} for this share link.`,
      };
    }

    // Attempt structured conversation JSON extraction
    const convObj = extractConversationFromShareHtml(html);
    if (convObj) {
      return {
        ok: true,
        sourceUrl: valid.url.toString(),
        kind: 'conversation-json',
        conversation: convObj,
      };
    }

    // If page contains semantic message markup, let browser DOM parser read it
    if (html.includes('data-message-author-role') || html.includes('conversation-turn-')) {
      return {
        ok: true,
        sourceUrl: valid.url.toString(),
        kind: 'html',
        html,
      };
    }

    // Check if it looks like a login redirect or JS-only shell
    if (res.url.includes('/auth/login') || html.includes('/auth/login')) {
      return {
        ok: false,
        code: 'LOGIN_REQUIRED',
        status: 403,
        message: 'This link redirected to ChatGPT login. Make sure the conversation is shared publicly.',
      };
    }

    return {
      ok: false,
      code: 'NO_CONVERSATION_FOUND',
      status: 422,
      message:
        'Could not extract conversation data from this share page (ChatGPT may require browser JavaScript to render it). Open the link in your browser, press Ctrl+A then Ctrl+C, and paste it in the "Paste from ChatGPT" tab.',
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      code: 'NETWORK_ERROR',
      status: 504,
      message: isAbort
        ? 'Timed out while trying to reach ChatGPT. Please try again or paste the conversation directly.'
        : `Network error fetching share link: ${err instanceof Error ? err.message : 'Unknown error'}`,
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Connect / Express style HTTP middleware handler for `/api/fetch-share?url=...`.
 */
export function handleShareProxyRequest(req: IncomingMessage, res: ServerResponse, next: () => void): void {
  const reqUrl = req.url || '';
  if (!reqUrl.startsWith('/api/fetch-share')) {
    next();
    return;
  }

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET') {
    res.statusCode = 405;
    res.end(JSON.stringify({ ok: false, code: 'INVALID_URL', message: 'Use GET /api/fetch-share?url=...' }));
    return;
  }

  const parsed = new URL(reqUrl, 'http://localhost');
  const targetUrl = parsed.searchParams.get('url') || '';

  fetchChatGptShare(targetUrl)
    .then((result) => {
      res.statusCode = result.ok ? 200 : result.status;
      res.end(JSON.stringify(result));
    })
    .catch((err) => {
      res.statusCode = 500;
      res.end(
        JSON.stringify({
          ok: false,
          code: 'NETWORK_ERROR',
          message: err instanceof Error ? err.message : 'Unexpected proxy error.',
        })
      );
    });
}
