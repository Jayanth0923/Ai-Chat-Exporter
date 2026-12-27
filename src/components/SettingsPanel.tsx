import { FolderOpen, Plus, CheckSquare, Square, X } from 'lucide-react';
import type { ChatConversation, ExportOptions, ExportTheme, FontScale, PageMargin, PageSize } from '../types';

interface SettingsPanelProps {
  conversation: ChatConversation;
  options: ExportOptions;
  archiveCount: number;
  hasThoughts: boolean;
  onChangeOptions: (patch: Partial<ExportOptions>) => void;
  onOpenPicker: () => void;
  onToggleAll: (included: boolean) => void;
  onAddMessage: (role: 'user' | 'assistant') => void;
  onClose?: () => void;
}

const THEMES: Array<{ id: ExportTheme; name: string; swatch: string }> = [
  { id: 'clean', name: 'Clean', swatch: 'bg-[#374151]' },
  { id: 'academic', name: 'Academic', swatch: 'bg-[#111827]' },
  { id: 'contrast', name: 'Dark Code', swatch: 'bg-[#000000]' },
  { id: 'minimal', name: 'Minimal', swatch: 'bg-[#D1D5DB]' },
];

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (val: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 py-1.5">
      <span className="text-xs font-medium text-[#1E293B]">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-5 w-9 shrink-0 rounded-full transition ${
          checked ? 'bg-[#2563EB]' : 'bg-[#CBD5E1]'
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
            checked ? 'translate-x-4' : 'translate-x-0'
          }`}
        />
      </button>
    </label>
  );
}

export function SettingsPanel({
  conversation,
  options,
  archiveCount,
  hasThoughts,
  onChangeOptions,
  onOpenPicker,
  onToggleAll,
  onAddMessage,
  onClose,
}: SettingsPanelProps) {
  const includedCount = conversation.messages.filter((m) => m.included).length;
  const totalCount = conversation.messages.length;

  return (
    <aside className="cp-no-print cp-scroll flex h-full w-full flex-col overflow-y-auto border-l border-[#E2E8F0] bg-white lg:w-76 lg:shrink-0">
      {onClose && (
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-3 lg:hidden">
          <span className="text-xs font-semibold text-[#1E293B]">Settings</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="rounded-lg p-1 text-[#64748B] transition hover:bg-[#F7F8FA] hover:text-[#1E293B]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      <div className="space-y-5 p-4">
        {/* Messages */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-[#1E293B]">Messages</h3>
            <span className="rounded-md bg-[#F7F8FA] px-2 py-0.5 text-[11px] font-medium text-[#64748B]">
              {includedCount} / {totalCount}
            </span>
          </div>

          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => onToggleAll(true)}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F7F8FA] px-2.5 py-1.5 text-[11px] font-medium text-[#1E293B] transition hover:border-[#CBD5E1]"
            >
              <CheckSquare className="h-3.5 w-3.5 text-[#2563EB]" />
              Select all
            </button>
            <button
              type="button"
              onClick={() => onToggleAll(false)}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-[#E2E8F0] bg-[#F7F8FA] px-2.5 py-1.5 text-[11px] font-medium text-[#1E293B] transition hover:border-[#CBD5E1]"
            >
              <Square className="h-3.5 w-3.5 text-[#64748B]" />
              Deselect all
            </button>
          </div>

          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => onAddMessage('user')}
              className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-dashed border-[#CBD5E1] px-2 py-1.5 text-[11px] font-medium text-[#1E293B] transition hover:bg-[#F7F8FA]"
            >
              <Plus className="h-3.5 w-3.5" />
              Add prompt
            </button>
            <button
              type="button"
              onClick={() => onAddMessage('assistant')}
              className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-dashed border-[#CBD5E1] px-2 py-1.5 text-[11px] font-medium text-[#1E293B] transition hover:bg-[#F7F8FA]"
            >
              <Plus className="h-3.5 w-3.5" />
              Add reply
            </button>
          </div>

          {archiveCount > 1 && (
            <button
              type="button"
              onClick={onOpenPicker}
              className="flex w-full items-center justify-between rounded-lg border border-[#CBD5E1] bg-[#F7F8FA] px-3 py-2 text-xs font-medium text-[#1E293B] transition hover:bg-[#EEF2F6]"
            >
              <span className="inline-flex items-center gap-2">
                <FolderOpen className="h-3.5 w-3.5 text-[#2563EB]" />
                Switch conversation
              </span>
              <span className="rounded bg-[#2563EB] px-1.5 py-0.5 text-[10px] font-bold text-white">
                {archiveCount}
              </span>
            </button>
          )}
        </section>

        <hr className="border-[#E2E8F0]" />

        {/* PDF Template */}
        <section className="space-y-2.5">
          <h3 className="text-xs font-semibold text-[#1E293B]">Document Style</h3>
          <div className="grid grid-cols-2 gap-2">
            {THEMES.map((t) => {
              const active = options.theme === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onChangeOptions({ theme: t.id })}
                  className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition ${
                    active
                      ? 'border-[#2563EB] bg-[#2563EB]/5 ring-1 ring-[#2563EB]'
                      : 'border-[#E2E8F0] hover:border-[#CBD5E1] hover:bg-[#F7F8FA]'
                  }`}
                >
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${t.swatch}`} />
                  <span className="text-xs font-semibold text-[#1E293B]">{t.name}</span>
                </button>
              );
            })}
          </div>
        </section>

        <hr className="border-[#E2E8F0]" />

        {/* Layout */}
        <section className="space-y-3">
          <h3 className="text-xs font-semibold text-[#1E293B]">Layout</h3>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#64748B]">Page Size</label>
              <div className="grid grid-cols-2 rounded-lg border border-[#E2E8F0] bg-[#F7F8FA] p-0.5">
                {(['A4', 'Letter'] as PageSize[]).map((size) => (
                  <button
                    key={size}
                    type="button"
                    onClick={() => onChangeOptions({ pageSize: size })}
                    className={`rounded-md py-1 text-[11px] font-medium transition ${
                      options.pageSize === size ? 'bg-[#1E293B] text-white' : 'text-[#64748B]'
                    }`}
                  >
                    {size}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#64748B]">Text Size</label>
              <div className="grid grid-cols-3 rounded-lg border border-[#E2E8F0] bg-[#F7F8FA] p-0.5">
                {(['sm', 'md', 'lg'] as FontScale[]).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => onChangeOptions({ fontScale: s })}
                    className={`rounded-md py-1 text-[11px] font-medium transition ${
                      options.fontScale === s ? 'bg-[#1E293B] text-white' : 'text-[#64748B]'
                    }`}
                  >
                    {s.toUpperCase()}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-[#64748B]">Margins</label>
            <div className="grid grid-cols-3 rounded-lg border border-[#E2E8F0] bg-[#F7F8FA] p-0.5">
              {(['compact', 'normal', 'wide'] as PageMargin[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onChangeOptions({ margin: m })}
                  className={`rounded-md py-1 text-[11px] font-medium capitalize transition ${
                    options.margin === m ? 'bg-[#1E293B] text-white' : 'text-[#64748B]'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-[#64748B]">Subtitle</label>
            <input
              type="text"
              value={options.subtitle}
              onChange={(e) => onChangeOptions({ subtitle: e.target.value })}
              placeholder="Optional subtitle"
              className="w-full rounded-lg border border-[#E2E8F0] bg-[#F7F8FA] px-2.5 py-1.5 text-xs text-[#1E293B] outline-none placeholder:text-[#94A3B8] focus:border-[#2563EB] focus:bg-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#64748B]">User Label</label>
              <input
                type="text"
                value={options.userLabel}
                onChange={(e) => onChangeOptions({ userLabel: e.target.value })}
                className="w-full rounded-lg border border-[#E2E8F0] bg-[#F7F8FA] px-2.5 py-1.5 text-xs text-[#1E293B] outline-none focus:border-[#2563EB] focus:bg-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-[#64748B]">AI Label</label>
              <input
                type="text"
                value={options.assistantLabel}
                onChange={(e) => onChangeOptions({ assistantLabel: e.target.value })}
                className="w-full rounded-lg border border-[#E2E8F0] bg-[#F7F8FA] px-2.5 py-1.5 text-xs text-[#1E293B] outline-none focus:border-[#2563EB] focus:bg-white"
              />
            </div>
          </div>
        </section>

        <hr className="border-[#E2E8F0]" />

        {/* Include */}
        <section className="space-y-0.5">
          <h3 className="mb-1.5 text-xs font-semibold text-[#1E293B]">Include</h3>
          <Toggle
            label="Header"
            checked={options.showHeader}
            onChange={(v) => onChangeOptions({ showHeader: v })}
          />
          <Toggle
            label="Role labels"
            checked={options.showRoles}
            onChange={(v) => onChangeOptions({ showRoles: v })}
          />
          <Toggle
            label="Prompts index"
            checked={options.showToc}
            onChange={(v) => onChangeOptions({ showToc: v })}
          />
          <Toggle
            label="Images"
            checked={options.includeImages}
            onChange={(v) => onChangeOptions({ includeImages: v })}
          />
          <Toggle
            label="Model badge"
            checked={options.showModelBadge}
            onChange={(v) => onChangeOptions({ showModelBadge: v })}
          />
          <Toggle
            label="Timestamps"
            checked={options.showTimestamps}
            onChange={(v) => onChangeOptions({ showTimestamps: v })}
          />
          <Toggle
            label="Footer"
            checked={options.showFooter}
            onChange={(v) => onChangeOptions({ showFooter: v })}
          />
          {hasThoughts && (
            <Toggle
              label="Thinking"
              checked={options.includeThoughts}
              onChange={(v) => onChangeOptions({ includeThoughts: v })}
            />
          )}
        </section>

        <hr className="border-[#E2E8F0]" />

        {/* Format */}
        <section className="space-y-2">
          <h3 className="text-xs font-semibold text-[#1E293B]">Format</h3>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-[#64748B]">Math Delimiters</label>
            <div className="grid grid-cols-2 rounded-lg border border-[#E2E8F0] bg-[#F7F8FA] p-0.5">
              <button
                type="button"
                onClick={() => onChangeOptions({ mathFormat: 'dollar' })}
                className={`rounded-md py-1 font-mono text-[11px] font-medium transition ${
                  options.mathFormat === 'dollar' ? 'bg-[#1E293B] text-white' : 'text-[#64748B]'
                }`}
              >
                $…$ / $$…$$
              </button>
              <button
                type="button"
                onClick={() => onChangeOptions({ mathFormat: 'paren' })}
                className={`rounded-md py-1 font-mono text-[11px] font-medium transition ${
                  options.mathFormat === 'paren' ? 'bg-[#1E293B] text-white' : 'text-[#64748B]'
                }`}
              >
                \(…\) / \[…\]
              </button>
            </div>
          </div>

          <Toggle
            label="YAML frontmatter (.md)"
            checked={options.mdFrontmatter}
            onChange={(v) => onChangeOptions({ mdFrontmatter: v })}
          />
          <Toggle
            label="Offline math (.html)"
            checked={options.htmlOfflineMath}
            onChange={(v) => onChangeOptions({ htmlOfflineMath: v })}
          />
          <Toggle
            label="Theme toggle (.html)"
            checked={options.htmlThemeToggle}
            onChange={(v) => onChangeOptions({ htmlThemeToggle: v })}
          />
        </section>
      </div>
    </aside>
  );
}
