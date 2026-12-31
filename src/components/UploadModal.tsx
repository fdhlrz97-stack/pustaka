import { ChangeEvent, DragEvent, useRef, useState } from 'react';
import { BookOpen, FileText, Loader2, Upload, X } from 'lucide-react';
import { parseEpubFile, parseTxtFile } from '../lib/parsers';
import { ParsedNovelDraft } from '../types';
import { BookCover } from './BookCover';

interface UploadModalProps {
  onClose: () => void;
  onImport: (draft: ParsedNovelDraft) => Promise<void>;
}

export function UploadModal({ onClose, onImport }: UploadModalProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isParsing, setIsParsing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState<ParsedNovelDraft | null>(null);

  const handleFile = async (file: File) => {
    setError(null);
    const lower = file.name.toLowerCase();
    if (!lower.endsWith('.epub') && !lower.endsWith('.txt')) {
      setError('Format tidak didukung. Pilih file berformat .epub atau .txt.');
      return;
    }

    setIsParsing(true);
    try {
      const parsed = lower.endsWith('.epub')
        ? await parseEpubFile(file)
        : await parseTxtFile(file);
      setDraft(parsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membaca file novel.');
    } finally {
      setIsParsing(false);
    }
  };

  const onInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) void handleFile(file);
    e.target.value = '';
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void handleFile(file);
  };

  const handleSave = async () => {
    if (!draft) return;
    if (!draft.title.trim()) {
      setError('Judul novel wajib diisi.');
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      await onImport({
        ...draft,
        title: draft.title.trim(),
        author: draft.author.trim() || 'Penulis Tidak Diketahui',
        sourceLanguage: draft.sourceLanguage.trim() || 'Inggris / MTL',
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan novel ke IndexedDB.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="upload-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isSaving) onClose();
      }}
    >
      <div
        className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
        style={{ boxShadow: '0 24px 64px -16px rgba(0,0,0,0.28)' }}
      >
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-6 py-4">
          <h2 id="upload-modal-title" className="font-serif-editorial text-xl font-semibold">
            Unggah Novel (.epub / .txt)
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            aria-label="Tutup dialog"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] focus-visible:outline-2 focus-visible:outline-[var(--accent)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="overflow-y-auto px-6 py-6">
          {error && (
            <div className="mb-5 rounded-lg border border-[var(--danger)]/30 bg-[var(--danger-soft)] px-4 py-3 text-sm text-[var(--danger)]">
              {error}
            </div>
          )}

          {!draft ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={onDrop}
              onClick={() => inputRef.current?.click()}
              className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-6 py-14 text-center transition-colors ${
                isDragging
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                  : 'border-[var(--border-strong)] bg-[var(--bg-canvas)] hover:border-[var(--accent)]'
              }`}
            >
              <input
                ref={inputRef}
                type="file"
                accept=".epub,.txt,application/epub+zip,text/plain"
                onChange={onInputChange}
                className="hidden"
              />
              {isParsing ? (
                <>
                  <Loader2 className="mb-4 h-9 w-9 animate-spin text-[var(--accent)]" />
                  <p className="text-base font-medium">Memproses dan memecah bab...</p>
                  <p className="mt-1 text-sm text-[var(--text-muted)]">
                    Seluruh isi file diproses langsung di browser Anda secara lokal.
                  </p>
                </>
              ) : (
                <>
                  <Upload className="mb-4 h-9 w-9 text-[var(--text-muted)]" />
                  <p className="text-base font-medium">
                    Seret file ke sini atau klik untuk memilih
                  </p>
                  <p className="mt-2 max-w-md text-sm text-[var(--text-muted)]">
                    Mendukung <strong>.epub</strong> (diekstrak otomatis dengan JSZip) dan{' '}
                    <strong>.txt</strong> (pemecahan bab otomatis untuk pola seperti Chapter X, Bab X,
                    atau 第X章).
                  </p>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      inputRef.current?.click();
                    }}
                    className="mt-6 rounded-lg bg-[var(--accent)] px-5 py-2.5 text-sm font-medium text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] whitespace-nowrap shrink-0"
                  >
                    Pilih File Novel
                  </button>
                </>
              )}
            </div>
          ) : (
            <div className="space-y-6">
              <div className="flex flex-col gap-5 sm:flex-row">
                <BookCover
                  title={draft.title}
                  author={draft.author}
                  coverUrl={draft.coverUrl}
                  className="aspect-[3/4] w-28 shrink-0 sm:w-32"
                />
                <div className="flex-1 space-y-4">
                  <div>
                    <label
                      htmlFor="import-title"
                      className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
                    >
                      Judul Novel
                    </label>
                    <input
                      id="import-title"
                      type="text"
                      value={draft.title}
                      onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                      className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label
                        htmlFor="import-author"
                        className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
                      >
                        Penulis
                      </label>
                      <input
                        id="import-author"
                        type="text"
                        value={draft.author}
                        onChange={(e) => setDraft({ ...draft, author: e.target.value })}
                        className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="import-lang"
                        className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]"
                      >
                        Bahasa Sumber
                      </label>
                      <input
                        id="import-lang"
                        type="text"
                        value={draft.sourceLanguage}
                        onChange={(e) => setDraft({ ...draft, sourceLanguage: e.target.value })}
                        className="w-full rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2 text-sm text-[var(--text-primary)] focus:border-[var(--accent)] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="border-t border-[var(--border-hairline)] pt-5">
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-sm font-semibold">
                    Pratinjau Daftar Bab
                  </h3>
                  <span className="font-mono-data text-xs text-[var(--text-muted)]">
                    {draft.chapters.length} bab · {draft.fileType.toUpperCase()}
                  </span>
                </div>
                <div className="max-h-48 divide-y divide-[var(--border-hairline)] overflow-y-auto rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
                  {draft.chapters.slice(0, 30).map((ch, idx) => (
                    <div
                      key={`${ch.title}_${idx}`}
                      className="flex items-center justify-between gap-4 px-4 py-2.5 text-sm"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        {draft.fileType === 'epub' ? (
                          <BookOpen className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                        ) : (
                          <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
                        )}
                        <span className="truncate">{ch.title}</span>
                      </div>
                      <span className="font-mono-data shrink-0 text-xs text-[var(--text-muted)]">
                        {ch.wordCount.toLocaleString('id-ID')} kata
                      </span>
                    </div>
                  ))}
                  {draft.chapters.length > 30 && (
                    <div className="px-4 py-2.5 text-center text-xs text-[var(--text-muted)]">
                      dan {draft.chapters.length - 30} bab lainnya siap disimpan.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-6 py-4">
          {draft ? (
            <button
              type="button"
              onClick={() => {
                setDraft(null);
                setError(null);
              }}
              disabled={isSaving}
              className="rounded-lg px-4 py-2 text-sm font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
            >
              Ganti File
            </button>
          ) : (
            <span className="text-xs text-[var(--text-muted)]">
              Disimpan lokal di IndexedDB browser Anda
            </span>
          )}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={isSaving}
              className="rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-2 text-sm font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
            >
              Batal
            </button>
            {draft && (
              <button
                type="button"
                onClick={handleSave}
                disabled={isSaving}
                className="flex items-center gap-2 rounded-lg bg-[var(--accent)] px-5 py-2 text-sm font-medium text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {isSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Simpan ke Rak Buku</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
