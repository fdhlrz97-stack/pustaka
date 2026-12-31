import 'dotenv/config';
import express, { Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, HarmBlockThreshold, HarmCategory, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_NAME = 'gemini-2.5-flash';
const MAX_TRANSLATE_CHUNK_CHARS = 4000;

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

const STANDARD_SAFETY_SETTINGS = [
  {
    category: HarmCategory.HARM_CATEGORY_HARASSMENT,
    threshold: HarmBlockThreshold.BLOCK_NONE,
  },
  {
    category: HarmCategory.HARM_CATEGORY_HATE_SPEECH,
    threshold: HarmBlockThreshold.BLOCK_NONE,
  },
  {
    category: HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
    threshold: HarmBlockThreshold.BLOCK_NONE,
  },
  {
    category: HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,
    threshold: HarmBlockThreshold.BLOCK_NONE,
  },
];

interface GlossaryInput {
  sourceTerm: string;
  targetTerm: string;
  category?: string;
  note?: string;
}

interface DiscoveredTerm {
  sourceTerm: string;
  targetTerm: string;
  category: 'Karakter' | 'Lokasi' | 'Jurus/Skill' | 'Organisasi' | 'Istilah';
  note?: string;
}

const CATEGORY_ENUM = ['Karakter', 'Lokasi', 'Jurus/Skill', 'Organisasi', 'Istilah'] as const;

const GLOSSARY_SCAN_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    terms: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          sourceTerm: { type: Type.STRING },
          targetTerm: { type: Type.STRING },
          category: {
            type: Type.STRING,
            enum: ['Karakter', 'Lokasi', 'Jurus/Skill', 'Organisasi', 'Istilah'],
          },
          note: { type: Type.STRING },
        },
        required: ['sourceTerm', 'targetTerm', 'category'],
      },
    },
  },
  required: ['terms'],
};

const LITERARY_STREAM_SYSTEM_INSTRUCTION = `Anda adalah Editor & Penerjemah Sastra Manusia profesional berbahasa Indonesia untuk novel fantasi, wuxia, xianxia, dan fiksi Asia.

Aturan ketat:
1. Jangan menerjemahkan secara harfiah kata per kata. Pahami maksud dan nuansa emosi setiap paragraf, lalu tuliskan kembali menjadi narasi novel bahasa Indonesia yang luwes, hidup, ekspresif, dan enak dibaca layaknya novel terbitan profesional.
2. Perbaiki Kekacauan MTL: Perbaiki struktur kalimat Inggris MTL (seperti WTR-Lab) atau Mandarin yang kaku, rancu, atau salah kata ganti gender (he/she tertukar) agar logis sesuai konteks dan catatan glosarium.
3. Dialog Natural: Buat percakapan antarkarakter alami sesuai watak dan situasinya dengan tanda kutip ganda ("...").
4. Kunci Glosarium: Wajib gunakan nama karakter dan istilah sesuai daftar Glosarium tanpa mengubahnya.
5. Jangan memotong atau meringkas cerita. Pisahkan antarparagraf dengan baris kosong ganda. Jangan tambahkan komentar meta, catatan editor, atau penjelasan di luar cerita.

FORMAT OUTPUT WAJIB (jangan gunakan markdown code fence):
- Baris pertama (hanya jika diminta judul bab):
<<<TITLE>>>Judul bab bahasa Indonesia yang alami
- Segera lanjutkan dengan isi terjemahan sastra lengkap (langsung mengalir, tanpa pembuka).
- Di baris paling akhir setelah seluruh teks selesai, tulis penanda tepat berikut diikuti JSON array istilah baru (nama karakter/lokasi/jurus/organisasi/istilah khusus yang BARU muncul di bagian ini dan BELUM ada di Glosarium):
<<<GLOSSARY>>>[{"sourceTerm":"...","targetTerm":"...","category":"Karakter|Lokasi|Jurus/Skill|Organisasi|Istilah","note":"singkat opsional"}]
Jika tidak ada istilah baru, tulis: <<<GLOSSARY>>>[]`;

const SCAN_SYSTEM_INSTRUCTION = `Anda adalah Editor Sastra dan Penyusun Glosarium Novel profesional.
Pindai sampel bab awal (Mandarin, Inggris MTL, atau campuran) dan ekstrak istilah penting yang perlu dijaga konsistensinya saat diterjemahkan ke bahasa Indonesia.

Aturan:
1. Ekstrak nama karakter, lokasi/sekte/kota, jurus/teknik/skill, organisasi, dan istilah khusus dunia cerita.
2. Untuk nama orang Tionghoa/Jepang/Korea, gunakan pinyin/ejaan baku rapi. Untuk lokasi/jurus/istilah, beri padanan bahasa Indonesia yang wajar dan konsisten.
3. Catat gender karakter pada note bila jelas (mis. "Karakter utama, laki-laki") agar terjemahan tidak tertukar he/she.
4. Abaikan kata umum sehari-hari dan jangan ulangi istilah yang sudah ada di glosarium.`;

function formatGlossaryBlock(glossary: GlossaryInput[]): string {
  if (!glossary.length) return '(Belum ada istilah terkunci.)';
  return glossary
    .map((g) => {
      const cat = g.category ? ` [${g.category}]` : '';
      const note = g.note ? ` (${g.note})` : '';
      return `- ${g.sourceTerm} => ${g.targetTerm}${cat}${note}`;
    })
    .join('\n');
}

function splitBySentenceBoundaries(text: string, maxChars: number): string[] {
  const parts = text.match(/[^。！？.!?\n]+[。！？.!?\n]*/g) ?? [text];
  const chunks: string[] = [];
  let current = '';

  for (const part of parts) {
    if (part.length > maxChars) {
      if (current.trim()) {
        chunks.push(current.trim());
        current = '';
      }
      for (let i = 0; i < part.length; i += maxChars) {
        chunks.push(part.slice(i, i + maxChars));
      }
      continue;
    }

    if ((current + part).length > maxChars && current.trim()) {
      chunks.push(current.trim());
      current = part;
    } else {
      current += part;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

function splitIntoChunks(text: string, maxChars = MAX_TRANSLATE_CHUNK_CHARS): string[] {
  const normalized = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!normalized) return [];
  if (normalized.length <= maxChars) return [normalized];

  const paragraphs = normalized.split(/\n{2,}/);
  const chunks: string[] = [];
  let current = '';

  for (const para of paragraphs) {
    if (para.length > maxChars) {
      if (current.trim()) {
        chunks.push(current.trim());
        current = '';
      }
      const lines = para.split('\n');
      let lineBuf = '';
      for (const line of lines) {
        if (line.length > maxChars) {
          if (lineBuf.trim()) {
            chunks.push(lineBuf.trim());
            lineBuf = '';
          }
          chunks.push(...splitBySentenceBoundaries(line, maxChars));
          continue;
        }
        const candidate = lineBuf ? `${lineBuf}\n${line}` : line;
        if (candidate.length > maxChars && lineBuf.trim()) {
          chunks.push(lineBuf.trim());
          lineBuf = line;
        } else {
          lineBuf = candidate;
        }
      }
      if (lineBuf.trim()) chunks.push(lineBuf.trim());
      continue;
    }

    const candidate = current ? `${current}\n\n${para}` : para;
    if (candidate.length > maxChars && current.trim()) {
      chunks.push(current.trim());
      current = para;
    } else {
      current = candidate;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  return chunks;
}

function sanitizeTerms(raw: unknown): DiscoveredTerm[] {
  if (!Array.isArray(raw)) return [];
  const results: DiscoveredTerm[] = [];
  const seen = new Set<string>();

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const sourceTerm = typeof obj.sourceTerm === 'string' ? obj.sourceTerm.trim() : '';
    const targetTerm = typeof obj.targetTerm === 'string' ? obj.targetTerm.trim() : '';
    if (!sourceTerm || !targetTerm) continue;

    const key = sourceTerm.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);

    const rawCat = typeof obj.category === 'string' ? obj.category.trim() : 'Istilah';
    const category = (CATEGORY_ENUM as readonly string[]).includes(rawCat)
      ? (rawCat as DiscoveredTerm['category'])
      : 'Istilah';
    const note = typeof obj.note === 'string' ? obj.note.trim() : '';

    results.push({ sourceTerm, targetTerm, category, note: note || undefined });
  }
  return results;
}

function parseJsonSafe<T>(rawText: string | undefined): T {
  const cleaned = (rawText ?? '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!cleaned) {
    throw new Error('Respons dari Gemini kosong.');
  }
  return JSON.parse(cleaned) as T;
}

function formatApiError(err: unknown): { status: number; message: string } {
  const rawStatus = (err as { status?: number })?.status;
  const rawMessage =
    err instanceof Error ? err.message : 'Terjadi kesalahan saat menghubungi layanan Gemini.';

  if (!process.env.GEMINI_API_KEY) {
    return {
      status: 503,
      message:
        'GEMINI_API_KEY belum terkonfigurasi. Tambahkan kunci API pada panel Settings > Secrets.',
    };
  }
  if (
    rawStatus === 403 ||
    /API_KEY_INVALID|API key not valid|PERMISSION_DENIED/i.test(rawMessage)
  ) {
    return {
      status: rawStatus || 400,
      message:
        'Kunci API Gemini tidak valid atau ditolak. Periksa kembali di panel Settings > Secrets.',
    };
  }
  if (rawStatus === 429 || /RESOURCE_EXHAUSTED/i.test(rawMessage)) {
    return {
      status: 429,
      message: 'Batas permintaan API Gemini tercapai sementara. Coba lagi beberapa saat lagi.',
    };
  }
  return {
    status: rawStatus && rawStatus >= 400 && rawStatus < 600 ? rawStatus : 500,
    message: rawMessage,
  };
}

function writeSseEvent(res: Response, event: string, data: unknown) {
  if (res.writableEnded) return;
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

function extractGlossaryArrayFromRaw(raw: string): DiscoveredTerm[] {
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!cleaned) return [];
  const startIdx = cleaned.indexOf('[');
  const endIdx = cleaned.lastIndexOf(']');
  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) return [];
  try {
    const parsed = JSON.parse(cleaned.slice(startIdx, endIdx + 1)) as unknown;
    return sanitizeTerms(parsed);
  } catch {
    return [];
  }
}

async function callWithRetry<T>(fn: () => Promise<T>, maxRetries = 1): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const status = (err as { status?: number })?.status;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        status === 429 ||
        status === 503 ||
        status === 500 ||
        /RESOURCE_EXHAUSTED|UNAVAILABLE|timeout|ECONNRESET/i.test(msg);
      if (!isTransient || attempt === maxRetries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 600 * Math.pow(2, attempt)));
    }
  }
  throw lastError;
}

const TITLE_MARKER = '<<<TITLE>>>';
const GLOSSARY_MARKER = '<<<GLOSSARY>>>';

function getSafeFlushLength(buffer: string, marker: string): number {
  const idx = buffer.indexOf(marker);
  if (idx !== -1) return idx;
  const maxCheck = Math.min(buffer.length, marker.length - 1);
  for (let len = maxCheck; len > 0; len--) {
    if (buffer.endsWith(marker.slice(0, len))) {
      return buffer.length - len;
    }
  }
  return buffer.length;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, model: MODEL_NAME });
  });

  app.post('/api/glossary/scan', async (req, res) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        return res.status(503).json({
          error:
            'GEMINI_API_KEY belum terkonfigurasi. Tambahkan kunci API pada panel Settings > Secrets.',
        });
      }

      const { novelTitle, chapters, existingGlossary } = req.body as {
        novelTitle?: string;
        chapters?: Array<{ title?: string; content?: string }>;
        existingGlossary?: GlossaryInput[];
      };

      if (!Array.isArray(chapters) || chapters.length === 0) {
        return res.status(400).json({ error: 'Tidak ada bab yang dapat dipindai.' });
      }

      const sampleChapters = chapters.slice(0, 3);
      const combinedSample = sampleChapters
        .map((ch, idx) => {
          const text = (ch.content ?? '').slice(0, MAX_TRANSLATE_CHUNK_CHARS);
          return `=== ${ch.title || `Bab ${idx + 1}`} ===\n${text}`;
        })
        .join('\n\n');

      if (combinedSample.trim().length < 10) {
        return res.status(400).json({ error: 'Isi bab asli kosong, periksa pemecah file.' });
      }

      const existingBlock = formatGlossaryBlock(
        Array.isArray(existingGlossary) ? existingGlossary : []
      );

      const prompt = `Judul Novel: ${novelTitle || '(Tanpa Judul)'}

Glosarium yang Sudah Ada (jangan diulang):
${existingBlock}

Sampel 3 Bab Awal:
${combinedSample}

Ekstrak nama karakter, lokasi, jurus/skill, organisasi, dan istilah khusus penting yang belum ada di glosarium.`;

      const parsed = await callWithRetry(async () => {
        const response = await ai.models.generateContent({
          model: MODEL_NAME,
          contents: prompt,
          config: {
            systemInstruction: SCAN_SYSTEM_INSTRUCTION,
            safetySettings: STANDARD_SAFETY_SETTINGS,
            thinkingConfig: { thinkingBudget: 0 },
            responseMimeType: 'application/json',
            responseSchema: GLOSSARY_SCAN_RESPONSE_SCHEMA,
          },
        });
        const finishReason =
          response.candidates?.[0]?.finishReason ||
          response.promptFeedback?.blockReason;
        if (!response.text?.trim()) {
          throw new Error(
            `Pemindaian glosarium kosong (finishReason: ${finishReason || 'UNKNOWN'}).`
          );
        }
        return parseJsonSafe<{ terms?: unknown }>(response.text);
      });

      const existingSet = new Set(
        (Array.isArray(existingGlossary) ? existingGlossary : [])
          .map((g) => g.sourceTerm?.trim().toLowerCase())
          .filter(Boolean)
      );

      const filteredTerms = sanitizeTerms(parsed.terms).filter(
        (term) => !existingSet.has(term.sourceTerm.toLowerCase())
      );

      res.json({ terms: filteredTerms });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Live SSE streaming endpoint using gemini-2.5-flash (thinkingBudget: 0, BLOCK_NONE, ~0.6s TTFT)
  app.post('/api/translate/stream', async (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    // Listen on `res.close`, NOT `req.close` (in Express/Node 18+, `req` closes after body parsing!)
    let clientAborted = false;
    res.on('close', () => {
      if (!res.writableEnded) {
        clientAborted = true;
      }
    });

    try {
      if (!process.env.GEMINI_API_KEY) {
        writeSseEvent(res, 'error', {
          error:
            'GEMINI_API_KEY belum terkonfigurasi. Tambahkan kunci API pada panel Settings > Secrets.',
        });
        res.end();
        return;
      }

      const { novelTitle, chapterTitle, text, glossary } = req.body as {
        novelTitle?: string;
        chapterTitle?: string;
        text?: string;
        glossary?: GlossaryInput[];
      };

      const trimmedText = typeof text === 'string' ? text.trim() : '';
      if (trimmedText.length < 10) {
        writeSseEvent(res, 'error', {
          error: 'Isi bab asli kosong, periksa pemecah file.',
        });
        res.end();
        return;
      }

      const runningGlossary: GlossaryInput[] = Array.isArray(glossary) ? [...glossary] : [];
      const initialExisting = new Set(
        runningGlossary.map((g) => g.sourceTerm?.trim().toLowerCase()).filter(Boolean)
      );

      const chunks = splitIntoChunks(trimmedText, MAX_TRANSLATE_CHUNK_CHARS);
      if (chunks.length === 0) {
        writeSseEvent(res, 'error', {
          error: 'Isi bab asli kosong, periksa pemecah file.',
        });
        res.end();
        return;
      }

      const translatedParts: string[] = [];
      const allNewTerms: DiscoveredTerm[] = [];
      let translatedTitle = chapterTitle || '';

      writeSseEvent(res, 'meta', { totalChunks: chunks.length });

      for (let i = 0; i < chunks.length; i++) {
        if (clientAborted) {
          res.end();
          return;
        }

        const chunk = chunks[i];
        const isFirst = i === 0;
        writeSseEvent(res, 'chunk', { index: i + 1, total: chunks.length });

        const partHeader = chunks.length > 1 ? ` (Bagian ${i + 1} dari ${chunks.length})` : '';
        const prompt = `Judul Novel: ${novelTitle || '(Tanpa Judul)'}
Judul Bab: ${chapterTitle || '(Tanpa Judul Bab)'}${partHeader}

Glosarium Terkunci:
${formatGlossaryBlock(runningGlossary)}

Teks Sumber:
${chunk}

${
  isFirst
    ? `Mulai dengan baris "${TITLE_MARKER}" diikuti terjemahan judul bab alami, lalu baris baru dan langsung terjemahan lengkap.`
    : `Jangan tulis "${TITLE_MARKER}". Langsung lanjutkan terjemahan paragraf bagian ini.`
}
Akhiri dengan "${GLOSSARY_MARKER}" diikuti JSON array istilah baru (atau []).`;

        let state: 'expect_title' | 'body' | 'glossary' = isFirst ? 'expect_title' : 'body';
        let titleBuf = '';
        let bodyBuf = '';
        let glossaryBuf = '';
        let chunkBodyEmitted = '';
        let lastFinishReason = '';

        const emitBodyText = (slice: string) => {
          if (!slice) return;
          if (!chunkBodyEmitted) {
            const trimmedStart = slice.replace(/^\s+/, '');
            if (!trimmedStart) return;
            if (i > 0) {
              writeSseEvent(res, 'delta', { text: `\n\n${trimmedStart}` });
            } else {
              writeSseEvent(res, 'delta', { text: trimmedStart });
            }
            chunkBodyEmitted += trimmedStart;
          } else {
            writeSseEvent(res, 'delta', { text: slice });
            chunkBodyEmitted += slice;
          }
        };

        const stream = await ai.models.generateContentStream({
          model: MODEL_NAME,
          contents: prompt,
          config: {
            systemInstruction: LITERARY_STREAM_SYSTEM_INSTRUCTION,
            safetySettings: STANDARD_SAFETY_SETTINGS,
            thinkingConfig: { thinkingBudget: 0 },
          },
        });

        for await (const chunkRes of stream) {
          if (clientAborted) break;

          const finish = chunkRes.candidates?.[0]?.finishReason;
          if (finish) {
            lastFinishReason = finish;
          }
          const blockReason = chunkRes.promptFeedback?.blockReason;
          if (blockReason && !lastFinishReason) {
            lastFinishReason = blockReason;
          }

          const deltaText = chunkRes.text ?? '';
          if (!deltaText) continue;

          if (state === 'expect_title') {
            titleBuf += deltaText;
            const nlIdx = titleBuf.indexOf('\n');
            if (nlIdx !== -1) {
              const firstLine = titleBuf.slice(0, nlIdx).trim();
              const rest = titleBuf.slice(nlIdx + 1);
              if (firstLine.startsWith(TITLE_MARKER)) {
                const parsedTitle = firstLine.slice(TITLE_MARKER.length).trim();
                if (parsedTitle) {
                  translatedTitle = parsedTitle;
                  writeSseEvent(res, 'title', { translatedTitle });
                }
                bodyBuf += rest;
              } else {
                bodyBuf += titleBuf;
              }
              titleBuf = '';
              state = 'body';
            } else if (titleBuf.length > 180) {
              bodyBuf += titleBuf;
              titleBuf = '';
              state = 'body';
            } else if (
              titleBuf.length >= TITLE_MARKER.length &&
              !titleBuf.trimStart().startsWith(TITLE_MARKER) &&
              !TITLE_MARKER.startsWith(titleBuf.trimStart())
            ) {
              bodyBuf += titleBuf;
              titleBuf = '';
              state = 'body';
            }
          } else if (state === 'body') {
            bodyBuf += deltaText;
          } else {
            glossaryBuf += deltaText;
          }

          if (state === 'body' && bodyBuf.length > 0) {
            const gIdx = bodyBuf.indexOf(GLOSSARY_MARKER);
            if (gIdx !== -1) {
              emitBodyText(bodyBuf.slice(0, gIdx));
              glossaryBuf = bodyBuf.slice(gIdx + GLOSSARY_MARKER.length);
              bodyBuf = '';
              state = 'glossary';
            } else {
              const safeLen = getSafeFlushLength(bodyBuf, GLOSSARY_MARKER);
              if (safeLen > 0) {
                emitBodyText(bodyBuf.slice(0, safeLen));
                bodyBuf = bodyBuf.slice(safeLen);
              }
            }
          }
        }

        if (clientAborted) {
          res.end();
          return;
        }

        if (state === 'expect_title' && titleBuf) {
          if (titleBuf.trim().startsWith(TITLE_MARKER)) {
            const parsedTitle = titleBuf.trim().slice(TITLE_MARKER.length).trim();
            if (parsedTitle) {
              translatedTitle = parsedTitle;
              writeSseEvent(res, 'title', { translatedTitle });
            }
          } else {
            emitBodyText(titleBuf);
          }
        } else if (state === 'body' && bodyBuf) {
          const gIdx = bodyBuf.indexOf(GLOSSARY_MARKER);
          if (gIdx !== -1) {
            emitBodyText(bodyBuf.slice(0, gIdx));
            glossaryBuf += bodyBuf.slice(gIdx + GLOSSARY_MARKER.length);
          } else {
            emitBodyText(bodyBuf);
          }
        }

        // Fallback to standard generateContent if streaming returned empty text
        if (!chunkBodyEmitted.trim()) {
          const fallbackResponse = await ai.models.generateContent({
            model: MODEL_NAME,
            contents: prompt,
            config: {
              systemInstruction: LITERARY_STREAM_SYSTEM_INSTRUCTION,
              safetySettings: STANDARD_SAFETY_SETTINGS,
              thinkingConfig: { thinkingBudget: 0 },
            },
          });

          const finishReason =
            fallbackResponse.candidates?.[0]?.finishReason ||
            fallbackResponse.promptFeedback?.blockReason ||
            lastFinishReason ||
            'UNKNOWN';
          const fallbackRaw = fallbackResponse.text?.trim() ?? '';

          if (!fallbackRaw) {
            writeSseEvent(res, 'error', {
              error: `Terjemahan kosong atau dihentikan oleh Gemini (finishReason: ${finishReason}).`,
            });
            res.end();
            return;
          }

          let fallbackBody = fallbackRaw;
          if (isFirst && fallbackBody.startsWith(TITLE_MARKER)) {
            const nl = fallbackBody.indexOf('\n');
            if (nl !== -1) {
              const parsedTitle = fallbackBody.slice(TITLE_MARKER.length, nl).trim();
              if (parsedTitle) {
                translatedTitle = parsedTitle;
                writeSseEvent(res, 'title', { translatedTitle });
              }
              fallbackBody = fallbackBody.slice(nl + 1).trim();
            }
          }
          const gIdx = fallbackBody.indexOf(GLOSSARY_MARKER);
          if (gIdx !== -1) {
            glossaryBuf = fallbackBody.slice(gIdx + GLOSSARY_MARKER.length);
            fallbackBody = fallbackBody.slice(0, gIdx).trim();
          }

          if (!fallbackBody) {
            writeSseEvent(res, 'error', {
              error: `Terjemahan kosong setelah memproses respons (finishReason: ${finishReason}).`,
            });
            res.end();
            return;
          }
          emitBodyText(fallbackBody);
        }

        const finalChunkText = chunkBodyEmitted.trim();
        if (finalChunkText) {
          translatedParts.push(finalChunkText);
        }

        if (glossaryBuf.trim()) {
          const freshTerms = extractGlossaryArrayFromRaw(glossaryBuf);
          for (const term of freshTerms) {
            const key = term.sourceTerm.toLowerCase();
            if (!initialExisting.has(key)) {
              initialExisting.add(key);
              allNewTerms.push(term);
              runningGlossary.push(term);
            }
          }
        }
      }

      const fullTranslatedText = translatedParts.join('\n\n').trim();
      if (!fullTranslatedText) {
        writeSseEvent(res, 'error', {
          error: 'Hasil terjemahan dari Gemini kosong. Coba periksa isi bab atau ulangi kembali.',
        });
        res.end();
        return;
      }

      writeSseEvent(res, 'done', {
        translatedTitle,
        translatedText: fullTranslatedText,
        newGlossaryTerms: allNewTerms,
      });
      res.end();
    } catch (err) {
      const formatted = formatApiError(err);
      writeSseEvent(res, 'error', { error: formatted.message });
      res.end();
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distPath, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Pustaka Aksara server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
