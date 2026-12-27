/**
 * Utilities for normalizing LaTeX math delimiters outside of code blocks/spans.
 * ChatGPT commonly outputs \( ... \) and \[ ... \], while GFM/remark-math
 * works best with $ ... $ and $$ ... $$.
 */

/**
 * Splits markdown into segments alternating between non-code text and
 * code spans/fences so transformations never corrupt code blocks.
 */
function splitByCode(input: string): Array<{ text: string; isCode: boolean }> {
  const segments: Array<{ text: string; isCode: boolean }> = [];
  const len = input.length;
  let i = 0;
  let bufferStart = 0;

  while (i < len) {
    // Check fenced code block at start of line
    const atLineStart = i === 0 || input[i - 1] === '\n';
    if (atLineStart) {
      let ws = i;
      while (ws < len && (input[ws] === ' ' || input[ws] === '\t') && ws - i < 3) ws++;
      if (input[ws] === '`' || input[ws] === '~') {
        const ch = input[ws];
        let count = 0;
        while (ws + count < len && input[ws + count] === ch) count++;
        if (count >= 3) {
          if (i > bufferStart) {
            segments.push({ text: input.slice(bufferStart, i), isCode: false });
          }
          const fenceStart = i;
          // Advance past opening fence line
          let j = ws + count;
          while (j < len && input[j] !== '\n') j++;
          if (j < len) j++;
          // Find closing fence
          while (j < len) {
            let lineEnd = j;
            while (lineEnd < len && input[lineEnd] !== '\n') lineEnd++;
            const line = input.slice(j, lineEnd);
            const trimmed = line.replace(/^[ \t]{0,3}/, '');
            const closeRe = ch === '`' ? new RegExp(`^\`{${count},}[ \\t]*$`) : new RegExp(`^~{${count},}[ \\t]*$`);
            if (closeRe.test(trimmed)) {
              j = lineEnd < len ? lineEnd + 1 : lineEnd;
              break;
            }
            j = lineEnd < len ? lineEnd + 1 : lineEnd;
          }
          segments.push({ text: input.slice(fenceStart, j), isCode: true });
          i = j;
          bufferStart = j;
          continue;
        }
      }
    }

    // Check inline code span
    if (input[i] === '`') {
      let count = 0;
      while (i + count < len && input[i + count] === '`') count++;
      const closing = '`'.repeat(count);
      const endIdx = input.indexOf(closing, i + count);
      // Ensure closing backticks match exact count
      let matchIdx = endIdx;
      while (matchIdx !== -1) {
        const before = matchIdx > 0 && input[matchIdx - 1] === '`';
        const after = matchIdx + count < len && input[matchIdx + count] === '`';
        if (!before && !after) break;
        matchIdx = input.indexOf(closing, matchIdx + 1);
      }
      if (matchIdx !== -1) {
        if (i > bufferStart) {
          segments.push({ text: input.slice(bufferStart, i), isCode: false });
        }
        const spanEnd = matchIdx + count;
        segments.push({ text: input.slice(i, spanEnd), isCode: true });
        i = spanEnd;
        bufferStart = spanEnd;
        continue;
      } else {
        i += count;
        continue;
      }
    }

    i++;
  }

  if (bufferStart < len) {
    segments.push({ text: input.slice(bufferStart), isCode: false });
  }
  return segments;
}

/**
 * Converts \[ ... \] -> $$ ... $$ and \( ... \) -> $ ... $
 * outside code blocks and inline code.
 */
export function normalizeMathToDollar(markdown: string): string {
  if (!markdown) return '';
  const segments = splitByCode(markdown);
  return segments
    .map((seg) => {
      if (seg.isCode) return seg.text;
      let text = seg.text;

      // Display math: \[ ... \]
      text = text.replace(/\\\[([\s\S]+?)\\\]/g, (_match, expr: string) => {
        const cleaned = expr.trim();
        return `\n\n$$\n${cleaned}\n$$\n\n`;
      });

      // Inline math: \( ... \)
      text = text.replace(/\\\(([\s\S]+?)\\\)/g, (_match, expr: string) => {
        const cleaned = expr.trim();
        if (!cleaned) return '';
        return `$${cleaned}$`;
      });

      // Normalize excessive blank lines created by display math expansion
      text = text.replace(/\n{3,}/g, '\n\n');
      return text;
    })
    .join('');
}

/**
 * Converts $$ ... $$ -> \[ ... \] and $ ... $ -> \( ... \)
 * outside code blocks and inline code (optional preference for Markdown export).
 */
export function convertDollarMathToParen(markdown: string): string {
  if (!markdown) return '';
  const segments = splitByCode(markdown);
  return segments
    .map((seg) => {
      if (seg.isCode) return seg.text;
      let text = seg.text;

      // Display math: $$ ... $$
      text = text.replace(/\$\$([\s\S]+?)\$\$/g, (_match, expr: string) => {
        return `\\[\n${expr.trim()}\n\\]`;
      });

      // Inline math: $ ... $ (avoid currency like $5 and $10 on same line)
      text = text.replace(/(?<!\\|\$)\$(?!\s)((?:\\\$|[^$\n])+?)(?<!\s)\$(?!\d|\$)/g, (match, expr: string) => {
        // Heuristic: skip if purely numeric/currency-looking
        if (/^\d[\d,.\s]*$/.test(expr)) return match;
        return `\\(${expr}\\)`;
      });

      return text;
    })
    .join('');
}

/**
 * Strip ChatGPT's private-use citation / entity markers (e.g., \ue200cite\ue202turn0search0\ue201).
 */
export function stripChatGptInternalTokens(text: string): string {
  if (!text) return '';
  // Remove bracketed private-use tokens like citeturn0search0
  let out = text.replace(/\ue200[\s\S]*?\ue201/g, '');
  // Remove any leftover isolated private-use characters
  out = out.replace(/[\ue200-\ue20f]/g, '');
  // Also strip zero-width spaces / BOM artifacts occasionally pasted from web UI
  out = out.replace(/\u200B/g, '');
  return out;
}

/**
 * Normalize line endings and trim trailing whitespace per line (preserving code blocks).
 */
export function cleanMarkdownWhitespace(md: string): string {
  return md
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
