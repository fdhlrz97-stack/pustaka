import { useEffect, useMemo, useRef, useState } from 'react';
import { BookMarked, List, Moon, Plus, Search, Sun, Trash2, MoreHorizontal } from 'lucide-react';
import { Novel, ReaderTheme } from '../types';
import { BookCover } from './BookCover';

interface LibraryViewProps {
  novels: Novel[];
  theme: ReaderTheme;
  onThemeChange: (theme: ReaderTheme) => void;
  onOpenNovel: (novelId: string, tab: 'reader' | 'chapters' | 'glossary') => void;
  onOpenUpload: () => void;
  onDeleteNovel: (novelId: string) => Promise<void>;
}

export function LibraryView({
  novels,
  theme,
  onThemeChange,
  onOpenNovel,
  onOpenUpload,
  onDeleteNovel,
}: LibraryViewProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const filteredNovels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return novels;
    return novels.filter(
      (novel) =>
        novel.title.toLowerCase().includes(q) ||
        novel.author.toLowerCase().includes(q) ||
        novel.sourceLanguage.toLowerCase().includes(q)
    );
  }, [novels, searchQuery]);

  // Close book context menu on outside click
  useEffect(() => {
    if (!openMenuId) return;
    const handleOutside = () => {
      setOpenMenuId(null);
      setConfirmDeleteId(null);
    };
    window.addEventListener('click', handleOutside);
    return () => window.removeEventListener('click', handleOutside);
  }, [openMenuId]);

  useEffect(() => {
    if (searchOpen) {
      searchInputRef.current?.focus();
    }
  }, [searchOpen]);

  const cycleTheme = () => {
    const next: ReaderTheme =
      theme === 'light' ? 'sepia' : theme === 'sepia' ? 'dark' : 'light';
    onThemeChange(next);
  };

  const themeTitle =
    theme === 'light'
      ? 'Tema: Terang (klik untuk Sepia)'
      : theme === 'sepia'
      ? 'Tema: Sepia (klik untuk Gelap)'
      : 'Tema: Gelap (klik untuk Terang)';

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Ultra-clean minimalist bookshelf header */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-hairline)]/70 bg-[var(--bg-chrome)] backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-6 sm:px-10">
          <h1 className="font-serif-editorial text-xl font-semibold tracking-tight text-[var(--text-primary)] whitespace-nowrap shrink-0">
            Pustaka
          </h1>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {searchOpen ? (
              <div className="relative flex items-center">
                <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-[var(--text-muted)]" />
                <input
                  ref={searchInputRef}
                  type="search"
                  placeholder="Cari judul..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onBlur={() => {
                    if (!searchQuery.trim()) setSearchOpen(false);
                  }}
                  className="w-40 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] py-1.5 pr-3 pl-8 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--border-strong)] focus:outline-none sm:w-52"
                />
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                aria-label="Cari novel"
                title="Cari novel"
                className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
              >
                <Search className="h-4 w-4" />
              </button>
            )}

            <button
              type="button"
              onClick={cycleTheme}
              aria-label={themeTitle}
              title={themeTitle}
              className="flex h-9 w-9 items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
            >
              {theme === 'dark' ? (
                <Moon className="h-4 w-4" />
              ) : (
                <Sun className="h-4 w-4" />
              )}
            </button>

            <button
              type="button"
              onClick={onOpenUpload}
              className="flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-4 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--text-primary)] hover:bg-[var(--text-primary)] hover:text-[var(--bg-canvas)] whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Tambah Novel</span>
            </button>
          </div>
        </div>
      </header>

      {/* Pure Visual Bookshelf */}
      <main className="mx-auto max-w-6xl px-6 pt-10 pb-24 sm:px-10 sm:pt-14">
        {filteredNovels.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-28 text-center">
            <p className="font-serif-editorial text-2xl font-medium text-[var(--text-primary)]">
              {novels.length === 0
                ? 'Rak buku Anda masih kosong'
                : 'Tidak ada buku yang cocok'}
            </p>
            <p className="mt-2 max-w-sm text-sm leading-relaxed text-[var(--text-muted)]">
              {novels.length === 0
                ? 'Tambahkan file novel .epub atau .txt untuk mulai membaca dan menerjemahkan.'
                : 'Coba gunakan kata kunci pencarian yang lain.'}
            </p>
            {novels.length === 0 && (
              <button
                type="button"
                onClick={onOpenUpload}
                className="mt-7 inline-flex items-center gap-2 rounded-full bg-[var(--text-primary)] px-6 py-2.5 text-sm font-medium text-[var(--bg-canvas)] transition-opacity hover:opacity-90"
              >
                <Plus className="h-4 w-4" />
                <span>Tambah Novel</span>
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-x-7 gap-y-12 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 lg:gap-x-9 lg:gap-y-14">
            {filteredNovels.map((novel) => {
              const readPct =
                novel.totalChapters > 0 && novel.lastReadChapterIndex !== undefined
                  ? Math.max(
                      4,
                      Math.min(
                        100,
                        Math.round(
                          ((novel.lastReadChapterIndex + (novel.lastReadScrollPct ?? 0) / 100) /
                            novel.totalChapters) *
                            100
                        )
                      )
                    )
                  : novel.translatedCount > 0 && novel.totalChapters > 0
                  ? 0
                  : 0;

              const isMenuOpen = openMenuId === novel.id;

              return (
                <article key={novel.id} className="group relative flex flex-col">
                  {/* Cover + click straight to reader */}
                  <button
                    type="button"
                    onClick={() => onOpenNovel(novel.id, 'reader')}
                    className="block w-full text-left focus-visible:outline-none"
                    aria-label={`Baca ${novel.title}`}
                  >
                    <BookCover
                      title={novel.title}
                      author={novel.author}
                      coverUrl={novel.coverUrl}
                      coverAccent={novel.coverAccent}
                      className="w-full"
                    />
                  </button>

                  {/* Discreet floating action menu on hover / touch */}
                  <div
                    className="absolute top-2.5 right-2.5 z-20"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setOpenMenuId(isMenuOpen ? null : novel.id);
                        setConfirmDeleteId(null);
                      }}
                      aria-label={`Opsi untuk ${novel.title}`}
                      className={`flex h-7 w-7 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-sm transition-opacity duration-150 hover:bg-black/65 ${
                        isMenuOpen ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus:opacity-100'
                      }`}
                    >
                      <MoreHorizontal className="h-4 w-4" />
                    </button>

                    {isMenuOpen && (
                      <div
                        className="absolute right-0 mt-1.5 w-44 overflow-hidden rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] py-1.5 text-left text-xs text-[var(--text-primary)]"
                        style={{ boxShadow: '0 14px 36px -10px rgba(0,0,0,0.28)' }}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenuId(null);
                            onOpenNovel(novel.id, 'chapters');
                          }}
                          className="flex w-full items-center gap-2.5 px-3.5 py-2 transition-colors hover:bg-[var(--bg-subtle)]"
                        >
                          <List className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                          <span>Daftar Bab</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMenuId(null);
                            onOpenNovel(novel.id, 'glossary');
                          }}
                          className="flex w-full items-center gap-2.5 px-3.5 py-2 transition-colors hover:bg-[var(--bg-subtle)]"
                        >
                          <BookMarked className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                          <span>Glosarium</span>
                        </button>
                        <div className="my-1 border-t border-[var(--border-hairline)]" />
                        {confirmDeleteId === novel.id ? (
                          <button
                            type="button"
                            onClick={() => {
                              setOpenMenuId(null);
                              setConfirmDeleteId(null);
                              void onDeleteNovel(novel.id);
                            }}
                            className="flex w-full items-center gap-2.5 px-3.5 py-2 font-medium text-[var(--danger)] transition-colors hover:bg-[var(--danger-soft)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Konfirmasi Hapus</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(novel.id)}
                            className="flex w-full items-center gap-2.5 px-3.5 py-2 text-[var(--danger)] transition-colors hover:bg-[var(--danger-soft)]"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Hapus Novel</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Minimal title & subtle progress hairline */}
                  <button
                    type="button"
                    onClick={() => onOpenNovel(novel.id, 'reader')}
                    className="mt-3.5 block text-left focus-visible:outline-none"
                  >
                    <h2 className="line-clamp-2 font-serif-editorial text-[15px] font-medium leading-snug text-[var(--text-primary)] transition-colors group-hover:text-[var(--accent)]">
                      {novel.title}
                    </h2>
                    <p className="mt-0.5 truncate text-xs text-[var(--text-muted)]">
                      {novel.author}
                    </p>
                  </button>

                  {/* Hairline reading progress indicator */}
                  <div
                    className="mt-2.5 h-[2px] w-full overflow-hidden rounded-full bg-[var(--border-hairline)]"
                    title={`${readPct}% dibaca · ${novel.translatedCount}/${novel.totalChapters} bab diterjemahkan`}
                  >
                    <div
                      className="h-full rounded-full bg-[var(--text-primary)] opacity-65 transition-all duration-300"
                      style={{ width: `${readPct}%` }}
                    />
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
