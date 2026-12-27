import type { ChatConversation } from '../types';
import {
  parseChatGptJson,
  parseChatGptZip,
  parsePlainTextChat,
  parseRichChatHtml,
  parseShareConversationObject,
} from './parsers';

export interface ImportOutcome {
  conversations: ChatConversation[];
  imageCount: number;
}

export class ImportError extends Error {
  suggestPasteFallback: boolean;
  constructor(message: string, suggestPasteFallback = false) {
    super(message);
    this.suggestPasteFallback = suggestPasteFallback;
  }
}

const SHARE_API_BASE = (import.meta.env.VITE_SHARE_API_URL ?? '').trim().replace(/\/$/, '');

export async function fetchShareConversation(rawUrl: string): Promise<ChatConversation> {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new ImportError('Paste a public ChatGPT share URL such as https://chatgpt.com/share/...');
  }

  const endpoint = `${SHARE_API_BASE}/api/fetch-share?url=${encodeURIComponent(trimmed)}`;
  let resp: Response;
  try {
    resp = await fetch(endpoint);
  } catch {
    throw new ImportError(
      'Could not reach the share-link proxy right now. Use the Paste Chat tab instead.',
      true
    );
  }
  const contentType = resp.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    throw new ImportError(
      'Share-link proxy is not configured on this host. Use the Paste Chat tab instead.',
      true
    );
  }

  const data = (await resp.json()) as {
    ok: boolean;
    code?: string;
    message?: string;
    sourceUrl?: string;
    kind?: 'conversation-json' | 'html';
    conversation?: Record<string, unknown>;
    html?: string;
  };

  if (!data.ok) {
    const fallback =
      data.code === 'BLOCKED_BY_CHALLENGE' ||
      data.code === 'NO_CONVERSATION_FOUND' ||
      data.code === 'LOGIN_REQUIRED';
    throw new ImportError(data.message || 'Could not fetch this ChatGPT share link.', fallback);
  }

  let conv: ChatConversation | null = null;
  if (data.kind === 'conversation-json' && data.conversation) {
    conv = parseShareConversationObject(data.conversation, data.sourceUrl || trimmed);
  } else if (data.kind === 'html' && data.html) {
    conv = parseRichChatHtml(data.html, '', 'share-link');
    conv.sourceUrl = data.sourceUrl || trimmed;
  }

  if (!conv || conv.messages.length === 0) {
    throw new ImportError('No readable messages were found. Copy the chat and use the Paste Chat tab.', true);
  }
  return conv;
}

export function importPastedContent(capturedHtml: string, pastedText: string): ChatConversation {
  if (!capturedHtml.trim() && !pastedText.trim()) {
    throw new ImportError('Paste a ChatGPT conversation or answer first.');
  }
  const conv = capturedHtml.trim()
    ? parseRichChatHtml(capturedHtml, pastedText, 'paste-html')
    : parsePlainTextChat(pastedText, 'paste-text');
  if (conv.messages.length === 0) {
    throw new ImportError('Could not extract any messages from the pasted content.');
  }
  return conv;
}

export async function importUploadedFile(file: File): Promise<ImportOutcome> {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (ext === 'zip') {
    const { conversations, imageCount } = await parseChatGptZip(file);
    if (conversations.length === 0) {
      throw new ImportError('No conversations found inside conversations.json.');
    }
    return { conversations, imageCount };
  }
  if (ext === 'json') {
    const text = await file.text();
    const conversations = parseChatGptJson(text);
    if (conversations.length === 0) {
      throw new ImportError('No ChatGPT conversations found in this JSON file.');
    }
    return { conversations, imageCount: 0 };
  }
  if (ext === 'html' || ext === 'htm') {
    const html = await file.text();
    const titleHint = file.name.replace(/\.(html?|htm)$/i, '').replace(/[_-]+/g, ' ').trim();
    const conv = parseRichChatHtml(html, '', 'file-html', titleHint || undefined);
    if (conv.messages.length === 0) {
      throw new ImportError('Could not find any readable chat content in that HTML file.');
    }
    return { conversations: [conv], imageCount: 0 };
  }
  if (ext === 'md' || ext === 'markdown' || ext === 'txt') {
    const text = await file.text();
    const titleHint = file.name.replace(/\.(md|markdown|txt)$/i, '').replace(/[_-]+/g, ' ').trim();
    const conv = parsePlainTextChat(text, 'file-md', titleHint || undefined);
    if (conv.messages.length === 0) {
      throw new ImportError('The uploaded file appears to be empty.');
    }
    return { conversations: [conv], imageCount: 0 };
  }
  throw new ImportError(`Unsupported file type ".${ext}". Please upload .zip, .json, .html, .md, or .txt.`);
}

export interface PasteStats {
  kind: 'html' | 'text';
  codeBlocks: number;
  tables: number;
  mathNodes: number;
  images: number;
  turns: number;
}

export function inspectHtmlStats(html: string): PasteStats {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return {
    kind: 'html',
    codeBlocks: doc.querySelectorAll('pre').length,
    tables: doc.querySelectorAll('table').length,
    mathNodes: doc.querySelectorAll('.katex, math').length,
    images: doc.querySelectorAll('img').length,
    turns: doc.querySelectorAll('[data-message-author-role], article[data-testid^="conversation-turn-"]').length,
  };
}
