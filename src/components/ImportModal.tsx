import React, { useRef, useState } from 'react';
import {
  ClipboardPaste,
  FileCode2,
  FileJson,
  FileText,
  FileArchive,
  Sparkles,
  Upload,
  X,
  AlertCircle,
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import type { ChatConversation } from '../types';
import { parseChatGptJson, parseChatGptZip, parsePlainTextChat, parseRichChatHtml } from '../lib/parsers';

interface ImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImportSingle: (conv: ChatConversation) => void;
  onImportMultiple: (convs: ChatConversation[], imageCount?: number) => void;
  onLoadSample: () => void;
}

interface PasteStats {
  kind: 'html' | 'text';
  codeBlocks: number;
  tables: number;
  mathNodes: number;
  images: number;
  turns: number;
}

function inspectHtmlStats(html: string): PasteStats {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return {
    kind: 'html',
    codeBlocks: doc.querySelectorAll('pre').length,
    tables: doc.querySelectorAll('table').length,
    mathNodes: doc.querySelectorAll('.katex, math').length,
    images: doc.querySelectorAll('img').length,
    turns: doc.querySelectorAll('[data-message-author-role], article[data-testid^="conversation-turn-"]').length,
  };
}

export function ImportModal({
  isOpen,
  onClose,
  onImportSingle,
  onImportMultiple,
  onLoadSample,
}: ImportModalProps) {
  const [tab, setTab] = useState<'paste' | 'upload'>('paste');
  const [pastedText, setPastedText] = useState('');
  const [capturedHtml, setCapturedHtml] = useState('');
  const [pasteStats, setPasteStats] = useState<PasteStats | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isOpen) return null;

  const resetPaste = () => {
    setPastedText('');
    setCapturedHtml('');
    setPasteStats(null);
    setError(null);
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
          mathNodes: (text.match(/\$\$|\\\[|\\\(/g)?.length ?? 0),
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
        mathNodes: (text.match(/\$\$|\\\[|\\\(/g)?.length ?? 0),
        images: 0,
        turns: 0,
      });
    }
  };

  const handleImportPaste = () => {
    setError(null);
    if (!capturedHtml.trim() && !pastedText.trim()) {
      setError('Paste a ChatGPT conversation or answer first.');
      return;
    }

    try {
      const conv = capturedHtml.trim()
        ? parseRichChatHtml(capturedHtml, pastedText, 'paste-html')
        : parsePlainTextChat(pastedText, 'paste-text');

      if (conv.messages.length === 0) {
        setError('Could not extract any messages from the pasted content.');
        return;
      }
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
      const ext = file.name.split('.').pop()?.toLowerCase() || '';
      if (ext === 'zip') {
        const { conversations, imageCount } = await parseChatGptZip(file);
        if (conversations.length === 0) {
          throw new Error('No conversations found inside conversations.json.');
        }
        onImportMultiple(conversations, imageCount);
        onClose();
      } else if (ext === 'json') {
        const text = await file.text();
        const conversations = parseChatGptJson(text);
        if (conversations.length === 0) {
          throw new Error('No ChatGPT conversations found in this JSON file.');
        }
        if (conversations.length === 1) {
          onImportSingle(conversations[0]);
        } else {
          onImportMultiple(conversations, 0);
        }
        onClose();
      } else if (ext === 'html' || ext === 'htm') {
        const html = await file.text();
        const titleHint = file.name.replace(/\.(html?|htm)$/i, '').replace(/[_-]+/g, ' ').trim();
        const conv = parseRichChatHtml(html, '', 'file-html', titleHint || undefined);
        if (conv.messages.length === 0) {
          throw new Error('Could not find any readable chat content in that HTML file.');
        }
        onImportSingle(conv);
        onClose();
      } else if (ext === 'md' || ext === 'markdown' || ext === 'txt') {
        const text = await file.text();
        const titleHint = file.name.replace(/\.(md|markdown|txt)$/i, '').replace(/[_-]+/g, ' ').trim();
        const conv = parsePlainTextChat(text, 'file-md', titleHint || undefined);
        if (conv.messages.length === 0) {
          throw new Error('The uploaded file appears to be empty.');
        }
        onImportSingle(conv);
        onClose();
      } else {
        throw new Error(`Unsupported file type ".${ext}". Please upload .zip, .json, .html, .md, or .txt.`);
      }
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
      className="cp-no-print fixed inset-0 z-50 flex items-center justify-center bg-stone-950/50 p-4 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Import ChatGPT Conversation"
        className="w-full max-w-2xl overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-stone-200 px-6 py-4">
          <div>
            <h2 className="text-base font-semibold text-stone-900">Import ChatGPT Conversation</h2>
            <p className="text-xs text-stone-500">Everything runs locally in your browser — nothing is uploaded.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-stone-500 transition hover:bg-stone-100 hover:text-stone-900"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 border-b border-stone-200 bg-stone-50/70 px-6 pt-2">
          <button
            type="button"
            onClick={() => {
              setTab('paste');
              setError(null);
            }}
            className={`inline-flex items-center gap-2 rounded-t-lg border border-b-0 px-4 py-2 text-sm font-medium transition ${
              tab === 'paste'
                ? 'border-stone-200 bg-white text-emerald-700'
                : 'border-transparent text-stone-600 hover:text-stone-900'
            }`}
          >
            <ClipboardPaste className="h-4 w-4" />
            Paste from ChatGPT
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('upload');
              setError(null);
            }}
            className={`inline-flex items-center gap-2 rounded-t-lg border border-b-0 px-4 py-2 text-sm font-medium transition ${
              tab === 'upload'
                ? 'border-stone-200 bg-white text-emerald-700'
                : 'border-transparent text-stone-600 hover:text-stone-900'
            }`}
          >
            <Upload className="h-4 w-4" />
            Upload File (.zip, .json, .html, .md)
          </button>
        </div>

        {/* Body */}
        <div className="p-6">
          {tab === 'paste' ? (
            <div className="space-y-3">
              <div className="rounded-lg border border-emerald-200/80 bg-emerald-50/60 px-3.5 py-2.5 text-xs text-emerald-900">
                <strong>Best results:</strong> Select the conversation directly on ChatGPT, press{' '}
                <kbd className="rounded border border-emerald-300 bg-white px-1 py-0.5 font-mono text-[10px]">
                  Ctrl+C
                </kbd>
                , and paste below. We automatically capture rich formatting — code languages, tables, images, and exact
                LaTeX math (no duplicated equations).
              </div>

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
                placeholder={`Paste directly from ChatGPT here (Ctrl+V)…\n\nOr paste Markdown/text using markers like:\nYou said:\nExplain binary search\n\nChatGPT said:\nHere is how it works...`}
                className="h-56 w-full resize-none rounded-xl border border-stone-300 bg-stone-50/50 p-3.5 font-mono text-xs leading-relaxed text-stone-800 outline-none transition placeholder:text-stone-400 focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-100"
              />

              {pasteStats && (
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-stone-200 bg-stone-50 px-3 py-2 text-xs text-stone-700">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                  <span className="font-medium">
                    {pasteStats.kind === 'html' ? 'Rich HTML captured' : 'Plain text / Markdown captured'}
                  </span>
                  {pasteStats.turns > 0 && (
                    <span className="rounded bg-white px-1.5 py-0.5 text-[11px] text-stone-600 ring-1 ring-stone-200">
                      {pasteStats.turns} turns
                    </span>
                  )}
                  {pasteStats.codeBlocks > 0 && (
                    <span className="rounded bg-white px-1.5 py-0.5 text-[11px] text-stone-600 ring-1 ring-stone-200">
                      {pasteStats.codeBlocks} code block{pasteStats.codeBlocks === 1 ? '' : 's'}
                    </span>
                  )}
                  {pasteStats.tables > 0 && (
                    <span className="rounded bg-white px-1.5 py-0.5 text-[11px] text-stone-600 ring-1 ring-stone-200">
                      {pasteStats.tables} table{pasteStats.tables === 1 ? '' : 's'}
                    </span>
                  )}
                  {pasteStats.mathNodes > 0 && (
                    <span className="rounded bg-white px-1.5 py-0.5 text-[11px] text-stone-600 ring-1 ring-stone-200">
                      {pasteStats.mathNodes} equation{pasteStats.mathNodes === 1 ? '' : 's'}
                    </span>
                  )}
                  {pasteStats.images > 0 && (
                    <span className="rounded bg-white px-1.5 py-0.5 text-[11px] text-stone-600 ring-1 ring-stone-200">
                      {pasteStats.images} image{pasteStats.images === 1 ? '' : 's'}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={resetPaste}
                    className="ml-auto text-[11px] font-medium text-stone-500 hover:text-stone-900"
                  >
                    Clear
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-12 text-center transition ${
                  isDragging
                    ? 'border-emerald-500 bg-emerald-50/70'
                    : 'border-stone-300 bg-stone-50/50 hover:border-emerald-400 hover:bg-emerald-50/30'
                }`}
              >
                {loading ? (
                  <Loader2 className="mb-3 h-9 w-9 animate-spin text-emerald-600" />
                ) : (
                  <Upload className="mb-3 h-9 w-9 text-stone-400" />
                )}
                <p className="text-sm font-medium text-stone-800">
                  {loading ? 'Reading file & extracting images…' : 'Drop your ChatGPT export here or click to browse'}
                </p>
                <p className="mt-1 text-xs text-stone-500">Supports .zip (with images), conversations.json, .html, .md, .txt</p>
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

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="rounded-lg border border-stone-200 bg-stone-50/70 p-2.5 text-center">
                  <FileArchive className="mx-auto mb-1 h-4 w-4 text-emerald-600" />
                  <p className="text-[11px] font-semibold text-stone-800">.zip Export</p>
                  <p className="text-[10px] text-stone-500">Chats + images</p>
                </div>
                <div className="rounded-lg border border-stone-200 bg-stone-50/70 p-2.5 text-center">
                  <FileJson className="mx-auto mb-1 h-4 w-4 text-sky-600" />
                  <p className="text-[11px] font-semibold text-stone-800">conversations.json</p>
                  <p className="text-[10px] text-stone-500">Full history</p>
                </div>
                <div className="rounded-lg border border-stone-200 bg-stone-50/70 p-2.5 text-center">
                  <FileCode2 className="mx-auto mb-1 h-4 w-4 text-amber-600" />
                  <p className="text-[11px] font-semibold text-stone-800">Saved .html</p>
                  <p className="text-[10px] text-stone-500">Web page save</p>
                </div>
                <div className="rounded-lg border border-stone-200 bg-stone-50/70 p-2.5 text-center">
                  <FileText className="mx-auto mb-1 h-4 w-4 text-violet-600" />
                  <p className="text-[11px] font-semibold text-stone-800">.md / .txt</p>
                  <p className="text-[10px] text-stone-500">Plain transcript</p>
                </div>
              </div>

              <p className="text-[11px] text-stone-500">
                To download your official archive from ChatGPT: open{' '}
                <span className="font-medium text-stone-700">Settings → Data controls → Export data</span>.
              </p>
            </div>
          )}

          {error && (
            <div className="mt-3 flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-800">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-stone-200 bg-stone-50/70 px-6 py-3.5">
          <button
            type="button"
            onClick={() => {
              onLoadSample();
              onClose();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-stone-600 transition hover:bg-stone-200/70 hover:text-stone-900"
          >
            <Sparkles className="h-3.5 w-3.5 text-emerald-600" />
            Load sample conversation
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-stone-300 bg-white px-3.5 py-1.5 text-xs font-medium text-stone-700 transition hover:bg-stone-50"
            >
              Cancel
            </button>
            {tab === 'paste' && (
              <button
                type="button"
                onClick={handleImportPaste}
                className="rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700"
              >
                Import Conversation
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
