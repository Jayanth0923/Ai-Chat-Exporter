import { memo, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowLeftRight,
  Check,
  Edit3,
  Eye,
  EyeOff,
  Trash2,
  X,
  Brain,
} from 'lucide-react';
import type { ChatMessage, ExportOptions } from '../types';
import { renderMarkdown } from '../lib/renderer';

interface MessageViewProps {
  message: ChatMessage;
  index: number;
  total: number;
  options: ExportOptions;
  onUpdate: (id: string, patch: Partial<ChatMessage>) => void;
  onMove: (id: string, dir: -1 | 1) => void;
  onDelete: (id: string) => void;
}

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

function stripImages(md: string): string {
  return md.replace(/!\[[^\]]*\]\([^)]+\)\n*/g, '').trim();
}

export const MessageView = memo(function MessageView({
  message,
  index,
  total,
  options,
  onUpdate,
  onMove,
  onDelete,
}: MessageViewProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);

  const isUser = message.role === 'user';
  const roleLabel = isUser ? options.userLabel : options.assistantLabel;

  const contentForRender = useMemo(
    () => (options.includeImages ? message.content : stripImages(message.content)),
    [message.content, options.includeImages]
  );

  const html = useMemo(() => renderMarkdown(contentForRender), [contentForRender]);
  const thoughtsHtml = useMemo(
    () => (options.includeThoughts && message.thoughts ? renderMarkdown(message.thoughts) : ''),
    [options.includeThoughts, message.thoughts]
  );

  const startEdit = () => {
    setDraft(message.content);
    setEditing(true);
  };

  const saveEdit = () => {
    onUpdate(message.id, { content: draft });
    setEditing(false);
  };

  return (
    <article
      id={`preview-msg-${index + 1}`}
      className={`group relative my-5 transition ${
        !message.included ? 'cp-msg-excluded opacity-45' : ''
      } ${isUser ? 'cp-msg-user px-4 py-3.5' : 'border-b border-[#E5E7EB] pb-5 last:border-b-0'}`}
    >
      {/* Hover action bar (hidden in print) */}
      <div className="cp-no-print absolute -top-3 right-2 z-10 flex items-center gap-0.5 rounded-lg border border-[#E2E8F0] bg-white px-1 py-0.5 opacity-0 shadow-xs transition group-hover:opacity-100 focus-within:opacity-100">
        <button
          type="button"
          onClick={() => onUpdate(message.id, { included: !message.included })}
          title={message.included ? 'Exclude from export' : 'Include in export'}
          className="rounded p-1 text-[#64748B] hover:bg-[#F7F8FA] hover:text-[#1E293B]"
        >
          {message.included ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5 text-[#2563EB]" />}
        </button>
        <button
          type="button"
          onClick={() => onUpdate(message.id, { role: isUser ? 'assistant' : 'user' })}
          title={`Switch role to ${isUser ? options.assistantLabel : options.userLabel}`}
          className="rounded p-1 text-[#64748B] hover:bg-[#F7F8FA] hover:text-[#1E293B]"
        >
          <ArrowLeftRight className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={startEdit}
          title="Edit Markdown"
          className="rounded p-1 text-[#64748B] hover:bg-[#F7F8FA] hover:text-[#1E293B]"
        >
          <Edit3 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={index === 0}
          onClick={() => onMove(message.id, -1)}
          title="Move up"
          className="rounded p-1 text-[#64748B] hover:bg-[#F7F8FA] hover:text-[#1E293B] disabled:opacity-30"
        >
          <ArrowUp className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          disabled={index === total - 1}
          onClick={() => onMove(message.id, 1)}
          title="Move down"
          className="rounded p-1 text-[#64748B] hover:bg-[#F7F8FA] hover:text-[#1E293B] disabled:opacity-30"
        >
          <ArrowDown className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={() => onDelete(message.id)}
          title="Delete message"
          className="rounded p-1 text-[#64748B] hover:bg-rose-50 hover:text-rose-700"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Neutral role label */}
      {options.showRoles && (
        <div className="cp-msg-role mb-2 flex items-center gap-2 text-xs font-semibold text-[#4B5563]">
          <span>{roleLabel}</span>
          {options.showModelBadge && !isUser && message.model && (
            <span className="rounded bg-[#F3F4F6] px-1.5 py-0.5 text-[10.5px] font-medium text-[#374151]">
              {message.model}
            </span>
          )}
          {!message.included && (
            <span className="cp-no-print rounded bg-[#E2E8F0] px-1.5 py-0.5 text-[10px] font-semibold text-[#1E293B]">
              Excluded
            </span>
          )}
          {options.showTimestamps && message.timestamp && (
            <span className="ml-auto font-normal text-[#6B7280]">{formatDate(message.timestamp)}</span>
          )}
        </div>
      )}

      {/* Optional reasoning / thoughts */}
      {options.includeThoughts && thoughtsHtml && (
        <details
          open
          className="mb-3 rounded-md border border-dashed border-[#D1D5DB] bg-[#F9FAFB] px-3 py-2 text-xs text-[#4B5563]"
        >
          <summary className="flex cursor-pointer items-center gap-1.5 font-semibold text-[#111827]">
            <Brain className="h-3.5 w-3.5 text-[#4B5563]" />
            Thinking
          </summary>
          <div className="cp-prose mt-2 text-xs" dangerouslySetInnerHTML={{ __html: thoughtsHtml }} />
        </details>
      )}

      {/* Body or inline Markdown editor */}
      {editing ? (
        <div className="cp-no-print space-y-2">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            rows={Math.min(18, Math.max(5, draft.split('\n').length + 2))}
            autoFocus
            className="w-full rounded-lg border border-[#2563EB] bg-white p-3 font-mono text-xs leading-relaxed text-[#1E293B] outline-none ring-2 ring-[#2563EB]/20"
          />
          <div className="flex justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="inline-flex items-center gap-1 rounded-md border border-[#E2E8F0] bg-white px-2.5 py-1 text-xs font-medium text-[#1E293B] hover:bg-[#F7F8FA]"
            >
              <X className="h-3.5 w-3.5" />
              Cancel
            </button>
            <button
              type="button"
              onClick={saveEdit}
              className="inline-flex items-center gap-1 rounded-md bg-[#2563EB] px-3 py-1 text-xs font-semibold text-white hover:bg-[#1D4ED8]"
            >
              <Check className="h-3.5 w-3.5" />
              Save
            </button>
          </div>
        </div>
      ) : (
        <div className="cp-prose" dangerouslySetInnerHTML={{ __html: html }} />
      )}
    </article>
  );
});
