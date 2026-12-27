# Ai Chat Expoter

**Ai Chat Expoter** is a privacy-first, client-side web app for exporting **ChatGPT** conversations into clean, neutral, print-ready **PDF**, **Markdown (`.md`)**, and **Standalone HTML (`.html`)** files.

Start on the landing page to paste a share link, copy a chat, or upload a file — then choose **Direct Export** to export immediately or **Edit and Export** to customize messages, layout, and templates before exporting.

Everything runs locally in your browser. Nothing is uploaded to any server.

## Features

- **Smart Import**
  - **Public Share Link (`chatgpt.com/share/...`)**: paste a public ChatGPT share URL to fetch and parse the conversation via the built-in local proxy (`/api/fetch-share` in `npm run dev` / `npm run preview`). If ChatGPT blocks automated fetching with an anti-bot check, the app clearly informs you and switches to the Paste Chat tab.
  - **Paste directly from ChatGPT** (`Ctrl+C` → `Ctrl+V`): captures rich HTML including code block languages, tables, images, roles, and exact LaTeX source (preventing duplicated math text).
  - **Official `.zip` & `conversations.json` exports**: follows the active `current_node` branch (skipping abandoned/regenerated drafts), extracts embedded images from `.zip` archives, and supports reasoning/thinking summaries.
  - **Saved `.html`, `.md`, and `.txt` files**: detects role markers safely while ignoring anything inside fenced code blocks.
- **Accurate Formatting**
  - GFM tables, nested lists, blockquotes, links, and inline images.
  - Syntax-highlighted code blocks with language headers.
  - Crisp LaTeX math rendering (bundled KaTeX for preview & PDF; zero-dependency MathML for offline standalone HTML).
- **Export Formats**
  - **PDF**: Native browser print-to-PDF with selectable text, `A4`/`Letter` page sizes, adjustable margins, `break-inside: avoid` for code/tables/equations, and wrapped long code lines.
  - **Markdown (`.md`)**: Clean GFM output with optional YAML frontmatter and `$...$` / `\(...\)` math format toggle.
  - **Standalone HTML (`.html`)**: Self-contained single file with embedded styles, copy buttons on code blocks, optional dark/light toggle, and offline MathML.
- **Document Editing & Themes**
  - 4 themes: **Clean**, **Academic**, **Dark Code**, and **Minimal**.
  - Inline Markdown editor, role switching, reordering, selective message inclusion/exclusion, and optional Prompts Index (TOC).

## Getting Started

```bash
npm install
npm run dev
```

Open the local URL shown in your terminal (default: `http://localhost:5173`).

### Build & Typecheck

```bash
npm run typecheck
npm run build
```

> **Tip for PDF export:** Enable **Background graphics** in the browser print dialog to preserve shaded code blocks and prompt cards.
