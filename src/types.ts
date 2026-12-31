export type ReaderTheme = 'light' | 'sepia' | 'dark';
export type ReaderWidth = 'narrow' | 'medium' | 'wide';
export type ReaderFontFamily = 'serif' | 'sans';
export type GlossaryCategory = 'Karakter' | 'Lokasi' | 'Jurus/Skill' | 'Organisasi' | 'Istilah';
export type ReaderDisplayMode = 'translated' | 'original' | 'split';

export interface Novel {
  id: string;
  title: string;
  author: string;
  sourceLanguage: string;
  description: string;
  coverUrl?: string;
  coverAccent?: string;
  fileType: 'epub' | 'txt' | 'sample';
  totalChapters: number;
  translatedCount: number;
  lastReadChapterId?: string;
  lastReadChapterIndex?: number;
  lastReadChapterTitle?: string;
  lastReadScrollPct?: number;
  createdAt: number;
  updatedAt: number;
}

export interface Chapter {
  id: string;
  novelId: string;
  index: number;
  title: string;
  translatedTitle?: string;
  originalText: string;
  translatedText?: string;
  translatedAt?: number;
  isRead: boolean;
  wordCount: number;
}

export interface GlossaryTerm {
  id: string;
  novelId: string;
  sourceTerm: string;
  targetTerm: string;
  category: GlossaryCategory;
  note?: string;
  autoAdded: boolean;
  updatedAt: number;
}

export interface ReaderSettings {
  theme: ReaderTheme;
  fontSize: number;
  lineHeight: number;
  maxWidth: ReaderWidth;
  fontFamily: ReaderFontFamily;
  displayMode: ReaderDisplayMode;
}

export interface ParsedNovelDraft {
  title: string;
  author: string;
  description: string;
  sourceLanguage: string;
  coverUrl?: string;
  fileType: 'epub' | 'txt';
  chapters: Array<{
    title: string;
    originalText: string;
    wordCount: number;
  }>;
}

export interface DiscoveredGlossaryTerm {
  sourceTerm: string;
  targetTerm: string;
  category: GlossaryCategory;
  note?: string;
}

export interface TranslateChapterResponse {
  translatedTitle?: string;
  translatedText: string;
  newGlossaryTerms: DiscoveredGlossaryTerm[];
}

export interface ScanGlossaryResponse {
  terms: DiscoveredGlossaryTerm[];
}

export const DEFAULT_READER_SETTINGS: ReaderSettings = {
  theme: 'light',
  fontSize: 18,
  lineHeight: 1.85,
  maxWidth: 'medium',
  fontFamily: 'serif',
  displayMode: 'translated',
};

export const GLOSSARY_CATEGORIES: GlossaryCategory[] = [
  'Karakter',
  'Lokasi',
  'Jurus/Skill',
  'Organisasi',
  'Istilah',
];
