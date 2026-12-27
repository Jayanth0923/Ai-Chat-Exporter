import React, { useLayoutEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardPaste,
  FileCode2,
  FileDown,
  FileText,
  Link2,
  Loader2,
  SlidersHorizontal,
  Upload,
  X,
} from 'lucide-react';
import type { ChatConversation } from '../types';
import {
  ImportError,
  fetchShareConversation,
  importPastedContent,
  importUploadedFile,
  inspectHtmlStats,
  type PasteStats,
} from '../lib/importHelpers';
import { DonateButton } from './DonateButton';

export type DirectFormat = 'pdf' | 'md' | 'html';

interface LandingPageProps {
  onDirectExport: (convs: ChatConversation[], format: DirectFormat, imageCount: number) => void;
  onEditAndExport: (convs: ChatConversation[], imageCount: number) => void;
}

const SOURCE_TABS = [
  { id: 'link' as const, label: 'Share Link', icon: Link2 },
  { id: 'paste' as const, label: 'Paste Chat', icon: ClipboardPaste },
  { id: 'upload' as const, label: 'Upload File', icon: Upload },
];

const FORMAT_OPTIONS: Array<{ id: DirectFormat; label: string; icon: typeof FileText }> = [
  { id: 'pdf', label: 'PDF', icon: FileDown },
  { id: 'md', label: 'Markdown', icon: FileText },
  { id: 'html', label: 'HTML', icon: FileCode2 },
];

export function LandingPage({ onDirectExport, onEditAndExport }: LandingPageProps) {
  const [tab, setTab] = useState<'link' | 'paste' | 'upload'>('link');
  const [shareUrl, setShareUrl] = useState('');
  const [pastedText, setPastedText] = useState('');
  const [capturedHtml, setCapturedHtml] = useState('');
  const [pasteStats, setPasteStats] = useState<PasteStats | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [format, setFormat] = useState<DirectFormat>('pdf');
  const [isDragging, setIsDragging] = useState(false);
  const [loadingMode, setLoadingMode] = useState<'direct' | 'edit' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [suggestPasteFallback, setSuggestPasteFallback] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const panelInnerRef = useRef<HTMLDivElement>(null);
  const [panelHeight, setPanelHeight] = useState<number | undefined>(undefined);

  // Measure active tab panel height smoothly whenever tab, error, paste stats, or file changes
  useLayoutEffect(() => {
    const el = panelInnerRef.current;
    if (!el) return;

    const update = () => {
      setPanelHeight(el.scrollHeight);
    };
    update();

    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [tab, pasteStats, selectedFile, error]);

  const activeTabIndex = SOURCE_TABS.findIndex((t) => t.id === tab);
  const activeFormatIndex = FORMAT_OPTIONS.findIndex((f) => f.id === format);

  const handlePasteUrlFromClipboard = async () => {
    setError(null);
    setSuggestPasteFallback(false);
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        setError('Clipboard is empty. Copy a ChatGPT share link first.');
        return;
      }
      setShareUrl(text.trim());
    } catch {
      setError('Clipboard access was blocked by the browser. Press Ctrl+V inside the link box instead.');
    }
  };

  const resetPaste = () => {
    setPastedText('');
    setCapturedHtml('');
    setPasteStats(null);
    setError(null);
    setSuggestPasteFallback(false);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const html = e.clipboardData.getData('text/html');
    const text = e.clipboardData.getData('text/plain');
    setError(null);

    if (html && html.trim().length > 0) {
      const stats = inspectHtmlStats(html);
      const hasUsefulHtml =
        stats.codeBlocks > 0 || stats.tables > 0 || stats.mathNodes > 0 || stats.images > 0 || stats.turns > 0;
      if (hasUsefulHtml) {
        setCapturedHtml(html);
        setPasteStats(stats);
      } else {
        setCapturedHtml('');
        setPasteStats({
          kind: 'text',
          codeBlocks: (text.match(/```/g)?.length ?? 0) >> 1,
          tables: 0,
          mathNodes: text.match(/\$\$|\\\[|\\\(/g)?.length ?? 0,
          images: 0,
          turns: 0,
        });
      }
    } else if (text) {
      setCapturedHtml('');
      setPasteStats({
        kind: 'text',
        codeBlocks: (text.match(/```/g)?.length ?? 0) >> 1,
        tables: 0,
        mathNodes: text.match(/\$\$|\\\[|\\\(/g)?.length ?? 0,
        images: 0,
        turns: 0,
      });
    }
  };

  const runAction = async (mode: 'direct' | 'edit') => {
    setError(null);
    setSuggestPasteFallback(false);
    setLoadingMode(mode);

    try {
      let conversations: ChatConversation[] = [];
      let imageCount = 0;

      if (tab === 'link') {
        const conv = await fetchShareConversation(shareUrl);
        conversations = [conv];
      } else if (tab === 'paste') {
        const conv = importPastedContent(capturedHtml, pastedText);
        conversations = [conv];
      } else {
        if (!selectedFile) {
          throw new ImportError('Select a .zip, .json, .html, .md, or .txt file before exporting.');
        }
        const out = await importUploadedFile(selectedFile);
        conversations = out.conversations;
        imageCount = out.imageCount;
      }

      if (mode === 'direct') {
        onDirectExport(conversations, format, imageCount);
      } else {
        onEditAndExport(conversations, imageCount);
      }
    } catch (err) {
      if (err instanceof ImportError) {
        setError(err.message);
        setSuggestPasteFallback(err.suggestPasteFallback);
      } else {
        setError(err instanceof Error ? err.message : 'Something went wrong while reading the conversation.');
      }
    } finally {
      setLoadingMode(null);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const f = e.dataTransfer.files?.[0];
    if (f) {
      setSelectedFile(f);
      setError(null);
    }
  };

  const formatLabel = FORMAT_OPTIONS.find((f) => f.id === format)?.label ?? 'PDF';

  return (
    <div
      className="cp-no-print flex min-h-screen flex-col bg-[#F7F8FA] text-[#1E293B]"
      style={{
        backgroundImage: 'radial-gradient(#CBD5E1 0.85px, transparent 0.85px)',
        backgroundSize: '26px 26px',
      }}
    >
      {/* Top Minimal Brand Bar */}
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-4 sm:px-10 sm:py-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#1E293B] text-white shadow-xs sm:h-9 sm:w-9">
            <FileText className="h-4 w-4 sm:h-4.5 sm:w-4.5" />
          </div>
          <div className="min-w-0 leading-tight">
            <span className="block truncate text-sm font-bold tracking-tight text-[#1E293B] sm:text-base">
              AI Chat Exporter
            </span>
            <span className="block truncate text-[10.5px] font-medium text-[#64748B] sm:text-[11px]">
              by FerryPot Studio
            </span>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <a
            href="https://github.com/Jayanth0923/Ai-Chat-Expoter"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="View source on GitHub"
            title="GitHub"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#CBD5E1] bg-white text-xs font-semibold text-[#1E293B] shadow-2xs transition hover:border-[#1E293B] hover:bg-[#F7F8FA] sm:h-auto sm:w-auto sm:gap-2 sm:px-3.5 sm:py-2"
          >
            <svg
              viewBox="0 0 24 24"
              width="16"
              height="16"
              fill="currentColor"
              aria-hidden="true"
              className="h-4 w-4 shrink-0"
            >
              <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.28-.01-1.02-.02-2-3.2.69-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.56-.29-5.25-1.28-5.25-5.69 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11.05 11.05 0 0 1 5.8 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.84 1.19 3.1 0 4.42-2.69 5.39-5.26 5.68.41.36.78 1.06.78 2.13 0 1.54-.01 2.78-.01 3.16 0 .31.21.68.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
            </svg>
            <span className="hidden sm:inline">GitHub</span>
          </a>

          <a
            href="https://ferrypot.in"
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Visit FerryPot Studio"
            title="FerryPot Studio"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[#CBD5E1] bg-white text-xs font-semibold text-[#1E293B] shadow-2xs transition hover:border-[#1E293B] hover:bg-[#F7F8FA] sm:h-auto sm:w-auto sm:gap-2 sm:px-3.5 sm:py-2"
          >
            <img
              src="/ferrypot-icon.png"
              alt=""
              className="h-4 w-4 shrink-0 rounded-sm object-contain"
            />
            <span className="hidden sm:inline">FerryPot Studio</span>
          </a>

          <DonateButton />
        </div>
      </header>

      {/* Centered Single-Line Hero & Animated Composer */}
      <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col items-center justify-center px-4 pb-12 pt-3 sm:px-10 sm:pb-20 sm:pt-4">
        {/* Wide single-line hero copy */}
        <div className="mb-6 w-full max-w-4xl text-center sm:mb-9">
          <h1 className="text-[28px] font-bold leading-[1.14] tracking-[-0.03em] text-[#1E293B] sm:text-4xl lg:whitespace-nowrap lg:text-[44px] lg:leading-[1.12]">
            Turn ChatGPT threads into clean documents
          </h1>
          <p className="mx-auto mt-3 max-w-3xl text-[13.5px] leading-relaxed text-[#64748B] sm:mt-3.5 sm:text-base lg:whitespace-nowrap">
            Paste a share link, copy a chat, or upload an export to download PDF, Markdown, or HTML.
          </p>
        </div>

        {/* Composer */}
        <div className="w-full max-w-xl overflow-hidden rounded-2xl border border-[#CBD5E1] bg-white shadow-[0_20px_50px_-20px_rgba(30,41,59,0.14)]">
          {/* Source Tabs with sliding underline indicator */}
          <div className="relative grid grid-cols-3 border-b border-[#E2E8F0]">
            {SOURCE_TABS.map(({ id, label, icon: Icon }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setTab(id);
                    setError(null);
                    setSuggestPasteFallback(false);
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 px-1.5 py-3 text-[11.5px] font-semibold transition-colors duration-200 sm:gap-2 sm:px-3 sm:py-3.5 sm:text-[13px] ${
                    active ? 'text-[#2563EB]' : 'text-[#64748B] hover:text-[#1E293B]'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
                  <span className="whitespace-nowrap">{label}</span>
                </button>
              );
            })}
            <span
              aria-hidden="true"
              className="cp-slide-ease pointer-events-none absolute bottom-0 left-0 h-0.5 w-1/3 px-3 sm:px-5"
              style={{ transform: `translateX(${activeTabIndex * 100}%)` }}
            >
              <span className="block h-full w-full rounded-full bg-[#2563EB]" />
            </span>
          </div>

          <div className="space-y-4 p-4 sm:space-y-5 sm:p-6">
            {/* Smoothly expanding/contracting tab panel container */}
            <div
              className="cp-height-smooth"
              style={panelHeight !== undefined ? { height: `${panelHeight}px` } : undefined}
            >
              <div ref={panelInnerRef} key={tab} className="cp-panel-enter">
                {tab === 'link' && (
                  <div className="space-y-2 pb-1">
                    <label htmlFor="landing-share-url" className="block text-xs font-semibold text-[#1E293B]">
                      Public ChatGPT share URL
                    </label>
                    <div className="relative">
                      <Link2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
                      <input
                        id="landing-share-url"
                        type="url"
                        value={shareUrl}
                        onChange={(e) => {
                          setShareUrl(e.target.value);
                          if (error) setError(null);
                          if (suggestPasteFallback) setSuggestPasteFallback(false);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' && !loadingMode) {
                            void runAction('direct');
                          }
                        }}
                        placeholder="https://chatgpt.com/share/..."
                        autoFocus
                        className="w-full rounded-xl border border-[#CBD5E1] bg-[#F7F8FA] py-3 pl-9 pr-20 text-base text-[#1E293B] outline-none transition placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:bg-white focus:ring-3 focus:ring-[#2563EB]/15 sm:py-3.5 sm:pl-10 sm:text-sm"
                      />
                      {shareUrl.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => {
                            setShareUrl('');
                            setError(null);
                            setSuggestPasteFallback(false);
                          }}
                          aria-label="Clear link"
                          title="Clear link"
                          className="absolute right-2.5 top-1/2 inline-flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-lg text-[#64748B] transition hover:bg-[#E2E8F0]/70 hover:text-[#1E293B]"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handlePasteUrlFromClipboard()}
                          className="absolute right-2 top-1/2 inline-flex -translate-y-1/2 items-center gap-1 rounded-lg border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-semibold text-[#1E293B] transition hover:border-[#2563EB] hover:text-[#2563EB]"
                        >
                          <ClipboardPaste className="h-3.5 w-3.5" />
                          <span>Paste</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {tab === 'paste' && (
                  <div className="space-y-2.5 pb-1">
                    <label htmlFor="landing-paste-area" className="block text-xs font-semibold text-[#1E293B]">
                      Copied conversation
                    </label>
                    <textarea
                      id="landing-paste-area"
                      value={pastedText}
                      onChange={(e) => {
                        setPastedText(e.target.value);
                        if (!e.target.value) {
                          setCapturedHtml('');
                          setPasteStats(null);
                        }
                      }}
                      onPaste={handlePaste}
                      placeholder="Paste directly from ChatGPT (Ctrl+C, Ctrl+V) to keep code blocks, tables, images, and LaTeX…"
                      className="h-36 w-full resize-none rounded-xl border border-[#CBD5E1] bg-[#F7F8FA] p-3.5 font-mono text-base leading-relaxed text-[#1E293B] outline-none transition placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:bg-white focus:ring-3 focus:ring-[#2563EB]/15 sm:text-xs"
                    />
                    {pasteStats && (
                      <div className="flex flex-wrap items-center gap-3 text-xs text-[#64748B]">
                        <span className="inline-flex items-center gap-1.5 font-medium text-[#1E293B]">
                          <CheckCircle2 className="h-3.5 w-3.5 text-[#2563EB]" />
                          {pasteStats.kind === 'html' ? 'Rich formatting captured' : 'Plain text captured'}
                        </span>
                        {pasteStats.turns > 0 && <span>{pasteStats.turns} turns</span>}
                        {pasteStats.codeBlocks > 0 && <span>{pasteStats.codeBlocks} code</span>}
                        {pasteStats.tables > 0 && <span>{pasteStats.tables} tables</span>}
                        {pasteStats.mathNodes > 0 && <span>{pasteStats.mathNodes} equations</span>}
                        <button
                          type="button"
                          onClick={resetPaste}
                          className="ml-auto font-medium text-[#64748B] hover:text-[#1E293B]"
                        >
                          Clear
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {tab === 'upload' && (
                  <div className="pb-1">
                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setIsDragging(true);
                      }}
                      onDragLeave={() => setIsDragging(false)}
                      onDrop={handleDrop}
                      onClick={() => fileInputRef.current?.click()}
                      className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-9 text-center transition ${
                        isDragging
                          ? 'border-[#2563EB] bg-[#2563EB]/5'
                          : 'border-[#CBD5E1] bg-[#F7F8FA] hover:border-[#2563EB]'
                      }`}
                    >
                      <Upload className="mb-2 h-6 w-6 text-[#64748B]" />
                      {selectedFile ? (
                        <>
                          <p className="text-sm font-semibold text-[#1E293B]">{selectedFile.name}</p>
                          <p className="mt-1 text-xs text-[#64748B]">Click to replace this file</p>
                        </>
                      ) : (
                        <>
                          <p className="text-sm font-medium text-[#1E293B]">Drop a file here or click to browse</p>
                          <p className="mt-1 text-xs text-[#64748B]">.zip, conversations.json, .html, .md, or .txt</p>
                        </>
                      )}
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".zip,.json,.html,.htm,.md,.markdown,.txt"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) {
                            setSelectedFile(f);
                            setError(null);
                          }
                          e.target.value = '';
                        }}
                      />
                    </div>
                  </div>
                )}

                {error && (
                  <div className="mt-3 space-y-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-3 text-xs text-rose-900">
                    <div className="flex items-start gap-2">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                      <span>{error}</span>
                    </div>
                    {suggestPasteFallback && (
                      <button
                        type="button"
                        onClick={() => {
                          setTab('paste');
                          setError(null);
                          setSuggestPasteFallback(false);
                        }}
                        className="ml-6 font-semibold text-rose-900 underline underline-offset-2 hover:text-rose-700"
                      >
                        Switch to Paste Chat tab
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Single-Select Output Format Control with sliding pill */}
            <div className="space-y-2">
              <span className="block text-xs font-semibold text-[#1E293B]">Output format</span>
              <div
                role="radiogroup"
                aria-label="Output format"
                className="relative grid grid-cols-3 rounded-xl border border-[#E2E8F0] bg-[#F7F8FA] p-1"
              >
                <span
                  aria-hidden="true"
                  className="cp-slide-ease pointer-events-none absolute inset-y-1 left-1 w-[calc((100%-8px)/3)] rounded-lg bg-white shadow-[0_1px_3px_rgba(30,41,59,0.08)] ring-1 ring-[#E2E8F0]"
                  style={{ transform: `translateX(${activeFormatIndex * 100}%)` }}
                />
                {FORMAT_OPTIONS.map(({ id, label, icon: Icon }) => {
                  const active = format === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setFormat(id)}
                      className={`relative z-10 inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition-colors duration-200 ${
                        active ? 'text-[#2563EB]' : 'text-[#64748B] hover:text-[#1E293B]'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span className="whitespace-nowrap">{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Primary Actions */}
            <div className="grid grid-cols-1 gap-2.5 pt-1 sm:grid-cols-2">
              <button
                type="button"
                disabled={loadingMode !== null}
                onClick={() => void runAction('direct')}
                className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-[#2563EB] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#1D4ED8] disabled:opacity-60"
              >
                {loadingMode === 'direct' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <FileDown className="h-4 w-4" />
                )}
                <span>{loadingMode === 'direct' ? `Exporting ${formatLabel}…` : `Download ${formatLabel}`}</span>
              </button>
              <button
                type="button"
                disabled={loadingMode !== null}
                onClick={() => void runAction('edit')}
                className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl border border-[#CBD5E1] bg-white px-4 py-3 text-sm font-semibold text-[#1E293B] transition hover:border-[#1E293B] hover:bg-[#F7F8FA] disabled:opacity-60"
              >
                {loadingMode === 'edit' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <SlidersHorizontal className="h-4 w-4 text-[#64748B]" />
                )}
                <span>{loadingMode === 'edit' ? 'Opening editor…' : 'Edit and Export'}</span>
              </button>
            </div>
          </div>
        </div>

        <p className="mt-5 text-center text-xs text-[#64748B] sm:whitespace-nowrap">
          Conversations are processed locally on your device and are never saved on a remote server.
        </p>
      </main>
    </div>
  );
}
