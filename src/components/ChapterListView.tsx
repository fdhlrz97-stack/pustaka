import { useMemo, useState } from 'react';
import { BookOpen, Search } from 'lucide-react';
import { Chapter, Novel } from '../types';

interface ChapterListViewProps {
  novel: Novel;
  chapters: Chapter[];
  activeChapterId?: string;
  onSelectChapter: (chapterId: string) => void;
}

export function ChapterListView({
  novel,
  chapters,
  activeChapterId,
  onSelectChapter,
}: ChapterListViewProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'translated' | 'untranslated'>('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return chapters.filter((ch) => {
      if (filter === 'translated' && !ch.translatedText) return false;
      if (filter === 'untranslated' && ch.translatedText) return false;
      if (!q) return true;
      return (
        ch.title.toLowerCase().includes(q) ||
        (ch.translatedTitle?.toLowerCase().includes(q) ?? false) ||
        String(ch.index + 1).includes(q)
      );
    });
  }, [chapters, search, filter]);

  return (
    <div className="mx-auto max-w-4xl px-6 py-8 md:py-10">
      <div className="flex flex-col gap-4 border-b border-[var(--border-hairline)] pb-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="font-serif-editorial text-3xl font-medium tracking-tight">
            Daftar Bab
          </h2>
          <p className="mt-1.5 text-sm text-[var(--text-muted)]">
            <span className="font-mono-data">{novel.totalChapters}</span> bab total
            <span className="mx-1.5" aria-hidden="true">·</span>
            <span className="font-mono-data">{novel.translatedCount}</span> sudah diterjemahkan
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
            <input
              type="search"
              placeholder="Cari bab..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-48 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] py-2 pr-3 pl-9 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-[var(--bg-subtle)] p-1">
            {(
              [
                { id: 'all', label: 'Semua' },
                { id: 'translated', label: 'Selesai' },
                { id: 'untranslated', label: 'Belum' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilter(item.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  filter === item.id
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-6 divide-y divide-[var(--border-hairline)] overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        {filtered.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-[var(--text-muted)]">
            Tidak ada bab yang cocok dengan filter.
          </div>
        ) : (
          filtered.map((ch) => {
            const isActive = ch.id === activeChapterId;
            const isTranslated = Boolean(ch.translatedText?.trim());
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => onSelectChapter(ch.id)}
                className={`flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors hover:bg-[var(--bg-canvas)] ${
                  isActive ? 'bg-[var(--accent-soft)]/50' : ''
                }`}
              >
                <div className="flex min-w-0 items-baseline gap-4">
                  <span className="font-mono-data w-9 shrink-0 text-xs text-[var(--text-muted)]">
                    {String(ch.index + 1).padStart(2, '0')}
                  </span>
                  <div className="min-w-0">
                    <p
                      className={`truncate font-serif-editorial text-base font-medium ${
                        isActive ? 'text-[var(--accent)]' : 'text-[var(--text-primary)]'
                      }`}
                    >
                      {ch.translatedTitle || ch.title}
                    </p>
                    {ch.translatedTitle && ch.translatedTitle !== ch.title && (
                      <p className="mt-0.5 truncate text-xs text-[var(--text-muted)]">
                        {ch.title}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 items-center gap-4 text-xs text-[var(--text-muted)]">
                  <span className="hidden font-mono-data sm:inline">
                    {ch.wordCount.toLocaleString('id-ID')} kata
                  </span>
                  <span
                    className={
                      isTranslated ? 'font-medium text-[var(--success)]' : 'text-[var(--text-muted)]'
                    }
                  >
                    {isTranslated ? 'Terjemahan' : 'Asli'}
                  </span>
                  <BookOpen className="h-4 w-4 text-[var(--text-muted)]" />
                </div>
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}
