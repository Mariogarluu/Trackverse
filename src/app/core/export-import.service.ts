import { Injectable, inject } from '@angular/core';
import { MediaService } from './media.service';
import { SupabaseService } from './supabase.service';
import {
  CustomList,
  MediaStatus,
  MediaType,
  UniversalMediaItem
} from '../models/media';

export interface TrackverseBackupPayload {
  exported_at: string;
  app: 'trackverse';
  version: 1;
  items: UniversalMediaItem[];
  lists: CustomList[];
}

export interface JsonImportResult {
  imported: number;
  skipped: number;
  errors: number;
}

export interface LetterboxdImportResult {
  imported: number;
  skipped: number;
  errors: number;
  total: number;
}

interface LetterboxdEntry {
  name: string;
  year: number | null;
  rating: number | null;
  status: MediaStatus;
  notes: string | null;
}

const VALID_MEDIA_TYPES = new Set<MediaType>([
  'game',
  'show',
  'movie',
  'anime',
  'book',
  'manga'
]);

const VALID_MEDIA_STATUSES = new Set<MediaStatus>([
  'pending',
  'watching',
  'completed',
  'dropped'
]);

const MAX_LETTERBOXD_PER_PASS = 150;
const LETTERBOXD_REQUEST_DELAY_MS = 120;

@Injectable({
  providedIn: 'root'
})
/**
 * Servicio de portabilidad para exportar e importar la biblioteca de Trackverse
 * en formatos JSON, CSV estándar y CSV de Letterboxd.
 */
export class ExportImportService {
  private mediaService = inject(MediaService);
  private supabase = inject(SupabaseService);

  /**
   * Genera y descarga un respaldo completo en JSON (`trackverse-backup-YYYY-MM-DD.json`).
   */
  exportJson(items: UniversalMediaItem[], lists: CustomList[] = []): void {
    const today = this.getIsoDateStamp();
    const payload: TrackverseBackupPayload = {
      exported_at: new Date().toISOString(),
      app: 'trackverse',
      version: 1,
      items,
      lists
    };

    const json = JSON.stringify(payload, null, 2);
    this.triggerDownload(
      new Blob([json], { type: 'application/json;charset=utf-8' }),
      `trackverse-backup-${today}.json`
    );
  }

  /**
   * Genera y descarga la biblioteca en CSV UTF-8 con BOM para Excel
   * (`trackverse-library-YYYY-MM-DD.csv`).
   */
  exportCsv(items: UniversalMediaItem[]): void {
    const today = this.getIsoDateStamp();
    const headers = [
      'title',
      'type',
      'status',
      'progress',
      'total',
      'rating',
      'notes',
      'external_id',
      'creator',
      'updated_at'
    ];

    const rows = items.map((item) => [
      item.title ?? '',
      item.type ?? '',
      item.tracking?.status ?? '',
      item.tracking?.progress ?? 0,
      item.metadata?.total_prog ?? '',
      item.tracking?.rating ?? '',
      item.tracking?.notes ?? '',
      item.external_id ?? item.id ?? '',
      item.metadata?.creator ?? '',
      item.tracking?.updated_at ?? ''
    ]);

    const csvLines = [
      headers.join(','),
      ...rows.map((row) => row.map((cell) => this.escapeCsvCell(cell)).join(','))
    ];

    const csvContent = '\uFEFF' + csvLines.join('\r\n');
    this.triggerDownload(
      new Blob([csvContent], { type: 'text/csv;charset=utf-8;' }),
      `trackverse-library-${today}.csv`
    );
  }

  /**
   * Importa un archivo JSON exportado por Trackverse de manera idempotente.
   */
  async importTrackverseJson(
    userId: string,
    file: File,
    onProgress?: (done: number, total: number) => void
  ): Promise<JsonImportResult> {
    if (!userId) {
      throw new Error('Usuario no autenticado.');
    }

    let parsed: unknown;
    try {
      const text = await file.text();
      parsed = JSON.parse(text);
    } catch {
      throw new Error('El archivo no contiene JSON válido.');
    }

    if (!this.isValidBackupPayload(parsed)) {
      throw new Error('El archivo no corresponde a un respaldo válido de Trackverse.');
    }

    const rawItems = parsed.items;
    const total = rawItems.length;
    let imported = 0;
    let skipped = 0;
    let errors = 0;

    onProgress?.(0, total);

    for (let i = 0; i < total; i++) {
      const raw = rawItems[i];
      const normalized = this.normalizeBackupItem(raw);

      if (!normalized) {
        skipped++;
        onProgress?.(i + 1, total);
        continue;
      }

      const status = normalized.status;

      try {
        const { data, error } = await this.mediaService.trackItem(
          userId,
          normalized.item,
          status
        );

        if (error || !data?.tracking_id) {
          errors++;
          onProgress?.(i + 1, total);
          continue;
        }

        const { error: updateError } = await this.mediaService.updateTracking(
          data.tracking_id,
          {
            status,
            progress: normalized.progress,
            rating: normalized.rating,
            notes: normalized.notes
          }
        );

        if (updateError) {
          errors++;
        } else {
          imported++;
        }
      } catch (e) {
        console.error('Error importing Trackverse JSON item:', e);
        errors++;
      }

      onProgress?.(i + 1, total);
    }

    return { imported, skipped, errors };
  }

  /**
   * Importa películas desde un CSV individual de Letterboxd (`watched.csv`, `ratings.csv`, `diary.csv`, `watchlist.csv`, `reviews.csv`).
   */
  async importLetterboxdCsv(
    userId: string,
    file: File,
    onProgress?: (done: number, total: number) => void
  ): Promise<LetterboxdImportResult> {
    return this.importLetterboxdFiles(userId, [file], onProgress);
  }

  /**
   * Importa la carpeta exportada completa de Letterboxd (o varios archivos CSV seleccionados).
   * Fusiona `watched.csv`, `ratings.csv`, `diary.csv`, `reviews.csv` y `watchlist.csv`
   * ignorando automáticamente `deleted/`, `orphaned/` y `likes/`.
   */
  async importLetterboxdFiles(
    userId: string,
    files: FileList | File[],
    onProgress?: (done: number, total: number) => void
  ): Promise<LetterboxdImportResult> {
    if (!userId) {
      throw new Error('Usuario no autenticado.');
    }

    const fileArray = Array.from(files);
    const relevantFiles = fileArray.filter((file) => this.isSupportedLetterboxdFile(file));

    if (relevantFiles.length === 0) {
      throw new Error(
        'No se encontraron archivos válidos de Letterboxd (watched.csv, ratings.csv, watchlist.csv, reviews.csv o diary.csv).'
      );
    }

    // Orden estable: primero listas vistas/notas/reseñas, después pendientes
    const priority: Record<string, number> = {
      'watched.csv': 1,
      'diary.csv': 2,
      'ratings.csv': 3,
      'reviews.csv': 4,
      'watchlist.csv': 5
    };
    relevantFiles.sort((a, b) => {
      const pa = priority[a.name.toLowerCase()] ?? 10;
      const pb = priority[b.name.toLowerCase()] ?? 10;
      return pa - pb;
    });

    const mergedMap = new Map<string, LetterboxdEntry>();

    for (const file of relevantFiles) {
      const fileName = file.name.toLowerCase();
      const text = await file.text();
      const parsed = this.parseLetterboxdEntries(text, fileName);

      for (const entry of parsed) {
        const key = `${this.normalizeTitle(entry.name)}::${entry.year ?? ''}`;
        const existing = mergedMap.get(key);

        if (!existing) {
          mergedMap.set(key, { ...entry });
        } else {
          // Si alguna fuente la marca como vista ('completed'), prevalece sobre 'pending'
          if (entry.status === 'completed') {
            existing.status = 'completed';
          }
          if (entry.rating !== null) {
            existing.rating = entry.rating;
          }
          if (entry.notes) {
            existing.notes = entry.notes;
          }
        }
      }
    }

    const entries = Array.from(mergedMap.values());
    if (entries.length === 0) {
      throw new Error('Los archivos de Letterboxd no contienen películas para importar.');
    }

    const total = entries.length;
    const batch = entries.slice(0, MAX_LETTERBOXD_PER_PASS);
    const overflowSkipped = Math.max(0, total - batch.length);

    let imported = 0;
    let skipped = overflowSkipped;
    let errors = 0;

    onProgress?.(0, batch.length);

    for (let i = 0; i < batch.length; i++) {
      const entry = batch[i];

      try {
        const { data, error } = await this.supabase.client.functions.invoke(
          'search-universal',
          {
            body: {
              query: entry.name,
              types: ['movie']
            }
          }
        );

        if (error) {
          errors++;
          onProgress?.(i + 1, batch.length);
          await this.delayIfRemaining(i, batch.length);
          continue;
        }

        const candidates = Array.isArray(data)
          ? (data as UniversalMediaItem[]).filter((item) => item.type === 'movie')
          : [];

        const matched = this.pickBestMovieMatch(candidates, entry.name, entry.year);

        if (!matched) {
          skipped++;
          onProgress?.(i + 1, batch.length);
          await this.delayIfRemaining(i, batch.length);
          continue;
        }

        const { data: trackData, error: trackError } = await this.mediaService.trackItem(
          userId,
          matched,
          entry.status
        );

        if (trackError || !trackData?.tracking_id) {
          errors++;
          onProgress?.(i + 1, batch.length);
          await this.delayIfRemaining(i, batch.length);
          continue;
        }

        const updates: { status: MediaStatus; rating?: number; notes?: string } = {
          status: entry.status
        };
        if (entry.rating !== null) {
          updates.rating = entry.rating;
        }
        if (entry.notes) {
          updates.notes = entry.notes;
        }

        const { error: updateError } = await this.mediaService.updateTracking(
          trackData.tracking_id,
          updates
        );

        if (updateError) {
          errors++;
        } else {
          imported++;
        }
      } catch (e) {
        console.error('Error importing Letterboxd entry:', entry.name, e);
        errors++;
      }

      onProgress?.(i + 1, batch.length);
      await this.delayIfRemaining(i, batch.length);
    }

    return { imported, skipped, errors, total };
  }

  private isSupportedLetterboxdFile(file: File): boolean {
    const name = file.name.toLowerCase();
    if (!name.endsWith('.csv')) return false;

    const relPath = ((file as File & { webkitRelativePath?: string }).webkitRelativePath || '').toLowerCase();
    // Ignorar subcarpetas no deseadas del ZIP de Letterboxd
    if (/(^|\/)(deleted|orphaned|likes)\//.test(relPath)) {
      return false;
    }

    // Si viene de una carpeta, aceptar solo los CSV útiles de la raíz de exportación
    if (relPath) {
      return ['watched.csv', 'ratings.csv', 'watchlist.csv', 'reviews.csv', 'diary.csv'].includes(name);
    }

    // Si es un CSV suelto elegido manualmente, aceptarlo
    return true;
  }

  private isValidBackupPayload(value: unknown): value is {
    app: string;
    version?: number;
    items: unknown[];
  } {
    if (!value || typeof value !== 'object') return false;
    const record = value as Record<string, unknown>;
    if (record['app'] !== 'trackverse') return false;
    if (record['version'] !== undefined && record['version'] !== 1) return false;
    return Array.isArray(record['items']);
  }

  private normalizeBackupItem(raw: unknown): {
    item: UniversalMediaItem;
    status: MediaStatus;
    progress: number;
    rating: number | null;
    notes: string | null;
  } | null {
    if (!raw || typeof raw !== 'object') return null;
    const record = raw as Record<string, unknown>;

    const title = typeof record['title'] === 'string' ? record['title'].trim() : '';
    const type = record['type'];
    if (!title || typeof type !== 'string' || !VALID_MEDIA_TYPES.has(type as MediaType)) {
      return null;
    }

    const externalIdRaw =
      typeof record['external_id'] === 'string' && record['external_id'].trim()
        ? record['external_id'].trim()
        : typeof record['id'] === 'string' && record['id'].trim()
          ? record['id'].trim()
          : '';

    if (!externalIdRaw) return null;

    const rawMetadata =
      record['metadata'] && typeof record['metadata'] === 'object'
        ? (record['metadata'] as Record<string, unknown>)
        : {};
    const rawTracking =
      record['tracking'] && typeof record['tracking'] === 'object'
        ? (record['tracking'] as Record<string, unknown>)
        : {};

    const rawStatus = rawTracking['status'];
    const status: MediaStatus =
      typeof rawStatus === 'string' && VALID_MEDIA_STATUSES.has(rawStatus as MediaStatus)
        ? (rawStatus as MediaStatus)
        : 'pending';

    const rawProgress = Number(rawTracking['progress']);
    const progress =
      Number.isFinite(rawProgress) && rawProgress >= 0 ? rawProgress : 0;

    const rating = this.normalizeHalfStarRating(rawTracking['rating']);
    const notes =
      typeof rawTracking['notes'] === 'string' ? rawTracking['notes'] : null;

    const rawTotalProg = Number(rawMetadata['total_prog']);
    const totalProg =
      Number.isFinite(rawTotalProg) && rawTotalProg > 0 ? rawTotalProg : null;

    const rawTotalVolumes = Number(rawMetadata['total_volumes']);
    const totalVolumes =
      Number.isFinite(rawTotalVolumes) && rawTotalVolumes > 0
        ? rawTotalVolumes
        : null;

    const rawYear = Number(rawMetadata['year']);
    const year = Number.isFinite(rawYear) && rawYear > 0 ? rawYear : null;

    const rawCatalogRating = Number(rawMetadata['rating']);
    const catalogRating = Number.isFinite(rawCatalogRating) ? rawCatalogRating : null;

    const item: UniversalMediaItem = {
      id: typeof record['id'] === 'string' && record['id'].trim() ? record['id'] : externalIdRaw,
      external_id: externalIdRaw,
      provider: typeof record['provider'] === 'string' ? record['provider'] : undefined,
      type: type as MediaType,
      title,
      cover_url: typeof record['cover_url'] === 'string' ? record['cover_url'] : null,
      backdrop_url:
        typeof record['backdrop_url'] === 'string' ? record['backdrop_url'] : null,
      description:
        typeof record['description'] === 'string' ? record['description'] : null,
      metadata: {
        creator:
          typeof rawMetadata['creator'] === 'string' ? rawMetadata['creator'] : null,
        total_prog: totalProg,
        total_volumes: totalVolumes,
        year,
        release_status:
          typeof rawMetadata['release_status'] === 'string'
            ? rawMetadata['release_status']
            : null,
        extra_info:
          typeof rawMetadata['extra_info'] === 'string'
            ? rawMetadata['extra_info']
            : null,
        rating: catalogRating
      }
    };

    return { item, status, progress, rating, notes };
  }

  private parseLetterboxdEntries(csvText: string, fileName = ''): LetterboxdEntry[] {
    const rows = this.parseCsvRows(csvText);
    if (rows.length < 2) {
      return [];
    }

    const headers = rows[0].map((h) => h.trim().toLowerCase());
    const nameIdx = headers.indexOf('name');
    const yearIdx = headers.indexOf('year');
    const ratingIdx = headers.indexOf('rating');
    const reviewIdx = headers.indexOf('review');

    if (nameIdx === -1) {
      return [];
    }

    const defaultStatus: MediaStatus = fileName.includes('watchlist') ? 'pending' : 'completed';
    const dedupMap = new Map<string, LetterboxdEntry>();

    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      const name = (row[nameIdx] ?? '').trim();
      if (!name) continue;

      const yearRaw = yearIdx >= 0 ? (row[yearIdx] ?? '').trim() : '';
      const parsedYear = /^\d{4}$/.test(yearRaw) ? Number(yearRaw) : null;

      const ratingRaw = ratingIdx >= 0 ? (row[ratingIdx] ?? '').trim() : '';
      const rating = ratingRaw ? this.normalizeHalfStarRating(ratingRaw) : null;

      const reviewRaw = reviewIdx >= 0 ? (row[reviewIdx] ?? '').trim() : '';
      const notes = reviewRaw || null;

      const key = `${this.normalizeTitle(name)}::${parsedYear ?? ''}`;
      const existing = dedupMap.get(key);

      if (!existing) {
        dedupMap.set(key, { name, year: parsedYear, rating, status: defaultStatus, notes });
      } else {
        if (defaultStatus === 'completed') existing.status = 'completed';
        if (rating !== null) existing.rating = rating;
        if (notes) existing.notes = notes;
      }
    }

    return Array.from(dedupMap.values());
  }

  /**
   * Parsea texto CSV completo respetando comillas dobles, comas internas y saltos de línea.
   */
  private parseCsvRows(input: string): string[][] {
    const text = input.replace(/^\uFEFF/, '');
    const rows: string[][] = [];
    let currentRow: string[] = [];
    let currentField = '';
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
      const char = text[i];

      if (inQuotes) {
        if (char === '"') {
          if (text[i + 1] === '"') {
            currentField += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          currentField += char;
        }
        continue;
      }

      if (char === '"') {
        inQuotes = true;
      } else if (char === ',') {
        currentRow.push(currentField);
        currentField = '';
      } else if (char === '\r') {
        if (text[i + 1] === '\n') {
          i++;
        }
        currentRow.push(currentField);
        if (currentRow.some((cell) => cell.trim() !== '')) {
          rows.push(currentRow);
        }
        currentRow = [];
        currentField = '';
      } else if (char === '\n') {
        currentRow.push(currentField);
        if (currentRow.some((cell) => cell.trim() !== '')) {
          rows.push(currentRow);
        }
        currentRow = [];
        currentField = '';
      } else {
        currentField += char;
      }
    }

    if (currentField.length > 0 || currentRow.length > 0) {
      currentRow.push(currentField);
      if (currentRow.some((cell) => cell.trim() !== '')) {
        rows.push(currentRow);
      }
    }

    return rows;
  }

  private isLikelyExtraOrMakingOf(title: string): boolean {
    const t = title.toLowerCase();
    return /\b(making of|behind the scenes|on set of|creating the|visual effects of|featurette|deleted scenes?|bloopers?|gag reel|trailer|teaser|promo|fireplace|watch .* sleep|cinematic saga|in the beginning)\b|\|\s*watch\b/.test(t);
  }

  private pickBestMovieMatch(
    candidates: UniversalMediaItem[],
    name: string,
    year: number | null
  ): UniversalMediaItem | null {
    if (candidates.length === 0) return null;

    const targetTitle = this.normalizeTitle(name);
    const targetLooksExtra = this.isLikelyExtraOrMakingOf(name);
    let bestCandidate: UniversalMediaItem | null = null;
    let bestScore = -1;

    for (let index = 0; index < candidates.length; index++) {
      const candidate = candidates[index];
      const rawTitle = candidate.title || '';
      const rawOriginal = candidate.metadata?.original_title || '';
      const candTitle = this.normalizeTitle(rawTitle);
      const candOriginal = this.normalizeTitle(rawOriginal);
      const candYear = this.extractCandidateYear(candidate);

      const isExtra =
        !targetLooksExtra &&
        (this.isLikelyExtraOrMakingOf(rawTitle) || this.isLikelyExtraOrMakingOf(rawOriginal));

      const titleExact =
        Boolean(targetTitle) &&
        (candTitle === targetTitle || (Boolean(candOriginal) && candOriginal === targetTitle));

      const titleContains =
        Boolean(targetTitle) &&
        ((Boolean(candTitle) && (candTitle.includes(targetTitle) || targetTitle.includes(candTitle))) ||
          (Boolean(candOriginal) && (candOriginal.includes(targetTitle) || targetTitle.includes(candOriginal))));

      const yearExact = year !== null && candYear === year;
      const yearClose =
        year !== null && candYear !== null && Math.abs(candYear - year) <= 1;
      const yearNear =
        year !== null && candYear !== null && Math.abs(candYear - year) <= 2;

      let score = -1;

      if (year !== null) {
        if (titleExact && yearExact) score = 120;
        else if (titleExact && yearClose) score = 105;
        else if (yearExact && titleContains) score = 85;
        else if (yearExact) score = 70;
        else if (titleExact && yearNear) score = 65;
        else if (yearClose && titleContains) score = 55;
        else if (titleExact && candYear === null) score = 40;
      } else {
        if (titleExact) score = 100;
        else if (titleContains) score = 70;
        else if (index === 0) score = 40;
      }

      if (score < 0) continue;

      // Penalizar fuertemente making of / featurettes / clips si el usuario no lo pidió
      if (isExtra) {
        score -= 80;
      }

      // Desempate por votos / popularidad de TMDB (una película real tiene cientos/miles de votos)
      const voteCount = Number(candidate.metadata?.vote_count ?? 0);
      const popularity = Number(candidate.metadata?.popularity ?? 0);
      if (voteCount >= 1000) score += 25;
      else if (voteCount >= 200) score += 18;
      else if (voteCount >= 50) score += 10;
      else if (voteCount >= 10) score += 4;

      if (popularity >= 20) score += 6;
      else if (popularity >= 5) score += 3;

      if (score > bestScore) {
        bestScore = score;
        bestCandidate = candidate;
      }
    }

    return bestScore >= 40 ? bestCandidate : null;
  }

  private extractCandidateYear(item: UniversalMediaItem): number | null {
    const rawYear = item.metadata?.year;
    if (typeof rawYear === 'number' && Number.isFinite(rawYear) && rawYear > 1800) {
      return rawYear;
    }

    const extra = item.metadata?.extra_info;
    if (typeof extra === 'string') {
      const match = extra.match(/\b(1[89]\d{2}|20\d{2})\b/);
      if (match) return Number(match[1]);
    }

    return null;
  }

  private normalizeTitle(value: string): string {
    return value
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private normalizeHalfStarRating(value: unknown): number | null {
    if (value === null || value === undefined || value === '') return null;
    const num = Number(value);
    if (!Number.isFinite(num) || num <= 0) return null;
    return Math.min(5, Math.max(0.5, Math.round(num * 2) / 2));
  }

  private escapeCsvCell(value: unknown): string {
    if (value === null || value === undefined) return '';
    const str = String(value);
    if (/[",\r\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  }

  private getIsoDateStamp(): string {
    return new Date().toISOString().slice(0, 10);
  }

  private triggerDownload(blob: Blob, filename: string): void {
    if (typeof document === 'undefined' || typeof URL === 'undefined') return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  private async delayIfRemaining(index: number, length: number): Promise<void> {
    if (index < length - 1) {
      await new Promise((resolve) => setTimeout(resolve, LETTERBOXD_REQUEST_DELAY_MS));
    }
  }
}
