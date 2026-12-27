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
    lines.push(`> ${metaParts.join(' · ')}`);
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
      lines.push(`## ${headerMeta.join(' · ')} {#message-${idx + 1}}`);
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
    lines.push(`*Exported with ChatPress on ${formatDate(Date.now())}.*`);
  }

  return `${lines.join('\n').replace(/\n{4,}/g, '\n\n\n').trim()}\n`;
}

/**
 * Self-contained CSS embedded into standalone HTML exports.
 * Supports light/dark modes, all 4 themes, syntax highlighting, tables, MathML, and print-to-PDF!
 */
const STANDALONE_HTML_CSS = `
:root {
  --bg: #f6f5f2;
  --sheet: #ffffff;
  --fg: #1c1917;
  --muted: #64748b;
  --border: #e5e7eb;
  --accent: #059669;
  --accent-soft: #ecfdf5;
  --user-bg: #f1f5f9;
  --user-border: #cbd5e1;
  --code-bg: #f8fafc;
  --code-header: #eef2f6;
  --code-fg: #0f172a;
  --quote-border: #059669;
  --quote-bg: #f8fafc;
  --font-body: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  --font-heading: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
  --font-mono: 'JetBrains Mono', 'Fira Code', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
}

[data-theme="academic"] {
  --bg: #f4f1ea;
  --sheet: #fffdf9;
  --fg: #1f1b16;
  --accent: #7c2d12;
  --accent-soft: #fef3c7;
  --user-bg: #f6f2ea;
  --user-border: #d6cfc2;
  --quote-border: #9a3412;
  --font-body: 'Lora', Georgia, 'Times New Roman', serif;
  --font-heading: 'Lora', Georgia, 'Times New Roman', serif;
}

[data-theme="contrast"] {
  --code-bg: #0f172a;
  --code-header: #1e293b;
  --code-fg: #e2e8f0;
  --accent: #2563eb;
  --accent-soft: #eff6ff;
  --quote-border: #2563eb;
}

[data-theme="minimal"] {
  --bg: #ffffff;
  --sheet: #ffffff;
  --user-bg: transparent;
  --user-border: #e5e7eb;
  --accent: #18181b;
  --accent-soft: #f4f4f5;
  --quote-border: #a1a1aa;
}

html.dark {
  --bg: #0c0a09;
  --sheet: #141210;
  --fg: #f5f5f4;
  --muted: #a8a29e;
  --border: #292524;
  --user-bg: #1c1917;
  --user-border: #44403c;
  --code-bg: #0f172a;
  --code-header: #1e293b;
  --code-fg: #e2e8f0;
  --quote-bg: #1c1917;
  --accent-soft: #064e3b;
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
  border-radius: 8px;
  cursor: pointer;
}
.toolbar button:hover { border-color: var(--accent); }

.sheet {
  max-width: 820px;
  margin: 0 auto;
  background: var(--sheet);
  border: 1px solid var(--border);
  border-radius: 14px;
  padding: 44px 48px;
  box-shadow: 0 8px 30px rgba(0, 0, 0, 0.04);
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
  gap: 10px;
  font-size: 12px;
  color: var(--muted);
}
.badge {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 600;
  font-size: 11px;
}

.toc {
  margin: 0 0 28px;
  padding: 16px 20px;
  border: 1px solid var(--border);
  border-radius: 10px;
  background: var(--quote-bg);
}
.toc h2 { margin: 0 0 10px; font-size: 12px; text-transform: uppercase; letter-spacing: 0.06em; color: var(--muted); }
.toc ol { margin: 0; padding-left: 20px; font-size: 0.92em; }
.toc li { margin: 4px 0; }
.toc a { color: var(--fg); text-decoration: none; }
.toc a:hover { color: var(--accent); text-decoration: underline; }

.msg { margin: 22px 0; }
.msg + .msg { padding-top: 18px; border-top: 1px solid var(--border); }
.msg-user {
  background: var(--user-bg);
  border: 1px solid var(--user-border);
  border-left: 3px solid var(--accent);
  border-radius: 10px;
  padding: 14px 18px;
}
.msg-role {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
  font-size: 11.5px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: var(--muted);
}
.msg-role .role-user { color: var(--accent); }
.msg-role .role-time { font-weight: 400; text-transform: none; letter-spacing: 0; margin-left: auto; }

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
  border-left: 3px solid var(--quote-border);
  background: var(--quote-bg);
  border-radius: 0 8px 8px 0;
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
  border-radius: 10px;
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
  color: var(--muted);
}
[data-theme="contrast"] .cp-code-header,
html.dark .cp-code-header { color: #cbd5e1; border-bottom-color: #334155; }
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
.prose th { background: var(--code-header); font-weight: 600; }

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

/* Highlight.js token colors (readable on light & dark backgrounds) */
.hljs-comment, .hljs-quote { color: #64748b; font-style: italic; }
.hljs-keyword, .hljs-selector-tag, .hljs-literal, .hljs-section, .hljs-link { color: #be123c; font-weight: 500; }
.hljs-string, .hljs-title, .hljs-name, .hljs-type, .hljs-attribute, .hljs-symbol, .hljs-bullet, .hljs-addition { color: #047857; }
.hljs-number, .hljs-meta, .hljs-built_in, .hljs-builtin-name, .hljs-params { color: #0369a1; }
.hljs-function .hljs-title, .hljs-title.function_ { color: #6d28d9; }
.hljs-variable, .hljs-template-variable, .hljs-deletion { color: #b45309; }
[data-theme="contrast"] .hljs-keyword, html.dark .hljs-keyword,
[data-theme="contrast"] .hljs-literal, html.dark .hljs-literal,
[data-theme="contrast"] .hljs-section, html.dark .hljs-section { color: #fb7185; }
[data-theme="contrast"] .hljs-string, html.dark .hljs-string,
[data-theme="contrast"] .hljs-title, html.dark .hljs-title,
[data-theme="contrast"] .hljs-type, html.dark .hljs-type,
[data-theme="contrast"] .hljs-attribute, html.dark .hljs-attribute,
[data-theme="contrast"] .hljs-symbol, html.dark .hljs-symbol,
[data-theme="contrast"] .hljs-bullet, html.dark .hljs-bullet,
[data-theme="contrast"] .hljs-addition, html.dark .hljs-addition { color: #6ee7b7; }
[data-theme="contrast"] .hljs-number, [data-theme="contrast"] .hljs-built_in,
[data-theme="contrast"] .hljs-meta, [data-theme="contrast"] .hljs-params,
html.dark .hljs-number, html.dark .hljs-built_in,
html.dark .hljs-meta, html.dark .hljs-params { color: #7dd3fc; }
[data-theme="contrast"] .hljs-title.function_, html.dark .hljs-title.function_,
[data-theme="contrast"] .hljs-function .hljs-title, html.dark .hljs-function .hljs-title { color: #c4b5fd; }
[data-theme="contrast"] .hljs-variable, html.dark .hljs-variable,
[data-theme="contrast"] .hljs-deletion, html.dark .hljs-deletion { color: #fcd34d; }
[data-theme="contrast"] .hljs-comment, html.dark .hljs-comment { color: #94a3b8; }

.doc-footer {
  margin-top: 32px;
  padding-top: 14px;
  border-top: 1px solid var(--border);
  font-size: 11.5px;
  color: var(--muted);
  display: flex;
  justify-content: space-between;
}

@media (max-width: 680px) {
  body { padding: 12px 8px 36px; }
  .sheet { padding: 24px 20px; border-radius: 10px; }
}

@media print {
  body { background: #fff !important; padding: 0 !important; }
  .toolbar, .cp-copy-btn { display: none !important; }
  .sheet { border: none !important; box-shadow: none !important; padding: 0 !important; max-width: 100% !important; }
  .cp-table-wrap { overflow: visible !important; }
  .cp-code-block pre { white-space: pre-wrap !important; word-break: break-word !important; }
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
        <span>${escapeHtml(conv.title)}</span>
        <span>Exported with ChatPress · ${escapeHtml(formatDate(Date.now()))}</span>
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
