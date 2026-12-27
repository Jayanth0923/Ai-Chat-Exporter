import { FolderOpen, Plus, CheckSquare, Square, Info, X } from 'lucide-react';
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

const THEMES: Array<{ id: ExportTheme; name: string; swatch: string; desc: string }> = [
  { id: 'clean', name: 'Clean', swatch: 'bg-emerald-600', desc: 'Crisp modern sans' },
  { id: 'academic', name: 'Academic', swatch: 'bg-amber-800', desc: 'Warm editorial serif' },
  { id: 'contrast', name: 'Dark Code', swatch: 'bg-slate-900', desc: 'Dark syntax blocks' },
  { id: 'minimal', name: 'Minimal', swatch: 'bg-stone-700', desc: 'Quiet monochrome' },
];

function Toggle({
  label,
  checked,
  onChange,
  hint,
}: {
  label: string;
  checked: boolean;
  onChange: (val: boolean) => void;
  hint?: string;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 py-1.5">
      <div className="min-w-0">
        <span className="block text-xs font-medium text-stone-700">{label}</span>
        {hint && <span className="block text-[10.5px] text-stone-400">{hint}</span>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative h-5 w-9 shrink-0 rounded-full transition ${
          checked ? 'bg-emerald-600' : 'bg-stone-300'
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow-xs transition-transform ${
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
    <aside className="cp-no-print cp-scroll flex h-full w-full flex-col overflow-y-auto border-l border-stone-200 bg-white lg:w-80 lg:shrink-0">
      {onClose && (
        <div className="flex items-center justify-between border-b border-stone-200 px-4 py-3 lg:hidden">
          <span className="text-xs font-semibold uppercase tracking-wider text-stone-600">Export Settings</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="rounded-lg p-1 text-stone-500 transition hover:bg-stone-100 hover:text-stone-900"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      <div className="space-y-5 p-4">
        {/* Conversation Summary & Actions */}
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">Messages</h3>
            <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-700">
              {includedCount} / {totalCount} selected
            </span>
          </div>

          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => onToggleAll(true)}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-[11px] font-medium text-stone-700 transition hover:bg-stone-100"
            >
              <CheckSquare className="h-3.5 w-3.5 text-emerald-600" />
              Select all
            </button>
            <button
              type="button"
              onClick={() => onToggleAll(false)}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-[11px] font-medium text-stone-700 transition hover:bg-stone-100"
            >
              <Square className="h-3.5 w-3.5 text-stone-400" />
              Deselect all
            </button>
          </div>

          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => onAddMessage('user')}
              className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-dashed border-stone-300 px-2 py-1.5 text-[11px] font-medium text-stone-600 transition hover:border-emerald-400 hover:bg-emerald-50/40 hover:text-emerald-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Add prompt
            </button>
            <button
              type="button"
              onClick={() => onAddMessage('assistant')}
              className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-dashed border-stone-300 px-2 py-1.5 text-[11px] font-medium text-stone-600 transition hover:border-emerald-400 hover:bg-emerald-50/40 hover:text-emerald-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Add reply
            </button>
          </div>

          {archiveCount > 1 && (
            <button
              type="button"
              onClick={onOpenPicker}
              className="flex w-full items-center justify-between rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-xs font-medium text-emerald-800 transition hover:bg-emerald-100/70"
            >
              <span className="inline-flex items-center gap-2">
                <FolderOpen className="h-3.5 w-3.5" />
                Switch conversation
              </span>
              <span className="rounded bg-white px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                {archiveCount}
              </span>
            </button>
          )}
        </section>

        <hr className="border-stone-200" />

        {/* Theme */}
        <section className="space-y-2.5">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">Document Theme</h3>
          <div className="grid grid-cols-2 gap-2">
            {THEMES.map((t) => {
              const active = options.theme === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onChangeOptions({ theme: t.id })}
                  className={`rounded-xl border p-2.5 text-left transition ${
                    active
                      ? 'border-emerald-500 bg-emerald-50/50 ring-1 ring-emerald-200'
                      : 'border-stone-200 hover:border-stone-300 hover:bg-stone-50'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span className={`h-3 w-3 rounded-full ${t.swatch}`} />
                    <span className="text-xs font-semibold text-stone-800">{t.name}</span>
                  </div>
                  <p className="mt-0.5 text-[10.5px] text-stone-500">{t.desc}</p>
                </button>
              );
            })}
          </div>
        </section>

        <hr className="border-stone-200" />

        {/* PDF Page Layout */}
        <section className="space-y-3">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">PDF &amp; Layout</h3>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-stone-600">Page Size</label>
              <div className="grid grid-cols-2 rounded-lg border border-stone-200 bg-stone-50 p-0.5">
                {(['A4', 'Letter'] as PageSize[]).map((size) => (
                  <button
                    key={size}
                    type="button"
                    onClick={() => onChangeOptions({ pageSize: size })}
                    className={`rounded-md py-1 text-[11px] font-medium transition ${
                      options.pageSize === size ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-500'
                    }`}
                  >
                    {size}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] font-medium text-stone-600">Text Size</label>
              <div className="grid grid-cols-3 rounded-lg border border-stone-200 bg-stone-50 p-0.5">
                {(['sm', 'md', 'lg'] as FontScale[]).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => onChangeOptions({ fontScale: s })}
                    className={`rounded-md py-1 text-[11px] font-medium uppercase transition ${
                      options.fontScale === s ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-500'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-stone-600">Margins</label>
            <div className="grid grid-cols-3 rounded-lg border border-stone-200 bg-stone-50 p-0.5">
              {(['compact', 'normal', 'wide'] as PageMargin[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onChangeOptions({ margin: m })}
                  className={`rounded-md py-1 text-[11px] font-medium capitalize transition ${
                    options.margin === m ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-500'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-stone-600">Subtitle (optional)</label>
            <input
              type="text"
              value={options.subtitle}
              onChange={(e) => onChangeOptions({ subtitle: e.target.value })}
              placeholder="e.g., Interview Study Notes"
              className="w-full rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs text-stone-800 outline-none focus:border-emerald-500 focus:bg-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="mb-1 block text-[11px] font-medium text-stone-600">User Label</label>
              <input
                type="text"
                value={options.userLabel}
                onChange={(e) => onChangeOptions({ userLabel: e.target.value })}
                className="w-full rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs text-stone-800 outline-none focus:border-emerald-500 focus:bg-white"
              />
            </div>
            <div>
              <label className="mb-1 block text-[11px] font-medium text-stone-600">AI Label</label>
              <input
                type="text"
                value={options.assistantLabel}
                onChange={(e) => onChangeOptions({ assistantLabel: e.target.value })}
                className="w-full rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1.5 text-xs text-stone-800 outline-none focus:border-emerald-500 focus:bg-white"
              />
            </div>
          </div>

          <div className="flex gap-2 rounded-lg bg-stone-50 px-2.5 py-2 text-[10.5px] leading-snug text-stone-600 ring-1 ring-stone-200/80">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
            <span>
              In the PDF print dialog, turn on <strong>Background graphics</strong> to keep shaded code blocks &amp;
              prompt cards.
            </span>
          </div>
        </section>

        <hr className="border-stone-200" />

        {/* Content Toggles */}
        <section className="space-y-0.5">
          <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-stone-500">Include</h3>
          <Toggle
            label="Document header"
            checked={options.showHeader}
            onChange={(v) => onChangeOptions({ showHeader: v })}
          />
          <Toggle
            label="Role labels (You / ChatGPT)"
            checked={options.showRoles}
            onChange={(v) => onChangeOptions({ showRoles: v })}
          />
          <Toggle
            label="Prompts index (TOC)"
            checked={options.showToc}
            onChange={(v) => onChangeOptions({ showToc: v })}
          />
          <Toggle
            label="Images & diagrams"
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
            label="Footer note"
            checked={options.showFooter}
            onChange={(v) => onChangeOptions({ showFooter: v })}
          />
          {hasThoughts && (
            <Toggle
              label="Reasoning / thinking"
              checked={options.includeThoughts}
              onChange={(v) => onChangeOptions({ includeThoughts: v })}
              hint="From o1/o3/o4 exports"
            />
          )}
        </section>

        <hr className="border-stone-200" />

        {/* Format-specific Options */}
        <section className="space-y-2">
          <h3 className="text-[11px] font-semibold uppercase tracking-wider text-stone-500">Markdown &amp; HTML</h3>

          <div>
            <label className="mb-1 block text-[11px] font-medium text-stone-600">Markdown Math Format</label>
            <div className="grid grid-cols-2 rounded-lg border border-stone-200 bg-stone-50 p-0.5">
              <button
                type="button"
                onClick={() => onChangeOptions({ mathFormat: 'dollar' })}
                className={`rounded-md py-1 font-mono text-[11px] font-medium transition ${
                  options.mathFormat === 'dollar' ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-500'
                }`}
              >
                $…$ / $$…$$
              </button>
              <button
                type="button"
                onClick={() => onChangeOptions({ mathFormat: 'paren' })}
                className={`rounded-md py-1 font-mono text-[11px] font-medium transition ${
                  options.mathFormat === 'paren' ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-500'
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
            hint="Great for Obsidian & Notion"
          />
          <Toggle
            label="Offline math (.html)"
            checked={options.htmlOfflineMath}
            onChange={(v) => onChangeOptions({ htmlOfflineMath: v })}
            hint="Zero CDN — works offline via MathML"
          />
          <Toggle
            label="Dark/light toggle (.html)"
            checked={options.htmlThemeToggle}
            onChange={(v) => onChangeOptions({ htmlThemeToggle: v })}
          />
        </section>
      </div>
    </aside>
  );
}
