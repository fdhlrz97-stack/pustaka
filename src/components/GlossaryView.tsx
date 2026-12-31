import { ChangeEvent, FormEvent, useMemo, useRef, useState } from 'react';
import { Check, Download, Loader2, Pencil, Plus, ScanSearch, Search, Trash2, Upload, X } from 'lucide-react';
import {
  Chapter,
  DiscoveredGlossaryTerm,
  GLOSSARY_CATEGORIES,
  GlossaryCategory,
  GlossaryTerm,
  Novel,
} from '../types';

interface GlossaryViewProps {
  novel: Novel;
  chapters: Chapter[];
  glossary: GlossaryTerm[];
  onAddTerm: (term: {
    sourceTerm: string;
    targetTerm: string;
    category: GlossaryCategory;
    note?: string;
  }) => Promise<void>;
  onUpdateTerm: (term: GlossaryTerm) => Promise<void>;
  onDeleteTerm: (termId: string) => Promise<void>;
  onImportTerms: (terms: DiscoveredGlossaryTerm[]) => Promise<number>;
  onAutoScan: () => Promise<{ addedCount: number; totalScanned: number }>;
}

export function GlossaryView({
  novel,
  chapters,
  glossary,
  onAddTerm,
  onUpdateTerm,
  onDeleteTerm,
  onImportTerms,
  onAutoScan,
}: GlossaryViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'Semua' | GlossaryCategory>('Semua');

  // Add form state
  const [newSource, setNewSource] = useState('');
  const [newTarget, setNewTarget] = useState('');
  const [newCategory, setNewCategory] = useState<GlossaryCategory>('Karakter');
  const [newNote, setNewNote] = useState('');
  const [isAdding, setIsAdding] = useState(false);

  // Edit row state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editSource, setEditSource] = useState('');
  const [editTarget, setEditTarget] = useState('');
  const [editCategory, setEditCategory] = useState<GlossaryCategory>('Istilah');
  const [editNote, setEditNote] = useState('');

  // Auto-scan & feedback
  const [isScanning, setIsScanning] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  const filteredTerms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return glossary.filter((term) => {
      if (categoryFilter !== 'Semua' && term.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        term.sourceTerm.toLowerCase().includes(q) ||
        term.targetTerm.toLowerCase().includes(q) ||
        (term.note?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [glossary, searchQuery, categoryFilter]);

  const handleAddSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!newSource.trim() || !newTarget.trim()) {
      setFeedback({ type: 'error', text: 'Kolom Istilah Asli dan Terjemahan Baku wajib diisi.' });
      return;
    }

    setIsAdding(true);
    setFeedback(null);
    try {
      await onAddTerm({
        sourceTerm: newSource.trim(),
        targetTerm: newTarget.trim(),
        category: newCategory,
        note: newNote.trim() || undefined,
      });
      setNewSource('');
      setNewTarget('');
      setNewNote('');
      setFeedback({ type: 'success', text: 'Istilah baru ditambahkan ke glosarium.' });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menambah istilah.',
      });
    } finally {
      setIsAdding(false);
    }
  };

  const startEdit = (term: GlossaryTerm) => {
    setEditingId(term.id);
    setEditSource(term.sourceTerm);
    setEditTarget(term.targetTerm);
    setEditCategory(term.category);
    setEditNote(term.note ?? '');
  };

  const saveEdit = async (original: GlossaryTerm) => {
    if (!editSource.trim() || !editTarget.trim()) return;
    await onUpdateTerm({
      ...original,
      sourceTerm: editSource.trim(),
      targetTerm: editTarget.trim(),
      category: editCategory,
      note: editNote.trim() || undefined,
    });
    setEditingId(null);
    setFeedback({ type: 'success', text: 'Perubahan glosarium disimpan.' });
  };

  const handleScanClick = async () => {
    setIsScanning(true);
    setFeedback(null);
    try {
      const result = await onAutoScan();
      if (result.addedCount > 0) {
        setFeedback({
          type: 'success',
          text: `${result.addedCount} istilah baru dari ${result.totalScanned} bab awal berhasil ditambahkan ke glosarium.`,
        });
      } else {
        setFeedback({
          type: 'success',
          text: `Pemindaian ${result.totalScanned} bab awal selesai. Tidak ada istilah baru yang belum tercatat.`,
        });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal memindai 3 bab awal.',
      });
    } finally {
      setIsScanning(false);
    }
  };

  const handleExport = () => {
    const data = glossary.map(({ sourceTerm, targetTerm, category, note }) => ({
      sourceTerm,
      targetTerm,
      category,
      note,
    }));
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `glosarium-${novel.title.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      if (!Array.isArray(parsed)) throw new Error('Format JSON harus berupa array daftar istilah.');
      const count = await onImportTerms(parsed as DiscoveredGlossaryTerm[]);
      setFeedback({ type: 'success', text: `${count} istilah baru diimpor ke glosarium.` });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal mengimpor file JSON glosarium.',
      });
    }
  };

  const scanCount = Math.min(3, chapters.length);

  return (
    <div className="mx-auto max-w-5xl px-6 py-8 md:py-10">
      <div className="flex flex-col gap-5 border-b border-[var(--border-hairline)] pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <h2 className="font-serif-editorial text-3xl font-medium tracking-tight">
            Glosarium Novel
          </h2>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-[var(--text-secondary)]">
            Setiap istilah yang terdaftar di sini akan dikunci otomatis oleh Gemini saat menerjemahkan
            bab. Istilah baru juga ditambahkan otomatis setiap kali Anda menerjemahkan bab.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleScanClick}
            disabled={isScanning || chapters.length === 0}
            className="flex items-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-medium text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-60 whitespace-nowrap shrink-0"
          >
            {isScanning ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ScanSearch className="h-4 w-4" />
            )}
            <span>{isScanning ? 'Memindai bab...' : `Auto-Scan ${scanCount} Bab Awal`}</span>
          </button>

          <button
            type="button"
            onClick={handleExport}
            disabled={glossary.length === 0}
            title="Ekspor JSON"
            className="flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Ekspor</span>
          </button>

          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            title="Impor JSON"
            className="flex items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-2.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>Impor</span>
          </button>
          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportFile}
            className="hidden"
          />
        </div>
      </div>

      {feedback && (
        <div
          className={`mt-5 flex items-center justify-between gap-4 rounded-lg border px-4 py-3 text-sm ${
            feedback.type === 'error'
              ? 'border-[var(--danger)]/30 bg-[var(--danger-soft)] text-[var(--danger)]'
              : 'border-[var(--success)]/30 bg-[var(--success-soft)] text-[var(--success)]'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label="Tutup pesan"
            className="opacity-70 hover:opacity-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Manual Add Term Form */}
      <form
        onSubmit={handleAddSubmit}
        className="mt-6 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5"
      >
        <p className="mb-3 text-xs font-semibold text-[var(--text-secondary)]">
          Tambah Istilah Manual
        </p>
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
          <input
            type="text"
            placeholder="Istilah asli / variasi MTL"
            value={newSource}
            onChange={(e) => setNewSource(e.target.value)}
            className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none md:col-span-3"
          />
          <input
            type="text"
            placeholder="Terjemahan baku"
            value={newTarget}
            onChange={(e) => setNewTarget(e.target.value)}
            className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none md:col-span-3"
          />
          <select
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value as GlossaryCategory)}
            className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none md:col-span-2"
          >
            {GLOSSARY_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
          <input
            type="text"
            placeholder="Catatan (opsional, mis. pria)"
            value={newNote}
            onChange={(e) => setNewNote(e.target.value)}
            className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none md:col-span-2"
          />
          <button
            type="submit"
            disabled={isAdding}
            className="flex items-center justify-center gap-1.5 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-60 whitespace-nowrap md:col-span-2"
          >
            <Plus className="h-4 w-4" />
            <span>Tambah</span>
          </button>
        </div>
      </form>

      {/* Filters */}
      <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-1 rounded-lg bg-[var(--bg-subtle)] p-1">
          {(['Semua', ...GLOSSARY_CATEGORIES] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                categoryFilter === cat
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="search"
            placeholder="Cari istilah..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] py-2 pr-3 pl-9 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none sm:w-56"
          />
        </div>
      </div>

      {/* 2-Column Primary Glossary Table */}
      <div className="mt-5 overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] text-xs font-medium text-[var(--text-muted)]">
                <th className="px-5 py-3.5 w-[38%]">Istilah Asli / Variasi MTL</th>
                <th className="px-5 py-3.5 w-[44%]">Terjemahan Baku</th>
                <th className="px-5 py-3.5 text-right w-[18%]">
                  <span className="font-mono-data">{filteredTerms.length} istilah</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {filteredTerms.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-5 py-14 text-center text-[var(--text-muted)]">
                    {glossary.length === 0
                      ? 'Glosarium masih kosong. Klik "Auto-Scan 3 Bab Awal" untuk mengekstrak nama karakter dan istilah secara otomatis.'
                      : 'Tidak ada istilah yang cocok dengan filter.'}
                  </td>
                </tr>
              ) : (
                filteredTerms.map((term) => {
                  const isEditing = editingId === term.id;
                  return (
                    <tr
                      key={term.id}
                      className="transition-colors hover:bg-[var(--bg-canvas)]/70"
                    >
                      <td className="px-5 py-3.5 align-top">
                        {isEditing ? (
                          <div className="space-y-2">
                            <input
                              type="text"
                              value={editSource}
                              onChange={(e) => setEditSource(e.target.value)}
                              className="w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-sm focus:border-[var(--accent)] focus:outline-none"
                            />
                            <select
                              value={editCategory}
                              onChange={(e) => setEditCategory(e.target.value as GlossaryCategory)}
                              className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs focus:border-[var(--accent)] focus:outline-none"
                            >
                              {GLOSSARY_CATEGORIES.map((cat) => (
                                <option key={cat} value={cat}>
                                  {cat}
                                </option>
                              ))}
                            </select>
                          </div>
                        ) : (
                          <div>
                            <div className="font-mono-data text-[13px] font-medium text-[var(--text-primary)]">
                              {term.sourceTerm}
                            </div>
                            <div className="mt-0.5 text-xs text-[var(--text-muted)]">
                              {term.category}
                              {term.autoAdded ? ' · Otomatis' : ''}
                            </div>
                          </div>
                        )}
                      </td>

                      <td className="px-5 py-3.5 align-top">
                        {isEditing ? (
                          <div className="space-y-2">
                            <input
                              type="text"
                              value={editTarget}
                              onChange={(e) => setEditTarget(e.target.value)}
                              className="w-full rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-sm focus:border-[var(--accent)] focus:outline-none"
                            />
                            <input
                              type="text"
                              placeholder="Catatan konteks (opsional)"
                              value={editNote}
                              onChange={(e) => setEditNote(e.target.value)}
                              className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs focus:border-[var(--accent)] focus:outline-none"
                            />
                          </div>
                        ) : (
                          <div>
                            <div className="font-medium text-[var(--text-primary)]">
                              {term.targetTerm}
                            </div>
                            {term.note && (
                              <div className="mt-0.5 text-xs text-[var(--text-muted)]">
                                {term.note}
                              </div>
                            )}
                          </div>
                        )}
                      </td>

                      <td className="px-5 py-3.5 align-top text-right">
                        {isEditing ? (
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => void saveEdit(term)}
                              aria-label="Simpan perubahan"
                              className="flex h-8 w-8 items-center justify-center rounded-md bg-[var(--accent)] text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
                            >
                              <Check className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              aria-label="Batal edit"
                              className="flex h-8 w-8 items-center justify-center rounded-md bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => startEdit(term)}
                              aria-label={`Edit ${term.sourceTerm}`}
                              className="flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => void onDeleteTerm(term.id)}
                              aria-label={`Hapus ${term.sourceTerm}`}
                              className="flex h-8 w-8 items-center justify-center rounded-md text-[var(--text-muted)] transition-colors hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
