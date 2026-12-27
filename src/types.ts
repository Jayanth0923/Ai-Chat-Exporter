export type MessageRole = 'user' | 'assistant' | 'system';

export interface ChatImage {
  id: string;
  name: string;
  src: string; // data URI or object URL or external URL
  alt?: string;
  mimeType?: string;
}

export interface ChatMessage {
  id: string;
  role: MessageRole;
  /** Canonical Markdown content (with GFM tables, fenced code blocks, $ / $$ math). */
  content: string;
  /** Optional timestamp (epoch seconds or ms normalized to ms). */
  timestamp?: number;
  /** Optional model slug (e.g., gpt-4o, o3-mini). */
  model?: string;
  /** Optional images attached to the message (if not already embedded inline in markdown). */
  images?: ChatImage[];
  /** Whether to include this message in the export. */
  included: boolean;
  /** Optional collapsible reasoning / thought text from reasoning models. */
  thoughts?: string;
}

export interface ChatConversation {
  id: string;
  title: string;
  source:
    | 'share-link'
    | 'paste-html'
    | 'paste-text'
    | 'chatgpt-json'
    | 'chatgpt-zip'
    | 'file-html'
    | 'file-md'
    | 'empty';
  sourceUrl?: string;
  createdAt?: number;
  updatedAt?: number;
  model?: string;
  messages: ChatMessage[];
}

export type ExportTheme = 'clean' | 'academic' | 'contrast' | 'minimal';
export type PageSize = 'A4' | 'Letter';
export type PageMargin = 'compact' | 'normal' | 'wide';
export type FontScale = 'sm' | 'md' | 'lg';
export type MathFormat = 'dollar' | 'paren';

export interface ExportOptions {
  theme: ExportTheme;
  pageSize: PageSize;
  margin: PageMargin;
  fontScale: FontScale;
  showRoles: boolean;
  showTimestamps: boolean;
  showModelBadge: boolean;
  showToc: boolean;
  showHeader: boolean;
  showFooter: boolean;
  includeThoughts: boolean;
  includeImages: boolean;
  userLabel: string;
  assistantLabel: string;
  subtitle: string;
  /** Markdown export option: use $ / $$ (GFM) or \( \) / \[ \] */
  mathFormat: MathFormat;
  /** Markdown export option: include YAML frontmatter */
  mdFrontmatter: boolean;
  /** Standalone HTML option: include dark/light theme switcher */
  htmlThemeToggle: boolean;
  /** Standalone HTML option: offline MathML (zero external CDN/fonts) */
  htmlOfflineMath: boolean;
}

export const DEFAULT_EXPORT_OPTIONS: ExportOptions = {
  theme: 'clean',
  pageSize: 'A4',
  margin: 'normal',
  fontScale: 'md',
  showRoles: true,
  showTimestamps: false,
  showModelBadge: true,
  showToc: false,
  showHeader: true,
  showFooter: true,
  includeThoughts: false,
  includeImages: true,
  userLabel: 'You',
  assistantLabel: 'ChatGPT',
  subtitle: '',
  mathFormat: 'dollar',
  mdFrontmatter: true,
  htmlThemeToggle: true,
  htmlOfflineMath: true,
};
