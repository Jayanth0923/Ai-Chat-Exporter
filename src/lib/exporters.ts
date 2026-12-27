import type { ChatConversation, ChatMessage, ExportOptions } from '../types';
import { convertDollarMathToParen } from './mathNormalize';
import { renderMarkdown } from './renderer';

function formatDate(ts?: number): string {
  if (!ts) return '';
  try {
    return new Intl.DateTimeFormat(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

export function slugifyFilename(title: string, ext: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return `${base || 'chatgpt-export'}.${ext}`;
}

function getIncludedMessages(conv: ChatConversation): ChatMessage[] {
  return conv.messages.filter((m) => m.included);
}

function stripImagesFromMarkdown(md: string): string {
  return md.replace(/!\[[^\]]*\]\([^)]+\)\n*/g, '').trim();
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildTocSnippet(text: string): string {
  const stripped = text
    .replace(/```[\s\S]*?```/g, '[code]')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, '[image]')
    .replace(/\$\$[\s\S]*?\$\$/g, '[equation]')
    .replace(/[#*_>`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (stripped.length <= 92) return stripped || '(empty prompt)';
  const cut = stripped.slice(0, 90);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 40 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}

/**
 * Download text content as a file cleanly in the browser.
 */
export function downloadFile(content: string, filename: string, mimeType: string): void {
  const blob = new Blob([content], { type: `${mimeType};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Build clean GitHub-Flavored Markdown export.
 */
export function exportToMarkdown(conv: ChatConversation, options: ExportOptions): string {
  const messages = getIncludedMessages(conv);
  const lines: string[] = [];

  if (options.mdFrontmatter) {
    lines.push('---');
    lines.push(`title: "${conv.title.replace(/"/g, '\\"')}"`);
    if (options.subtitle.trim()) {
      lines.push(`subtitle: "${options.subtitle.trim().replace(/"/g, '\\"')}"`);
    }
    lines.push(`source: ChatGPT`);
    if (conv.model) lines.push(`model: ${conv.model}`);
    if (conv.createdAt) lines.push(`date: ${new Date(conv.createdAt).toISOString()}`);
    lines.push(`messages: ${messages.length}`);
    lines.push(`exported: ${new Date().toISOString()}`);
    lines.push(`publisher: FerryPot Studio`);
    lines.push('---');
    lines.push('');
  }

  if (options.showHeader) {
    lines.push(`# ${conv.title}`);
    if (options.subtitle.trim()) {
      lines.push(`*${options.subtitle.trim()}*`);
    }
    const metaParts: string[] = [];
    if (options.showModelBadge && conv.model) metaParts.push(`Model: \`${conv.model}\``);
    if (options.showTimestamps && conv.createdAt) metaParts.push(formatDate(conv.createdAt));
    metaParts.push(`${messages.length} message${messages.length === 1 ? '' : 's'}`);
    lines.push('');
    lines.push(`> ${metaParts.join(' | ')}`);
    lines.push('');
  }

  if (options.showToc) {
    const prompts = messages
      .map((m, idx) => ({ m, idx }))
      .filter(({ m }) => m.role === 'user');
    if (prompts.length > 0) {
      lines.push('## Prompts Index');
      lines.push('');
      prompts.forEach(({ m, idx }, qNum) => {
        lines.push(`${qNum + 1}. [Message ${idx + 1}: ${buildTocSnippet(m.content)}](#message-${idx + 1})`);
      });
      lines.push('');
      lines.push('---');
      lines.push('');
    }
  }

  messages.forEach((msg, idx) => {
    const roleLabel = msg.role === 'user' ? options.userLabel : options.assistantLabel;
    const headerMeta: string[] = [];
    if (options.showRoles) headerMeta.push(roleLabel);
    if (options.showModelBadge && msg.role === 'assistant' && msg.model) headerMeta.push(`\`${msg.model}\``);
    if (options.showTimestamps && msg.timestamp) headerMeta.push(formatDate(msg.timestamp));

    if (headerMeta.length > 0) {
      lines.push(`## ${headerMeta.join(' — ')} {#message-${idx + 1}}`);
      lines.push('');
    }

    if (options.includeThoughts && msg.thoughts) {
      lines.push('<details>');
      lines.push('<summary>Thinking</summary>');
      lines.push('');
      lines.push(msg.thoughts.trim());
      lines.push('');
      lines.push('</details>');
      lines.push('');
    }

    let body = options.includeImages ? msg.content : stripImagesFromMarkdown(msg.content);
    if (options.mathFormat === 'paren') {
      body = convertDollarMathToParen(body);
    }
    lines.push(body.trim());
    lines.push('');

    if (idx < messages.length - 1) {
      lines.push('---');
      lines.push('');
    }
  });

  if (options.showFooter) {
    lines.push('');
    lines.push(`*Developed by FerryPot Studio — Exported ${formatDate(Date.now())}*`);
  }

  return `${lines.join('\n').replace(/\n{4,}/g, '\n\n\n').trim()}\n`;
}

/**
 * Self-contained CSS embedded into standalone HTML exports.
 * Neutral document palette (no app UI accent color bleeding into exports).
 */
const STANDALONE_HTML_CSS = `
:root {
  --bg: #F3F4F6;
  --sheet: #FFFFFF;
  --fg: #111827;
  --muted: #4B5563;
  --border: #E5E7EB;
  --accent: #111827;
  --accent-soft: #F3F4F6;
  --user-bg: #F9FAFB;
  --user-border: #E5E7EB;
  --code-bg: #F9FAFB;
  --code-header: #F3F4F6;
  --code-fg: #111827;
  --quote-bg: #F9FAFB;
  --font-body: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  --font-heading: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  --font-mono: 'JetBrains Mono', 'Fira Code', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

[data-theme="academic"] {
  --bg: #F3F4F6;
  --sheet: #FFFFFF;
  --fg: #111827;
  --border: #D1D5DB;
  --user-border: #D1D5DB;
  --font-body: 'Lora', Georgia, 'Times New Roman', serif;
  --font-heading: 'Lora', Georgia, 'Times New Roman', serif;
}

[data-theme="contrast"] {
  --code-bg: #111827;
  --code-header: #1F2937;
  --code-fg: #F9FAFB;
}

[data-theme="minimal"] {
  --bg: #FFFFFF;
  --sheet: #FFFFFF;
  --user-bg: #FFFFFF;
  --user-border: #E5E7EB;
  --quote-bg: #FFFFFF;
}

html.dark {
  --bg: #0F172A;
  --sheet: #111827;
  --fg: #F9FAFB;
  --muted: #9CA3AF;
  --border: #374151;
  --user-bg: #1F2937;
  --user-border: #374151;
  --code-bg: #030712;
  --code-header: #1F2937;
  --code-fg: #F9FAFB;
  --quote-bg: #1F2937;
  --accent: #F9FAFB;
  --accent-soft: #1F2937;
}

* { box-sizing: border-box; }
html { scroll-behavior: smooth; }
body {
  margin: 0;
  background: var(--bg);
  color: var(--fg);
  font-family: var(--font-body);
  line-height: 1.65;
  font-size: 15px;
  padding: 28px 16px 56px;
}
body[data-font="sm"] { font-size: 13.5px; }
body[data-font="lg"] { font-size: 16.5px; }

.toolbar {
  max-width: 820px;
  margin: 0 auto 14px;
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
.toolbar button {
  border: 1px solid var(--border);
  background: var(--sheet);
  color: var(--fg);
  font-family: inherit;
  font-size: 12.5px;
  font-weight: 500;
  padding: 6px 12px;
  border-radius: 7px;
  cursor: pointer;
}
.toolbar button:hover { border-color: var(--accent); }

.sheet {
  max-width: 820px;
  margin: 0 auto;
  background: var(--sheet);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 44px 48px;
}

.doc-header {
  padding-bottom: 20px;
  margin-bottom: 26px;
  border-bottom: 2px solid var(--border);
}
.doc-title {
  margin: 0 0 6px;
  font-family: var(--font-heading);
  font-size: 1.85em;
  line-height: 1.25;
  letter-spacing: -0.02em;
}
.doc-subtitle {
  margin: 0 0 10px;
  color: var(--muted);
  font-size: 1em;
}
.doc-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  font-size: 12px;
  color: var(--muted);
}
.badge {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 6px;
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 600;
  font-size: 11px;
}

.toc {
  margin: 0 0 28px;
  padding: 16px 20px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: var(--quote-bg);
}
.toc h2 { margin: 0 0 10px; font-size: 12.5px; font-weight: 600; color: var(--fg); }
.toc ol { margin: 0; padding-left: 20px; font-size: 0.92em; }
.toc li { margin: 4px 0; }
.toc a { color: var(--fg); text-decoration: none; }
.toc a:hover { color: var(--accent); text-decoration: underline; }

.msg { margin: 22px 0; }
.msg + .msg { padding-top: 18px; border-top: 1px solid var(--border); }
.msg-user {
  background: var(--user-bg);
  border: 1px solid var(--user-border);
  border-radius: 8px;
  padding: 14px 18px;
}
.msg-role {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
  font-size: 12px;
  font-weight: 700;
  color: var(--muted);
}
.msg-role .role-user { color: var(--accent); }
.msg-role .role-time { font-weight: 400; margin-left: auto; }

.thoughts {
  margin: 10px 0 14px;
  border: 1px dashed var(--border);
  border-radius: 8px;
  padding: 8px 12px;
  font-size: 0.88em;
  color: var(--muted);
}
.thoughts summary { cursor: pointer; font-weight: 600; }

.prose h1, .prose h2, .prose h3, .prose h4 {
  font-family: var(--font-heading);
  line-height: 1.3;
  margin: 1.3em 0 0.5em;
  page-break-after: avoid;
  break-after: avoid;
}
.prose h1:first-child, .prose h2:first-child, .prose h3:first-child, .prose p:first-child { margin-top: 0; }
.prose p { margin: 0.65em 0; }
.prose p:last-child { margin-bottom: 0; }
.prose ul, .prose ol { margin: 0.6em 0; padding-left: 1.5em; }
.prose li { margin: 0.25em 0; }
.prose blockquote {
  margin: 1em 0;
  padding: 10px 16px;
  border: 1px solid var(--border);
  background: var(--quote-bg);
  border-radius: 8px;
}
.prose blockquote p { margin: 0.3em 0; }
.prose a { color: var(--accent); }
.prose hr { border: none; border-top: 1px solid var(--border); margin: 1.4em 0; }
.prose img {
  display: block;
  max-width: 100%;
  height: auto;
  border-radius: 8px;
  border: 1px solid var(--border);
  margin: 1em 0;
  break-inside: avoid;
}
.prose :not(pre) > code {
  font-family: var(--font-mono);
  font-size: 0.88em;
  background: var(--code-header);
  padding: 1.5px 5px;
  border-radius: 4px;
}

.cp-code-block {
  margin: 1em 0;
  border: 1px solid var(--border);
  border-radius: 8px;
  overflow: hidden;
  background: var(--code-bg);
  break-inside: avoid;
}
.cp-code-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 6px 12px;
  background: var(--code-header);
  border-bottom: 1px solid var(--border);
  font-family: var(--font-mono);
  font-size: 11px;
  color: var(--accent);
}
[data-theme="contrast"] .cp-code-header,
html.dark .cp-code-header { color: #E5E7EB; border-bottom-color: #374151; }
.cp-copy-btn {
  border: 1px solid currentColor;
  background: transparent;
  color: inherit;
  font-size: 11px;
  padding: 2px 8px;
  border-radius: 5px;
  cursor: pointer;
  opacity: 0.85;
}
.cp-copy-btn:hover { opacity: 1; }
.cp-code-block pre {
  margin: 0;
  padding: 14px 16px;
  overflow-x: auto;
  background: var(--code-bg);
  color: var(--code-fg);
  font-family: var(--font-mono);
  font-size: 0.86em;
  line-height: 1.55;
}
.cp-code-block code { font-family: inherit; }

.cp-table-wrap { overflow-x: auto; margin: 1em 0; }
.prose table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.92em;
  break-inside: avoid;
}
.prose th, .prose td {
  border: 1px solid var(--border);
  padding: 8px 12px;
  text-align: left;
  vertical-align: top;
}
.prose th { background: #F3F4F6; color: #111827; font-weight: 600; }
html.dark .prose th { background: #1F2937; color: #F9FAFB; }

/* Native MathML styling (works 100% offline in modern browsers) */
math[display="block"], .katex-display {
  display: block;
  margin: 1.1em 0;
  padding: 10px 12px;
  overflow-x: auto;
  text-align: center;
  break-inside: avoid;
}
math { font-size: 1.06em; }

/* Neutral print-safe highlight.js token colors */
.hljs-comment, .hljs-quote { color: #6B7280; font-style: italic; }
.hljs-keyword, .hljs-selector-tag, .hljs-literal, .hljs-section, .hljs-link { color: #111827; font-weight: 700; }
.hljs-string, .hljs-title, .hljs-name, .hljs-type, .hljs-attribute, .hljs-symbol, .hljs-bullet, .hljs-addition { color: #374151; }
.hljs-number, .hljs-meta, .hljs-built_in, .hljs-builtin-name, .hljs-params { color: #1F2937; font-weight: 500; }
.hljs-title.function_, .hljs-function .hljs-title { color: #111827; font-weight: 600; }
.hljs-variable, .hljs-template-variable, .hljs-deletion { color: #4B5563; }
[data-theme="contrast"] .hljs-keyword, html.dark .hljs-keyword,
[data-theme="contrast"] .hljs-literal, html.dark .hljs-literal,
[data-theme="contrast"] .hljs-section, html.dark .hljs-section { color: #FFFFFF; font-weight: 700; }
[data-theme="contrast"] .hljs-string, html.dark .hljs-string,
[data-theme="contrast"] .hljs-title, html.dark .hljs-title,
[data-theme="contrast"] .hljs-type, html.dark .hljs-type,
[data-theme="contrast"] .hljs-attribute, html.dark .hljs-attribute,
[data-theme="contrast"] .hljs-symbol, html.dark .hljs-symbol,
[data-theme="contrast"] .hljs-bullet, html.dark .hljs-bullet,
[data-theme="contrast"] .hljs-addition, html.dark .hljs-addition { color: #D1D5DB; }
[data-theme="contrast"] .hljs-number, [data-theme="contrast"] .hljs-built_in,
[data-theme="contrast"] .hljs-meta, [data-theme="contrast"] .hljs-params,
html.dark .hljs-number, html.dark .hljs-built_in,
html.dark .hljs-meta, html.dark .hljs-params { color: #E5E7EB; }
[data-theme="contrast"] .hljs-title.function_, html.dark .hljs-title.function_,
[data-theme="contrast"] .hljs-function .hljs-title, html.dark .hljs-function .hljs-title { color: #F9FAFB; }
[data-theme="contrast"] .hljs-variable, html.dark .hljs-variable,
[data-theme="contrast"] .hljs-deletion, html.dark .hljs-deletion { color: #9CA3AF; }
[data-theme="contrast"] .hljs-comment, html.dark .hljs-comment { color: #9CA3AF; }

.doc-footer {
  margin-top: 32px;
  padding-top: 14px;
  border-top: 1px solid var(--border);
  font-size: 11.5px;
  color: var(--muted);
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: 12px;
}
.doc-footer-left {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.doc-footer-center {
  color: var(--accent);
  font-weight: 600;
  text-align: center;
  white-space: nowrap;
}
.doc-footer-right {
  text-align: right;
  white-space: nowrap;
}

@media (max-width: 680px) {
  body { padding: 12px 8px 36px; }
  .sheet { padding: 24px 20px; }
  .doc-footer { grid-template-columns: 1fr; text-align: center; gap: 4px; }
  .doc-footer-right { text-align: center; }
}

@media print {
  body { background: #fff !important; padding: 0 !important; }
  .toolbar, .cp-copy-btn { display: none !important; }
  .sheet { border: none !important; padding: 0 !important; max-width: 100% !important; }
  .cp-table-wrap { overflow: visible !important; }
  .cp-code-block pre { white-space: pre-wrap !important; word-break: break-word !important; }
  .doc-footer { break-inside: avoid; page-break-inside: avoid; }
  thead { display: table-header-group; }
}
`;

const STANDALONE_HTML_SCRIPT = `
<script>
document.addEventListener('click', function (e) {
  var btn = e.target.closest('[data-copy-code]');
  if (btn) {
    var block = btn.closest('.cp-code-block');
    var code = block ? block.querySelector('code') : null;
    if (!code) return;
    navigator.clipboard.writeText(code.innerText).then(function () {
      var prev = btn.textContent;
      btn.textContent = 'Copied!';
      setTimeout(function () { btn.textContent = prev; }, 1400);
    });
  }
  if (e.target.closest('[data-toggle-theme]')) {
    document.documentElement.classList.toggle('dark');
  }
  if (e.target.closest('[data-print-doc]')) {
    window.print();
  }
});
</script>
`;

/**
 * Generate a complete, self-contained standalone `.html` file that works 100% offline.
 */
export function exportToStandaloneHtml(conv: ChatConversation, options: ExportOptions): string {
  const messages = getIncludedMessages(conv);
  const katexCdnTag = options.htmlOfflineMath
    ? ''
    : `<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.19.4/dist/katex.min.css" crossorigin="anonymous" />`;

  const tocItems = options.showToc
    ? messages
        .map((m, idx) => ({ m, idx }))
        .filter(({ m }) => m.role === 'user')
        .map(
          ({ m, idx }) =>
            `<li><a href="#message-${idx + 1}">${escapeHtml(buildTocSnippet(m.content))}</a></li>`
        )
        .join('\n')
    : '';

  const messagesHtml = messages
    .map((msg, idx) => {
      const isUser = msg.role === 'user';
      const roleLabel = isUser ? options.userLabel : options.assistantLabel;
      const bodyMd = options.includeImages ? msg.content : stripImagesFromMarkdown(msg.content);
      const rendered = renderMarkdown(bodyMd, {
        offlineMathml: options.htmlOfflineMath,
        copyButton: true,
      });

      const thoughtsHtml =
        options.includeThoughts && msg.thoughts
          ? `<details class="thoughts"><summary>Thinking</summary><div class="prose">${renderMarkdown(
              msg.thoughts,
              { offlineMathml: options.htmlOfflineMath }
            )}</div></details>`
          : '';

      const roleHeader = options.showRoles
        ? `<div class="msg-role">
            <span class="${isUser ? 'role-user' : ''}">${escapeHtml(roleLabel)}</span>
            ${
              options.showModelBadge && !isUser && msg.model
                ? `<span class="badge">${escapeHtml(msg.model)}</span>`
                : ''
            }
            ${
              options.showTimestamps && msg.timestamp
                ? `<span class="role-time">${escapeHtml(formatDate(msg.timestamp))}</span>`
                : ''
            }
          </div>`
        : '';

      return `<article class="msg ${isUser ? 'msg-user' : 'msg-assistant'}" id="message-${idx + 1}">
        ${roleHeader}
        ${thoughtsHtml}
        <div class="prose">${rendered}</div>
      </article>`;
    })
    .join('\n');

  const headerHtml = options.showHeader
    ? `<header class="doc-header">
        <h1 class="doc-title">${escapeHtml(conv.title)}</h1>
        ${options.subtitle.trim() ? `<p class="doc-subtitle">${escapeHtml(options.subtitle.trim())}</p>` : ''}
        <div class="doc-meta">
          <span class="badge">ChatGPT</span>
          ${options.showModelBadge && conv.model ? `<span>Model: ${escapeHtml(conv.model)}</span>` : ''}
          ${options.showTimestamps && conv.createdAt ? `<span>${escapeHtml(formatDate(conv.createdAt))}</span>` : ''}
          <span>${messages.length} message${messages.length === 1 ? '' : 's'}</span>
        </div>
      </header>`
    : '';

  const tocHtml =
    options.showToc && tocItems
      ? `<nav class="toc" aria-label="Prompts index"><h2>Prompts Index</h2><ol>${tocItems}</ol></nav>`
      : '';

  const footerHtml = options.showFooter
    ? `<footer class="doc-footer">
        <span class="doc-footer-left">${escapeHtml(conv.title)}</span>
        <span class="doc-footer-center">Developed by FerryPot Studio</span>
        <span class="doc-footer-right">${escapeHtml(formatDate(Date.now()))}</span>
      </footer>`
    : '';

  const toolbarHtml = `<div class="toolbar">
    ${options.htmlThemeToggle ? '<button type="button" data-toggle-theme>Toggle Dark / Light</button>' : ''}
    <button type="button" data-print-doc>Print / Save PDF</button>
  </div>`;

  return `<!doctype html>
<html lang="en" data-theme="${escapeHtml(options.theme)}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(conv.title)}</title>
  ${katexCdnTag}
  <style>${STANDALONE_HTML_CSS}</style>
</head>
<body data-font="${escapeHtml(options.fontScale)}">
  ${toolbarHtml}
  <main class="sheet">
    ${headerHtml}
    ${tocHtml}
    ${messagesHtml}
    ${footerHtml}
  </main>
  ${STANDALONE_HTML_SCRIPT}
</body>
</html>
`;
}

/**
 * Fallback neutral print helper when running on static hosting (no local `/api/export-pdf` server).
 * Prints the clean neutral export HTML inside a hidden iframe so users still get crisp vector PDFs.
 */
function printHtmlViaHiddenIframe(html: string): void {
  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  iframe.setAttribute('aria-hidden', 'true');
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document;
  if (!doc || !iframe.contentWindow) {
    iframe.remove();
    window.print();
    return;
  }

  doc.open();
  doc.write(html);
  doc.close();

  setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      setTimeout(() => iframe.remove(), 2000);
    }
  }, 250);
}

/**
 * Generate and download a real vector PDF file via the local headless Chromium endpoint
 * (`/api/export-pdf`) with ZERO print dialog box. On static hosting where `/api/export-pdf`
 * is unavailable, gracefully falls back to printing the neutral document via hidden iframe.
 */
export async function exportAndDownloadPdf(
  conv: ChatConversation,
  options: ExportOptions
): Promise<{ filename: string; mode: 'download' | 'print-fallback' }> {
  const filename = slugifyFilename(conv.title, 'pdf');
  const htmlForServer = exportToStandaloneHtml(conv, {
    ...options,
    showFooter: false,
    htmlThemeToggle: false,
    htmlOfflineMath: true,
  });

  try {
    const resp = await fetch('/api/export-pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        html: htmlForServer,
        title: conv.title,
        filename,
        pageSize: options.pageSize,
        margin: options.margin,
        showFooter: options.showFooter,
      }),
    });

    const contentType = resp.headers.get('content-type') || '';
    if (resp.ok && contentType.includes('application/pdf')) {
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      return { filename, mode: 'download' };
    }
  } catch {
    // Fall through to browser print fallback on static hosting
  }

  const htmlForPrint = exportToStandaloneHtml(conv, {
    ...options,
    showFooter: options.showFooter,
    htmlThemeToggle: false,
    htmlOfflineMath: true,
  });
  printHtmlViaHiddenIframe(htmlForPrint);
  return { filename, mode: 'print-fallback' };
}
