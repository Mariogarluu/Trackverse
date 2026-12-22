import { Injectable, inject } from '@angular/core';
import { MediaService } from './media.service';
import { SupabaseService } from './supabase.service';
import { MediaType, UniversalMediaItem } from '../models/media';

export type CalendarEntryType = 'episode' | 'chapter' | 'dlc' | 'movie';

export interface CalendarEntry {
  id: string;
  date: string;
  type: CalendarEntryType;
  media_type: MediaType;
  title: string;
  subtitle: string;
  cover_url: string | null;
  external_id: string | null;
  parent_title: string;
  item?: UniversalMediaItem;
}

interface ParentMeta {
  title: string;
  cover_url: string | null;
  external_id: string | null;
  media_type: MediaType;
  item: UniversalMediaItem;
}

@Injectable({
  providedIn: 'root'
})
/**
 * Servicio encargado de recopilar y normalizar los estrenos recientes y próximos
 * (episodios, capítulos, DLCs y películas) de las obras seguidas por el usuario.
 */
export class CalendarService {
  private supabase = inject(SupabaseService);
  private mediaService = inject(MediaService);

  /**
   * Obtiene las entradas del calendario para un usuario dentro de la ventana
   * `[hoy - daysPast, hoy + daysAhead]`, ordenadas cronológicamente (`date ASC`).
   */
  async getUpcomingEntries(
    userId: string,
    daysPast = 2,
    daysAhead = 60
  ): Promise<CalendarEntry[]> {
    if (!userId) return [];

    const { data: trackedRows, error: trackedError } = await this.supabase.getUserMediaItems(userId);
    if (trackedError || !trackedRows || trackedRows.length === 0) {
      return [];
    }

    const showMap = new Map<string, ParentMeta>();
    const bookMap = new Map<string, ParentMeta>();
    const gameMap = new Map<string, ParentMeta>();
    const movieMap = new Map<string, ParentMeta>();

    for (const row of trackedRows as any[]) {
      const universal = this.mediaService.mapToUniversal(row);

      if (row.show_id && row.show) {
        const isAnime =
          Boolean(row.show.is_anime) ||
          row.show.provider === 'anilist' ||
          Boolean(row.show.external_id?.startsWith('anime-'));
        showMap.set(row.show_id, {
          title: row.show.title,
          cover_url: row.show.cover_url ?? null,
          external_id: row.show.external_id ?? null,
          media_type: isAnime ? 'anime' : 'show',
          item: universal
        });
      } else if (row.book_id && row.book) {
        const isManga =
          row.book.type === 'manga' ||
          Boolean(row.book.external_id?.startsWith('manga-'));
        bookMap.set(row.book_id, {
          title: row.book.title,
          cover_url: row.book.cover_url ?? null,
          external_id: row.book.external_id ?? null,
          media_type: isManga ? 'manga' : 'book',
          item: universal
        });
      } else if (row.game_id && row.game) {
        gameMap.set(row.game_id, {
          title: row.game.title,
          cover_url: row.game.cover_url ?? null,
          external_id: row.game.external_id ?? null,
          media_type: 'game',
          item: universal
        });
      } else if (row.movie_id && row.movie) {
        movieMap.set(row.movie_id, {
          title: row.movie.title,
          cover_url: this.normalizeImageUrl(row.movie.poster_path, 'w500'),
          external_id: row.movie.external_id ?? null,
          media_type: 'movie',
          item: universal
        });
      }
    }

    const { from, to } = this.buildDateRange(daysPast, daysAhead);

    const showIds = Array.from(showMap.keys());
    const bookIds = Array.from(bookMap.keys());
    const gameIds = Array.from(gameMap.keys());
    const movieIds = Array.from(movieMap.keys());

    const [episodes, chapters, dlcs, movies] = await Promise.all([
      showIds.length > 0 ? this.fetchEpisodes(showIds, showMap, from, to) : Promise.resolve([]),
      bookIds.length > 0 ? this.fetchChapters(bookIds, bookMap, from, to) : Promise.resolve([]),
      gameIds.length > 0 ? this.fetchDlcs(gameIds, gameMap, from, to) : Promise.resolve([]),
      movieIds.length > 0 ? this.fetchMovies(movieIds, movieMap, from, to) : Promise.resolve([])
    ]);

    return [...episodes, ...chapters, ...dlcs, ...movies].sort((a, b) => {
      const dateCmp = a.date.localeCompare(b.date);
      if (dateCmp !== 0) return dateCmp;
      const parentCmp = a.parent_title.localeCompare(b.parent_title, 'es');
      if (parentCmp !== 0) return parentCmp;
      return a.subtitle.localeCompare(b.subtitle, 'es');
    });
  }

  private async fetchEpisodes(
    showIds: string[],
    showMap: Map<string, ParentMeta>,
    from: string,
    to: string
  ): Promise<CalendarEntry[]> {
    const entries: CalendarEntry[] = [];

    for (const chunk of this.chunkIds(showIds)) {
      const { data, error } = await this.supabase.client
        .from('catalog_episodes')
        .select('id, show_id, episode_number, title, air_date, still_path, external_id, season:catalog_seasons(season_number)')
        .in('show_id', chunk)
        .gte('air_date', from)
        .lte('air_date', to);

      if (error) {
        console.warn('Error loading upcoming episodes:', error);
        continue;
      }

      for (const row of (data || []) as any[]) {
        const date = this.normalizeDate(row.air_date);
        const parent = showMap.get(row.show_id);
        if (!date || !parent) continue;

        const seasonRaw = Array.isArray(row.season) ? row.season[0] : row.season;
        const seasonNum =
          seasonRaw?.season_number !== null && seasonRaw?.season_number !== undefined
            ? Number(seasonRaw.season_number)
            : null;
        const epNum = Number(row.episode_number);
        const epCode = seasonNum !== null && Number.isFinite(seasonNum)
          ? `T${seasonNum} · Ep. ${epNum}`
          : `Ep. ${epNum}`;
        const cleanTitle = typeof row.title === 'string' ? row.title.trim() : '';

        entries.push({
          id: `episode-${row.id}`,
          date,
          type: 'episode',
          media_type: parent.media_type,
          title: cleanTitle || `Episodio ${epNum}`,
          subtitle: epCode,
          cover_url: parent.cover_url || this.normalizeImageUrl(row.still_path, 'w300'),
          external_id: parent.external_id ?? row.external_id ?? null,
          parent_title: parent.title,
          item: parent.item
        });
      }
    }

    return entries;
  }

  private async fetchChapters(
    bookIds: string[],
    bookMap: Map<string, ParentMeta>,
    from: string,
    to: string
  ): Promise<CalendarEntry[]> {
    const entries: CalendarEntry[] = [];

    for (const chunk of this.chunkIds(bookIds)) {
      const { data, error } = await this.supabase.client
        .from('catalog_chapters')
        .select('id, book_id, chapter_number, volume_number, title, release_date, external_id')
        .in('book_id', chunk)
        .gte('release_date', from)
        .lte('release_date', to);

      if (error) {
        console.warn('Error loading upcoming chapters:', error);
        continue;
      }

      for (const row of (data || []) as any[]) {
        const date = this.normalizeDate(row.release_date);
        const parent = bookMap.get(row.book_id);
        if (!date || !parent) continue;

        const chNum = Number(row.chapter_number);
        const volNum =
          row.volume_number !== null && row.volume_number !== undefined && Number.isFinite(Number(row.volume_number))
            ? Number(row.volume_number)
            : null;
        const subtitle = volNum !== null ? `Vol. ${volNum} · Cap. ${chNum}` : `Cap. ${chNum}`;
        const cleanTitle = typeof row.title === 'string' ? row.title.trim() : '';

        entries.push({
          id: `chapter-${row.id}`,
          date,
          type: 'chapter',
          media_type: parent.media_type,
          title: cleanTitle || `Capítulo ${chNum}`,
          subtitle,
          cover_url: parent.cover_url,
          external_id: parent.external_id ?? row.external_id ?? null,
          parent_title: parent.title,
          item: parent.item
        });
      }
    }

    return entries;
  }

  private async fetchDlcs(
    gameIds: string[],
    gameMap: Map<string, ParentMeta>,
    from: string,
    to: string
  ): Promise<CalendarEntry[]> {
    const entries: CalendarEntry[] = [];

    for (const chunk of this.chunkIds(gameIds)) {
      const { data, error } = await this.supabase.client
        .from('catalog_dlcs')
        .select('id, parent_game_id, external_id, title, cover_url, release_date, time_to_beat_hours, dlc_type')
        .in('parent_game_id', chunk)
        .gte('release_date', from)
        .lte('release_date', to);

      if (error) {
        console.warn('Error loading upcoming DLCs:', error);
        continue;
      }

      for (const row of (data || []) as any[]) {
        const date = this.normalizeDate(row.release_date);
        const parent = gameMap.get(row.parent_game_id);
        if (!date || !parent) continue;

        const dlcLabel = this.formatDlcType(row.dlc_type);
        const hours = Number(row.time_to_beat_hours);
        const subtitle = hours > 0 ? `${dlcLabel} · ${hours} h` : dlcLabel;

        entries.push({
          id: `dlc-${row.id}`,
          date,
          type: 'dlc',
          media_type: 'game',
          title: row.title,
          subtitle,
          cover_url: this.normalizeImageUrl(row.cover_url) || parent.cover_url,
          external_id: parent.external_id ?? row.external_id ?? null,
          parent_title: parent.title,
          item: parent.item
        });
      }
    }

    return entries;
  }

  private async fetchMovies(
    movieIds: string[],
    movieMap: Map<string, ParentMeta>,
    from: string,
    to: string
  ): Promise<CalendarEntry[]> {
    const entries: CalendarEntry[] = [];

    for (const chunk of this.chunkIds(movieIds)) {
      const { data, error } = await this.supabase.client
        .from('catalog_movies')
        .select('id, external_id, title, poster_path, release_date, runtime')
        .in('id', chunk)
        .gte('release_date', from)
        .lte('release_date', to);

      if (error) {
        console.warn('Error loading upcoming movies:', error);
        continue;
      }

      for (const row of (data || []) as any[]) {
        const date = this.normalizeDate(row.release_date);
        const parent = movieMap.get(row.id);
        if (!date) continue;

        const runtime = Number(row.runtime);
        const subtitle = runtime > 0 ? `Estreno · ${runtime} min` : 'Estreno de película';

        entries.push({
          id: `movie-${row.id}`,
          date,
          type: 'movie',
          media_type: 'movie',
          title: row.title,
          subtitle,
          cover_url: this.normalizeImageUrl(row.poster_path, 'w500') || parent?.cover_url || null,
          external_id: row.external_id ?? parent?.external_id ?? null,
          parent_title: row.title,
          item: parent?.item
        });
      }
    }

    return entries;
  }

  private buildDateRange(daysPast: number, daysAhead: number): { from: string; to: string } {
    const now = new Date();
    const fromDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() - Math.max(0, daysPast));
    const toDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + Math.max(0, daysAhead));
    return {
      from: this.formatLocalDate(fromDate),
      to: this.formatLocalDate(toDate)
    };
  }

  private formatLocalDate(date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private normalizeDate(raw: unknown): string | null {
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim().slice(0, 10);
    return /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? trimmed : null;
  }

  private normalizeImageUrl(url: string | null | undefined, tmdbSize = 'w500'): string | null {
    if (!url) return null;
    const trimmed = url.trim();
    if (!trimmed) return null;
    if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('assets/')) {
      return trimmed;
    }
    if (trimmed.startsWith('/')) {
      return `https://image.tmdb.org/t/p/${tmdbSize}${trimmed}`;
    }
    return trimmed;
  }

  private formatDlcType(dlcType: string | null | undefined): string {
    switch (dlcType) {
      case 'expansion':
        return 'Expansión';
      case 'season_pass':
        return 'Season Pass';
      default:
        return 'DLC';
    }
  }

  private chunkIds(ids: string[], size = 100): string[][] {
    const chunks: string[][] = [];
    for (let i = 0; i < ids.length; i += size) {
      chunks.push(ids.slice(i, i + size));
    }
    return chunks;
  }
}
