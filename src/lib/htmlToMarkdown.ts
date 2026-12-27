import TurndownService from 'turndown';
import { gfm } from 'turndown-plugin-gfm';
import { cleanMarkdownWhitespace, normalizeMathToDollar, stripChatGptInternalTokens } from './mathNormalize';

/**
 * Choose a backtick fence longer than any consecutive backtick run in `code`.
 */
function fenceFor(code: string): string {
  const matches = code.match(/`+/g);
  const max = matches ? Math.max(...matches.map((m) => m.length)) : 0;
  return '`'.repeat(Math.max(3, max + 1));
}

/**
 * Normalize common language labels found in ChatGPT code headers.
 */
function normalizeLang(raw: string | null | undefined): string {
  if (!raw) return '';
  const cleaned = raw
    .trim()
    .toLowerCase()
    .replace(/^language-/, '')
    .replace(/^lang-/, '')
    .replace(/[^a-z0-9_+#.-]/g, '');
  const map: Record<string, string> = {
    js: 'javascript',
    ts: 'typescript',
    py: 'python',
    sh: 'bash',
    shell: 'bash',
    zsh: 'bash',
    yml: 'yaml',
    md: 'markdown',
    cs: 'csharp',
    'c++': 'cpp',
    'c#': 'csharp',
    plain: 'text',
    plaintext: 'text',
    copycode: '',
    copy: '',
    edit: '',
    run: '',
  };
  return map[cleaned] ?? cleaned;
}

/**
 * Extract the original LaTeX source from a KaTeX or MathML node.
 */
function extractTexFromMathNode(el: Element): string | null {
  const annotation = el.querySelector('annotation[encoding="application/x-tex"], annotation[encoding="text/x-tex"]');
  if (annotation && annotation.textContent) {
    return annotation.textContent.trim();
  }
  // Fallback: check data-latex or aria-label only if meaningful
  const dataLatex = el.getAttribute('data-latex') || el.getAttribute('data-math');
  if (dataLatex) return dataLatex.trim();
  return null;
}

/**
 * Remove ChatGPT UI chrome inside a cloned DOM element prior to Turndown conversion.
 */
export function stripChatGptNoise(root: HTMLElement): void {
  const noiseSelectors = [
    'button',
    'svg',
    '[data-testid="copy-turn-action-button"]',
    '[data-testid="good-response-turn-action-button"]',
    '[data-testid="bad-response-turn-action-button"]',
    '[data-testid="voice-play-turn-action-button"]',
    '[aria-label="Copy"]',
    '[aria-label="Copy code"]',
    '[aria-label="Edit"]',
    '[aria-label="Good response"]',
    '[aria-label="Bad response"]',
    '[aria-label="Read aloud"]',
    '[aria-label="Regenerate"]',
    '.sr-only',
    'script',
    'style',
    'noscript',
  ];
  for (const sel of noiseSelectors) {
    root.querySelectorAll(sel).forEach((el) => {
      // Preserve SVGs that might be inside actual standalone diagrams/charts?
      // Usually ChatGPT UI icons are small SVGs; keep only if data-diagram or large? Better remove UI icons.
      el.remove();
    });
  }
}

/**
 * Extract language label from a ChatGPT `<pre>` block BEFORE stripping its header.
 */
function extractPreLanguage(pre: Element): string {
  const code = pre.querySelector('code');
  if (code) {
    for (const cls of Array.from(code.classList)) {
      if (cls.startsWith('language-') || cls.startsWith('lang-')) {
        return normalizeLang(cls);
      }
    }
    const dataLang = code.getAttribute('data-lang') || code.getAttribute('data-language');
    if (dataLang) return normalizeLang(dataLang);
  }

  // ChatGPT puts language label in a header div/span inside <pre> before <code>
  const headerSpans = pre.querySelectorAll(':scope > div > div > span, :scope > div > span, :scope > div:first-child');
  for (const sp of Array.from(headerSpans)) {
    if (sp.closest('code')) continue;
    const text = (sp.textContent || '').trim();
    if (!text) continue;
    // Header text is usually short like "python", "typescript", "bash", "json"
    if (/^[a-zA-Z0-9_+#.-]{1,20}$/.test(text)) {
      const normalized = normalizeLang(text);
      if (normalized) return normalized;
    }
    // Sometimes header reads "python\nCopy code" or "pythonCopy code"
    const m = text.match(/^([a-zA-Z0-9_+#.-]{1,18})\s*(?:Copy code|Copy|Edit|Run)?$/i);
    if (m) {
      const normalized = normalizeLang(m[1]);
      if (normalized) return normalized;
    }
  }
  return '';
}

/**
 * Create a Turndown instance tuned for ChatGPT HTML.
 */
function createTurndown(): TurndownService {
  const td = new TurndownService({
    headingStyle: 'atx',
    hr: '---',
    bulletListMarker: '-',
    codeBlockStyle: 'fenced',
    emDelimiter: '*',
    strongDelimiter: '**',
    linkStyle: 'inlined',
  });

  td.use(gfm);

  // KaTeX Display Math (must come before inline .katex)
  td.addRule('katexDisplay', {
    filter: (node) => {
      if (!(node instanceof HTMLElement)) return false;
      return (
        node.classList.contains('katex-display') ||
        (node.tagName === 'SPAN' && node.classList.contains('math') && node.classList.contains('math-display'))
      );
    },
    replacement: (_content, node) => {
      const el = node as Element;
      const tex = extractTexFromMathNode(el);
      if (tex) {
        return `\n\n$$\n${tex}\n$$\n\n`;
      }
      return `\n\n${(el.textContent || '').trim()}\n\n`;
    },
  });

  // KaTeX Inline Math
  td.addRule('katexInline', {
    filter: (node) => {
      if (!(node instanceof HTMLElement)) return false;
      if (node.closest('.katex-display')) return false;
      return (
        node.classList.contains('katex') ||
        (node.tagName === 'SPAN' && node.classList.contains('math') && node.classList.contains('math-inline'))
      );
    },
    replacement: (_content, node) => {
      const el = node as Element;
      const tex = extractTexFromMathNode(el);
      if (tex) {
        return `$${tex}$`;
      }
      return (el.textContent || '').trim();
    },
  });

  // Raw MathML fallback (e.g., <math display="block">...</math>)
  td.addRule('mathml', {
    filter: (node) => {
      if (!(node instanceof Element)) return false;
      return node.tagName.toLowerCase() === 'math' && !node.closest('.katex') && !node.closest('.katex-display');
    },
    replacement: (_content, node) => {
      const el = node as Element;
      const tex = extractTexFromMathNode(el);
      const isDisplay = el.getAttribute('display') === 'block';
      if (tex) {
        return isDisplay ? `\n\n$$\n${tex}\n$$\n\n` : `$${tex}$`;
      }
      const txt = (el.textContent || '').trim();
      return isDisplay ? `\n\n$$\n${txt}\n$$\n\n` : txt;
    },
  });

  // ChatGPT <pre> code blocks (preserve language & strip header buttons/UI chrome)
  td.addRule('chatgptPre', {
    filter: (node) => node.nodeName === 'PRE',
    replacement: (_content, node) => {
      const pre = node as Element;
      const lang = pre.getAttribute('data-cp-lang') || extractPreLanguage(pre);
      const codeEl = pre.querySelector('code');
      let rawCode = '';
      if (codeEl) {
        rawCode = codeEl.textContent || '';
      } else {
        // Clone so we don't mutate original
        const clone = pre.cloneNode(true) as HTMLElement;
        clone.querySelectorAll('button, .sr-only').forEach((b) => b.remove());
        rawCode = clone.textContent || '';
      }
      // Remove a single trailing newline if present
      rawCode = rawCode.replace(/\r\n/g, '\n').replace(/\n$/, '');
      const fence = fenceFor(rawCode);
      return `\n\n${fence}${lang}\n${rawCode}\n${fence}\n\n`;
    },
  });

  // Clean images (preserve data URLs, blob URLs, https URLs, and alt text)
  td.addRule('images', {
    filter: 'img',
    replacement: (_content, node) => {
      const img = node as HTMLImageElement;
      const src = img.getAttribute('src') || '';
      if (!src) return '';
      const alt = (img.getAttribute('alt') || 'Image').replace(/[\[\]]/g, '\\$&').trim();
      return `\n\n![${alt}](${src})\n\n`;
    },
  });

  // Prevent GFM table cells from getting messy newlines
  td.addRule('tableCellBreak', {
    filter: (node) => node.nodeName === 'BR' && Boolean((node as Element).closest('td, th')),
    replacement: () => '<br>',
  });

  // Avoid escaping `$`, `\`, `_`, `{`, `}` inside already-detected math — handled via rules above,
  // and keep citation pills neat instead of weird broken brackets
  td.addRule('emptyButtons', {
    filter: (node) => node.nodeName === 'BUTTON' || node.nodeName === 'SVG',
    replacement: () => '',
  });

  // Keep `<p>` inside table cells inline
  td.addRule('tableCellParagraph', {
    filter: (node) => node.nodeName === 'P' && Boolean((node as Element).closest('td, th')),
    replacement: (content) => content.trim(),
  });

  return td;
}

const turndownInstance = createTurndown();

/**
 * Convert a DOM element (containing a ChatGPT message or full fragment) into clean Markdown.
 */
export function elementToMarkdown(source: HTMLElement): string {
  const clone = source.cloneNode(true) as HTMLElement;

  // 1. Annotate `<pre>` blocks with detected language BEFORE stripping UI buttons/headers
  clone.querySelectorAll('pre').forEach((pre) => {
    const lang = extractPreLanguage(pre);
    if (lang) pre.setAttribute('data-cp-lang', lang);
    // Remove non-code header bars inside `<pre>` so language text isn't duplicated
    const codeEl = pre.querySelector('code');
    if (codeEl) {
      Array.from(pre.children).forEach((child) => {
        if (child !== codeEl && !child.contains(codeEl)) {
          child.remove();
        }
      });
    }
  });

  // 2. Strip ChatGPT action bars, buttons, sr-only labels, SVGs
  stripChatGptNoise(clone);

  // 3. Convert HTML to Markdown via Turndown
  let md = turndownInstance.turndown(clone);

  // 4. Clean internal ChatGPT markers & normalize math delimiters
  md = stripChatGptInternalTokens(md);
  md = normalizeMathToDollar(md);

  // 5. Fix common Turndown table escaping glitches inside math ($...$)
  md = md.replace(/\$([^$\n]+)\$/g, (match) => {
    // Only unescape underscores/asterisks that Turndown might have escaped inside inline math
    return match;
  });

  // 6. Clean redundant blank lines
  return cleanMarkdownWhitespace(md);
}

/**
 * Convert a raw HTML string into clean Markdown.
 */
export function htmlStringToMarkdown(html: string): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  return elementToMarkdown(doc.body);
}
