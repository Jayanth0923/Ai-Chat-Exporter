import JSZip from 'jszip';
import type { ChatConversation, ChatImage, ChatMessage, MessageRole } from '../types';
import { elementToMarkdown } from './htmlToMarkdown';
import { cleanMarkdownWhitespace, normalizeMathToDollar, stripChatGptInternalTokens } from './mathNormalize';

let idCounter = 0;
export function makeId(prefix = 'id'): string {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter.toString(36)}`;
}

function normalizeTimestamp(ts: unknown): number | undefined {
  if (typeof ts !== 'number' || !Number.isFinite(ts) || ts <= 0) return undefined;
  // ChatGPT JSON uses Unix epoch seconds (e.g., 1730000000.123)
  return ts < 1e12 ? Math.round(ts * 1000) : Math.round(ts);
}

function guessTitleFromMessages(messages: ChatMessage[], fallback = 'ChatGPT Conversation'): string {
  const firstUser = messages.find((m) => m.role === 'user' && m.content.trim().length > 0);
  const candidate = firstUser?.content ?? messages[0]?.content ?? '';
  if (!candidate) return fallback;
  const firstLine = candidate
    .replace(/```[\s\S]*?```/g, '')
    .replace(/[#*_`>]/g, '')
    .split('\n')
    .map((l) => l.trim())
    .find((l) => l.length > 0);
  if (!firstLine) return fallback;
  return firstLine.length > 72 ? `${firstLine.slice(0, 69).trim()}…` : firstLine;
}

/**
 * Attempt to detect role from a ChatGPT DOM message turn container.
 */
function detectRoleFromElement(el: Element): MessageRole | null {
  const attrRole = el.getAttribute('data-message-author-role') || el.getAttribute('data-turn');
  if (attrRole === 'user') return 'user';
  if (attrRole === 'assistant' || attrRole === 'chatgpt') return 'assistant';
  if (attrRole === 'system') return 'system';

  const nestedRoleEl = el.querySelector('[data-message-author-role]');
  if (nestedRoleEl) {
    const r = nestedRoleEl.getAttribute('data-message-author-role');
    if (r === 'user') return 'user';
    if (r === 'assistant') return 'assistant';
  }

  const testId = el.getAttribute('data-testid') || '';
  if (testId.includes('user')) return 'user';
  if (testId.includes('assistant')) return 'assistant';

  // Check sr-only / heading markers inside ChatGPT articles ("You said:" / "ChatGPT said:")
  const heading = el.querySelector('h1, h2, h3, h4, h5, h6, .sr-only');
  if (heading) {
    const txt = (heading.textContent || '').trim().toLowerCase();
    if (/^you\s+said\s*:?$/.test(txt) || /^user\s*:?$/.test(txt)) return 'user';
    if (/^chatgpt\s+said\s*:?$/.test(txt) || /^assistant\s*:?$/.test(txt)) return 'assistant';
  }
  return null;
}

/**
 * Parse rich HTML pasted directly from ChatGPT (or an uploaded saved .html page).
 */
export function parseRichChatHtml(
  html: string,
  plainTextFallback = '',
  source: ChatConversation['source'] = 'paste-html',
  titleHint?: string
): ChatConversation {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const body = doc.body;

  // Prefer the most specific turn containers without double-counting nested ones
  let turnNodes: Element[] = Array.from(body.querySelectorAll('[data-message-author-role]')).filter(
    (el) => !el.parentElement?.closest('[data-message-author-role]')
  );

  if (turnNodes.length === 0) {
    turnNodes = Array.from(body.querySelectorAll('article[data-testid^="conversation-turn-"]'));
  }

  if (turnNodes.length === 0) {
    turnNodes = Array.from(body.querySelectorAll('article')).filter((el) => detectRoleFromElement(el) !== null);
  }

  if (turnNodes.length === 0) {
    turnNodes = Array.from(body.querySelectorAll('[data-turn]')).filter(
      (el) => !el.parentElement?.closest('[data-turn]')
    );
  }

  const messages: ChatMessage[] = [];

  if (turnNodes.length > 0) {
    for (let idx = 0; idx < turnNodes.length; idx++) {
      const node = turnNodes[idx] as HTMLElement;
      const role: MessageRole = detectRoleFromElement(node) ?? (idx % 2 === 0 ? 'user' : 'assistant');
      if (role === 'system') continue;

      // Prefer the inner `.markdown` element for assistant turns to avoid extra UI wrappers
      const contentEl =
        (node.querySelector('.markdown, .whitespace-pre-wrap, [data-message-content]') as HTMLElement | null) ?? node;

      let md = elementToMarkdown(contentEl);

      // Strip leading role prefixes if they slipped in from visible headers
      md = md.replace(/^(?:\*\*)?(?:You|ChatGPT|User|Assistant)(?:\s+said)?(?:\*\*)?:\s*\n+/i, '').trim();

      if (!md) continue;
      messages.push({
        id: makeId('msg'),
        role,
        content: md,
        included: true,
      });
    }
  }

  // Fallback: maybe the HTML contains "You said:" / "ChatGPT said:" headings inline,
  // or it's a single pasted answer fragment with rich formatting (tables/code/math).
  if (messages.length === 0) {
    const fullMd = elementToMarkdown(body);
    if (fullMd) {
      const splitByMarkers = splitMarkdownByRoleMarkers(fullMd);
      if (splitByMarkers.length > 1) {
        messages.push(...splitByMarkers);
      } else {
        // Check if plain text has clearer role markers and no rich elements in HTML
        const hasRichHtml = Boolean(body.querySelector('table, pre, .katex, math, img, h1, h2, h3, ul, ol'));
        if (!hasRichHtml && plainTextFallback) {
          const fromPlain = splitMarkdownByRoleMarkers(
            cleanMarkdownWhitespace(normalizeMathToDollar(stripChatGptInternalTokens(plainTextFallback)))
          );
          if (fromPlain.length > 1) {
            messages.push(...fromPlain);
          }
        }
        if (messages.length === 0) {
          messages.push({
            id: makeId('msg'),
            role: 'assistant',
            content: fullMd,
            included: true,
          });
        }
      }
    }
  }

  const pageTitle = doc.title?.replace(/\s*[-|•]\s*ChatGPT\s*$/i, '').trim();
  const title = titleHint || (pageTitle && pageTitle.length > 0 ? pageTitle : guessTitleFromMessages(messages));

  return {
    id: makeId('conv'),
    title,
    source,
    createdAt: Date.now(),
    messages,
  };
}

/**
 * Regex matching common role header lines (outside fenced code blocks).
 */
const ROLE_HEADER_PATTERNS: Array<{ re: RegExp; role: MessageRole }> = [
  // "You said:" / "ChatGPT said:" (ChatGPT web UI copy format)
  { re: /^(?:#{1,4}\s*)?(?:\*\*)?you\s+said(?:\*\*)?\s*:?\s*$/i, role: 'user' },
  { re: /^(?:#{1,4}\s*)?(?:\*\*)?chatgpt\s+said(?:\*\*)?\s*:?\s*$/i, role: 'assistant' },
  // "### You" / "### ChatGPT" / "## User" / "## Assistant"
  { re: /^#{1,4}\s*(?:\*\*)?(?:you|user|human|prompt)(?:\*\*)?\s*:?\s*$/i, role: 'user' },
  { re: /^#{1,4}\s*(?:\*\*)?(?:chatgpt|assistant|ai|gpt(?:-?[a-z0-9.]+)?)(?:\*\*)?\s*:?\s*$/i, role: 'assistant' },
  // "**You:**" / "**ChatGPT:**" / "You:" / "ChatGPT:"
  { re: /^\*\*(?:you|user|human)\*\*\s*:?\s*$/i, role: 'user' },
  { re: /^\*\*(?:chatgpt|assistant|ai)\*\*\s*:?\s*$/i, role: 'assistant' },
  { re: /^\*\*(?:you|user|human):\*\*\s*$/i, role: 'user' },
  { re: /^\*\*(?:chatgpt|assistant|ai):\*\*\s*$/i, role: 'assistant' },
  { re: /^(?:you|user|human):\s*$/i, role: 'user' },
  { re: /^(?:chatgpt|assistant):\s*$/i, role: 'assistant' },
];

const INLINE_ROLE_PATTERNS: Array<{ re: RegExp; role: MessageRole }> = [
  { re: /^(?:\*\*)?you\s+said(?:\*\*)?:\s+(.+)$/i, role: 'user' },
  { re: /^(?:\*\*)?chatgpt\s+said(?:\*\*)?:\s+(.+)$/i, role: 'assistant' },
  { re: /^\*\*(?:you|user|human):\*\*\s+(.+)$/i, role: 'user' },
  { re: /^\*\*(?:chatgpt|assistant):\*\*\s+(.+)$/i, role: 'assistant' },
  { re: /^\*\*(?:you|user|human)\*\*:\s+(.+)$/i, role: 'user' },
  { re: /^\*\*(?:chatgpt|assistant)\*\*:\s+(.+)$/i, role: 'assistant' },
  { re: /^(?:you|user):\s+(.+)$/i, role: 'user' },
  { re: /^(?:chatgpt|assistant):\s+(.+)$/i, role: 'assistant' },
];

function matchRoleHeader(line: string): { role: MessageRole; inlineContent?: string } | null {
  const trimmed = line.trim();
  if (!trimmed || trimmed.length > 160) return null;

  for (const pat of ROLE_HEADER_PATTERNS) {
    if (pat.re.test(trimmed)) return { role: pat.role };
  }
  for (const pat of INLINE_ROLE_PATTERNS) {
    const m = trimmed.match(pat.re);
    if (m) return { role: pat.role, inlineContent: m[1] };
  }
  return null;
}

/**
 * Splits a Markdown/plain-text transcript by ChatGPT role headers,
 * safely ignoring everything inside fenced code blocks.
 */
export function splitMarkdownByRoleMarkers(text: string): ChatMessage[] {
  const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const messages: ChatMessage[] = [];
  let currentRole: MessageRole | null = null;
  let buffer: string[] = [];
  let inFence = false;
  let fenceChar = '';
  let fenceLen = 0;

  const flush = () => {
    const content = cleanMarkdownWhitespace(buffer.join('\n'));
    if (content) {
      messages.push({
        id: makeId('msg'),
        role: currentRole ?? 'assistant',
        content,
        included: true,
      });
    }
    buffer = [];
  };

  for (const line of lines) {
    // Track fenced code blocks so we never split on "User:" inside code
    const fenceMatch = line.match(/^[ \t]{0,3}(`{3,}|~{3,})/);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      if (!inFence) {
        inFence = true;
        fenceChar = marker[0];
        fenceLen = marker.length;
      } else if (marker[0] === fenceChar && marker.length >= fenceLen && line.trim() === marker) {
        inFence = false;
      }
      buffer.push(line);
      continue;
    }

    if (!inFence) {
      const match = matchRoleHeader(line);
      if (match) {
        flush();
        currentRole = match.role;
        if (match.inlineContent) {
          buffer.push(match.inlineContent);
        }
        continue;
      }
    }

    buffer.push(line);
  }

  flush();
  return messages;
}

/**
 * Parse pasted plain text or Markdown file.
 */
export function parsePlainTextChat(
  rawText: string,
  source: ChatConversation['source'] = 'paste-text',
  titleHint?: string
): ChatConversation {
  const cleaned = cleanMarkdownWhitespace(normalizeMathToDollar(stripChatGptInternalTokens(rawText)));
  const messages = splitMarkdownByRoleMarkers(cleaned);
  return {
    id: makeId('conv'),
    title: titleHint || guessTitleFromMessages(messages),
    source,
    createdAt: Date.now(),
    messages,
  };
}

// ---------- Official ChatGPT conversations.json & .zip parser ----------

interface RawChatGptNode {
  id: string;
  parent?: string | null;
  children?: string[];
  message?: {
    id: string;
    author?: { role?: string; name?: string | null };
    create_time?: number | null;
    content?: {
      content_type?: string;
      parts?: Array<string | Record<string, unknown>>;
      text?: string;
      thoughts?: Array<{ summary?: string; content?: string }>;
      language?: string;
    };
    metadata?: {
      model_slug?: string;
      is_visually_hidden_from_conversation?: boolean;
      citations?: Array<{ metadata?: { url?: string; title?: string } }>;
      message_type?: string;
    };
  } | null;
}

interface RawChatGptConversation {
  id?: string;
  conversation_id?: string;
  title?: string;
  create_time?: number;
  update_time?: number;
  current_node?: string;
  default_model_slug?: string;
  mapping?: Record<string, RawChatGptNode>;
  linear_conversation?: RawChatGptNode[];
}

/**
 * Resolve a ChatGPT `file-service://file-XYZ` or `sediment://file_XYZ` asset pointer
 * against images extracted from an uploaded `.zip`.
 */
function resolveAssetPointer(pointer: string, assetMap?: Map<string, ChatImage>): ChatImage | null {
  if (!assetMap || assetMap.size === 0) return null;
  if (assetMap.has(pointer)) return assetMap.get(pointer)!;

  // Extract file id (e.g., file-ABC123 or file_0000...)
  const idMatch = pointer.match(/(file[-_][a-zA-Z0-9]+)/);
  if (idMatch) {
    const fileId = idMatch[1];
    for (const [key, img] of assetMap.entries()) {
      if (key.includes(fileId) || img.name.includes(fileId)) {
        return img;
      }
    }
  }
  return null;
}

/**
 * Walk the conversation tree from `current_node` back to root to get the exact active branch.
 */
function extractActiveBranchNodes(raw: RawChatGptConversation): RawChatGptNode[] {
  const mapping = raw.mapping;
  if (!mapping || typeof mapping !== 'object') return [];

  let cursor: string | null | undefined = raw.current_node;
  // Fallback if current_node is missing: find node with no children and latest create_time
  if (!cursor || !mapping[cursor]) {
    let bestId: string | undefined;
    let bestTime = -1;
    for (const [id, node] of Object.entries(mapping)) {
      if (!node.children || node.children.length === 0) {
        const t = node.message?.create_time ?? 0;
        if (t >= bestTime) {
          bestTime = t;
          bestId = id;
        }
      }
    }
    cursor = bestId;
  }

  const branch: RawChatGptNode[] = [];
  const visited = new Set<string>();
  while (cursor && mapping[cursor] && !visited.has(cursor)) {
    visited.add(cursor);
    branch.push(mapping[cursor]);
    cursor = mapping[cursor].parent;
  }
  branch.reverse();
  return branch;
}

function parseSingleRawConversation(
  raw: RawChatGptConversation,
  source: ChatConversation['source'],
  assetMap?: Map<string, ChatImage>
): ChatConversation | null {
  if (!raw || typeof raw !== 'object') return null;

  const nodes = Array.isArray(raw.linear_conversation) && raw.linear_conversation.length > 0
    ? raw.linear_conversation
    : raw.mapping
      ? extractActiveBranchNodes(raw)
      : [];
  if (nodes.length === 0) return null;
  const messages: ChatMessage[] = [];
  let pendingThoughts: string[] = [];

  for (const node of nodes) {
    const msg = node.message;
    if (!msg || !msg.content) continue;
    if (msg.metadata?.is_visually_hidden_from_conversation) continue;

    const rawRole = msg.author?.role;
    const contentType = msg.content.content_type || 'text';
    const ts = normalizeTimestamp(msg.create_time);
    const modelSlug = msg.metadata?.model_slug;

    // Collect reasoning model thoughts (o1/o3/o4) to attach to the next assistant message
    if (contentType === 'thoughts' && Array.isArray(msg.content.thoughts)) {
      const thoughtLines = msg.content.thoughts
        .map((t) => (t.summary && t.content ? `**${t.summary}**\n${t.content}` : t.content || t.summary || ''))
        .filter(Boolean);
      if (thoughtLines.length > 0) pendingThoughts.push(...thoughtLines);
      continue;
    }

    if (contentType === 'reasoning_recap') {
      continue;
    }

    // Handle Code Interpreter / tool messages gracefully
    if (rawRole === 'tool' || (rawRole === 'assistant' && contentType === 'code')) {
      if (contentType === 'code' && typeof msg.content.text === 'string' && msg.content.text.trim()) {
        const lang = msg.content.language || 'python';
        const codeMd = `\`\`\`${lang}\n${msg.content.text.trim()}\n\`\`\``;
        const last = messages[messages.length - 1];
        if (last && last.role === 'assistant') {
          last.content = `${last.content}\n\n${codeMd}`;
        } else {
          messages.push({
            id: msg.id || makeId('msg'),
            role: 'assistant',
            content: codeMd,
            timestamp: ts,
            model: modelSlug,
            included: true,
          });
        }
      } else if (contentType === 'execution_output' && typeof msg.content.text === 'string' && msg.content.text.trim()) {
        const outMd = `**Output:**\n\n\`\`\`text\n${msg.content.text.trim()}\n\`\`\``;
        const last = messages[messages.length - 1];
        if (last && last.role === 'assistant') {
          last.content = `${last.content}\n\n${outMd}`;
        }
      }
      continue;
    }

    if (rawRole !== 'user' && rawRole !== 'assistant') continue;

    const parts = Array.isArray(msg.content.parts) ? msg.content.parts : [];
    const textParts: string[] = [];
    const images: ChatImage[] = [];

    if (contentType === 'text' || contentType === 'multimodal_text') {
      for (const part of parts) {
        if (typeof part === 'string') {
          if (part.trim()) textParts.push(part);
        } else if (part && typeof part === 'object') {
          const pType = (part as { content_type?: string }).content_type;
          if (pType === 'image_asset_pointer') {
            const pointer = String((part as { asset_pointer?: string }).asset_pointer || '');
            const resolved = resolveAssetPointer(pointer, assetMap);
            if (resolved) {
              images.push(resolved);
              textParts.push(`![${resolved.alt || resolved.name}](${resolved.src})`);
            } else {
              const nameHint = pointer.split('/').pop() || 'image';
              textParts.push(`> *[Attached image: ${nameHint} — upload the full ChatGPT .zip export to embed it]*`);
            }
          } else if (pType === 'audio_transcription') {
            const txt = (part as { text?: string }).text;
            if (txt) textParts.push(txt);
          }
        }
      }
    } else if (typeof msg.content.text === 'string' && msg.content.text.trim()) {
      textParts.push(msg.content.text);
    }

    let md = textParts.join('\n\n');
    md = stripChatGptInternalTokens(md);
    md = normalizeMathToDollar(md);
    md = cleanMarkdownWhitespace(md);

    if (!md && images.length === 0) continue;

    // Merge consecutive assistant messages created by tool calls / multi-part responses
    const prev = messages[messages.length - 1];
    if (rawRole === 'assistant' && prev && prev.role === 'assistant' && pendingThoughts.length === 0) {
      prev.content = cleanMarkdownWhitespace(`${prev.content}\n\n${md}`);
      if (images.length > 0) prev.images = [...(prev.images ?? []), ...images];
      if (!prev.model && modelSlug) prev.model = modelSlug;
      continue;
    }

    const message: ChatMessage = {
      id: msg.id || makeId('msg'),
      role: rawRole,
      content: md,
      timestamp: ts,
      model: rawRole === 'assistant' ? modelSlug || raw.default_model_slug : undefined,
      images: images.length > 0 ? images : undefined,
      included: true,
    };

    if (rawRole === 'assistant' && pendingThoughts.length > 0) {
      message.thoughts = pendingThoughts.join('\n\n');
      pendingThoughts = [];
    }

    messages.push(message);
  }

  if (messages.length === 0) return null;

  return {
    id: raw.id || raw.conversation_id || makeId('conv'),
    title: raw.title?.trim() || guessTitleFromMessages(messages),
    source,
    createdAt: normalizeTimestamp(raw.create_time),
    updatedAt: normalizeTimestamp(raw.update_time),
    model: raw.default_model_slug || messages.find((m) => m.model)?.model,
    messages,
  };
}

/**
 * Parse a raw conversation object extracted from a public ChatGPT share link payload.
 */
export function parseShareConversationObject(
  rawObj: Record<string, unknown>,
  sourceUrl: string
): ChatConversation | null {
  const conv = parseSingleRawConversation(rawObj as RawChatGptConversation, 'share-link');
  if (!conv) return null;
  conv.sourceUrl = sourceUrl;
  return conv;
}

/**
 * Parse ChatGPT's official `conversations.json` export (array or single conversation object).
 */
export function parseChatGptJson(
  jsonText: string,
  assetMap?: Map<string, ChatImage>,
  source: ChatConversation['source'] = 'chatgpt-json'
): ChatConversation[] {
  const parsed: unknown = JSON.parse(jsonText);
  const rawList: RawChatGptConversation[] = Array.isArray(parsed)
    ? (parsed as RawChatGptConversation[])
    : parsed && typeof parsed === 'object'
      ? [parsed as RawChatGptConversation]
      : [];

  const conversations: ChatConversation[] = [];
  for (const raw of rawList) {
    const conv = parseSingleRawConversation(raw, source, assetMap);
    if (conv) conversations.push(conv);
  }

  // Sort most recent first
  conversations.sort((a, b) => (b.updatedAt ?? b.createdAt ?? 0) - (a.updatedAt ?? a.createdAt ?? 0));
  return conversations;
}

const IMAGE_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
};

/**
 * Parse a ChatGPT official data export `.zip` file, extracting `conversations.json`
 * and embedding attached image assets directly as data URIs for offline HTML & PDF export.
 */
export async function parseChatGptZip(file: File): Promise<{ conversations: ChatConversation[]; imageCount: number }> {
  const zip = await JSZip.loadAsync(file);
  const convEntry = Object.values(zip.files).find(
    (entry) => !entry.dir && /(^|\/)conversations\.json$/i.test(entry.name)
  );
  if (!convEntry) {
    throw new Error('Could not find conversations.json inside the ZIP file.');
  }

  const assetMap = new Map<string, ChatImage>();
  const imageEntries = Object.values(zip.files).filter((entry) => {
    if (entry.dir) return false;
    const ext = entry.name.split('.').pop()?.toLowerCase() || '';
    return Boolean(IMAGE_MIME[ext]);
  });

  // Extract up to 150 images to keep browser memory responsive; huge archives still work smoothly
  const limited = imageEntries.slice(0, 150);
  await Promise.all(
    limited.map(async (entry) => {
      const ext = entry.name.split('.').pop()?.toLowerCase() || 'png';
      const mimeType = IMAGE_MIME[ext] || 'image/png';
      const base64 = await entry.async('base64');
      const fileName = entry.name.split('/').pop() || entry.name;
      const img: ChatImage = {
        id: makeId('img'),
        name: fileName,
        alt: fileName.replace(/\.[^.]+$/, ''),
        src: `data:${mimeType};base64,${base64}`,
        mimeType,
      };
      assetMap.set(entry.name, img);
      assetMap.set(fileName, img);
    })
  );

  const jsonText = await convEntry.async('text');
  const conversations = parseChatGptJson(jsonText, assetMap, 'chatgpt-zip');
  return { conversations, imageCount: assetMap.size > 0 ? limited.length : 0 };
}
