# ChatPress — Implemented Features & Project Reference

A complete summary of everything currently implemented in **ChatPress** (ChatGPT Conversation Exporter), a privacy-first, client-side web app built with React, TypeScript, Vite, and Tailwind CSS.

> **Privacy Model:** 100% local in the browser. No backend, no API keys, and no conversation data is ever uploaded.

---

## 1. Input & Import Capabilities

| Input Method | Details |
| :--- | :--- |
| **Public Share Link** (`chatgpt.com/share/...`) | First/default tab in the Import modal. Calls the built-in local proxy (`/api/fetch-share`) wired into both `npm run dev` and `npm run preview`. Strictly validates HTTPS `chatgpt.com`/`chat.openai.com` `/share/...` URLs (SSRF-safe). Extracts `__NEXT_DATA__` JSON, React Router turbo-stream payloads (`streamController.enqueue`), embedded `application/json` blocks, or semantic HTML turns. Clearly reports deleted/private links and Cloudflare/anti-bot blocks with a one-click fallback to the **Paste Chat** tab (never attempts to bypass challenges). |
| **Direct Rich-HTML Paste** (`Ctrl+C` → `Ctrl+V`) | Intercepts `text/html` from the clipboard alongside `text/plain`. Shows live detection stats (turns, code blocks, tables, equations, images) before importing. |
| **Official ChatGPT `.zip` Export** | Reads `conversations.json` directly inside the ZIP via `JSZip` without manual unzipping. Extracts up to 150 embedded image assets (`png`, `jpg`, `jpeg`, `webp`, `gif`, `svg`) as base64 data URIs so offline HTML and PDF exports display them. |
| **`conversations.json` Upload** | Supports both full-history arrays and single conversation JSON objects. |
| **Saved `.html` / `.htm` Upload** | Parses saved ChatGPT web pages and strips UI chrome. |
| **Plain-Text / `.md` / `.txt` Upload** | Splits transcripts on common ChatGPT role markers while safely ignoring markers inside fenced code blocks. |
| **Searchable Conversation Picker** | Opens automatically when importing multi-chat `.json` / `.zip` archives. Filters by title or message text and displays message count, model, and date. |
| **Built-In Sample Conversation** | Loads a showcase thread on first visit containing headings, a GFM table, syntax-highlighted TypeScript code, inline & display LaTeX math, blockquote, nested lists, reasoning thoughts, and an embedded SVG diagram. |

---

## 2. Smart Parsing & Cleanup (Fixes Common Extension Bugs)

- **Exact LaTeX Extraction (`src/lib/htmlToMarkdown.ts`)**: Reads `<annotation encoding="application/x-tex">` directly from KaTeX and MathML nodes so copied equations never duplicate into garbled text.
- **Clean Code Blocks**: Detects language labels from `class="language-xxx"` or ChatGPT header bars, strips UI buttons (`Copy code`, `Edit`, `Run`), normalizes aliases (`py` → `python`, `ts` → `typescript`, etc.), and chooses dynamic fence lengths (3+ backticks if code contains triple backticks).
- **UI Chrome Removal**: Strips buttons, SVGs, `.sr-only` accessibility labels, action bars, `<script>`, `<style>`, and `<noscript>` tags before Turndown conversion.
- **Tree-Branch Traversal (`src/lib/parsers.ts`)**: Walks ChatGPT's `mapping` graph backward from `current_node` so only the active conversation branch is exported (excluding abandoned edits and regenerated drafts).
- **Special Content Types**:
  - `multimodal_text`: Resolves `image_asset_pointer` references against extracted `.zip` images (or leaves a helpful placeholder if only JSON was uploaded).
  - `code` & `execution_output`: Formats Code Interpreter snippets and outputs cleanly and merges consecutive assistant turns.
  - `thoughts`: Captures `o1`/`o3`/`o4` reasoning summaries separately so you can toggle them on or off.
  - Strips ChatGPT private-use citation tokens (`\ue200...\ue201`) and zero-width space artifacts.
- **Safe Math Delimiter Normalization (`src/lib/mathNormalize.ts`)**: Converts `\( ... \)` → `$ ... $` and `\[ ... \]` → `$$ ... $$` **outside** code fences and inline code spans. Supports reverse conversion for Markdown export while preserving currency values like `$5 and $10`.
- **Role Marker Splitting**: Recognizes `You said:` / `ChatGPT said:`, `**You:**` / `**ChatGPT:**`, `### User` / `### Assistant`, and `You:` / `ChatGPT:` outside fenced code blocks.

---

## 3. Rendering Pipeline (`src/lib/renderer.ts`)

- Built on `unified` → `remark-parse` → `remark-gfm` → `remark-math` → `remark-rehype` → `rehype-katex` → `rehype-highlight` → `rehype-stringify`.
- **Sanitization**: Uses `DOMPurify` with an explicit MathML tag/attribute allowlist and restricted URI schemes (`https`, `http`, `mailto`, `tel`, `blob`, `data:image/*`).
- **Dual Math Output**:
  - Preview & PDF: KaTeX `htmlAndMathml` with **locally bundled KaTeX CSS & fonts** (vector-sharp even offline).
  - Standalone HTML: Offline native **MathML** by default (zero CDN dependency), with an optional toggle for KaTeX HTML/CSS.
- **Enhancements**: Wraps `<pre><code>` blocks with language header bars (and Copy buttons in standalone HTML), wraps tables for horizontal scrolling on screen (unwrapped for print), and sets external links to open in new tabs with `noopener noreferrer`.

---

## 4. Export Formats (`src/lib/exporters.ts`)

### PDF (`Save PDF`)
- Native browser print-to-PDF (`@media print` + `window.print()`) for **crisp, selectable, searchable text** (no blurry rasterized canvas).
- Dynamic `@page` rule matching selected **Page Size** (`A4` or `Letter`) and **Margins** (`Compact`, `Normal`, `Wide`).
- `break-inside: avoid` on code blocks, tables, images, blockquotes, and display math; `break-after: avoid` on headings and role labels.
- Wraps long code lines on print so code never clips off the right edge of the page.
- Automatically sets a clean slugified filename suggestion in the print dialog.
- Tip displayed in settings to enable **Background graphics** for shaded cards and code blocks.

### Markdown (`.md` + Clipboard Copy)
- Clean GitHub-Flavored Markdown (GFM).
- Optional **YAML frontmatter** (title, subtitle, source, model, date, message count, export timestamp) — ready for Obsidian, Notion, and static site generators.
- Switchable math delimiters: **`$...$` / `$$...$$`** or **`\(...\)` / `\[...\]`**.
- Optional Prompts Index (TOC) with anchor links.
- Optional collapsible `<details>` block for reasoning/thinking traces.
- One-click **Copy Markdown** button in the top bar.

### Standalone HTML (`.html`)
- Single completely self-contained `.html` file with all CSS and interactive script embedded inline.
- Works 100% offline with zero external CDN requests when **Offline math** is enabled (MathML).
- Built-in **Copy** button on every code block.
- Optional **Dark / Light theme toggle** button.
- Built-in **Print / Save PDF** button and print stylesheet inside the exported file.
- Matches the selected document theme (`Clean`, `Academic`, `Dark Code`, or `Minimal`).

---

## 5. Workspace UI & Customization

- **Editable Document Title** directly in the top bar.
- **Live Paper Preview** synced to your selected theme, page width (`A4`/`Letter`), font scale, and toggles.
- **Hover Actions on Every Message**:
  - Include / Exclude from export
  - Flip role (`User` ↔ `Assistant`)
  - Inline Markdown editor (`Save` / `Cancel`)
  - Move Up / Move Down to reorder
  - Delete message
- **Message Management**: Select All / Deselect All, live `selected / total` counter, Add Prompt, Add Reply, and Switch Conversation (when an archive has multiple threads).
- **Document Themes**:
  - **Clean** — crisp modern sans-serif with emerald accents
  - **Academic** — warm editorial paper tone with serif typography (`Lora`)
  - **Dark Code** — dark slate syntax-highlighted code blocks with light high-contrast tokens
  - **Minimal** — quiet monochrome layout
- **Layout & Content Toggles**:
  - Page Size (`A4` / `Letter`), Text Size (`SM` / `MD` / `LG`), Margins (`Compact` / `Normal` / `Wide`)
  - Optional subtitle and customizable User / AI role labels
  - Toggle Document header, Role labels, Prompts index (TOC with word-boundary truncation), Images & diagrams, Model badge, Timestamps, Footer note, and Reasoning/thinking (shown automatically when present)
  - Markdown math format, YAML frontmatter, offline HTML math, HTML dark/light toggle
- **Responsive Drawer**: Side-by-side sidebar on desktop; collapsible overlay drawer with backdrop and close button on smaller screens.
- **Accessibility**: `role="dialog"` and `aria-modal="true"` on modals, clear `aria-label` attributes, and toast notifications for actions.

---

## 6. Project Structure

```text
├── index.html                        # App entry HTML & Google Fonts
├── package.json                      # Dependencies & scripts
├── tsconfig.json                     # Strict TypeScript config
├── vite.config.ts                    # Vite + React + Tailwind v4 + /api/fetch-share middleware
├── server/
│   └── shareProxy.ts                 # SSRF-safe ChatGPT share URL fetcher & payload extractor
├── README.md                         # Repo overview & quick start
├── FEATURES.md                       # This complete feature reference
└── src/
    ├── main.tsx                      # React root entry
    ├── index.css                     # Themes, typography, highlight.js & @media print styles
    ├── types.ts                      # Core TypeScript types & default export options
    ├── vite-env.d.ts                 # Vite client & turndown-plugin-gfm declarations
    ├── App.tsx                       # Main workspace, header, live preview & print host
    ├── components/
    │   ├── ImportModal.tsx           # Paste HTML/text & file upload (.zip/.json/.html/.md/.txt)
    │   ├── ConversationPicker.tsx    # Searchable picker for multi-chat archives
    │   ├── SettingsPanel.tsx         # Theme, PDF layout, content & format controls
    │   └── MessageView.tsx           # Memoized renderer + hover toolbar + inline editor
    └── lib/
        ├── mathNormalize.ts          # Math delimiter conversion & internal token cleanup
        ├── htmlToMarkdown.ts         # ChatGPT-tuned Turndown converter (KaTeX, code, tables)
        ├── parsers.ts                # HTML, plain-text, conversations.json & .zip parsers
        ├── renderer.ts               # unified/remark/rehype/KaTeX/highlight/DOMPurify pipeline
        ├── exporters.ts              # Markdown & standalone HTML exporters + file download
        └── sampleData.ts             # Built-in sample conversation with inline SVG diagram
```

---

## 7. Tech Stack & Scripts

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, `lucide-react`
- **Parsing & Conversion:** `turndown`, `turndown-plugin-gfm`, `jszip`
- **Markdown / Math / Code / Security:** `unified`, `remark-parse`, `remark-gfm`, `remark-math`, `remark-rehype`, `rehype-katex`, `rehype-highlight`, `rehype-stringify`, `katex`, `highlight.js`, `dompurify`

```bash
npm install        # Install dependencies
npm run dev        # Start dev server (http://localhost:5173)
npm run typecheck  # Run TypeScript check
npm run build      # Build production bundle to dist/
npm run preview    # Preview production build locally
```

---

## 8. Verification Summary

- `npm run typecheck` and `npm run build` pass with zero errors.
- Verified math normalization and parser edge cases via `vite-node` (code-fence protection, currency preservation, internal token stripping, branching `conversations.json` traversal, thoughts extraction, and plain-text role splitting).
- Verified UI visually in browser at desktop and narrow viewports with 0 console errors, 0 failed network requests, 9/9 KaTeX formulas rendered cleanly, theme switching, Prompts Index TOC, and Import modal tabs.
