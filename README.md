# ChatFolio — AI Chat Exporter

A privacy-first web app for turning **ChatGPT** conversations into clean, properly formatted **PDF**, **Markdown (`.md`)**, and **Standalone HTML (`.html`)** files.

Paste a public ChatGPT share link, copy a thread straight from your browser, or upload an official export archive — then either download immediately with **Direct Export** or refine messages and layout first with **Edit and Export**.

Developed by [FerryPot Studio](https://ferrypot.in)

---

## Features

- **Three Input Methods**
  - **Share Link:** Fetches public `https://chatgpt.com/share/...` and `https://chat.openai.com/share/...` pages through the built-in local proxy (`/api/fetch-share`). Supports ChatGPT's Octane (`octane-conversation-transcript`), Next.js (`__NEXT_DATA__`), and React Router turbo-stream payloads, with a clear fallback to **Paste Chat** if a page requires verification or login.
  - **Paste Chat:** Captures rich HTML clipboard content (`Ctrl+C`, `Ctrl+V`) to preserve code languages, tables, images, turn roles, and original LaTeX equations without duplication.
  - **Upload File:** Supports official ChatGPT `.zip` exports (with embedded images), `conversations.json` archives (with a searchable conversation picker and active-branch traversal), saved `.html` pages, `.md`, and `.txt` files.
- **Direct Export or Edit and Export**
  - **Download PDF / Markdown / HTML:** Export directly from the landing page without opening the editor.
  - **Edit and Export:** Open the full editor to rename the document, edit Markdown inline, switch message roles, reorder or exclude messages, pick page size/margins/font scale, and toggle headers, timestamps, model badges, prompts index (TOC), and reasoning traces.
- **Accurate Formatting**
  - GitHub-Flavored Markdown tables, nested lists, blockquotes, links, and embedded images.
  - Syntax-highlighted code blocks with language headers and wrapped print lines.
  - Crisp LaTeX math (bundled KaTeX in the editor; offline native MathML in standalone HTML and PDF exports).
  - Proper Unicode script shaping (including Telugu and other complex scripts) in generated PDFs.
- **Neutral, Print-Ready Exports**
  - **PDF (`.pdf`):** Direct file download (no print dialog) generated via local headless Chrome/Edge (`POST /api/export-pdf`). Output uses neutral black/white/gray print styling independent of the app UI theme, with a repeating centered **Developed by FerryPot Studio** footer and page numbers on every page.
  - **Markdown (`.md`):** Clean GFM with optional YAML frontmatter and `$...$` / `\(...\)` math delimiter toggle.
  - **Standalone HTML (`.html`):** Self-contained offline file with copy buttons on code blocks, optional dark/light theme toggle, and MathML equations.

---

## Requirements

- **Node.js** 20+ (Node 22+ / 24+ recommended)
- **Google Chrome** or **Microsoft Edge** installed locally for direct server-side PDF downloads (`/api/export-pdf`)

---

## Getting Started

```bash
git clone https://github.com/Jayanth0923/Ai-Chat-Expoter.git
cd Ai-Chat-Expoter
npm install
npm run dev
```

Open the local URL shown in your terminal (default: `http://localhost:5173`).

### Available Scripts

```bash
npm run dev        # Start local dev server with /api/fetch-share and /api/export-pdf
npm run typecheck  # Run TypeScript type checking
npm run build      # Build production bundle into dist/
npm run preview    # Preview production build with local API middleware
```

---

## Project Structure

```text
├── server/
│   ├── shareProxy.ts      # SSRF-safe public ChatGPT share-link fetcher & parser
│   └── pdfExporter.ts     # Local headless Chrome/Edge vector PDF generator
├── src/
│   ├── App.tsx            # Landing/Editor state, export actions & print layout
│   ├── index.css          # App 60:30:10 UI theme, neutral PDF styles & animations
│   ├── types.ts           # TypeScript interfaces & default export options
│   ├── components/
│   │   ├── LandingPage.tsx
│   │   ├── ImportModal.tsx
│   │   ├── ConversationPicker.tsx
│   │   ├── SettingsPanel.tsx
│   │   └── MessageView.tsx
│   └── lib/
│       ├── importHelpers.ts
│       ├── mathNormalize.ts
│       ├── htmlToMarkdown.ts
│       ├── parsers.ts
│       ├── renderer.ts
│       └── exporters.ts
├── vite.config.ts         # Registers local API middleware for dev and preview
├── FEATURES.md            # Detailed technical feature list
└── LICENSE                # MIT License
```

---

## Privacy & Deployment Notes

All parsing, editing, Markdown generation, and HTML generation happen locally in your browser. The `/api/fetch-share` and `/api/export-pdf` endpoints run locally on your machine via Vite middleware and are designed for single-user local use. If you deploy this app publicly, add rate limiting and disable script execution / arbitrary file access in the PDF renderer.

---

## Forking & Contributing

Contributions, bug fixes, parser improvements, and new export options are welcome.

1. **Fork** the repository on GitHub: [github.com/Jayanth0923/Ai-Chat-Expoter](https://github.com/Jayanth0923/Ai-Chat-Expoter)
2. **Clone** your fork:
   ```bash
   git clone https://github.com/<your-username>/Ai-Chat-Expoter.git
   cd Ai-Chat-Expoter
   npm install
   ```
3. **Create a branch** for your change:
   ```bash
   git checkout -b fix/your-feature-or-fix
   ```
4. **Make your changes** and verify before committing:
   ```bash
   npm run typecheck
   npm run build
   ```
5. **Commit and push** to your fork:
   ```bash
   git add .
   git commit -m "Describe your change clearly"
   git push origin fix/your-feature-or-fix
   ```
6. **Open a Pull Request** against `main` with a short explanation of what changed and how you tested it.

Found a ChatGPT share page layout or formatting edge case that doesn't parse cleanly? Please open an issue on GitHub with a short description (and avoid sharing private or sensitive conversations).

---

## License

This project is licensed under the [MIT License](LICENSE).

---

Developed by [FerryPot Studio](https://ferrypot.in)
