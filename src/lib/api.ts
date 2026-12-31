import {
  DiscoveredGlossaryTerm,
  ScanGlossaryResponse,
  TranslateChapterResponse,
} from '../types';

export interface GlossaryPayload {
  sourceTerm: string;
  targetTerm: string;
  category?: string;
  note?: string;
}

export interface TranslateStreamCallbacks {
  onMeta?: (info: { totalChunks: number }) => void;
  onChunk?: (info: { index: number; total: number }) => void;
  onTitle?: (translatedTitle: string) => void;
  onDelta?: (textDelta: string) => void;
}

export async function translateChapterStream(
  payload: {
    novelTitle: string;
    chapterTitle: string;
    text: string;
    glossary: GlossaryPayload[];
  },
  callbacks: TranslateStreamCallbacks,
  signal?: AbortSignal
): Promise<TranslateChapterResponse> {
  const response = await fetch('/api/translate/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal,
  });

  if (!response.ok) {
    const errData = (await response.json().catch(() => ({}))) as { error?: string };
    throw new Error(errData.error || `Gagal memulai terjemahan (HTTP ${response.status}).`);
  }

  if (!response.body) {
    throw new Error('Browser tidak mendukung pembacaan streaming.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  const state: {
    finalResult: TranslateChapterResponse | null;
    streamError: string | null;
  } = {
    finalResult: null,
    streamError: null,
  };

  const processEventBlock = (block: string) => {
    const lines = block.split('\n');
    let eventName = 'message';
    let dataLine = '';

    for (const line of lines) {
      if (line.startsWith('event:')) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLine += line.slice(5).trim();
      }
    }
    if (!dataLine) return;

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(dataLine) as Record<string, unknown>;
    } catch {
      return;
    }

    if (eventName === 'meta') {
      callbacks.onMeta?.({ totalChunks: Number(parsed.totalChunks) || 1 });
    } else if (eventName === 'chunk') {
      callbacks.onChunk?.({
        index: Number(parsed.index) || 1,
        total: Number(parsed.total) || 1,
      });
    } else if (eventName === 'title' && typeof parsed.translatedTitle === 'string') {
      callbacks.onTitle?.(parsed.translatedTitle);
    } else if (eventName === 'delta' && typeof parsed.text === 'string') {
      callbacks.onDelta?.(parsed.text);
    } else if (eventName === 'error') {
      state.streamError =
        typeof parsed.error === 'string'
          ? parsed.error
          : 'Terjadi kesalahan saat streaming terjemahan.';
    } else if (eventName === 'done') {
      state.finalResult = {
        translatedTitle:
          typeof parsed.translatedTitle === 'string' ? parsed.translatedTitle : undefined,
        translatedText: typeof parsed.translatedText === 'string' ? parsed.translatedText : '',
        newGlossaryTerms: Array.isArray(parsed.newGlossaryTerms)
          ? (parsed.newGlossaryTerms as DiscoveredGlossaryTerm[])
          : [],
      };
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let sepIdx = buffer.indexOf('\n\n');
    while (sepIdx !== -1) {
      const block = buffer.slice(0, sepIdx).trim();
      buffer = buffer.slice(sepIdx + 2);
      if (block) processEventBlock(block);
      sepIdx = buffer.indexOf('\n\n');
    }
  }

  if (buffer.trim()) {
    processEventBlock(buffer.trim());
  }

  if (state.streamError) {
    throw new Error(state.streamError);
  }
  if (!state.finalResult || !state.finalResult.translatedText) {
    throw new Error('Streaming berakhir tanpa hasil terjemahan.');
  }
  return state.finalResult;
}

export async function scanGlossaryRequest(payload: {
  novelTitle: string;
  chapters: Array<{ title: string; content: string }>;
  existingGlossary: GlossaryPayload[];
}): Promise<ScanGlossaryResponse> {
  const response = await fetch('/api/glossary/scan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });

  const data = (await response.json().catch(() => ({}))) as Partial<ScanGlossaryResponse> & {
    error?: string;
  };

  if (!response.ok) {
    throw new Error(data.error || `Gagal memindai glosarium (HTTP ${response.status}).`);
  }

  return {
    terms: Array.isArray(data.terms) ? data.terms : [],
  };
}
