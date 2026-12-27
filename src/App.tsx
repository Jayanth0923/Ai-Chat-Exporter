import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ClipboardCopy,
  Download,
  FileCode2,
  FileText,
  Loader2,
  SlidersHorizontal,
  Upload,
} from 'lucide-react';
import { DEFAULT_EXPORT_OPTIONS } from './types';
import type { ChatConversation, ChatMessage, ExportOptions, PageMargin } from './types';
import { makeId } from './lib/parsers';
import {
  downloadFile,
  exportAndDownloadPdf,
  exportToMarkdown,
  exportToStandaloneHtml,
  slugifyFilename,
} from './lib/exporters';
import { LandingPage, type DirectFormat } from './components/LandingPage';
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

const EMPTY_CONVERSATION: ChatConversation = {
  id: 'empty-conv',
  title: '',
  source: 'empty',
  messages: [],
};

export default function App() {
  const [view, setView] = useState<'landing' | 'editor'>('landing');
  const [conversation, setConversation] = useState<ChatConversation>(EMPTY_CONVERSATION);
  const [archive, setArchive] = useState<ChatConversation[]>([]);
  const [archiveImages, setArchiveImages] = useState(0);
  const [options, setOptions] = useState<ExportOptions>(DEFAULT_EXPORT_OPTIONS);
  const [importOpen, setImportOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(
    () => (typeof window !== 'undefined' ? window.innerWidth >= 1024 : true)
  );
  const [copiedMd, setCopiedMd] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const pendingPickerActionRef = useRef<{ mode: 'direct' | 'edit'; format: DirectFormat } | null>(null);

  useEffect(() => {
    const clean = view === 'editor' ? conversation.title.trim() : '';
    document.title = clean
      ? `${clean} — AI Chat Exporter`
      : 'AI Chat Exporter — Export ChatGPT to PDF, Markdown & HTML';
  }, [view, conversation.title]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2800);
  };

  const executeDirectExport = async (conv: ChatConversation, format: DirectFormat) => {
    if (format === 'md') {
      const md = exportToMarkdown(conv, DEFAULT_EXPORT_OPTIONS);
      const filename = slugifyFilename(conv.title, 'md');
      downloadFile(md, filename, 'text/markdown');
      showToast(`Downloaded ${filename}`);
      return;
    }

    if (format === 'html') {
      const html = exportToStandaloneHtml(conv, DEFAULT_EXPORT_OPTIONS);
      const filename = slugifyFilename(conv.title, 'html');
      downloadFile(html, filename, 'text/html');
      showToast(`Downloaded ${filename}`);
      return;
    }

    setExportingPdf(true);
    showToast('Preparing PDF…');
    try {
      const res = await exportAndDownloadPdf(conv, DEFAULT_EXPORT_OPTIONS);
      showToast(
        res.mode === 'download'
          ? `Downloaded ${res.filename}`
          : 'Print dialog opened — choose "Save as PDF"'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'PDF download failed.');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleLandingDirectExport = (
    convs: ChatConversation[],
    format: DirectFormat,
    imageCount: number
  ) => {
    if (convs.length > 1) {
      setArchive(convs);
      setArchiveImages(imageCount);
      pendingPickerActionRef.current = { mode: 'direct', format };
      setPickerOpen(true);
      return;
    }
    void executeDirectExport(convs[0], format);
  };

  const handleLandingEditAndExport = (convs: ChatConversation[], imageCount: number) => {
    setArchive(convs.length > 1 ? convs : []);
    setArchiveImages(imageCount);
    if (convs.length > 1) {
      pendingPickerActionRef.current = { mode: 'edit', format: 'pdf' };
      setPickerOpen(true);
      return;
    }
    setConversation(convs[0]);
    setView('editor');
    showToast(`Loaded ${convs[0].messages.length} message${convs[0].messages.length === 1 ? '' : 's'}`);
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
      pendingPickerActionRef.current = { mode: 'edit', format: 'pdf' };
      setPickerOpen(true);
      showToast(`Loaded ${convs.length} conversations${imageCount ? ` and ${imageCount} images` : ''}`);
    } else {
      showToast(`Imported ${convs[0].messages.length} messages`);
    }
  };

  const handlePickerSelect = (conv: ChatConversation) => {
    const pending = pendingPickerActionRef.current;
    pendingPickerActionRef.current = null;
    if (pending?.mode === 'direct') {
      void executeDirectExport(conv, pending.format);
      return;
    }
    setConversation(conv);
    setView('editor');
    showToast(`Opened "${conv.title}"`);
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

  const handleExportPdf = async () => {
    if (includedMessages.length === 0) {
      showToast('Select at least one message before exporting.');
      return;
    }
    setExportingPdf(true);
    showToast('Preparing PDF…');
    try {
      const res = await exportAndDownloadPdf(conversation, options);
      showToast(
        res.mode === 'download'
          ? `Downloaded ${res.filename}`
          : 'Print dialog opened — choose "Save as PDF"'
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'PDF download failed.');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleExportMarkdown = () => {
    if (includedMessages.length === 0) {
      showToast('Select at least one message before exporting.');
      return;
    }
    const md = exportToMarkdown(conversation, options);
    downloadFile(md, slugifyFilename(conversation.title, 'md'), 'text/markdown');
    showToast('Downloaded Markdown file');
  };

  const handleCopyMarkdown = async () => {
    if (includedMessages.length === 0) {
      showToast('Select at least one message before copying.');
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
      showToast('Select at least one message before exporting.');
      return;
    }
    const html = exportToStandaloneHtml(conversation, options);
    downloadFile(html, slugifyFilename(conversation.title, 'html'), 'text/html');
    showToast('Downloaded standalone HTML file');
  };

  const dynamicPageCss = `@media print { @page { size: ${options.pageSize}; margin: ${MARGIN_MM[options.margin]}; } }`;
  const sheetMaxWidth = options.pageSize === 'A4' ? 'max-w-[794px]' : 'max-w-[816px]';

  // ---------------- LANDING VIEW ----------------
  if (view === 'landing') {
    return (
      <>
        <style>{dynamicPageCss}</style>

        <LandingPage
          onDirectExport={handleLandingDirectExport}
          onEditAndExport={handleLandingEditAndExport}
        />

        <ConversationPicker
          isOpen={pickerOpen}
          conversations={archive}
          activeId={conversation.id}
          imageCount={archiveImages}
          onSelect={handlePickerSelect}
          onClose={() => {
            pendingPickerActionRef.current = null;
            setPickerOpen(false);
          }}
        />

        {toast && (
          <div className="cp-no-print fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-lg bg-[#1E293B] px-4 py-2 text-xs font-medium text-white shadow-lg">
            {toast}
          </div>
        )}
      </>
    );
  }

  // ---------------- EDITOR VIEW ----------------
  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#F7F8FA] text-[#1E293B]">
      <style>{dynamicPageCss}</style>

      {/* Top App Bar (clean 2-row stack on mobile, single row on sm+) */}
      <header className="cp-no-print z-20 flex shrink-0 flex-col gap-2 border-b border-[#E2E8F0] bg-white px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:px-4">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <button
            type="button"
            onClick={() => setView('landing')}
            title="Back to home"
            aria-label="Back to home"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E2E8F0] text-[#1E293B] transition hover:bg-[#F7F8FA]"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <div className="flex shrink-0 items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1E293B] text-white">
              <FileText className="h-4 w-4" />
            </div>
            <span className="hidden text-sm font-bold tracking-tight text-[#1E293B] md:block">
              AI Chat Exporter
            </span>
          </div>

          <div className="hidden h-6 w-px bg-[#E2E8F0] md:block" />

          <input
            type="text"
            value={conversation.title}
            onChange={(e) => setConversation((prev) => ({ ...prev, title: e.target.value }))}
            aria-label="Conversation title"
            placeholder="Untitled conversation"
            className="min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-2 py-1 text-base font-semibold text-[#1E293B] outline-none transition hover:border-[#E2E8F0] hover:bg-[#F7F8FA] focus:border-[#2563EB] focus:bg-white sm:text-sm"
          />

          <button
            type="button"
            onClick={() => setSettingsOpen((v) => !v)}
            title={settingsOpen ? 'Hide settings' : 'Show settings'}
            aria-label={settingsOpen ? 'Hide settings' : 'Show settings'}
            className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition sm:hidden ${
              settingsOpen
                ? 'border-[#1E293B] bg-[#1E293B] text-white'
                : 'border-[#E2E8F0] bg-white text-[#1E293B] hover:bg-[#F7F8FA]'
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs font-semibold text-[#1E293B] transition hover:bg-[#F7F8FA] sm:px-3"
          >
            <Upload className="h-3.5 w-3.5 text-[#64748B]" />
            <span>Import</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopyMarkdown()}
            title="Copy as Markdown"
            aria-label="Copy as Markdown"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E2E8F0] bg-[#F7F8FA] text-[#1E293B] transition hover:border-[#CBD5E1]"
          >
            {copiedMd ? <Check className="h-4 w-4 text-[#2563EB]" /> : <ClipboardCopy className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={handleExportMarkdown}
            title="Download Markdown (.md)"
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E2E8F0] bg-[#F7F8FA] px-2.5 text-xs font-medium text-[#1E293B] transition hover:border-[#CBD5E1]"
          >
            <Download className="h-3.5 w-3.5 text-[#64748B]" />
            <span>.md</span>
          </button>

          <button
            type="button"
            onClick={handleExportHtml}
            title="Download standalone HTML (.html)"
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E2E8F0] bg-[#F7F8FA] px-2.5 text-xs font-medium text-[#1E293B] transition hover:border-[#CBD5E1]"
          >
            <FileCode2 className="h-3.5 w-3.5 text-[#64748B]" />
            <span>.html</span>
          </button>

          <button
            type="button"
            disabled={exportingPdf}
            onClick={() => void handleExportPdf()}
            className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg bg-[#2563EB] px-3 text-xs font-semibold text-white transition hover:bg-[#1D4ED8] disabled:opacity-60 sm:flex-none sm:px-3.5"
          >
            {exportingPdf ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />}
            <span className="whitespace-nowrap">{exportingPdf ? 'Preparing…' : 'PDF'}</span>
          </button>

          <button
            type="button"
            onClick={() => setSettingsOpen((v) => !v)}
            title={settingsOpen ? 'Hide settings' : 'Show settings'}
            aria-label={settingsOpen ? 'Hide settings' : 'Show settings'}
            className={`ml-0.5 hidden h-8 w-8 items-center justify-center rounded-lg border transition sm:inline-flex ${
              settingsOpen
                ? 'border-[#1E293B] bg-[#1E293B] text-white'
                : 'border-[#E2E8F0] bg-white text-[#1E293B] hover:bg-[#F7F8FA]'
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Main Content */}
      <div className="flex min-h-0 flex-1 overflow-hidden">
        {/* Neutral Document Preview & Print Host */}
        <main className="cp-print-host cp-scroll flex-1 overflow-y-auto px-3 py-4 sm:px-8 sm:py-7">
          <div className={`mx-auto w-full ${sheetMaxWidth}`}>
            {/* Pure Neutral Printable Paper Sheet (NO app UI color palette) */}
            <div
              className="cp-sheet rounded-lg border border-[#E2E8F0] px-4 py-6 sm:px-12 sm:py-12"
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
                    className="mt-3 flex flex-wrap items-center gap-3 text-xs"
                    style={{ color: 'var(--sheet-muted)' }}
                  >
                    <span
                      className="rounded px-2 py-0.5 text-[11px] font-semibold"
                      style={{ background: '#F3F4F6', color: '#111827' }}
                    >
                      ChatGPT
                    </span>
                    {options.showModelBadge && conversation.model && <span>{conversation.model}</span>}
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
                  className="mb-7 rounded-md border px-5 py-4"
                  style={{ borderColor: 'var(--sheet-border)', background: 'var(--sheet-quote-bg)' }}
                >
                  <h2 className="mb-2 text-xs font-semibold" style={{ color: 'var(--sheet-fg)' }}>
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
                  <p className="text-sm font-medium text-[#64748B]">No messages in this conversation yet.</p>
                  <button
                    type="button"
                    onClick={() => setImportOpen(true)}
                    className="mt-3 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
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
                <footer className="cp-doc-footer mt-8 pt-3.5 text-[11px]">
                  <span className="truncate">{conversation.title}</span>
                  <span className="cp-doc-footer-brand">Developed by FerryPot Studio</span>
                  <span className="whitespace-nowrap sm:text-right">{formatDate(Date.now())}</span>
                </footer>
              )}
            </div>
          </div>
        </main>

        {/* Right Settings Drawer */}
        {settingsOpen && (
          <>
            <div
              className="cp-no-print fixed inset-0 z-20 bg-[#1E293B]/30 lg:hidden"
              onClick={() => setSettingsOpen(false)}
            />
            <div className="cp-no-print fixed inset-y-0 right-0 z-30 w-[min(320px,90vw)] shadow-xl lg:static lg:w-76 lg:shadow-none">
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
      />

      <ConversationPicker
        isOpen={pickerOpen}
        conversations={archive}
        activeId={conversation.id}
        imageCount={archiveImages}
        onSelect={handlePickerSelect}
        onClose={() => {
          pendingPickerActionRef.current = null;
          setPickerOpen(false);
        }}
      />

      {/* Toast */}
      {toast && (
        <div className="cp-no-print fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-lg bg-[#1E293B] px-4 py-2 text-xs font-medium text-white shadow-lg">
          {toast}
        </div>
      )}
    </div>
  );
}
