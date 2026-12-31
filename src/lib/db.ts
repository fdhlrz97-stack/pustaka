import {
  Chapter,
  DEFAULT_READER_SETTINGS,
  DiscoveredGlossaryTerm,
  GlossaryTerm,
  Novel,
  ReaderSettings,
} from '../types';

const DB_NAME = 'pustaka-aksara-db';
const DB_VERSION = 1;

const STORE_NOVELS = 'novels';
const STORE_CHAPTERS = 'chapters';
const STORE_GLOSSARY = 'glossary';
const STORE_SETTINGS = 'settings';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB tidak tersedia di browser ini.'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;

      if (!db.objectStoreNames.contains(STORE_NOVELS)) {
        const novelStore = db.createObjectStore(STORE_NOVELS, { keyPath: 'id' });
        novelStore.createIndex('updatedAt', 'updatedAt', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORE_CHAPTERS)) {
        const chapterStore = db.createObjectStore(STORE_CHAPTERS, { keyPath: 'id' });
        chapterStore.createIndex('novelId', 'novelId', { unique: false });
        chapterStore.createIndex('novelId_index', ['novelId', 'index'], { unique: true });
      }

      if (!db.objectStoreNames.contains(STORE_GLOSSARY)) {
        const glossaryStore = db.createObjectStore(STORE_GLOSSARY, { keyPath: 'id' });
        glossaryStore.createIndex('novelId', 'novelId', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
        db.createObjectStore(STORE_SETTINGS, { keyPath: 'key' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Gagal membuka IndexedDB.'));
  });

  return dbPromise;
}

function reqToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Operasi IndexedDB gagal.'));
  });
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error('Transaksi IndexedDB gagal.'));
    tx.onabort = () => reject(tx.error ?? new Error('Transaksi IndexedDB dibatalkan.'));
  });
}

export function createId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

// --- Settings ---

export async function getSetting<T>(key: string): Promise<T | undefined> {
  const db = await openDatabase();
  const tx = db.transaction(STORE_SETTINGS, 'readonly');
  const record = (await reqToPromise(tx.objectStore(STORE_SETTINGS).get(key))) as
    | { key: string; value: T }
    | undefined;
  return record?.value;
}

export async function setSetting<T>(key: string, value: T): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(STORE_SETTINGS, 'readwrite');
  tx.objectStore(STORE_SETTINGS).put({ key, value });
  await txDone(tx);
}

export async function getReaderSettings(): Promise<ReaderSettings> {
  const saved = await getSetting<Partial<ReaderSettings>>('readerSettings');
  return { ...DEFAULT_READER_SETTINGS, ...(saved ?? {}) };
}

export async function saveReaderSettings(settings: ReaderSettings): Promise<void> {
  await setSetting('readerSettings', settings);
}

// --- Novels ---

export async function getAllNovels(): Promise<Novel[]> {
  const db = await openDatabase();
  const tx = db.transaction(STORE_NOVELS, 'readonly');
  const novels = (await reqToPromise(tx.objectStore(STORE_NOVELS).getAll())) as Novel[];
  return novels.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getNovel(novelId: string): Promise<Novel | undefined> {
  const db = await openDatabase();
  const tx = db.transaction(STORE_NOVELS, 'readonly');
  return (await reqToPromise(tx.objectStore(STORE_NOVELS).get(novelId))) as Novel | undefined;
}

export async function saveNovelWithChapters(
  novel: Novel,
  chapters: Chapter[],
  glossary: GlossaryTerm[] = []
): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction([STORE_NOVELS, STORE_CHAPTERS, STORE_GLOSSARY], 'readwrite');
  const novelStore = tx.objectStore(STORE_NOVELS);
  const chapterStore = tx.objectStore(STORE_CHAPTERS);
  const glossaryStore = tx.objectStore(STORE_GLOSSARY);

  novelStore.put(novel);
  for (const ch of chapters) {
    chapterStore.put(ch);
  }
  for (const term of glossary) {
    glossaryStore.put(term);
  }
  await txDone(tx);
}

export async function updateNovel(novelId: string, patch: Partial<Novel>): Promise<Novel | undefined> {
  const db = await openDatabase();
  const tx = db.transaction(STORE_NOVELS, 'readwrite');
  const store = tx.objectStore(STORE_NOVELS);
  const existing = (await reqToPromise(store.get(novelId))) as Novel | undefined;
  if (!existing) return undefined;

  const updated: Novel = { ...existing, ...patch, updatedAt: Date.now() };
  store.put(updated);
  await txDone(tx);
  return updated;
}

export async function deleteNovel(novelId: string): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction([STORE_NOVELS, STORE_CHAPTERS, STORE_GLOSSARY], 'readwrite');

  tx.objectStore(STORE_NOVELS).delete(novelId);

  const chapterIdx = tx.objectStore(STORE_CHAPTERS).index('novelId');
  const chapterKeys = await reqToPromise(chapterIdx.getAllKeys(novelId));
  for (const key of chapterKeys) {
    tx.objectStore(STORE_CHAPTERS).delete(key);
  }

  const glossaryIdx = tx.objectStore(STORE_GLOSSARY).index('novelId');
  const glossaryKeys = await reqToPromise(glossaryIdx.getAllKeys(novelId));
  for (const key of glossaryKeys) {
    tx.objectStore(STORE_GLOSSARY).delete(key);
  }

  await txDone(tx);
}

// --- Chapters ---

export async function getChaptersByNovel(novelId: string): Promise<Chapter[]> {
  const db = await openDatabase();
  const tx = db.transaction(STORE_CHAPTERS, 'readonly');
  const idx = tx.objectStore(STORE_CHAPTERS).index('novelId');
  const list = (await reqToPromise(idx.getAll(novelId))) as Chapter[];
  return list.sort((a, b) => a.index - b.index);
}

export async function saveChapterTranslation(
  chapterId: string,
  translatedText: string,
  translatedTitle?: string
): Promise<{ chapter: Chapter; novel?: Novel } | undefined> {
  const db = await openDatabase();
  const tx = db.transaction([STORE_CHAPTERS, STORE_NOVELS], 'readwrite');
  const chStore = tx.objectStore(STORE_CHAPTERS);
  const novelStore = tx.objectStore(STORE_NOVELS);

  const existing = (await reqToPromise(chStore.get(chapterId))) as Chapter | undefined;
  if (!existing) return undefined;

  const updatedChapter: Chapter = {
    ...existing,
    translatedText,
    translatedTitle: translatedTitle?.trim() || existing.translatedTitle,
    translatedAt: Date.now(),
  };
  chStore.put(updatedChapter);

  const idx = chStore.index('novelId');
  const allChapters = (await reqToPromise(idx.getAll(existing.novelId))) as Chapter[];
  const translatedCount = allChapters.filter((ch) =>
    ch.id === chapterId ? Boolean(translatedText.trim()) : Boolean(ch.translatedText?.trim())
  ).length;

  const novel = (await reqToPromise(novelStore.get(existing.novelId))) as Novel | undefined;
  let updatedNovel: Novel | undefined;
  if (novel) {
    updatedNovel = {
      ...novel,
      totalChapters: allChapters.length,
      translatedCount,
      updatedAt: Date.now(),
    };
    novelStore.put(updatedNovel);
  }

  await txDone(tx);
  return { chapter: updatedChapter, novel: updatedNovel };
}

export async function updateChapterReadProgress(
  novelId: string,
  chapter: Chapter,
  scrollPct: number
): Promise<Novel | undefined> {
  const db = await openDatabase();
  const tx = db.transaction([STORE_CHAPTERS, STORE_NOVELS], 'readwrite');
  const chStore = tx.objectStore(STORE_CHAPTERS);
  const novelStore = tx.objectStore(STORE_NOVELS);

  const clampedPct = Math.max(0, Math.min(100, Math.round(scrollPct)));

  const existingCh = (await reqToPromise(chStore.get(chapter.id))) as Chapter | undefined;
  if (existingCh && !existingCh.isRead) {
    chStore.put({ ...existingCh, isRead: true });
  }

  const existingNovel = (await reqToPromise(novelStore.get(novelId))) as Novel | undefined;
  let updatedNovel: Novel | undefined;
  if (existingNovel) {
    updatedNovel = {
      ...existingNovel,
      lastReadChapterId: chapter.id,
      lastReadChapterIndex: chapter.index,
      lastReadChapterTitle: chapter.translatedTitle || chapter.title,
      lastReadScrollPct: clampedPct,
      updatedAt: Date.now(),
    };
    novelStore.put(updatedNovel);
  }

  await txDone(tx);
  return updatedNovel;
}

// --- Glossary ---

export async function getGlossaryByNovel(novelId: string): Promise<GlossaryTerm[]> {
  const db = await openDatabase();
  const tx = db.transaction(STORE_GLOSSARY, 'readonly');
  const idx = tx.objectStore(STORE_GLOSSARY).index('novelId');
  const list = (await reqToPromise(idx.getAll(novelId))) as GlossaryTerm[];
  return list.sort((a, b) => a.sourceTerm.localeCompare(b.sourceTerm, 'id'));
}

export async function saveGlossaryTerm(term: GlossaryTerm): Promise<GlossaryTerm> {
  const db = await openDatabase();
  const tx = db.transaction(STORE_GLOSSARY, 'readwrite');
  const updated: GlossaryTerm = { ...term, updatedAt: Date.now() };
  tx.objectStore(STORE_GLOSSARY).put(updated);
  await txDone(tx);
  return updated;
}

export async function deleteGlossaryTerm(termId: string): Promise<void> {
  const db = await openDatabase();
  const tx = db.transaction(STORE_GLOSSARY, 'readwrite');
  tx.objectStore(STORE_GLOSSARY).delete(termId);
  await txDone(tx);
}

export async function addDiscoveredGlossaryTerms(
  novelId: string,
  candidates: DiscoveredGlossaryTerm[],
  autoAdded = true
): Promise<{ added: GlossaryTerm[]; all: GlossaryTerm[] }> {
  const existing = await getGlossaryByNovel(novelId);
  const existingKeys = new Set(existing.map((item) => item.sourceTerm.trim().toLowerCase()));

  const toAdd: GlossaryTerm[] = [];
  const now = Date.now();

  for (const item of candidates) {
    const sourceTerm = item.sourceTerm?.trim();
    const targetTerm = item.targetTerm?.trim();
    if (!sourceTerm || !targetTerm) continue;

    const key = sourceTerm.toLowerCase();
    if (existingKeys.has(key)) continue;
    existingKeys.add(key);

    toAdd.push({
      id: createId('term'),
      novelId,
      sourceTerm,
      targetTerm,
      category: item.category || 'Istilah',
      note: item.note?.trim() || undefined,
      autoAdded,
      updatedAt: now,
    });
  }

  if (toAdd.length > 0) {
    const db = await openDatabase();
    const tx = db.transaction(STORE_GLOSSARY, 'readwrite');
    const store = tx.objectStore(STORE_GLOSSARY);
    for (const term of toAdd) {
      store.put(term);
    }
    await txDone(tx);
  }

  const all = [...existing, ...toAdd].sort((a, b) =>
    a.sourceTerm.localeCompare(b.sourceTerm, 'id')
  );
  return { added: toAdd, all };
}
