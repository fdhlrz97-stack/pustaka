import { ArrowLeft, BookMarked, BookOpen, List } from 'lucide-react';
import {
  Chapter,
  DiscoveredGlossaryTerm,
  GlossaryCategory,
  GlossaryTerm,
  Novel,
  ReaderSettings,
} from '../types';
import { ChapterListView } from './ChapterListView';
import { GlossaryView } from './GlossaryView';
import { ReaderView } from './ReaderView';

export type WorkspaceTab = 'reader' | 'chapters' | 'glossary';

interface NovelWorkspaceProps {
  novel: Novel;
  chapters: Chapter[];
  activeChapter: Chapter | undefined;
  glossary: GlossaryTerm[];
  activeTab: WorkspaceTab;
  settings: ReaderSettings;
  isTranslating: boolean;
  isPrefetchingNext?: boolean;
  autoTranslateError?: string | null;
  streamingText?: string;
  streamingTitle?: string;
  streamingChunk?: { index: number; total: number } | null;
  onBackToLibrary: () => void;
  onTabChange: (tab: WorkspaceTab) => void;
  onSelectChapter: (chapterId: string) => void;
  onSettingsChange: (patch: Partial<ReaderSettings>) => void;
  onTranslateChapter: (chapter: Chapter) => Promise<{ newTermsCount: number }>;
  onScrollProgress: (chapter: Chapter, pct: number) => void;
  onAddGlossaryTerm: (term: {
    sourceTerm: string;
    targetTerm: string;
    category: GlossaryCategory;
    note?: string;
  }) => Promise<void>;
  onUpdateGlossaryTerm: (term: GlossaryTerm) => Promise<void>;
  onDeleteGlossaryTerm: (termId: string) => Promise<void>;
  onImportGlossaryTerms: (terms: DiscoveredGlossaryTerm[]) => Promise<number>;
  onAutoScanGlossary: () => Promise<{ addedCount: number; totalScanned: number }>;
}

export function NovelWorkspace({
  novel,
  chapters,
  activeChapter,
  glossary,
  activeTab,
  settings,
  isTranslating,
  isPrefetchingNext,
  autoTranslateError,
  streamingText,
  streamingTitle,
  streamingChunk,
  onBackToLibrary,
  onTabChange,
  onSelectChapter,
  onSettingsChange,
  onTranslateChapter,
  onScrollProgress,
  onAddGlossaryTerm,
  onUpdateGlossaryTerm,
  onDeleteGlossaryTerm,
  onImportGlossaryTerms,
  onAutoScanGlossary,
}: NovelWorkspaceProps) {
  // Distraction-free full-viewport canvas when reading
  if (activeTab === 'reader') {
    if (!activeChapter) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--bg-canvas)] px-6 text-center text-[var(--text-muted)]">
          <p className="font-serif-editorial text-lg text-[var(--text-primary)]">
            Novel ini belum memiliki bab yang dapat dibaca.
          </p>
          <button
            type="button"
            onClick={onBackToLibrary}
            className="mt-5 rounded-full border border-[var(--border-strong)] px-5 py-2 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
          >
            Kembali ke Pustaka
          </button>
        </div>
      );
    }

    return (
      <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
        <ReaderView
          novel={novel}
          chapters={chapters}
          chapter={activeChapter}
          glossary={glossary}
          settings={settings}
          isTranslating={isTranslating}
          isPrefetchingNext={isPrefetchingNext}
          autoTranslateError={autoTranslateError}
          streamingText={streamingText}
          streamingTitle={streamingTitle}
          streamingChunk={streamingChunk}
          onBackToLibrary={onBackToLibrary}
          onSettingsChange={onSettingsChange}
          onNavigateChapter={onSelectChapter}
          onTranslateChapter={onTranslateChapter}
          onScrollProgress={onScrollProgress}
          onOpenChaptersTab={() => onTabChange('chapters')}
          onOpenGlossaryTab={() => onTabChange('glossary')}
        />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Calm minimal header for Daftar Bab & Glosarium views */}
      <header className="sticky top-0 z-30 border-b border-[var(--border-hairline)] bg-[var(--bg-chrome)] backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-4 px-5 sm:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={onBackToLibrary}
              className="flex h-8 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Pustaka</span>
            </button>
            <span className="hidden h-4 w-px bg-[var(--border-hairline)] sm:inline-block" />
            <h1 className="truncate font-serif-editorial text-[15px] font-medium text-[var(--text-primary)]">
              {novel.title}
            </h1>
          </div>

          <nav
            aria-label="Navigasi novel"
            className="flex items-center gap-1 rounded-full bg-[var(--bg-subtle)] p-1 shrink-0"
          >
            <button
              type="button"
              onClick={() => onTabChange('reader')}
              className="flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] whitespace-nowrap shrink-0"
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>Baca</span>
            </button>
            <button
              type="button"
              onClick={() => onTabChange('chapters')}
              className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'chapters'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <List className="h-3.5 w-3.5" />
              <span>Bab</span>
            </button>
            <button
              type="button"
              onClick={() => onTabChange('glossary')}
              className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'glossary'
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              <BookMarked className="h-3.5 w-3.5" />
              <span>Glosarium</span>
              {glossary.length > 0 && (
                <span className="font-mono-data text-[11px] opacity-70">
                  {glossary.length}
                </span>
              )}
            </button>
          </nav>
        </div>
      </header>

      <main>
        {activeTab === 'chapters' && (
          <ChapterListView
            novel={novel}
            chapters={chapters}
            activeChapterId={activeChapter?.id}
            onSelectChapter={(chapterId) => {
              onSelectChapter(chapterId);
              onTabChange('reader');
            }}
          />
        )}

        {activeTab === 'glossary' && (
          <GlossaryView
            novel={novel}
            chapters={chapters}
            glossary={glossary}
            onAddTerm={onAddGlossaryTerm}
            onUpdateTerm={onUpdateGlossaryTerm}
            onDeleteTerm={onDeleteGlossaryTerm}
            onImportTerms={onImportGlossaryTerms}
            onAutoScan={onAutoScanGlossary}
          />
        )}
      </main>
    </div>
  );
}
