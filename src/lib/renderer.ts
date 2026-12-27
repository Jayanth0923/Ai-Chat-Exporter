import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import remarkRehype from 'remark-rehype';
import rehypeKatex from 'rehype-katex';
import rehypeHighlight from 'rehype-highlight';
import rehypeStringify from 'rehype-stringify';
import DOMPurify from 'dompurify';
import { normalizeMathToDollar } from './mathNormalize';

const MATHML_TAGS = [
  'math',
  'semantics',
  'mrow',
  'mi',
  'mo',
  'mn',
  'ms',
  'mtext',
  'mspace',
  'mfrac',
  'msqrt',
  'mroot',
  'msub',
  'msup',
  'msubsup',
  'munder',
  'mover',
  'munderover',
  'mtable',
  'mtr',
  'mtd',
  'mlabeledtr',
  'mmultiscripts',
  'mprescripts',
  'none',
  'annotation',
  'annotation-xml',
  'mstyle',
  'mpadded',
  'menclose',
  'merror',
  'mfenced',
];

const MATHML_ATTRS = [
  'encoding',
  'xmlns',
  'display',
  'mathvariant',
  'mathsize',
  'mathcolor',
  'mathbackground',
  'columnalign',
  'rowalign',
  'rowspacing',
  'columnspacing',
  'stretchy',
  'fence',
  'separator',
  'lspace',
  'rspace',
  'minsize',
  'maxsize',
  'accent',
  'accentunder',
  'displaystyle',
  'scriptlevel',
  'linethickness',
  'open',
  'close',
  'separators',
  'form',
  'symmetric',
  'movablelimits',
  'largeop',
  'width',
  'height',
  'depth',
  'voffset',
  'data-lang',
  'target',
  'rel',
  'aria-hidden',
  'role',
];

const SANITIZE_CONFIG = {
  ADD_TAGS: MATHML_TAGS,
  ADD_ATTR: MATHML_ATTRS,
  ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|tel|blob):|data:image\/(?:png|jpe?g|gif|webp|svg\+xml);|#|\/)/i,
  // KaTeX uses inline styles for vertical alignment, strut height, spacing, etc.
  ALLOW_UNKNOWN_PROTOCOLS: false,
};

const previewProcessor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkMath, { singleDollarTextMath: true })
  .use(remarkRehype, { allowDangerousHtml: false })
  .use(rehypeKatex, {
    output: 'htmlAndMathml',
    strict: 'ignore',
  })
  .use(rehypeHighlight, {
    detect: true,
    ignoreMissing: true,
  })
  .use(rehypeStringify);

const mathmlProcessor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkMath, { singleDollarTextMath: true })
  .use(remarkRehype, { allowDangerousHtml: false })
  .use(rehypeKatex, {
    output: 'mathml',
    strict: 'ignore',
  })
  .use(rehypeHighlight, {
    detect: true,
    ignoreMissing: true,
  })
  .use(rehypeStringify);

function escapeHtmlAttr(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * Decorate `<pre><code class="language-xxx">...</code></pre>` blocks with a clean
 * language header bar (and an optional copy button for standalone HTML exports).
 */
function enhanceCodeBlocks(html: string, includeCopyButton: boolean): string {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');

  doc.querySelectorAll('pre').forEach((pre) => {
    const code = pre.querySelector('code');
    if (!code) return;
    let lang = '';
    for (const cls of Array.from(code.classList)) {
      if (cls.startsWith('language-')) {
        lang = cls.slice('language-'.length);
        break;
      }
    }
    const label = lang ? lang.toUpperCase() : 'CODE';
    const wrapper = doc.createElement('div');
    wrapper.className = 'cp-code-block';

    const header = doc.createElement('div');
    header.className = 'cp-code-header';

    const langSpan = doc.createElement('span');
    langSpan.className = 'cp-code-lang';
    langSpan.textContent = label;
    header.appendChild(langSpan);

    if (includeCopyButton) {
      const btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'cp-copy-btn';
      btn.textContent = 'Copy';
      btn.setAttribute('data-copy-code', 'true');
      header.appendChild(btn);
    }

    pre.parentNode?.insertBefore(wrapper, pre);
    wrapper.appendChild(header);
    wrapper.appendChild(pre);
  });

  // Make external links open safely in a new tab
  doc.querySelectorAll('a[href]').forEach((a) => {
    const href = a.getAttribute('href') || '';
    if (/^https?:\/\//i.test(href)) {
      a.setAttribute('target', '_blank');
      a.setAttribute('rel', 'noopener noreferrer');
    }
  });

  // Wrap tables for horizontal scrolling on narrow viewports (unwrapped on print)
  doc.querySelectorAll('table').forEach((table) => {
    if (table.parentElement?.classList.contains('cp-table-wrap')) return;
    const wrap = doc.createElement('div');
    wrap.className = 'cp-table-wrap';
    table.parentNode?.insertBefore(wrap, table);
    wrap.appendChild(table);
  });

  // Lazy-decode images cleanly and give alt fallback attribute
  doc.querySelectorAll('img').forEach((img) => {
    img.setAttribute('loading', 'eager');
    if (!img.getAttribute('alt')) img.setAttribute('alt', 'Embedded image');
  });

  return doc.body.innerHTML;
}

export interface RenderOptions {
  /** Use offline native MathML instead of KaTeX HTML spans (great for zero-dependency HTML exports). */
  offlineMathml?: boolean;
  /** Add a clickable Copy button inside code block headers. */
  copyButton?: boolean;
}

/**
 * Render canonical Markdown (GFM + math + code) to safe, styled HTML.
 */
export function renderMarkdown(markdown: string, options: RenderOptions = {}): string {
  if (!markdown || !markdown.trim()) return '';
  const normalized = normalizeMathToDollar(markdown);
  const processor = options.offlineMathml ? mathmlProcessor : previewProcessor;
  let rawHtml = '';
  try {
    rawHtml = String(processor.processSync(normalized));
  } catch {
    // Ultra-safe plain fallback if unexpected malformed syntax crashes a plugin
    rawHtml = `<pre><code>${escapeHtmlAttr(markdown)}</code></pre>`;
  }
  const sanitized = DOMPurify.sanitize(rawHtml, SANITIZE_CONFIG);
  return enhanceCodeBlocks(sanitized, Boolean(options.copyButton));
}
