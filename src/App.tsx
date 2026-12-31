import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { LibraryView } from './components/LibraryView';
import { NovelWorkspace, WorkspaceTab } from './components/NovelWorkspace';
import { UploadModal } from './components/UploadModal';
import { scanGlossaryRequest, translateChapterStream } from './lib/api';
import {
  addDiscoveredGlossaryTerms,
  createId,
  deleteGlossaryTerm,
  deleteNovel,
  getAllNovels,
  getChaptersByNovel,
  getGlossaryByNovel,
  getReaderSettings,
  saveChapterTranslation,
  saveGlossaryTerm,
  saveNovelWithChapters,
  saveReaderSettings,
  updateChapterReadProgress,
} from './lib/db';
import { seedSampleLibraryIfNeeded } from './lib/seed';
import {
  Chapter,
  DEFAULT_READER_SETTINGS,
  DiscoveredGlossaryTerm,
  GlossaryCategory,
  GlossaryTerm,
  Novel,
  ParsedNovelDraft,
  ReaderSettings,
  ReaderTheme,
} from './types';

interface InFlightTranslationJob {
  chapterId: string;
  novelId: string;
  controller: AbortController;
  mode: 'foreground' | 'prefetch';
  bufferedText: string;
  bufferedTitle: string;
  bufferedChunk: { index: number; total: number } | null;
  promise: Promise<{ newTermsCount: number }>;
}

function applyThemeClass(theme: ReaderTheme) {
  const root = document.documentElement;
  root.classList.remove('dark', 'sepia');
  if (theme === 'dark') root.classList.add('dark');
  if (theme === 'sepia') root.classList.add('sepia');
}

export default function App() {
  const [isLoading, setIsLoading] = useState(true);
  const [bootError, setBootError] = useState<string | null>(null);

  const [novels, setNovels] = useState<Novel[]>([]);
  const [settings, setSettings] = useState<ReaderSettings>(DEFAULT_READER_SETTINGS);

  const [activeNovelId, setActiveNovelId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('reader');
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [activeChapterId, setActiveChapterId] = useState<string | undefined>(undefined);
  const [glossary, setGlossary] = useState<GlossaryTerm[]>([]);

  const [uploadOpen, setUploadOpen] = useState(false);

  // Foreground streaming UI state (for the currently viewed chapter only)
  const [translatingChapterId, setTranslatingChapterId] = useState<string | null>(null);
  const [streamingText, setStreamingText] = useState('');
  const [streamingTitle, setStreamingTitle] = useState('');
  const [streamingChunk, setStreamingChunk] = useState<{ index: number; total: number } | null>(
    null
  );
  const [prefetchingChapterId, setPrefetchingChapterId] = useState<string | null>(null);
  const [autoTranslateError, setAutoTranslateError] = useState<{
    chapterId: string;
    message: string;
  } | null>(null);

  // Refs for safe async queue deduplication (no stale closures, no duplicate requests)
  const inFlightJobsRef = useRef<Map<string, InFlightTranslationJob>>(new Map());
  const autoAttemptedFailedRef = useRef<Set<string>>(new Set());
  const chaptersRef = useRef<Chapter[]>([]);
  const glossaryRef = useRef<GlossaryTerm[]>([]);
  const novelsRef = useRef<Novel[]>([]);
  const activeNovelIdRef = useRef<string | null>(null);
  const activeChapterIdRef = useRef<string | undefined>(undefined);
  const activeTabRef = useRef<WorkspaceTab>('reader');

  chaptersRef.current = chapters;
  glossaryRef.current = glossary;
  novelsRef.current = novels;
  activeNovelIdRef.current = activeNovelId;
  activeChapterIdRef.current = activeChapterId;
  activeTabRef.current = activeTab;

  const activeNovel = useMemo(
    () => novels.find((n) => n.id === activeNovelId),
    [novels, activeNovelId]
  );
  const activeChapter = useMemo(
    () => chapters.find((ch) => ch.id === activeChapterId) ?? chapters[0],
    [chapters, activeChapterId]
  );

  // Keep theme synced on document element
  useEffect(() => {
    applyThemeClass(settings.theme);
  }, [settings.theme]);

  // Initial load from IndexedDB
  useEffect(() => {
    let active = true;
    async function boot() {
      try {
        await seedSampleLibraryIfNeeded();
        const [loadedNovels, loadedSettings] = await Promise.all([
          getAllNovels(),
          getReaderSettings(),
        ]);
        if (!active) return;
        setNovels(loadedNovels);
        setSettings(loadedSettings);
        applyThemeClass(loadedSettings.theme);
      } catch (err) {
        if (!active) return;
        setBootError(
          err instanceof Error
            ? err.message
            : 'Gagal memuat perpustakaan lokal dari IndexedDB.'
        );
      } finally {
        if (active) setIsLoading(false);
      }
    }
    void boot();
    return () => {
      active = false;
    };
  }, []);

  const handleSettingsChange = useCallback((patch: Partial<ReaderSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      void saveReaderSettings(next);
      return next;
    });
  }, []);

  const cancelAllJobs = useCallback(() => {
    for (const job of inFlightJobsRef.current.values()) {
      job.controller.abort();
    }
    inFlightJobsRef.current.clear();
    setTranslatingChapterId(null);
    setPrefetchingChapterId(null);
    setStreamingText('');
    setStreamingTitle('');
    setStreamingChunk(null);
  }, []);

  const cancelJobsExcept = useCallback((keepChapterIds: Set<string>) => {
    for (const [chId, job] of inFlightJobsRef.current.entries()) {
      if (!keepChapterIds.has(chId)) {
        job.controller.abort();
        inFlightJobsRef.current.delete(chId);
      }
    }
  }, []);

  // Forward declaration ref for chaining pre-fetch after a chapter finishes
  const startTranslationJobRef = useRef<
    (
      chapter: Chapter,
      mode: 'foreground' | 'prefetch',
      force?: boolean
    ) => Promise<{ newTermsCount: number }>
  >(null!);

  const triggerPrefetchNext = useCallback((currentChapterIndex: number, novelId: string) => {
    if (activeTabRef.current !== 'reader') return;
    if (activeNovelIdRef.current !== novelId) return;

    const nextChapter = chaptersRef.current[currentChapterIndex + 1];
    if (!nextChapter) return;
    if (nextChapter.translatedText?.trim()) return;
    if ((nextChapter.originalText ?? '').trim().length < 10) return;
    if (inFlightJobsRef.current.has(nextChapter.id)) return;
    if (autoAttemptedFailedRef.current.has(nextChapter.id)) return;

    void startTranslationJobRef.current(nextChapter, 'prefetch', false).catch(() => {
      // Quietly fail background pre-fetch; user will see error only if they open it & retry
    });
  }, []);

  const startTranslationJob = useCallback(
    (
      chapter: Chapter,
      mode: 'foreground' | 'prefetch',
      force = false
    ): Promise<{ newTermsCount: number }> => {
      const novelId = chapter.novelId;
      const novel = novelsRef.current.find((n) => n.id === novelId);
      if (!novel) {
        return Promise.reject(new Error('Novel tidak ditemukan.'));
      }

      if ((chapter.originalText ?? '').trim().length < 10) {
        const err = new Error('Isi bab asli kosong, periksa pemecah file');
        if (mode === 'foreground') {
          setAutoTranslateError({ chapterId: chapter.id, message: err.message });
        }
        return Promise.reject(err);
      }

      // Deduplicate: reuse any existing in-flight job for this exact chapter
      const existingJob = inFlightJobsRef.current.get(chapter.id);
      if (existingJob && !force) {
        if (mode === 'foreground' && existingJob.mode === 'prefetch') {
          // Seamlessly promote running background pre-fetch to foreground live view!
          existingJob.mode = 'foreground';
          setPrefetchingChapterId((prev) => (prev === chapter.id ? null : prev));
          setTranslatingChapterId(chapter.id);
          setStreamingText(existingJob.bufferedText);
          setStreamingTitle(existingJob.bufferedTitle);
          setStreamingChunk(existingJob.bufferedChunk);
          setAutoTranslateError(null);
        }
        return existingJob.promise;
      }

      // If forcing a manual re-translate, abort only this chapter's old job first
      if (existingJob && force) {
        existingJob.controller.abort();
        inFlightJobsRef.current.delete(chapter.id);
      }

      // When starting a foreground job, cancel unrelated old foreground/prefetch jobs
      if (mode === 'foreground') {
        autoAttemptedFailedRef.current.delete(chapter.id);
        setAutoTranslateError(null);
        const keepIds = new Set<string>([chapter.id]);
        const nextCh = chaptersRef.current[chapter.index + 1];
        if (nextCh) keepIds.add(nextCh.id);
        cancelJobsExcept(keepIds);
      }

      const controller = new AbortController();
      const job: InFlightTranslationJob = {
        chapterId: chapter.id,
        novelId,
        controller,
        mode,
        bufferedText: '',
        bufferedTitle: '',
        bufferedChunk: null,
        promise: null!,
      };

      if (mode === 'foreground') {
        setTranslatingChapterId(chapter.id);
        setStreamingText('');
        setStreamingTitle('');
        setStreamingChunk(null);
      } else {
        setPrefetchingChapterId(chapter.id);
      }

      const glossarySnapshot = glossaryRef.current.map(
        ({ sourceTerm, targetTerm, category, note }) => ({
          sourceTerm,
          targetTerm,
          category,
          note,
        })
      );

      job.promise = (async () => {
        try {
          const result = await translateChapterStream(
            {
              novelTitle: novel.title,
              chapterTitle: chapter.title,
              text: chapter.originalText,
              glossary: glossarySnapshot,
            },
            {
              onMeta: ({ totalChunks }) => {
                job.bufferedChunk = { index: 1, total: totalChunks };
                if (
                  inFlightJobsRef.current.get(chapter.id) === job &&
                  job.mode === 'foreground' &&
                  activeChapterIdRef.current === chapter.id
                ) {
                  setStreamingChunk({ index: 1, total: totalChunks });
                }
              },
              onChunk: ({ index, total }) => {
                job.bufferedChunk = { index, total };
                if (
                  inFlightJobsRef.current.get(chapter.id) === job &&
                  job.mode === 'foreground' &&
                  activeChapterIdRef.current === chapter.id
                ) {
                  setStreamingChunk({ index, total });
                }
              },
              onTitle: (nextTitle) => {
                job.bufferedTitle = nextTitle;
                if (
                  inFlightJobsRef.current.get(chapter.id) === job &&
                  job.mode === 'foreground' &&
                  activeChapterIdRef.current === chapter.id
                ) {
                  setStreamingTitle(nextTitle);
                }
              },
              onDelta: (delta) => {
                job.bufferedText += delta;
                if (
                  inFlightJobsRef.current.get(chapter.id) === job &&
                  job.mode === 'foreground' &&
                  activeChapterIdRef.current === chapter.id
                ) {
                  setStreamingText((prev) => prev + delta);
                }
              },
            },
            controller.signal
          );

          // Save translation to IndexedDB automatically
          const saved = await saveChapterTranslation(
            chapter.id,
            result.translatedText,
            result.translatedTitle
          );

          if (saved && activeNovelIdRef.current === novelId) {
            setChapters((prev) =>
              prev.map((ch) => (ch.id === saved.chapter.id ? saved.chapter : ch))
            );
            // Sync ref immediately so chained pre-fetch sees the updated chapter list
            chaptersRef.current = chaptersRef.current.map((ch) =>
              ch.id === saved.chapter.id ? saved.chapter : ch
            );
          }
          if (saved?.novel) {
            setNovels((prev) =>
              prev.map((n) => (n.id === saved.novel!.id ? saved.novel! : n))
            );
          }

          let newTermsCount = 0;
          if (result.newGlossaryTerms.length > 0) {
            const updated = await addDiscoveredGlossaryTerms(
              novelId,
              result.newGlossaryTerms,
              true
            );
            newTermsCount = updated.added.length;
            if (activeNovelIdRef.current === novelId) {
              setGlossary(updated.all);
              glossaryRef.current = updated.all;
            }
          }

          autoAttemptedFailedRef.current.delete(chapter.id);

          // Once the current foreground chapter finishes, silently pre-fetch the next chapter!
          if (
            job.mode === 'foreground' &&
            activeChapterIdRef.current === chapter.id &&
            activeNovelIdRef.current === novelId
          ) {
            window.setTimeout(() => {
              triggerPrefetchNext(chapter.index, novelId);
            }, 120);
          }

          return { newTermsCount };
        } catch (err) {
          if ((err as { name?: string })?.name !== 'AbortError') {
            autoAttemptedFailedRef.current.add(chapter.id);
            if (
              job.mode === 'foreground' &&
              activeChapterIdRef.current === chapter.id
            ) {
              setAutoTranslateError({
                chapterId: chapter.id,
                message:
                  err instanceof Error ? err.message : 'Gagal menerjemahkan bab.',
              });
            }
          }
          throw err;
        } finally {
          if (inFlightJobsRef.current.get(chapter.id) === job) {
            inFlightJobsRef.current.delete(chapter.id);
          }
          if (job.mode === 'foreground') {
            setTranslatingChapterId((prev) => (prev === chapter.id ? null : prev));
            setStreamingText('');
            setStreamingTitle('');
            setStreamingChunk(null);
          } else {
            setPrefetchingChapterId((prev) => (prev === chapter.id ? null : prev));
          }
        }
      })();

      inFlightJobsRef.current.set(chapter.id, job);
      return job.promise;
    },
    [cancelJobsExcept, triggerPrefetchNext]
  );

  startTranslationJobRef.current = startTranslationJob;

  // Auto-Translate whenever a user opens a chapter in Reader mode that has no translation yet,
  // or silently pre-fetch next chapter (index + 1) when the current chapter is already translated!
  useEffect(() => {
    if (activeTab !== 'reader' || !activeNovelId || !activeChapter) return;

    const alreadyTranslated = Boolean(activeChapter.translatedText?.trim());
    const runningJob = inFlightJobsRef.current.get(activeChapter.id);

    if (runningJob) {
      // If this chapter was being pre-fetched in background, promote it to foreground seamlessly!
      if (runningJob.mode === 'prefetch') {
        void startTranslationJob(activeChapter, 'foreground', false).catch(() => {});
      }
      return;
    }

    if (alreadyTranslated) {
      // Immediately ready to read! Quietly pre-fetch 1 chapter ahead in the background.
      triggerPrefetchNext(activeChapter.index, activeNovelId);
      return;
    }

    if (autoAttemptedFailedRef.current.has(activeChapter.id)) {
      return;
    }

    if ((activeChapter.originalText ?? '').trim().length < 10) {
      setAutoTranslateError({
        chapterId: activeChapter.id,
        message: 'Isi bab asli kosong, periksa pemecah file',
      });
      autoAttemptedFailedRef.current.add(activeChapter.id);
      return;
    }

    // Auto-start literary translation stream immediately on chapter open
    setSettings((prev) => {
      if (prev.displayMode === 'original') {
        const next = { ...prev, displayMode: 'translated' as const };
        void saveReaderSettings(next);
        return next;
      }
      return prev;
    });
    void startTranslationJob(activeChapter, 'foreground', false).catch(() => {
      // Error surfaced cleanly via autoTranslateError banner
    });
  }, [activeTab, activeNovelId, activeChapter?.id, activeChapter?.translatedText, startTranslationJob, triggerPrefetchNext]);

  // Cleanup all in-flight streams when unmounting app
  useEffect(() => {
    return () => {
      for (const job of inFlightJobsRef.current.values()) {
        job.controller.abort();
      }
      inFlightJobsRef.current.clear();
    };
  }, []);

  const handleOpenNovel = useCallback(
    async (novelId: string, tab: WorkspaceTab) => {
      cancelAllJobs();
      autoAttemptedFailedRef.current.clear();
      setAutoTranslateError(null);

      const novel = novelsRef.current.find((n) => n.id === novelId);
      const [novelChapters, novelGlossary] = await Promise.all([
        getChaptersByNovel(novelId),
        getGlossaryByNovel(novelId),
      ]);

      chaptersRef.current = novelChapters;
      glossaryRef.current = novelGlossary;
      activeNovelIdRef.current = novelId;
      activeTabRef.current = tab;

      const resumeId =
        novel?.lastReadChapterId &&
        novelChapters.some((ch) => ch.id === novel.lastReadChapterId)
          ? novel.lastReadChapterId
          : novelChapters[0]?.id;
      activeChapterIdRef.current = resumeId;

      setActiveNovelId(novelId);
      setActiveTab(tab);
      setChapters(novelChapters);
      setGlossary(novelGlossary);
      setActiveChapterId(resumeId);
    },
    [cancelAllJobs]
  );

  const handleBackToLibrary = useCallback(async () => {
    cancelAllJobs();
    setAutoTranslateError(null);
    setActiveNovelId(null);
    const refreshed = await getAllNovels();
    setNovels(refreshed);
  }, [cancelAllJobs]);

  const handleImportNovel = useCallback(async (draft: ParsedNovelDraft) => {
    const now = Date.now();
    const novelId = createId('novel');
    const newChapters: Chapter[] = draft.chapters.map((ch, idx) => ({
      id: `${novelId}_ch_${idx + 1}`,
      novelId,
      index: idx,
      title: ch.title,
      originalText: ch.originalText,
      isRead: false,
      wordCount: ch.wordCount,
    }));

    const newNovel: Novel = {
      id: novelId,
      title: draft.title,
      author: draft.author,
      sourceLanguage: draft.sourceLanguage,
      description: draft.description,
      coverUrl: draft.coverUrl,
      fileType: draft.fileType,
      totalChapters: newChapters.length,
      translatedCount: 0,
      createdAt: now,
      updatedAt: now,
    };

    await saveNovelWithChapters(newNovel, newChapters);
    const refreshed = await getAllNovels();
    setNovels(refreshed);
  }, []);

  const handleDeleteNovel = useCallback(
    async (novelId: string) => {
      if (activeNovelId === novelId) {
        cancelAllJobs();
      }
      await deleteNovel(novelId);
      setNovels((prev) => prev.filter((n) => n.id !== novelId));
      if (activeNovelId === novelId) {
        setActiveNovelId(null);
        setChapters([]);
        setGlossary([]);
      }
    },
    [activeNovelId, cancelAllJobs]
  );

  const handleScrollProgress = useCallback(
    (chapter: Chapter, pct: number) => {
      if (!activeNovelId) return;
      void updateChapterReadProgress(activeNovelId, chapter, pct).then((updatedNovel) => {
        if (updatedNovel) {
          setNovels((prev) =>
            prev.map((n) => (n.id === updatedNovel.id ? updatedNovel : n))
          );
        }
      });
    },
    [activeNovelId]
  );

  const handleManualTranslateChapter = useCallback(
    async (chapter: Chapter): Promise<{ newTermsCount: number }> => {
      return startTranslationJob(chapter, 'foreground', true);
    },
    [startTranslationJob]
  );

  const handleAutoScanGlossary = useCallback(async () => {
    if (!activeNovel) throw new Error('Novel tidak ditemukan.');
    const sample = chapters.slice(0, 3).map((ch) => ({
      title: ch.title,
      content: ch.originalText,
    }));

    const response = await scanGlossaryRequest({
      novelTitle: activeNovel.title,
      chapters: sample,
      existingGlossary: glossary.map(({ sourceTerm, targetTerm, category, note }) => ({
        sourceTerm,
        targetTerm,
        category,
        note,
      })),
    });

    const merged = await addDiscoveredGlossaryTerms(activeNovel.id, response.terms, true);
    setGlossary(merged.all);

    return {
      addedCount: merged.added.length,
      totalScanned: sample.length,
    };
  }, [activeNovel, chapters, glossary]);

  const handleAddGlossaryTerm = useCallback(
    async (term: {
      sourceTerm: string;
      targetTerm: string;
      category: GlossaryCategory;
      note?: string;
    }) => {
      if (!activeNovelId) return;
      const existing = glossary.find(
        (g) => g.sourceTerm.toLowerCase() === term.sourceTerm.toLowerCase()
      );
      if (existing) {
        const updated = await saveGlossaryTerm({
          ...existing,
          targetTerm: term.targetTerm,
          category: term.category,
          note: term.note,
          autoAdded: false,
        });
        setGlossary((prev) =>
          prev
            .map((g) => (g.id === updated.id ? updated : g))
            .sort((a, b) => a.sourceTerm.localeCompare(b.sourceTerm, 'id'))
        );
        return;
      }

      const created = await saveGlossaryTerm({
        id: createId('term'),
        novelId: activeNovelId,
        sourceTerm: term.sourceTerm,
        targetTerm: term.targetTerm,
        category: term.category,
        note: term.note,
        autoAdded: false,
        updatedAt: Date.now(),
      });
      setGlossary((prev) =>
        [...prev, created].sort((a, b) => a.sourceTerm.localeCompare(b.sourceTerm, 'id'))
      );
    },
    [activeNovelId, glossary]
  );

  const handleUpdateGlossaryTerm = useCallback(async (term: GlossaryTerm) => {
    const updated = await saveGlossaryTerm({ ...term, autoAdded: false });
    setGlossary((prev) =>
      prev
        .map((g) => (g.id === updated.id ? updated : g))
        .sort((a, b) => a.sourceTerm.localeCompare(b.sourceTerm, 'id'))
    );
  }, []);

  const handleDeleteGlossaryTerm = useCallback(async (termId: string) => {
    await deleteGlossaryTerm(termId);
    setGlossary((prev) => prev.filter((g) => g.id !== termId));
  }, []);

  const handleImportGlossaryTerms = useCallback(
    async (terms: DiscoveredGlossaryTerm[]): Promise<number> => {
      if (!activeNovelId) return 0;
      const result = await addDiscoveredGlossaryTerms(activeNovelId, terms, false);
      setGlossary(result.all);
      return result.added.length;
    },
    [activeNovelId]
  );

  if (isLoading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-secondary)]">
        <Loader2 className="h-7 w-7 animate-spin text-[var(--accent)]" />
        <p className="mt-3 text-sm">Memuat pustaka lokal Anda...</p>
      </div>
    );
  }

  if (bootError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg-canvas)] p-6">
        <div className="max-w-md rounded-xl border border-[var(--danger)]/30 bg-[var(--danger-soft)] p-6 text-center text-sm text-[var(--danger)]">
          {bootError}
        </div>
      </div>
    );
  }

  if (activeNovel) {
    const nextChapter = activeChapter ? chapters[activeChapter.index + 1] : undefined;
    const isPrefetchingNext = Boolean(
      nextChapter && prefetchingChapterId === nextChapter.id
    );
    const activeAutoError =
      activeChapter && autoTranslateError?.chapterId === activeChapter.id
        ? autoTranslateError.message
        : null;

    return (
      <NovelWorkspace
        novel={activeNovel}
        chapters={chapters}
        activeChapter={activeChapter}
        glossary={glossary}
        activeTab={activeTab}
        settings={settings}
        isTranslating={translatingChapterId === activeChapter?.id}
        isPrefetchingNext={isPrefetchingNext}
        autoTranslateError={activeAutoError}
        streamingText={translatingChapterId === activeChapter?.id ? streamingText : undefined}
        streamingTitle={translatingChapterId === activeChapter?.id ? streamingTitle : undefined}
        streamingChunk={translatingChapterId === activeChapter?.id ? streamingChunk : null}
        onBackToLibrary={() => void handleBackToLibrary()}
        onTabChange={setActiveTab}
        onSelectChapter={(chapterId) => {
          setAutoTranslateError(null);
          // Do NOT abort a running pre-fetch for the chapter we are opening — let auto-translate effect promote it cleanly!
          const keepIds = new Set<string>([chapterId]);
          const targetIdx = chaptersRef.current.findIndex((c) => c.id === chapterId);
          if (targetIdx !== -1 && chaptersRef.current[targetIdx + 1]) {
            keepIds.add(chaptersRef.current[targetIdx + 1].id);
          }
          cancelJobsExcept(keepIds);

          activeChapterIdRef.current = chapterId;
          setActiveChapterId(chapterId);

          const target = chapters.find((ch) => ch.id === chapterId);
          if (target && activeNovelId) {
            void updateChapterReadProgress(activeNovelId, target, 0).then((updatedNovel) => {
              if (updatedNovel) {
                setNovels((prev) =>
                  prev.map((n) => (n.id === updatedNovel.id ? updatedNovel : n))
                );
              }
            });
          }
        }}
        onSettingsChange={handleSettingsChange}
        onTranslateChapter={handleManualTranslateChapter}
        onScrollProgress={handleScrollProgress}
        onAddGlossaryTerm={handleAddGlossaryTerm}
        onUpdateGlossaryTerm={handleUpdateGlossaryTerm}
        onDeleteGlossaryTerm={handleDeleteGlossaryTerm}
        onImportGlossaryTerms={handleImportGlossaryTerms}
        onAutoScanGlossary={handleAutoScanGlossary}
      />
    );
  }

  return (
    <>
      <LibraryView
        novels={novels}
        theme={settings.theme}
        onThemeChange={(theme) => handleSettingsChange({ theme })}
        onOpenNovel={(novelId, tab) => void handleOpenNovel(novelId, tab)}
        onOpenUpload={() => setUploadOpen(true)}
        onDeleteNovel={handleDeleteNovel}
      />
      {uploadOpen && (
        <UploadModal
          onClose={() => setUploadOpen(false)}
          onImport={handleImportNovel}
        />
      )}
    </>
  );
}
