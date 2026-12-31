import JSZip from 'jszip';
import { ParsedNovelDraft } from '../types';

const FALLBACK_CHAPTER_MAX_CHARS = 3800;

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  const cjkMatches = trimmed.match(/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/g);
  if (cjkMatches && cjkMatches.length > trimmed.length * 0.25) {
    return cjkMatches.length;
  }
  return trimmed.split(/\s+/).filter(Boolean).length;
}

export function detectSourceLanguage(sampleText: string): string {
  const sample = sampleText.slice(0, 4000);
  const cjkCount = (sample.match(/[\u4e00-\u9fff]/g) ?? []).length;
  if (cjkCount > 40) return 'Mandarin';

  const jpCount = (sample.match(/[\u3040-\u30ff]/g) ?? []).length;
  if (jpCount > 25) return 'Jepang';

  const krCount = (sample.match(/[\uac00-\ud7af]/g) ?? []).length;
  if (krCount > 25) return 'Korea';

  const indonesianHits = (
    sample.match(/\b(yang|dan|tidak|dengan|untuk|pada|adalah|dari|akan|dalam|sebuah)\b/gi) ?? []
  ).length;
  const englishHits = (
    sample.match(/\b(the|and|that|with|from|his|her|was|were|they|into|this|have)\b/gi) ?? []
  ).length;

  if (englishHits > indonesianHits * 1.5) return 'Inggris (MTL)';
  if (indonesianHits > englishHits * 1.5) return 'Indonesia';
  return 'Inggris / MTL';
}

function cleanFileNameToTitle(fileName: string): string {
  return fileName
    .replace(/\.(epub|txt)$/i, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Strict & forgiving chapter heading regex covering English, Indonesian, and Mandarin (including full-width digits & brackets)
const CHAPTER_HEADING_REGEX =
  /^(?:正文\s*)?(?:【\s*)?(?:(?:chapter|ch\.?)\s*(?:[0-9０-９]+|[ivxlcdm]+)(?:\s*[:：.\-–—]\s*.*|\s+.*)?|(?:bab|bagian)\s*(?:[0-9０-９]+|[ivxlcdm]+)(?:\s*[:：.\-–—]\s*.*|\s+.*)?|第\s*[0-9０-９零〇一二三四五六七八九十百千万两]+\s*[章回节卷部篇](?:\s*[:：.\-–—]?\s*.*)?|(?:prologue|epilogue|prolog|epilog|interlude|extra|afterword|楔子|序章|序言|终章|尾声|番外)(?:\s*[:：.\-–—]\s*.*|\s+.*)?)(?:\s*】)?$/i;

function normalizeLineForHeadingCheck(line: string): string {
  return line
    .replace(/[\u3000\u00a0\t]+/g, ' ')
    .replace(/^[#>*\-=\s]+/, '')
    .trim();
}

function splitLongTextByChars(
  text: string,
  baseTitle: string,
  maxChars = FALLBACK_CHAPTER_MAX_CHARS
): Array<{ title: string; originalText: string; wordCount: number }> {
  const normalized = text.replace(/\n{3,}/g, '\n\n').trim();
  if (!normalized) return [];
  if (normalized.length <= maxChars) {
    return [{ title: baseTitle, originalText: normalized, wordCount: countWords(normalized) }];
  }

  // Split by single newlines when double newlines are absent (very common in Chinese .txt files)
  const units = normalized.includes('\n\n')
    ? normalized.split(/\n{2,}/)
    : normalized.split('\n');
  const joiner = normalized.includes('\n\n') ? '\n\n' : '\n';

  const parts: string[] = [];
  let buf = '';

  for (const unit of units) {
    const trimmed = unit.trim();
    if (!trimmed) continue;

    if (trimmed.length > maxChars) {
      if (buf.trim()) {
        parts.push(buf.trim());
        buf = '';
      }
      const sentences = trimmed.match(/[^。！？.!?\n]+[。！？.!?\n]*/g) ?? [trimmed];
      let sBuf = '';
      for (const s of sentences) {
        if ((sBuf + s).length > maxChars && sBuf.trim()) {
          parts.push(sBuf.trim());
          sBuf = s;
        } else {
          sBuf += s;
        }
      }
      if (sBuf.trim()) parts.push(sBuf.trim());
      continue;
    }

    const candidate = buf ? `${buf}${joiner}${trimmed}` : trimmed;
    if (candidate.length > maxChars && buf.trim()) {
      parts.push(buf.trim());
      buf = trimmed;
    } else {
      buf = candidate;
    }
  }
  if (buf.trim()) parts.push(buf.trim());

  if (parts.length === 1) {
    return [{ title: baseTitle, originalText: parts[0], wordCount: countWords(parts[0]) }];
  }

  return parts.map((content, idx) => ({
    title: `${baseTitle} (Bagian ${idx + 1})`,
    originalText: content,
    wordCount: countWords(content),
  }));
}

export async function parseTxtFile(file: File): Promise<ParsedNovelDraft> {
  const rawText = await file.text();
  // Also ensure inline Chinese chapter markers like "第12章" preceded immediately by sentence end get placed on their own line
  const normalized = rawText
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\uFEFF/g, '')
    .replace(/([。！？.!?…])[\t \u3000]*(第\s*[0-9０-９零〇一二三四五六七八九十百千万两]+\s*[章回节])/g, '$1\n\n$2')
    .trim();

  if (!normalized) {
    throw new Error('File TXT kosong.');
  }

  const lines = normalized.split('\n');
  const rawChapters: Array<{ title: string; originalText: string; wordCount: number }> = [];
  let currentTitle = '';
  let currentLines: string[] = [];

  const flushChapter = () => {
    const body = currentLines
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    if (!body && !currentTitle) return;
    if (!currentTitle && body.length < 20 && rawChapters.length === 0) return;

    const content = body || currentTitle;
    rawChapters.push({
      title: currentTitle || `Bab ${rawChapters.length + 1}`,
      originalText: content,
      wordCount: countWords(content),
    });
  };

  let matchedHeadings = 0;

  for (let i = 0; i < lines.length; i++) {
    const cleaned = normalizeLineForHeadingCheck(lines[i]);
    const isShortEnough = cleaned.length > 0 && cleaned.length <= 100;
    const isHeading = isShortEnough && CHAPTER_HEADING_REGEX.test(cleaned);

    if (isHeading) {
      matchedHeadings++;
      flushChapter();
      currentTitle = cleaned.replace(/\s+/g, ' ').trim();
      currentLines = [];
    } else {
      currentLines.push(lines[i]);
    }
  }
  flushChapter();

  let finalChapters: Array<{ title: string; originalText: string; wordCount: number }> = [];

  if (matchedHeadings === 0 || rawChapters.length === 0) {
    // No chapter headings detected: cut cleanly every ~3,800 chars (never whole book as 1 chapter!)
    const splitParts = splitLongTextByChars(normalized, 'Bab', FALLBACK_CHAPTER_MAX_CHARS);
    finalChapters = splitParts.map((part, idx) => ({
      title: `Bab ${idx + 1}`,
      originalText: part.originalText,
      wordCount: part.wordCount,
    }));
  } else {
    // Enforce safe chapter length so gigantic accidental blobs are also neatly split
    for (const ch of rawChapters) {
      if (!ch.originalText.trim()) continue;
      if (ch.originalText.length > FALLBACK_CHAPTER_MAX_CHARS * 2.2) {
        finalChapters.push(
          ...splitLongTextByChars(ch.originalText, ch.title, FALLBACK_CHAPTER_MAX_CHARS)
        );
      } else {
        finalChapters.push(ch);
      }
    }
  }

  const sampleForLang = finalChapters
    .slice(0, 2)
    .map((c) => c.originalText.slice(0, 2000))
    .join('\n');

  return {
    title: cleanFileNameToTitle(file.name) || 'Novel Tanpa Judul',
    author: 'Penulis Tidak Diketahui',
    description: `Diimpor dari file TXT (${finalChapters.length} bab terdeteksi otomatis).`,
    sourceLanguage: detectSourceLanguage(sampleForLang),
    fileType: 'txt',
    chapters: finalChapters,
  };
}

function resolveRelativePath(baseFilePath: string, relativePath: string): string {
  const cleanRel = relativePath.split('#')[0].split('?')[0];
  if (cleanRel.startsWith('/')) {
    return cleanRel.replace(/^\/+/, '');
  }
  const baseDir = baseFilePath.includes('/')
    ? baseFilePath.slice(0, baseFilePath.lastIndexOf('/'))
    : '';
  const combined = baseDir ? `${baseDir}/${cleanRel}` : cleanRel;
  const parts = combined.split('/');
  const resolved: string[] = [];

  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      resolved.pop();
    } else {
      resolved.push(part);
    }
  }
  return resolved.join('/');
}

function getZipEntry(zip: JSZip, targetPath: string): JSZip.JSZipObject | null {
  const direct = zip.file(targetPath);
  if (direct) return direct;

  let decoded = targetPath;
  try {
    decoded = decodeURIComponent(targetPath);
  } catch {
    decoded = targetPath;
  }
  const decodedMatch = zip.file(decoded);
  if (decodedMatch) return decodedMatch;

  const lower = decoded.toLowerCase();
  const keys = Object.keys(zip.files);
  const foundKey = keys.find((k) => k.toLowerCase() === lower);
  return foundKey ? zip.file(foundKey) : null;
}

function extractReadableTextFromHtml(htmlString: string): { heading?: string; text: string } {
  const parser = new DOMParser();
  const doc = parser.parseFromString(htmlString, 'text/html');

  doc.querySelectorAll('script, style, noscript, nav, head, title, svg, math').forEach((el) => el.remove());

  const headingEl = doc.body.querySelector('h1, h2, h3');
  const heading = headingEl?.textContent?.replace(/\s+/g, ' ').trim() || undefined;

  const blockSelector = 'p, h1, h2, h3, h4, h5, h6, li, blockquote, div, pre';
  const blocks: string[] = [];

  const collectNodeText = (node: Element) => {
    const hasNestedBlock = Array.from(node.children).some((child) =>
      ['P', 'DIV', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'BLOCKQUOTE', 'UL', 'OL', 'LI', 'SECTION', 'ARTICLE'].includes(
        child.tagName
      )
    );
    if (hasNestedBlock) {
      for (const child of Array.from(node.children)) {
        if (child.tagName === 'HR') {
          blocks.push('***');
        } else if (child.matches(blockSelector) || ['SECTION', 'ARTICLE', 'UL', 'OL'].includes(child.tagName)) {
          collectNodeText(child);
        } else {
          const t = child.textContent?.replace(/\s+/g, ' ').trim();
          if (t) blocks.push(t);
        }
      }
      return;
    }

    const clone = node.cloneNode(true) as Element;
    clone.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
    const raw = (clone.textContent ?? '').replace(/\u00a0/g, ' ');
    const cleanedLines = raw
      .split('\n')
      .map((l) => l.replace(/\s+/g, ' ').trim())
      .filter(Boolean);
    if (cleanedLines.length > 0) {
      blocks.push(cleanedLines.join('\n'));
    }
  };

  if (doc.body.children.length === 0) {
    const plain = (doc.body.textContent ?? '').replace(/\r\n/g, '\n').trim();
    if (plain) return { heading, text: plain };
  } else {
    collectNodeText(doc.body);
  }

  const text = blocks.join('\n\n').replace(/\n{3,}/g, '\n\n').trim();
  return { heading, text };
}

function getFirstTagText(doc: Document, localNames: string[]): string {
  for (const name of localNames) {
    const byLocal = doc.getElementsByTagNameNS('*', name);
    if (byLocal.length > 0 && byLocal[0].textContent?.trim()) {
      return byLocal[0].textContent.trim();
    }
    const byTag = doc.getElementsByTagName(name);
    if (byTag.length > 0 && byTag[0].textContent?.trim()) {
      return byTag[0].textContent.trim();
    }
  }
  return '';
}

export async function parseEpubFile(file: File): Promise<ParsedNovelDraft> {
  const buffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(buffer);

  const containerEntry = getZipEntry(zip, 'META-INF/container.xml');
  if (!containerEntry) {
    throw new Error('Struktur file EPUB tidak valid (META-INF/container.xml tidak ditemukan).');
  }

  const containerXml = await containerEntry.async('text');
  const xmlParser = new DOMParser();
  const containerDoc = xmlParser.parseFromString(containerXml, 'application/xml');
  const rootfile = containerDoc.getElementsByTagNameNS('*', 'rootfile')[0] ?? containerDoc.querySelector('rootfile');
  const opfPath = rootfile?.getAttribute('full-path');
  if (!opfPath) {
    throw new Error('File paket OPF di dalam EPUB tidak ditemukan.');
  }

  const opfEntry = getZipEntry(zip, opfPath);
  if (!opfEntry) {
    throw new Error(`File OPF (${opfPath}) tidak dapat dibaca di dalam EPUB.`);
  }

  const opfXml = await opfEntry.async('text');
  const opfDoc = xmlParser.parseFromString(opfXml, 'application/xml');

  const title = getFirstTagText(opfDoc, ['title']) || cleanFileNameToTitle(file.name) || 'Novel Tanpa Judul';
  const author = getFirstTagText(opfDoc, ['creator']) || 'Penulis Tidak Diketahui';
  const rawDescription = getFirstTagText(opfDoc, ['description']);
  const description = rawDescription
    ? new DOMParser().parseFromString(rawDescription, 'text/html').body.textContent?.trim() || ''
    : '';

  const manifest = new Map<string, { href: string; mediaType: string; properties: string }>();
  const itemNodes = Array.from(opfDoc.getElementsByTagNameNS('*', 'item'));
  for (const node of itemNodes) {
    const id = node.getAttribute('id');
    const href = node.getAttribute('href');
    const mediaType = node.getAttribute('media-type') ?? '';
    const properties = node.getAttribute('properties') ?? '';
    if (id && href) {
      manifest.set(id, { href, mediaType, properties });
    }
  }

  let coverUrl: string | undefined;
  let coverHref: string | undefined;
  for (const item of manifest.values()) {
    if (item.properties.includes('cover-image') && item.mediaType.startsWith('image/')) {
      coverHref = item.href;
      break;
    }
  }
  if (!coverHref) {
    const metaNodes = Array.from(opfDoc.getElementsByTagNameNS('*', 'meta'));
    const coverMeta = metaNodes.find((m) => m.getAttribute('name')?.toLowerCase() === 'cover');
    const coverId = coverMeta?.getAttribute('content');
    if (coverId && manifest.has(coverId)) {
      const candidate = manifest.get(coverId)!;
      if (candidate.mediaType.startsWith('image/')) {
        coverHref = candidate.href;
      }
    }
  }
  if (coverHref) {
    const resolvedCoverPath = resolveRelativePath(opfPath, coverHref);
    const coverEntry = getZipEntry(zip, resolvedCoverPath);
    if (coverEntry) {
      try {
        const base64 = await coverEntry.async('base64');
        const ext = resolvedCoverPath.split('.').pop()?.toLowerCase() || 'jpeg';
        const mime = ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : ext === 'svg' ? 'image/svg+xml' : 'image/jpeg';
        if (base64.length < 3_000_000) {
          coverUrl = `data:${mime};base64,${base64}`;
        }
      } catch {
        coverUrl = undefined;
      }
    }
  }

  const tocLabels = new Map<string, string>();
  const ncxItem = Array.from(manifest.values()).find(
    (item) => item.mediaType.includes('dtbncx') || item.href.toLowerCase().endsWith('.ncx')
  );
  if (ncxItem) {
    const ncxPath = resolveRelativePath(opfPath, ncxItem.href);
    const ncxEntry = getZipEntry(zip, ncxPath);
    if (ncxEntry) {
      const ncxXml = await ncxEntry.async('text');
      const ncxDoc = xmlParser.parseFromString(ncxXml, 'application/xml');
      const navPoints = Array.from(ncxDoc.getElementsByTagNameNS('*', 'navPoint'));
      for (const np of navPoints) {
        const label = np.getElementsByTagNameNS('*', 'text')[0]?.textContent?.replace(/\s+/g, ' ').trim();
        const src = np.getElementsByTagNameNS('*', 'content')[0]?.getAttribute('src');
        if (label && src) {
          const fullSrc = resolveRelativePath(ncxPath, src).toLowerCase();
          if (!tocLabels.has(fullSrc)) {
            tocLabels.set(fullSrc, label);
          }
        }
      }
    }
  }

  const navItem = Array.from(manifest.values()).find((item) => item.properties.includes('nav'));
  if (navItem && tocLabels.size === 0) {
    const navPath = resolveRelativePath(opfPath, navItem.href);
    const navEntry = getZipEntry(zip, navPath);
    if (navEntry) {
      const navHtml = await navEntry.async('text');
      const navDoc = new DOMParser().parseFromString(navHtml, 'text/html');
      for (const anchor of Array.from(navDoc.querySelectorAll('nav a[href]'))) {
        const href = anchor.getAttribute('href');
        const label = anchor.textContent?.replace(/\s+/g, ' ').trim();
        if (href && label) {
          const fullSrc = resolveRelativePath(navPath, href).toLowerCase();
          if (!tocLabels.has(fullSrc)) {
            tocLabels.set(fullSrc, label);
          }
        }
      }
    }
  }

  const spineItems = Array.from(opfDoc.getElementsByTagNameNS('*', 'itemref'));
  const chapters: Array<{ title: string; originalText: string; wordCount: number }> = [];

  for (const itemRef of spineItems) {
    const idref = itemRef.getAttribute('idref');
    if (!idref) continue;
    const item = manifest.get(idref);
    if (!item) continue;
    if (!item.mediaType.includes('html') && !item.href.match(/\.(x?html?|xml)$/i)) continue;
    if (item.properties.includes('nav')) continue;

    const chapterPath = resolveRelativePath(opfPath, item.href);
    const entry = getZipEntry(zip, chapterPath);
    if (!entry) continue;

    const htmlContent = await entry.async('text');
    const { heading, text } = extractReadableTextFromHtml(htmlContent);
    if (!text || text.replace(/\s+/g, '').length < 40) continue;

    const tocTitle = tocLabels.get(chapterPath.toLowerCase());
    const chapterTitle = tocTitle || heading || `Bab ${chapters.length + 1}`;
    const wordCount = countWords(text);

    chapters.push({
      title: chapterTitle.slice(0, 140),
      originalText: text,
      wordCount,
    });
  }

  if (chapters.length === 0) {
    throw new Error('Tidak ditemukan bab teks yang dapat dibaca di dalam file EPUB ini.');
  }

  const sampleForLang = chapters
    .slice(0, 3)
    .map((c) => c.originalText.slice(0, 1800))
    .join('\n');

  return {
    title,
    author,
    description: description || `Diekstrak dari file EPUB (${chapters.length} bab).`,
    sourceLanguage: detectSourceLanguage(sampleForLang),
    coverUrl,
    fileType: 'epub',
    chapters,
  };
}
