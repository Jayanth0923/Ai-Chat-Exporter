import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ClipboardCopy,
  Download,
  FileCode2,
  FileText,
  Printer,
  SlidersHorizontal,
  Upload,
} from 'lucide-react';
import { DEFAULT_EXPORT_OPTIONS } from './types';
import type { ChatConversation, ChatMessage, ExportOptions, PageMargin } from './types';
import { SAMPLE_CONVERSATION } from './lib/sampleData';
import { makeId } from './lib/parsers';
import { downloadFile, exportToMarkdown, exportToStandaloneHtml, slugifyFilename } from './lib/exporters';
import { ImportModal } from './components/ImportModal';
import { ConversationPicker } from './components/ConversationPicker';
import { SettingsPanel } from './components/SettingsPanel';
import { MessageView } from './components/MessageView';

const MARGIN_MM: Record<PageMargin, string> = {
  compact: '10mm 11mm',
  normal: '16mm 16mm',
  wide: '22mm 22mm',
};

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

export default function App() {
  const [conversation, setConversation] = useState<ChatConversation>(SAMPLE_CONVERSATION);
  const [archive, setArchive] = useState<ChatConversation[]>([]);
  const [archiveImages, setArchiveImages] = useState(0);
  const [options, setOptions] = useState<ExportOptions>(DEFAULT_EXPORT_OPTIONS);
  const [importOpen, setImportOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(
    () => (typeof window !== 'undefined' ? window.innerWidth >= 1024 : true)
  );
  const [copiedMd, setCopiedMd] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  // Sync document title while printing so browsers suggest a clean PDF filename
  useEffect(() => {
    const prev = document.title;
    const clean = conversation.title.trim();
    document.title = clean ? `${clean} — ChatPress` : 'ChatPress';
    return () => {
      document.title = prev;
    };
  }, [conversation.title]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2600);
  };

  const updateOptions = (patch: Partial<ExportOptions>) => {
    setOptions((prev) => ({ ...prev, ...patch }));
  };

  const updateMessage = (id: string, patch: Partial<ChatMessage>) => {
    setConversation((prev) => ({
      ...prev,
      messages: prev.messages.map((m) => (m.id === id ? { ...m, ...patch } : m)),
    }));
  };

  const moveMessage = (id: string, dir: -1 | 1) => {
    setConversation((prev) => {
      const idx = prev.messages.findIndex((m) => m.id === id);
      const next = idx + dir;
      if (idx < 0 || next < 0 || next >= prev.messages.length) return prev;
      const copy = [...prev.messages];
      const [item] = copy.splice(idx, 1);
      copy.splice(next, 0, item);
      return { ...prev, messages: copy };
    });
  };

  const deleteMessage = (id: string) => {
    setConversation((prev) => ({
      ...prev,
      messages: prev.messages.filter((m) => m.id !== id),
    }));
  };

  const toggleAll = (included: boolean) => {
    setConversation((prev) => ({
      ...prev,
      messages: prev.messages.map((m) => ({ ...m, included })),
    }));
  };

  const addMessage = (role: 'user' | 'assistant') => {
    const newMsg: ChatMessage = {
      id: makeId('msg'),
      role,
      content: role === 'user' ? 'New prompt…' : 'New response…',
      included: true,
      timestamp: Date.now(),
    };
    setConversation((prev) => ({
      ...prev,
      messages: [...prev.messages, newMsg],
    }));
    showToast(`Added ${role === 'user' ? 'prompt' : 'reply'} — hover it to edit`);
  };

  const handleImportSingle = (conv: ChatConversation) => {
    setConversation(conv);
    showToast(`Imported ${conv.messages.length} message${conv.messages.length === 1 ? '' : 's'}`);
  };

  const handleImportMultiple = (convs: ChatConversation[], imageCount = 0) => {
    setArchive(convs);
    setArchiveImages(imageCount);
    setConversation(convs[0]);
    if (convs.length > 1) {
      setPickerOpen(true);
      showToast(`Loaded ${convs.length} conversations${imageCount ? ` & ${imageCount} images` : ''}`);
    } else {
      showToast(`Imported ${convs[0].messages.length} messages`);
    }
  };

  const includedMessages = useMemo(
    () => conversation.messages.filter((m) => m.included),
    [conversation.messages]
  );

  const hasThoughts = useMemo(
    () => conversation.messages.some((m) => Boolean(m.thoughts)),
    [conversation.messages]
  );

  const tocEntries = useMemo(
    () =>
      conversation.messages
        .map((m, idx) => ({ m, idx }))
        .filter(({ m }) => m.included && m.role === 'user'),
    [conversation.messages]
  );

  const handleExportPdf = () => {
    if (includedMessages.length === 0) {
      showToast('Select at least one message to export.');
      return;
    }
    // Use clean title for the browser's default PDF filename
    const prevTitle = document.title;
    document.title = slugifyFilename(conversation.title, 'pdf').replace(/\.pdf$/, '');
    window.print();
    window.setTimeout(() => {
      document.title = prevTitle;
    }, 300);
  };

  const handleExportMarkdown = () => {
    if (includedMessages.length === 0) {
      showToast('Select at least one message to export.');
      return;
    }
    const md = exportToMarkdown(conversation, options);
    downloadFile(md, slugifyFilename(conversation.title, 'md'), 'text/markdown');
    showToast('Downloaded Markdown (.md)');
  };

  const handleCopyMarkdown = async () => {
    if (includedMessages.length === 0) {
      showToast('Select at least one message to copy.');
      return;
    }
    const md = exportToMarkdown(conversation, options);
    await navigator.clipboard.writeText(md);
    setCopiedMd(true);
    showToast('Copied Markdown to clipboard');
    window.setTimeout(() => setCopiedMd(false), 1600);
  };

  const handleExportHtml = () => {
    if (includedMessages.length === 0) {
      showToast('Select at least one message to export.');
      return;
    }
    const html = exportToStandaloneHtml(conversation, options);
    downloadFile(html, slugifyFilename(conversation.title, 'html'), 'text/html');
    showToast('Downloaded standalone HTML (.html)');
  };

  // Dynamic @page print rule reflecting the user's chosen page size & margins
  const dynamicPageCss = `@media print { @page { size: ${options.pageSize}; margin: ${MARGIN_MM[options.margin]}; } }`;

  // Approximate visual width for preview paper
  const sheetMaxWidth = options.pageSize === 'A4' ? 'max-w-[794px]' : 'max-w-[816px]';

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-stone-100 text-stone-900">
      <style>{dynamicPageCss}</style>

      {/* Top App Bar */}
      <header className="cp-no-print z-20 flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-stone-200 bg-white px-4 py-2.5 shadow-2xs">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {/* Brand mark */}
          <div className="flex shrink-0 items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-600 text-white shadow-xs">
              <FileText className="h-4 w-4" />
            </div>
            <div className="hidden sm:block">
              <span className="block text-sm font-bold leading-none tracking-tight text-stone-900">
                ChatPress
              </span>
              <span className="block text-[10px] font-medium text-stone-400">ChatGPT Exporter</span>
            </div>
          </div>

          <div className="h-6 w-px bg-stone-200" />

          {/* Editable document title */}
          <input
            type="text"
            value={conversation.title}
            onChange={(e) => setConversation((prev) => ({ ...prev, title: e.target.value }))}
            aria-label="Conversation title"
            placeholder="Conversation title…"
            className="min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2 py-1 text-sm font-semibold text-stone-800 outline-none transition hover:border-stone-200 hover:bg-stone-50 focus:border-emerald-400 focus:bg-white"
          />
        </div>

        {/* Actions */}
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-semibold text-stone-800 transition hover:bg-stone-50"
          >
            <Upload className="h-3.5 w-3.5 text-emerald-600" />
            <span>Import</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopyMarkdown()}
            title="Copy as Markdown"
            className="inline-flex items-center justify-center rounded-lg border border-stone-200 bg-stone-50 p-1.5 text-stone-600 transition hover:bg-stone-100 hover:text-stone-900"
          >
            {copiedMd ? <Check className="h-4 w-4 text-emerald-600" /> : <ClipboardCopy className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={handleExportMarkdown}
            title="Download Markdown (.md)"
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs font-medium text-stone-700 transition hover:bg-stone-100 hover:text-stone-900"
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden md:inline">.md</span>
          </button>

          <button
            type="button"
            onClick={handleExportHtml}
            title="Download standalone HTML (.html)"
            className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs font-medium text-stone-700 transition hover:bg-stone-100 hover:text-stone-900"
          >
            <FileCode2 className="h-3.5 w-3.5" />
            <span className="hidden md:inline">.html</span>
          </button>

          <button
            type="button"
            onClick={handleExportPdf}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>Save PDF</span>
          </button>

          <button
            type="button"
            onClick={() => setSettingsOpen((v) => !v)}
            title={settingsOpen ? 'Hide settings' : 'Show settings'}
            className={`ml-0.5 rounded-lg border p-1.5 transition ${
              settingsOpen
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                : 'border-stone-200 bg-white text-stone-600 hover:bg-stone-50'
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Document Preview & Print Host */}
        <main className="cp-print-host cp-scroll flex-1 overflow-y-auto px-4 py-7 sm:px-8">
          <div className={`mx-auto w-full ${sheetMaxWidth}`}>
            {/* Subtle sample banner */}
            {conversation.source === 'sample' && (
              <div className="cp-no-print mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-4 py-2 text-xs text-emerald-900">
                <span>
                  Viewing a <strong>sample conversation</strong> demonstrating tables, code highlighting, LaTeX math,
                  and diagrams.
                </span>
                <button
                  type="button"
                  onClick={() => setImportOpen(true)}
                  className="font-semibold text-emerald-700 underline underline-offset-2 hover:text-emerald-900"
                >
                  Paste or upload your chat →
                </button>
              </div>
            )}

            {/* Printable Paper Sheet */}
            <div
              className="cp-sheet rounded-2xl border border-stone-200/90 px-8 py-10 shadow-sm sm:px-12 sm:py-12"
              data-theme={options.theme}
              data-font={options.fontScale}
            >
              {/* Document Header */}
              {options.showHeader && (
                <header className="mb-7 border-b-2 pb-5" style={{ borderColor: 'var(--sheet-border)' }}>
                  <h1
                    className="text-2xl font-bold leading-tight tracking-tight sm:text-3xl"
                    style={{ fontFamily: 'var(--sheet-font-heading)' }}
                  >
                    {conversation.title || 'Untitled Conversation'}
                  </h1>
                  {options.subtitle.trim() && (
                    <p className="mt-1.5 text-sm" style={{ color: 'var(--sheet-muted)' }}>
                      {options.subtitle.trim()}
                    </p>
                  )}
                  <div
                    className="mt-3 flex flex-wrap items-center gap-2.5 text-xs"
                    style={{ color: 'var(--sheet-muted)' }}
                  >
                    <span
                      className="rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                      style={{ background: 'var(--sheet-accent-soft)', color: 'var(--sheet-accent)' }}
                    >
                      ChatGPT
                    </span>
                    {options.showModelBadge && conversation.model && <span>Model: {conversation.model}</span>}
                    {options.showTimestamps && conversation.createdAt && (
                      <span>{formatDate(conversation.createdAt)}</span>
                    )}
                    <span>
                      {includedMessages.length} message{includedMessages.length === 1 ? '' : 's'}
                    </span>
                  </div>
                </header>
              )}

              {/* Prompts Index (TOC) */}
              {options.showToc && tocEntries.length > 0 && (
                <nav
                  className="mb-7 rounded-xl border px-5 py-4"
                  style={{ borderColor: 'var(--sheet-border)', background: 'var(--sheet-quote-bg)' }}
                >
                  <h2
                    className="mb-2 text-[11px] font-bold uppercase tracking-wider"
                    style={{ color: 'var(--sheet-muted)' }}
                  >
                    Prompts Index
                  </h2>
                  <ol className="list-decimal space-y-1 pl-5 text-sm">
                    {tocEntries.map(({ m, idx }) => (
                      <li key={m.id}>
                        <a
                          href={`#preview-msg-${idx + 1}`}
                          className="hover:underline"
                          style={{ color: 'var(--sheet-fg)' }}
                        >
                          {buildTocSnippet(m.content)}
                        </a>
                      </li>
                    ))}
                  </ol>
                </nav>
              )}

              {/* Messages */}
              {conversation.messages.length === 0 ? (
                <div className="cp-no-print py-16 text-center">
                  <p className="text-sm font-medium text-stone-500">No messages in this conversation yet.</p>
                  <button
                    type="button"
                    onClick={() => setImportOpen(true)}
                    className="mt-3 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    Import a ChatGPT conversation
                  </button>
                </div>
              ) : (
                conversation.messages.map((msg, idx) => (
                  <MessageView
                    key={msg.id}
                    message={msg}
                    index={idx}
                    total={conversation.messages.length}
                    options={options}
                    onUpdate={updateMessage}
                    onMove={moveMessage}
                    onDelete={deleteMessage}
                  />
                ))
              )}

              {/* Document Footer */}
              {options.showFooter && (
                <footer
                  className="mt-8 flex items-center justify-between gap-4 border-t pt-3.5 text-[11px]"
                  style={{ borderColor: 'var(--sheet-border)', color: 'var(--sheet-muted)' }}
                >
                  <span className="truncate">{conversation.title}</span>
                  <span className="shrink-0">Exported with ChatPress · {formatDate(Date.now())}</span>
                </footer>
              )}
            </div>

            <p className="cp-no-print mt-4 text-center text-[11px] text-stone-400">
              Hover any message to edit Markdown, reorder, flip role, or exclude it from your export.
            </p>
          </div>
        </main>

        {/* Right Settings Drawer */}
        {settingsOpen && (
          <>
            <div
              className="cp-no-print fixed inset-0 z-20 bg-stone-950/30 lg:hidden"
              onClick={() => setSettingsOpen(false)}
            />
            <div className="cp-no-print fixed inset-y-0 right-0 z-30 w-80 max-w-full shadow-xl lg:static lg:shadow-none">
              <SettingsPanel
                conversation={conversation}
                options={options}
                archiveCount={archive.length}
                hasThoughts={hasThoughts}
                onChangeOptions={updateOptions}
                onOpenPicker={() => setPickerOpen(true)}
                onToggleAll={toggleAll}
                onAddMessage={addMessage}
                onClose={() => setSettingsOpen(false)}
              />
            </div>
          </>
        )}
      </div>

      {/* Modals */}
      <ImportModal
        isOpen={importOpen}
        onClose={() => setImportOpen(false)}
        onImportSingle={handleImportSingle}
        onImportMultiple={handleImportMultiple}
        onLoadSample={() => {
          setConversation(SAMPLE_CONVERSATION);
          showToast('Loaded sample conversation');
        }}
      />

      <ConversationPicker
        isOpen={pickerOpen}
        conversations={archive}
        activeId={conversation.id}
        imageCount={archiveImages}
        onSelect={(conv) => {
          setConversation(conv);
          showToast(`Opened "${conv.title}"`);
        }}
        onClose={() => setPickerOpen(false)}
      />

      {/* Toast */}
      {toast && (
        <div className="cp-no-print fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-full bg-stone-900 px-4 py-2 text-xs font-medium text-white shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
