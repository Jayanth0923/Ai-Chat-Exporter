import React, { useRef, useState } from 'react';
import {
  ClipboardPaste,
  Link2,
  Upload,
  X,
  AlertCircle,
  CheckCircle2,
  Loader2,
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

interface ImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportSingle: (conv: ChatConversation) => void;
  onImportMultiple: (convs: ChatConversation[], imageCount?: number) => void;
}

export function ImportModal({
  isOpen,
  onClose,
  onImportSingle,
  onImportMultiple,
}: ImportModalProps) {
  const [tab, setTab] = useState<'link' | 'paste' | 'upload'>('link');
  const [shareUrl, setShareUrl] = useState('');
  const [pastedText, setPastedText] = useState('');
  const [capturedHtml, setCapturedHtml] = useState('');
  const [pasteStats, setPasteStats] = useState<PasteStats | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestPasteFallback, setSuggestPasteFallback] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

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

  const handleFetchShareLink = async () => {
    setError(null);
    setSuggestPasteFallback(false);
    setLoading(true);
    try {
      const conv = await fetchShareConversation(shareUrl);
      onImportSingle(conv);
      setShareUrl('');
      onClose();
    } catch (err) {
      if (err instanceof ImportError) {
        setError(err.message);
        setSuggestPasteFallback(err.suggestPasteFallback);
      } else {
        setError(err instanceof Error ? err.message : 'Failed to fetch share link.');
      }
    } finally {
      setLoading(false);
    }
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

  const handleImportPaste = () => {
    setError(null);
    try {
      const conv = importPastedContent(capturedHtml, pastedText);
      onImportSingle(conv);
      resetPaste();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse pasted content.');
    }
  };

  const processFile = async (file: File) => {
    setError(null);
    setLoading(true);
    try {
      const out = await importUploadedFile(file);
      if (out.conversations.length === 1) {
        onImportSingle(out.conversations[0]);
      } else {
        onImportMultiple(out.conversations, out.imageCount);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to read file.');
    } finally {
      setLoading(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void processFile(file);
  };

  return (
    <div
      className="cp-no-print fixed inset-0 z-50 flex items-center justify-center bg-[#1E293B]/45 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Import Conversation"
        className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-[#E2E8F0] bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-3.5 sm:px-6 sm:py-4">
          <h2 className="text-base font-semibold text-[#1E293B]">Import Conversation</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#64748B] transition hover:bg-[#F7F8FA] hover:text-[#1E293B]"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid grid-cols-3 border-b border-[#E2E8F0] bg-[#F7F8FA] px-2 pt-2 sm:flex sm:gap-1 sm:px-6">
          <button
            type="button"
            onClick={() => {
              setTab('link');
              setError(null);
              setSuggestPasteFallback(false);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-t-lg border border-b-0 px-2 py-2 text-xs font-medium transition sm:gap-2 sm:px-3.5 sm:text-sm ${
              tab === 'link'
                ? 'border-[#E2E8F0] bg-white text-[#2563EB]'
                : 'border-transparent text-[#64748B] hover:text-[#1E293B]'
            }`}
          >
            <Link2 className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
            <span className="whitespace-nowrap">Share Link</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('paste');
              setError(null);
              setSuggestPasteFallback(false);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-t-lg border border-b-0 px-2 py-2 text-xs font-medium transition sm:gap-2 sm:px-3.5 sm:text-sm ${
              tab === 'paste'
                ? 'border-[#E2E8F0] bg-white text-[#2563EB]'
                : 'border-transparent text-[#64748B] hover:text-[#1E293B]'
            }`}
          >
            <ClipboardPaste className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
            <span className="whitespace-nowrap">Paste Chat</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('upload');
              setError(null);
              setSuggestPasteFallback(false);
            }}
            className={`inline-flex items-center justify-center gap-1.5 rounded-t-lg border border-b-0 px-2 py-2 text-xs font-medium transition sm:gap-2 sm:px-3.5 sm:text-sm ${
              tab === 'upload'
                ? 'border-[#E2E8F0] bg-white text-[#2563EB]'
                : 'border-transparent text-[#64748B] hover:text-[#1E293B]'
            }`}
          >
            <Upload className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
            <span className="whitespace-nowrap">Upload File</span>
          </button>
        </div>

        <div className="p-4 sm:p-6">
          {tab === 'link' ? (
            <div className="space-y-2.5">
              <label htmlFor="share-url-input" className="block text-xs font-medium text-[#1E293B]">
                Public ChatGPT Share URL
              </label>
              <div className="relative">
                <Link2 className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
                <input
                  id="share-url-input"
                  type="url"
                  value={shareUrl}
                  onChange={(e) => {
                    setShareUrl(e.target.value);
                    if (error) setError(null);
                    if (suggestPasteFallback) setSuggestPasteFallback(false);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !loading) {
                      void handleFetchShareLink();
                    }
                  }}
                  placeholder="https://chatgpt.com/share/..."
                  autoFocus
                  className="w-full rounded-lg border border-[#CBD5E1] bg-[#F7F8FA] py-3 pl-10 pr-20 text-base text-[#1E293B] outline-none transition placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:bg-white focus:ring-2 focus:ring-[#2563EB]/20 sm:text-sm"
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
                    className="absolute right-2 top-1/2 inline-flex -translate-y-1/2 items-center gap-1 rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1 text-xs font-semibold text-[#1E293B] transition hover:border-[#2563EB] hover:text-[#2563EB]"
                  >
                    <ClipboardPaste className="h-3.5 w-3.5" />
                    <span>Paste</span>
                  </button>
                )}
              </div>
              <p className="text-[11px] text-[#64748B]">
                Supports chatgpt.com/share/... and chat.openai.com/share/...
              </p>
            </div>
          ) : tab === 'paste' ? (
            <div className="space-y-3">
              <textarea
                value={pastedText}
                onChange={(e) => {
                  setPastedText(e.target.value);
                  if (!e.target.value) {
                    setCapturedHtml('');
                    setPasteStats(null);
                  }
                }}
                onPaste={handlePaste}
                placeholder="Paste directly from ChatGPT (Ctrl+C, Ctrl+V) to preserve code, tables, images, and LaTeX…"
                className="h-52 w-full resize-none rounded-lg border border-[#CBD5E1] bg-[#F7F8FA] p-3.5 font-mono text-base leading-relaxed text-[#1E293B] outline-none transition placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:bg-white focus:ring-2 focus:ring-[#2563EB]/20 sm:h-56 sm:text-xs"
              />

              {pasteStats && (
                <div className="flex flex-wrap items-center gap-2 border-t border-[#E2E8F0] pt-2.5 text-xs text-[#64748B]">
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#2563EB]" />
                  <span className="font-medium text-[#1E293B]">
                    {pasteStats.kind === 'html' ? 'Rich HTML captured' : 'Plain text captured'}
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
          ) : (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed px-6 py-12 text-center transition ${
                isDragging
                  ? 'border-[#2563EB] bg-[#2563EB]/5'
                  : 'border-[#CBD5E1] bg-[#F7F8FA] hover:border-[#2563EB]'
              }`}
            >
              {loading ? (
                <Loader2 className="mb-3 h-8 w-8 animate-spin text-[#2563EB]" />
              ) : (
                <Upload className="mb-3 h-8 w-8 text-[#64748B]" />
              )}
              <p className="text-sm font-medium text-[#1E293B]">
                {loading ? 'Reading file…' : 'Drop file here or click to browse'}
              </p>
              <p className="mt-1 text-xs text-[#64748B]">.zip, conversations.json, .html, .md, .txt</p>
              <input
                ref={fileInputRef}
                type="file"
                accept=".zip,.json,.html,.htm,.md,.markdown,.txt"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void processFile(f);
                  e.target.value = '';
                }}
              />
            </div>
          )}

          {error && (
            <div className="mt-3 space-y-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2.5 text-xs text-rose-900">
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
                  Open Paste Chat tab instead
                </button>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-[#E2E8F0] bg-[#F7F8FA] px-6 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[#CBD5E1] bg-white px-3.5 py-1.5 text-xs font-medium text-[#1E293B] transition hover:bg-[#F7F8FA]"
          >
            Cancel
          </button>
          {tab === 'link' && (
            <button
              type="button"
              disabled={loading}
              onClick={() => void handleFetchShareLink()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-[#1D4ED8] disabled:opacity-60"
            >
              {loading && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {loading ? 'Fetching…' : 'Fetch Conversation'}
            </button>
          )}
          {tab === 'paste' && (
            <button
              type="button"
              onClick={handleImportPaste}
              className="rounded-lg bg-[#2563EB] px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-[#1D4ED8]"
            >
              Import Conversation
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
