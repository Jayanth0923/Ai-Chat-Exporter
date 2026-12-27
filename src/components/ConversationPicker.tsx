import { useMemo, useState } from 'react';
import { MessageSquare, Search, X, Calendar, Cpu, Image as ImageIcon } from 'lucide-react';
import type { ChatConversation } from '../types';

interface ConversationPickerProps {
  isOpen: boolean;
  conversations: ChatConversation[];
  activeId?: string;
  imageCount?: number;
  onSelect: (conv: ChatConversation) => void;
  onClose: () => void;
}

function formatShortDate(ts?: number): string {
  if (!ts) return '';
  try {
    return new Intl.DateTimeFormat(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    }).format(new Date(ts));
  } catch {
    return '';
  }
}

export function ConversationPicker({
  isOpen,
  conversations,
  activeId,
  imageCount = 0,
  onSelect,
  onClose,
}: ConversationPickerProps) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.messages.some((m) => m.content.toLowerCase().includes(q))
    );
  }, [conversations, query]);

  if (!isOpen) return null;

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
        aria-label="Choose a Conversation"
        className="flex max-h-[82vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#E2E8F0] bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-6 py-4">
          <div className="flex items-center gap-2.5">
            <h2 className="text-base font-semibold text-[#1E293B]">
              Conversations ({conversations.length})
            </h2>
            {imageCount > 0 && (
              <span className="inline-flex items-center gap-1 rounded bg-[#F7F8FA] px-2 py-0.5 text-[11px] font-medium text-[#64748B]">
                <ImageIcon className="h-3 w-3" />
                {imageCount} images
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#64748B] transition hover:bg-[#F7F8FA] hover:text-[#1E293B]"
            aria-label="Close"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="border-b border-[#E2E8F0] bg-[#F7F8FA] px-6 py-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#64748B]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search conversations…"
              autoFocus
              className="w-full rounded-lg border border-[#CBD5E1] bg-white py-2 pl-9 pr-3 text-sm text-[#1E293B] outline-none placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:ring-2 focus:ring-[#2563EB]/20"
            />
          </div>
        </div>

        <div className="cp-scroll flex-1 divide-y divide-[#E2E8F0] overflow-y-auto px-3 py-2">
          {filtered.length === 0 ? (
            <p className="py-12 text-center text-sm text-[#64748B]">No conversations match “{query}”.</p>
          ) : (
            filtered.map((conv) => {
              const isActive = conv.id === activeId;
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => {
                    onSelect(conv);
                    onClose();
                  }}
                  className={`flex w-full items-start gap-3 rounded-lg px-3.5 py-3 text-left transition ${
                    isActive ? 'bg-[#2563EB]/5 ring-1 ring-[#2563EB]' : 'hover:bg-[#F7F8FA]'
                  }`}
                >
                  <div
                    className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                      isActive ? 'bg-[#2563EB] text-white' : 'bg-[#F7F8FA] text-[#64748B]'
                    }`}
                  >
                    <MessageSquare className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-[#1E293B]">{conv.title}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[#64748B]">
                      <span>{conv.messages.length} msgs</span>
                      {conv.model && (
                        <span className="inline-flex items-center gap-1">
                          <Cpu className="h-3 w-3" />
                          {conv.model}
                        </span>
                      )}
                      {(conv.updatedAt || conv.createdAt) && (
                        <span className="inline-flex items-center gap-1">
                          <Calendar className="h-3 w-3" />
                          {formatShortDate(conv.updatedAt || conv.createdAt)}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
