import { MouseEvent as ReactMouseEvent, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookMarked,
  ChevronLeft,
  ChevronRight,
  Languages,
  List,
  Loader2,
  RefreshCw,
  X,
} from 'lucide-react';
import {
  Chapter,
  GlossaryTerm,
  Novel,
  ReaderDisplayMode,
  ReaderFontFamily,
  ReaderSettings,
  ReaderTheme,
  ReaderWidth,
} from '../types';

interface ReaderViewProps {
  novel: Novel;
  chapters: Chapter[];
  chapter: Chapter;
  glossary: GlossaryTerm[];
  settings: ReaderSettings;
  isTranslating: boolean;
  isPrefetchingNext?: boolean;
  autoTranslateError?: string | null;
  streamingText?: string;
  streamingTitle?: string;
  streamingChunk?: { index: number; total: number } | null;
  onBackToLibrary: () => void;
  onSettingsChange: (patch: Partial<ReaderSettings>) => void;
  onNavigateChapter: (chapterId: string) => void;
  onTranslateChapter: (chapter: Chapter) => Promise<{ newTermsCount: number }>;
  onScrollProgress: (chapter: Chapter, pct: number) => void;
  onOpenChaptersTab: () => void;
  onOpenGlossaryTab: () => void;
}

const WIDTH_CLASS: Record<ReaderWidth, string> = {
  narrow: 'max-w-[560px]',
  medium: 'max-w-[650px]',
  wide: 'max-w-[780px]',
};

function renderParagraphs(text: string, showCaret = false) {
  const blocks = text
    .replace(/\r\n/g, '\n')
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  return blocks.map((block, idx) => {
    const isLast = idx === blocks.length - 1;
    if (/^(\*\s*\*\s*\*|-{3,}|—{2,}|·\s*·\s*·)$/.test(block)) {
      return (
        <div
          key={idx}
          className="my-10 flex items-center justify-center gap-3 text-sm text-[var(--text-muted)] opacity-60"
          aria-hidden="true"
        >
          <span className="h-px w-6 bg-[var(--border-strong)]" />
          <span>·</span>
          <span className="h-px w-6 bg-[var(--border-strong)]" />
        </div>
      );
    }

    const lines = block.split('\n');
    return (
      <p key={idx}>
        {lines.map((line, lIdx) => (
          <span key={lIdx}>
            {line}
            {lIdx < lines.length - 1 && <br />}
          </span>
        ))}
        {showCaret && isLast && (
          <span
            aria-hidden="true"
            className="ml-0.5 inline-block h-[1em] w-[2px] animate-pulse rounded-full bg-[var(--accent)] align-middle"
          />
        )}
      </p>
    );
  });
}

export function ReaderView({
  novel,
  chapters,
  chapter,
  glossary,
  settings,
  isTranslating,
  isPrefetchingNext,
  autoTranslateError,
  streamingText,
  streamingTitle,
  streamingChunk,
  onBackToLibrary,
  onSettingsChange,
  onNavigateChapter,
  onTranslateChapter,
  onScrollProgress,
  onOpenChaptersTab,
  onOpenGlossaryTab,
}: ReaderViewProps) {
  // Hidden by default for 100% distraction-free Kindle/Apple Books experience
  const [chromeVisible, setChromeVisible] = useState(false);
  const [aaOpen, setAaOpen] = useState(false);
  const [scrollPct, setScrollPct] = useState(0);
  const [statusBanner, setStatusBanner] = useState<{
    type: 'success' | 'error';
    text: string;
    newTermsCount?: number;
  } | null>(null);

  const scrollTimerRef = useRef<number | null>(null);
  const aaRef = useRef<HTMLDivElement>(null);

  const prevChapter = useMemo(
    () => (chapter.index > 0 ? chapters[chapter.index - 1] : undefined),
    [chapters, chapter.index]
  );
  const nextChapter = useMemo(
    () => (chapter.index < chapters.length - 1 ? chapters[chapter.index + 1] : undefined),
    [chapters, chapter.index]
  );

  const hasSavedTranslation = Boolean(chapter.translatedText?.trim());
  const isActivelyStreaming = isTranslating && Boolean(streamingText?.length);
  const hasTranslation = hasSavedTranslation || isActivelyStreaming;
  const activeTranslatedText = isTranslating
    ? streamingText ?? ''
    : chapter.translatedText ?? '';
  const activeTranslatedTitle =
    (isTranslating && streamingTitle) || chapter.translatedTitle || chapter.title;
  const effectiveMode: ReaderDisplayMode = isTranslating
    ? settings.displayMode === 'split'
      ? 'split'
      : 'translated'
    : hasSavedTranslation
    ? settings.displayMode
    : 'original';

  // Surface automatic background/auto-translate error cleanly when it happens for the active chapter
  useEffect(() => {
    if (autoTranslateError) {
      setStatusBanner({ type: 'error', text: autoTranslateError });
    }
  }, [autoTranslateError]);

  // Reset on chapter change
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
    setStatusBanner(null);
    setScrollPct(0);
    setAaOpen(false);
    setChromeVisible(false);
  }, [chapter.id]);

  // Debounced scroll reading progress persistence to IndexedDB
  useEffect(() => {
    const handleScroll = () => {
      const docHeight = document.documentElement.scrollHeight - window.innerHeight;
      const pct =
        docHeight > 0 ? Math.min(100, Math.max(0, (window.scrollY / docHeight) * 100)) : 100;
      setScrollPct(pct);

      if (scrollTimerRef.current) {
        window.clearTimeout(scrollTimerRef.current);
      }
      scrollTimerRef.current = window.setTimeout(() => {
        onScrollProgress(chapter, pct);
      }, 450);
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', handleScroll);
      if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current);
    };
  }, [chapter, onScrollProgress]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'Escape') {
        if (aaOpen) setAaOpen(false);
        else setChromeVisible(false);
      } else if (e.key === 'ArrowLeft' && prevChapter) {
        onNavigateChapter(prevChapter.id);
      } else if (e.key === 'ArrowRight' && nextChapter) {
        onNavigateChapter(nextChapter.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [aaOpen, prevChapter, nextChapter, onNavigateChapter]);

  // Close Aa popover when clicking outside
  useEffect(() => {
    if (!aaOpen) return;
    const onDown = (e: MouseEvent) => {
      if (aaRef.current && !aaRef.current.contains(e.target as Node)) {
        setAaOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [aaOpen]);

  const handlePageClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('button, a, input, select, [data-reader-chrome="true"]')) {
      return;
    }
    const selection = window.getSelection();
    if (selection && selection.toString().trim().length > 0) {
      return;
    }

    if (aaOpen) {
      setAaOpen(false);
      return;
    }
    setChromeVisible((prev) => !prev);
  };

  const handleTranslateClick = async () => {
    setStatusBanner(null);

    if ((chapter.originalText ?? '').trim().length < 10) {
      setStatusBanner({
        type: 'error',
        text: 'Isi bab asli kosong, periksa pemecah file',
      });
      return;
    }

    const previousMode = settings.displayMode;
    if (settings.displayMode === 'original') {
      onSettingsChange({ displayMode: 'translated' });
    }
    try {
      const result = await onTranslateChapter(chapter);
      setStatusBanner({
        type: 'success',
        text:
          result.newTermsCount > 0
            ? `Selesai diterjemahkan · ${result.newTermsCount} istilah baru ditambahkan ke glosarium`
            : 'Selesai diterjemahkan dan tersimpan offline',
        newTermsCount: result.newTermsCount,
      });
    } catch (err) {
      if ((err as { name?: string })?.name === 'AbortError') return;
      if (!hasSavedTranslation && previousMode === 'original') {
        onSettingsChange({ displayMode: 'original' });
      }
      setStatusBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal menerjemahkan bab.',
      });
    }
  };

  const fontClass = settings.fontFamily === 'serif' ? 'font-serif-editorial' : 'font-sans-ui';
  const proseStyle = {
    fontSize: `${settings.fontSize}px`,
    lineHeight: settings.lineHeight,
  };

  const chunkLabel =
    isTranslating && streamingChunk && streamingChunk.total > 1
      ? `Bagian ${streamingChunk.index}/${streamingChunk.total}`
      : null;

  return (
    <div
      className="relative min-h-screen cursor-text bg-[var(--bg-canvas)] text-[var(--text-primary)] select-text"
      onClick={handlePageClick}
    >
      {/* Whisper-quiet top edge progress hairline */}
      <div className="pointer-events-none fixed top-0 left-0 z-30 h-[2px] w-full bg-transparent">
        <div
          className="h-full bg-[var(--text-muted)]/35 transition-all duration-150"
          style={{ width: `${scrollPct}%` }}
        />
      </div>

      {/* Floating Top Bar — fades in only when user taps center screen */}
      <header
        data-reader-chrome="true"
        className={`fixed top-0 right-0 left-0 z-40 border-b border-[var(--border-hairline)] bg-[var(--bg-chrome)] backdrop-blur-md transition-all duration-200 ease-out ${
          chromeVisible
            ? 'translate-y-0 opacity-100 pointer-events-auto'
            : '-translate-y-2 opacity-0 pointer-events-none'
        }`}
      >
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2 sm:gap-3">
            <button
              type="button"
              onClick={onBackToLibrary}
              className="flex h-9 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="h-4 w-4" />
              <span className="hidden sm:inline">Pustaka</span>
            </button>
            <span className="hidden h-4 w-px bg-[var(--border-hairline)] sm:inline-block" />
            <div className="min-w-0">
              <p className="truncate font-serif-editorial text-sm font-medium text-[var(--text-primary)]">
                {effectiveMode === 'original' ? chapter.title : activeTranslatedTitle}
              </p>
              <p className="hidden truncate text-[11px] text-[var(--text-muted)] sm:block">
                {novel.title}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={handleTranslateClick}
              disabled={isTranslating}
              className="flex h-8 items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              {isTranslating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : hasSavedTranslation ? (
                <RefreshCw className="h-3 w-3" />
              ) : (
                <Languages className="h-3.5 w-3.5" />
              )}
              <span className="hidden sm:inline">
                {isTranslating
                  ? chunkLabel
                    ? `Menerjemahkan ${chunkLabel}`
                    : 'Menerjemahkan...'
                  : hasSavedTranslation
                  ? 'Terjemahkan Ulang'
                  : 'Terjemahkan'}
              </span>
            </button>

            <button
              type="button"
              onClick={onOpenGlossaryTab}
              title="Glosarium"
              className="flex h-8 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
            >
              <BookMarked className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Glosarium</span>
              {glossary.length > 0 && (
                <span className="font-mono-data text-[11px] opacity-70">{glossary.length}</span>
              )}
            </button>

            <button
              type="button"
              onClick={onOpenChaptersTab}
              title="Daftar Bab"
              className="flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
            >
              <List className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Pure Book Page Canvas */}
      <article
        className={`mx-auto px-6 pt-16 pb-28 sm:px-10 sm:pt-24 sm:pb-32 ${
          effectiveMode === 'split' ? 'max-w-5xl' : WIDTH_CLASS[settings.maxWidth]
        }`}
      >
        <header className="mb-12 text-center">
          {/* Subtle integrated pill button above chapter title */}
          <div className="mb-5 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={handleTranslateClick}
              disabled={isTranslating}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)]/80 px-3.5 py-1 text-[11px] font-medium text-[var(--text-secondary)] transition-all duration-150 hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] disabled:opacity-75"
            >
              {isTranslating ? (
                <>
                  <Loader2 className="h-3 w-3 animate-spin" />
                  <span>
                    {chunkLabel
                      ? `Menerjemahkan ${chunkLabel}...`
                      : 'Menerjemahkan langsung...'}
                  </span>
                </>
              ) : hasSavedTranslation ? (
                <>
                  <RefreshCw className="h-2.5 w-2.5 opacity-70" />
                  <span>Terjemahan Indonesia · Ulangi</span>
                </>
              ) : (
                <>
                  <Languages className="h-3 w-3 opacity-75" />
                  <span>Terjemahkan ke Indonesia</span>
                </>
              )}
            </button>

            {hasTranslation && chromeVisible && !isTranslating && (
              <div className="inline-flex items-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-0.5">
                {(
                  [
                    { id: 'translated', label: 'ID' },
                    { id: 'original', label: 'Asli' },
                    { id: 'split', label: 'Banding' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onSettingsChange({ displayMode: m.id })}
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                      settings.displayMode === m.id
                        ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                        : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <p className="font-mono-data text-[11px] tracking-[0.14em] uppercase text-[var(--text-muted)]">
            Bab {chapter.index + 1}
          </p>

          <h1
            className="font-serif-editorial mt-2.5 text-[28px] font-medium leading-tight tracking-tight text-[var(--text-primary)] sm:text-[34px]"
            style={{ textWrap: 'balance' }}
          >
            {effectiveMode === 'original' ? chapter.title : activeTranslatedTitle}
          </h1>

          <div className="mx-auto mt-7 h-px w-10 bg-[var(--border-strong)] opacity-70" />
        </header>

        {/* Quiet inline feedback banner after translating */}
        {statusBanner && (
          <div
            data-reader-chrome="true"
            className={`mb-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-2.5 text-xs ${
              statusBanner.type === 'error'
                ? 'border-[var(--danger)]/30 bg-[var(--danger-soft)] text-[var(--danger)]'
                : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
            }`}
          >
            <span>{statusBanner.text}</span>
            <div className="flex items-center gap-3">
              {statusBanner.type === 'success' && (statusBanner.newTermsCount ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={onOpenGlossaryTab}
                  className="font-medium text-[var(--accent)] underline underline-offset-4"
                >
                  Lihat Glosarium
                </button>
              )}
              <button
                type="button"
                onClick={() => setStatusBanner(null)}
                aria-label="Tutup pesan"
                className="opacity-60 hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Story Body */}
        {effectiveMode === 'split' && (hasSavedTranslation || isTranslating) ? (
          <div className="grid grid-cols-1 gap-12 md:grid-cols-2 md:gap-14">
            <div>
              <p className="mb-6 text-center text-[11px] tracking-[0.1em] uppercase text-[var(--text-muted)]">
                Teks Asli ({novel.sourceLanguage})
              </p>
              <div
                className={`reader-prose ${fontClass} text-[var(--text-secondary)]`}
                style={{
                  fontSize: `${Math.max(14, settings.fontSize - 1)}px`,
                  lineHeight: settings.lineHeight,
                }}
              >
                {renderParagraphs(chapter.originalText)}
              </div>
            </div>

            <div className="md:border-l md:border-[var(--border-hairline)] md:pl-14">
              <p className="mb-6 text-center text-[11px] tracking-[0.1em] uppercase text-[var(--text-muted)]">
                Bahasa Indonesia
              </p>
              <div
                className={`reader-prose ${fontClass} text-[var(--text-primary)]`}
                style={proseStyle}
              >
                {activeTranslatedText ? (
                  renderParagraphs(activeTranslatedText, isTranslating)
                ) : (
                  <p className="flex items-center gap-2 text-sm text-[var(--text-muted)]">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Menyiapkan paragraf pertama...</span>
                  </p>
                )}
              </div>
            </div>
          </div>
        ) : effectiveMode === 'translated' && isTranslating && !activeTranslatedText ? (
          <div className="flex flex-col items-center justify-center py-16 text-center text-sm text-[var(--text-muted)]">
            <Loader2 className="mb-3 h-5 w-5 animate-spin text-[var(--accent)]" />
            <p className="font-serif-editorial">Menyusun kalimat pembuka...</p>
          </div>
        ) : (
          <div
            className={`reader-prose ${fontClass} text-[var(--text-primary)]`}
            style={proseStyle}
          >
            {renderParagraphs(
              effectiveMode === 'translated' ? activeTranslatedText : chapter.originalText,
              effectiveMode === 'translated' && isTranslating
            )}
          </div>
        )}

        {/* Quiet typographic end mark */}
        <div className="mt-20 flex flex-col items-center gap-3 text-center text-[var(--text-muted)]">
          <div className="flex items-center gap-3 opacity-50" aria-hidden="true">
            <span className="h-px w-8 bg-[var(--border-strong)]" />
            <span className="font-serif-editorial text-sm">~</span>
            <span className="h-px w-8 bg-[var(--border-strong)]" />
          </div>
          {nextChapter && (
            <button
              type="button"
              onClick={() => onNavigateChapter(nextChapter.id)}
              className="mt-3 rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)]/75 px-5 py-2 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            >
              Lanjut ke {nextChapter.translatedTitle || nextChapter.title}
            </button>
          )}
        </div>
      </article>

      {/* Floating Bottom Bar — fades in only when user taps center screen */}
      <div
        data-reader-chrome="true"
        className={`fixed right-0 bottom-0 left-0 z-40 border-t border-[var(--border-hairline)] bg-[var(--bg-chrome)] backdrop-blur-md transition-all duration-200 ease-out ${
          chromeVisible
            ? 'translate-y-0 opacity-100 pointer-events-auto'
            : 'translate-y-2 opacity-0 pointer-events-none'
        }`}
      >
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <button
            type="button"
            disabled={!prevChapter}
            onClick={() => prevChapter && onNavigateChapter(prevChapter.id)}
            className="flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] disabled:opacity-30 disabled:hover:bg-transparent whitespace-nowrap shrink-0"
          >
            <ChevronLeft className="h-4 w-4" />
            <span className="hidden sm:inline">Sebelumnya</span>
          </button>

          <div className="flex items-center gap-3 text-xs text-[var(--text-muted)]">
            <span className="font-mono-data">
              {chapter.index + 1} / {chapters.length}
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-data">{Math.round(scrollPct)}%</span>
            {isPrefetchingNext && (
              <>
                <span className="hidden sm:inline" aria-hidden="true">·</span>
                <span className="hidden items-center gap-1.5 text-[11px] sm:inline-flex">
                  <Loader2 className="h-3 w-3 animate-spin opacity-70" />
                  Menyiapkan bab berikutnya
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <div className="relative" ref={aaRef}>
              <button
                type="button"
                onClick={() => setAaOpen((prev) => !prev)}
                aria-expanded={aaOpen}
                aria-label="Pengaturan tampilan baca"
                className={`flex h-9 items-center justify-center rounded-full px-3.5 font-serif-editorial text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  aaOpen
                    ? 'bg-[var(--text-primary)] text-[var(--bg-canvas)]'
                    : 'text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                Aa
              </button>

              {/* Apple Books–style Aa Popover */}
              {aaOpen && (
                <div
                  className="absolute right-0 bottom-12 z-50 w-72 rounded-2xl border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 text-[var(--text-primary)]"
                  style={{ boxShadow: '0 20px 56px -14px rgba(0,0,0,0.3)' }}
                >
                  <div className="space-y-5">
                    {/* Theme swatches */}
                    <div className="flex items-center justify-between gap-3">
                      {(
                        [
                          { id: 'light', label: 'Terang', bg: '#f8f7f4', fg: '#1a1917' },
                          { id: 'sepia', label: 'Sepia', bg: '#f4ecd8', fg: '#33281c' },
                          { id: 'dark', label: 'Gelap', bg: '#121212', fg: '#eae7e1' },
                        ] as Array<{ id: ReaderTheme; label: string; bg: string; fg: string }>
                      ).map((t) => {
                        const active = settings.theme === t.id;
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => onSettingsChange({ theme: t.id })}
                            className={`flex flex-1 flex-col items-center justify-center rounded-xl border py-2.5 text-xs font-medium transition-all ${
                              active
                                ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]'
                                : 'border-[var(--border-hairline)] opacity-85 hover:opacity-100'
                            }`}
                            style={{ backgroundColor: t.bg, color: t.fg }}
                          >
                            <span className="font-serif-editorial text-sm font-medium">Aa</span>
                            <span className="mt-0.5 text-[10px] opacity-80">{t.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Font size stepper */}
                    <div className="flex items-center gap-2 rounded-xl bg-[var(--bg-subtle)] p-1">
                      <button
                        type="button"
                        aria-label="Perkecil font"
                        onClick={() =>
                          onSettingsChange({ fontSize: Math.max(14, settings.fontSize - 1) })
                        }
                        className="flex h-9 flex-1 items-center justify-center rounded-lg text-sm font-medium transition-colors hover:bg-[var(--bg-surface)]"
                      >
                        A−
                      </button>
                      <span className="font-mono-data w-10 text-center text-xs text-[var(--text-muted)]">
                        {settings.fontSize}
                      </span>
                      <button
                        type="button"
                        aria-label="Perbesar font"
                        onClick={() =>
                          onSettingsChange({ fontSize: Math.min(26, settings.fontSize + 1) })
                        }
                        className="flex h-9 flex-1 items-center justify-center rounded-lg text-base font-medium transition-colors hover:bg-[var(--bg-surface)]"
                      >
                        A+
                      </button>
                    </div>

                    {/* Font family */}
                    <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[var(--bg-subtle)] p-1">
                      {(
                        [
                          { id: 'serif', label: 'Lora Serif' },
                          { id: 'sans', label: 'Sans Bersih' },
                        ] as Array<{ id: ReaderFontFamily; label: string }>
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => onSettingsChange({ fontFamily: f.id })}
                          className={`rounded-lg py-1.5 text-xs font-medium transition-colors ${
                            settings.fontFamily === f.id
                              ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                              : 'text-[var(--text-secondary)]'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>

                    {/* Line height & width */}
                    <div className="space-y-3">
                      <div>
                        <p className="mb-1.5 text-[11px] text-[var(--text-muted)]">Spasi Baris</p>
                        <div className="grid grid-cols-4 gap-1 rounded-xl bg-[var(--bg-subtle)] p-1">
                          {[1.5, 1.7, 1.9, 2.1].map((lh) => (
                            <button
                              key={lh}
                              type="button"
                              onClick={() => onSettingsChange({ lineHeight: lh })}
                              className={`font-mono-data rounded-lg py-1 text-[11px] font-medium transition-colors ${
                                Math.abs(settings.lineHeight - lh) < 0.05
                                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                                  : 'text-[var(--text-secondary)]'
                              }`}
                            >
                              {lh.toFixed(1)}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <p className="mb-1.5 text-[11px] text-[var(--text-muted)]">Lebar Kolom</p>
                        <div className="grid grid-cols-3 gap-1 rounded-xl bg-[var(--bg-subtle)] p-1">
                          {(
                            [
                              { id: 'narrow', label: 'Ramping' },
                              { id: 'medium', label: 'Standar' },
                              { id: 'wide', label: 'Lega' },
                            ] as Array<{ id: ReaderWidth; label: string }>
                          ).map((w) => (
                            <button
                              key={w.id}
                              type="button"
                              onClick={() => onSettingsChange({ maxWidth: w.id })}
                              className={`rounded-lg py-1 text-[11px] font-medium transition-colors ${
                                settings.maxWidth === w.id
                                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                                  : 'text-[var(--text-secondary)]'
                              }`}
                            >
                              {w.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={!nextChapter}
              onClick={() => nextChapter && onNavigateChapter(nextChapter.id)}
              className="flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] disabled:opacity-30 disabled:hover:bg-transparent whitespace-nowrap shrink-0"
            >
              <span className="hidden sm:inline">Berikutnya</span>
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
