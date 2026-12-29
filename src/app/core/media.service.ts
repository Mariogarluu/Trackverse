import { Injectable, inject } from '@angular/core';
import { SupabaseService } from './supabase.service';
import {
    DlcStatus,
    MediaChapter,
    MediaDlc,
    MediaRelation,
    MediaStatus,
    MediaType,
    PlaybackMode,
    UniversalMediaItem,
    UserNotification
} from '../models/media';
import { TrackNewItemResponse } from '../models/supabase';

@Injectable({
    providedIn: 'root'
})
/**
 * Servicio encargado de la gestión de elementos multimedia.
 *
 * Maneja la obtención de la biblioteca del usuario, el seguimiento de los 6 tipos
 * (`game`, `show`, `movie`, `anime`, `book`, `manga`), DLCs, capítulos de manga,
 * relaciones entre obras y notificaciones.
 */
export class MediaService {
    private supabase = inject(SupabaseService);

    /**
     * Calcula el porcentaje de completado de un ítem.
     *
     * Unidades por tipo:
     * - game: horas (`time_to_beat`)
     * - show / anime: episodios (`total_episodes`)
     * - movie: minutos (`runtime`)
     * - book: páginas (`total_pages`)
     * - manga: capítulos (`total_chapters`)
     */
    calculateProgressPercentage(item: UniversalMediaItem): number {
        if (!item.tracking || !item.metadata.total_prog || item.metadata.total_prog <= 0) {
            return 0;
        }

        const percent = (item.tracking.progress / item.metadata.total_prog) * 100;
        return Math.min(Math.round(percent), 100);
    }

    /**
     * Obtiene todos los ítems seguidos por un usuario y los normaliza.
     */
    async getLibrary(userId: string): Promise<UniversalMediaItem[]> {
        const { data, error } = await this.supabase.getUserMediaItems(userId);

        if (error || !data) return [];

        return data.map((item: any) => this.mapToUniversal(item));
    }

    /**
     * Actualiza el estado, calificación, progreso, notas o modo de visionado de un ítem.
     */
    async updateTracking(itemId: string, updates: {
        status?: MediaStatus;
        progress?: number;
        rating?: number | null;
        notes?: string | null;
        playback_mode?: PlaybackMode;
    }) {
        return await this.supabase.client
            .from('user_media_items')
            .update(updates)
            .eq('id', itemId);
    }

    /**
     * Incrementa en +1 el progreso de un ítem seguido (con tope en `total_prog` si es > 0)
     * sin modificar el estado automáticamente.
     */
    async incrementProgress(item: UniversalMediaItem): Promise<{ progress: number; error: any }> {
        if (!item.tracking?.id) {
            return { progress: item.tracking?.progress ?? 0, error: new Error('Item is not tracked') };
        }

        const current = Number(item.tracking.progress) || 0;
        const total = item.metadata?.total_prog;
        const rawNext = Math.round((current + 1) * 100) / 100;
        const next = total && total > 0 ? Math.min(rawNext, total) : rawNext;

        const { error } = await this.updateTracking(item.tracking.id, { progress: next });
        if (!error) {
            item.tracking.progress = next;
        }

        return { progress: error ? current : next, error };
    }

    /**
     * Persiste `original_title` y `alt_titles` en la tabla de catálogo correspondiente.
     */
    async updateCatalogTitles(
        type: MediaType,
        externalId: string,
        originalTitle?: string | null,
        altTitles?: string[] | null
    ) {
        const table =
            type === 'game' ? 'catalog_games' :
            type === 'movie' ? 'catalog_movies' :
            (type === 'show' || type === 'anime') ? 'catalog_shows' :
            'catalog_books';

        const updates: Record<string, any> = {};
        if (originalTitle) updates['original_title'] = originalTitle;
        if (Array.isArray(altTitles) && altTitles.length > 0) updates['alt_titles'] = altTitles;
        if (Object.keys(updates).length === 0) return { error: null };

        return await this.supabase.client
            .from(table as any)
            .update(updates)
            .eq('external_id', externalId);
    }

    /**
     * Comprueba si un ítem coincide con una búsqueda comparando
     * `title`, `original_title`, `alt_titles` y `creator` (sin tildes ni mayúsculas).
     */
    matchesSearchQuery(item: UniversalMediaItem, rawQuery: string): boolean {
        const norm = (v: string) =>
            v.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
        const q = norm(rawQuery);
        if (!q) return true;

        const fields = [
            item.title,
            item.metadata?.original_title || '',
            item.metadata?.creator || '',
            ...(item.metadata?.alt_titles || [])
        ];
        return fields.some(f => norm(f).includes(q));
    }

    /**
     * Escanea la biblioteca en busca de posibles duplicados del mismo tipo
     * cruzando `title`, `original_title` y `alt_titles`.
     */
    findLibraryDuplicates(library: UniversalMediaItem[]): UniversalMediaItem[][] {
        const norm = (v: string) =>
            v.toLowerCase().normalize('NFD').replace(/[\u0300-\u306f\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

        const keyToItems = new Map<string, UniversalMediaItem[]>();
        for (const item of library) {
            const keys = new Set<string>();
            const rawNames = [
                item.title,
                item.metadata?.original_title || '',
                ...(item.metadata?.alt_titles || [])
            ];
            for (const name of rawNames) {
                const k = norm(name);
                if (k && k.length >= 3) keys.add(`${item.type}::${k}`);
            }
            for (const key of keys) {
                const list = keyToItems.get(key) ?? [];
                if (!list.some(x => x.id === item.id)) list.push(item);
                keyToItems.set(key, list);
            }
        }

        const seenGroups = new Set<string>();
        const groups: UniversalMediaItem[][] = [];
        for (const list of keyToItems.values()) {
            if (list.length < 2) continue;
            const sig = list.map(i => i.id).sort().join('|');
            if (seenGroups.has(sig)) continue;
            seenGroups.add(sig);
            groups.push(list);
        }
        return groups;
    }

    /**
     * Actualiza metadatos manuales de un libro (páginas totales / sinopsis)
     * en `trackverse.catalog_books` a partir de su `external_id`.
     */
    async updateCatalogBookMetaByExternalId(
        externalId: string,
        updates: {
            total_pages?: number | null;
            description?: string | null;
            isbn?: string | null;
            publisher?: string | null;
            publish_year?: number | null;
            genres?: string[] | null;
        }
    ) {
        return await this.supabase.client
            .from('catalog_books')
            .update(updates)
            .eq('external_id', externalId);
    }

    /**
     * Elimina un ítem de la biblioteca del usuario.
     */
    async deleteTracking(itemId: string) {
        return await this.supabase.client
            .from('user_media_items')
            .delete()
            .eq('id', itemId);
    }

    /**
     * Añade un nuevo ítem al seguimiento del usuario mediante la RPC `track_new_item`.
     * Devuelve `{ data, error }` con `data.tracking_id` accesible.
     */
    async trackItem(
        userId: string,
        item: UniversalMediaItem,
        status: MediaStatus = 'pending'
    ): Promise<{ data: TrackNewItemResponse | null; error: any }> {
        const externalId = item.external_id || item.id;
        const creator = item.metadata?.creator ?? null;
        const total = item.metadata?.total_prog ?? 0;

        const { data, error } = await this.supabase.client.rpc('track_new_item', {
            p_user_id: userId,
            p_type: item.type,
            p_external_id: externalId,
            p_title: item.title,
            p_cover_url: item.cover_url ?? null,
            p_creator: creator,
            p_total: total,
            p_status: status,
            p_backdrop_url: item.backdrop_url ?? null,
            p_description: item.description ?? null
        });

        if (error) {
            console.warn('RPC track_new_item failed, falling back to client-side logic.', error);
            return this.trackItemClientSide(userId, item, creator, total, status);
        }

        return { data: data as TrackNewItemResponse | null, error: null };
    }

    /**
     * Fallback si la RPC `track_new_item` no está disponible.
     * Soporta los 6 tipos: game, show, anime, movie, book, manga.
     */
    async trackItemClientSide(
        userId: string,
        item: UniversalMediaItem,
        creator: string | null,
        total: number,
        status: MediaStatus = 'pending'
    ): Promise<{ data: TrackNewItemResponse | null; error: any }> {
        const externalId = item.external_id || item.id;
        const nonZeroTotal = total > 0 ? total : null;

        let catalogTable: 'catalog_games' | 'catalog_shows' | 'catalog_books' | 'catalog_movies';
        let foreignKey: 'game_id' | 'show_id' | 'book_id' | 'movie_id';
        let payload: Record<string, any>;

        if (item.type === 'game') {
            catalogTable = 'catalog_games';
            foreignKey = 'game_id';
            payload = {
                external_id: externalId,
                title: item.title,
                cover_url: item.cover_url ?? null,
                backdrop_url: item.backdrop_url ?? null,
                description: item.description ?? null,
                developer: creator,
                time_to_beat: nonZeroTotal
            };
        } else if (item.type === 'show' || item.type === 'anime') {
            const isAnime = item.type === 'anime';
            catalogTable = 'catalog_shows';
            foreignKey = 'show_id';
            payload = {
                external_id: externalId,
                provider: item.provider || (isAnime ? 'anilist' : 'tmdb'),
                title: item.title,
                cover_url: item.cover_url ?? null,
                backdrop_url: item.backdrop_url ?? null,
                description: item.description ?? null,
                network: creator,
                total_episodes: nonZeroTotal !== null ? Math.round(nonZeroTotal) : null,
                is_anime: isAnime
            };
        } else if (item.type === 'book' || item.type === 'manga') {
            const isManga = item.type === 'manga';
            const inferredProvider = isManga
                ? 'anilist'
                : externalId.startsWith('ol-') || externalId.startsWith('openlibrary-')
                    ? 'open_library'
                    : 'google_books';
            catalogTable = 'catalog_books';
            foreignKey = 'book_id';
            payload = {
                external_id: externalId,
                provider: item.provider || inferredProvider,
                title: item.title,
                cover_url: item.cover_url ?? null,
                backdrop_url: item.backdrop_url ?? null,
                description: item.description ?? null,
                author: creator,
                total_pages: !isManga && nonZeroTotal !== null ? Math.round(nonZeroTotal) : null,
                total_chapters: isManga && nonZeroTotal !== null ? Math.round(nonZeroTotal) : null,
                total_volumes: item.metadata?.total_volumes ?? null,
                type: isManga ? 'manga' : 'book'
            };
        } else if (item.type === 'movie') {
            catalogTable = 'catalog_movies';
            foreignKey = 'movie_id';
            payload = {
                external_id: externalId,
                title: item.title,
                poster_path: item.cover_url ?? null,
                backdrop_url: item.backdrop_url ?? null,
                overview: item.description ?? null,
                runtime: nonZeroTotal !== null ? Math.round(nonZeroTotal) : null
            };
        } else {
            return { data: null, error: new Error(`Invalid media type: ${item.type}`) };
        }

        // 1. Check Catalog
        const { data: existing } = await (this.supabase.client
            .from(catalogTable) as any)
            .select('id')
            .eq('external_id', externalId)
            .maybeSingle();

        let catalogId: string;

        if (existing?.id) {
            catalogId = existing.id;
        } else {
            const { data: created, error: createError } = await (this.supabase.client
                .from(catalogTable) as any)
                .insert(payload)
                .select('id')
                .single();

            if (createError) {
                const { data: retry } = await (this.supabase.client
                    .from(catalogTable) as any)
                    .select('id')
                    .eq('external_id', externalId)
                    .maybeSingle();

                if (retry?.id) {
                    catalogId = retry.id;
                } else {
                    return { data: null, error: createError };
                }
            } else {
                catalogId = created.id;
            }
        }

        // 2. Check existing tracking to avoid duplicate error
        const { data: existingTrack } = await (this.supabase.client
            .from('user_media_items') as any)
            .select('id')
            .eq('user_id', userId)
            .eq(foreignKey, catalogId)
            .maybeSingle();

        if (existingTrack?.id) {
            return {
                data: {
                    success: true,
                    tracking_id: existingTrack.id,
                    catalog_id: catalogId,
                    is_new: false
                },
                error: null
            };
        }

        // 3. Insert Tracking
        const { data: inserted, error: insertError } = await (this.supabase.client
            .from('user_media_items') as any)
            .insert({
                user_id: userId,
                status,
                [foreignKey]: catalogId
            })
            .select('id')
            .single();

        if (insertError || !inserted?.id) {
            return { data: null, error: insertError };
        }

        return {
            data: {
                success: true,
                tracking_id: inserted.id,
                catalog_id: catalogId,
                is_new: true
            },
            error: null
        };
    }

    /**
     * Obtiene las relaciones de una obra (secuelas, precuelas, spin-offs, franquicia)
     * desde `trackverse.media_relations`.
     */
    async getMediaRelations(sourceExternalId: string): Promise<MediaRelation[]> {
        if (!sourceExternalId) return [];

        const { data, error } = await this.supabase.client
            .from('media_relations')
            .select('*')
            .eq('source_external_id', sourceExternalId)
            .order('release_date', { ascending: true, nullsFirst: false });

        if (error || !data) return [];

        return data.map((row) => ({
            id: row.id,
            source_type: row.source_type,
            source_external_id: row.source_external_id,
            target_type: row.target_type,
            target_external_id: row.target_external_id,
            target_title: row.target_title,
            target_cover_url: row.target_cover_url,
            external_id: row.target_external_id,
            type: row.target_type,
            title: row.target_title,
            cover_url: row.target_cover_url,
            relation_type: row.relation_type,
            release_date: row.release_date
        }));
    }

    /**
     * Obtiene los DLCs / expansiones de un juego y los combina con el progreso del usuario si existe.
     */
    async getGameDlcs(gameId: string, userId?: string): Promise<MediaDlc[]> {
        if (!gameId) return [];

        const { data: dlcs, error } = await this.supabase.client
            .from('catalog_dlcs')
            .select('*')
            .eq('parent_game_id', gameId)
            .order('release_date', { ascending: true, nullsFirst: false });

        if (error || !dlcs) return [];

        const userDlcMap = new Map<string, { id: string; status: DlcStatus; progress_hours: number }>();
        if (userId) {
            const { data: userDlcs } = await this.supabase.client
                .from('user_dlcs')
                .select('id, dlc_id, status, progress_hours')
                .eq('user_id', userId)
                .eq('game_id', gameId);

            for (const ud of userDlcs || []) {
                userDlcMap.set(ud.dlc_id, {
                    id: ud.id,
                    status: ud.status,
                    progress_hours: Number(ud.progress_hours) || 0
                });
            }
        }

        return dlcs.map((dlc) => {
            const userState = userDlcMap.get(dlc.id);
            return {
                id: dlc.id,
                parent_game_id: dlc.parent_game_id,
                external_id: dlc.external_id,
                title: dlc.title,
                cover_url: dlc.cover_url,
                release_date: dlc.release_date,
                time_to_beat_hours: dlc.time_to_beat_hours,
                dlc_type: dlc.dlc_type,
                status: userState?.status ?? 'pending',
                progress_hours: userState?.progress_hours ?? 0,
                user_dlc_id: userState?.id
            };
        });
    }

    /**
     * Crea o actualiza el estado de un DLC para un usuario en `trackverse.user_dlcs`.
     */
    async updateDlcStatus(
        userId: string,
        gameId: string,
        dlcId: string,
        status: DlcStatus,
        progressHours?: number
    ) {
        const payload: {
            user_id: string;
            game_id: string;
            dlc_id: string;
            status: DlcStatus;
            progress_hours?: number;
        } = {
            user_id: userId,
            game_id: gameId,
            dlc_id: dlcId,
            status
        };

        if (progressHours !== undefined) {
            payload.progress_hours = progressHours;
        }

        return await this.supabase.client
            .from('user_dlcs')
            .upsert(payload, { onConflict: 'user_id,dlc_id' })
            .select()
            .single();
    }

    /**
     * Obtiene los capítulos de un manga o libro ordenados por `chapter_number ASC`
     * junto con el estado de lectura del usuario si se provee `userId`.
     */
    async getMangaChapters(bookId: string, userId?: string): Promise<MediaChapter[]> {
        if (!bookId) return [];

        const pageSize = 1000;
        const allChapters: any[] = [];
        let from = 0;

        while (true) {
            const { data, error } = await this.supabase.client
                .from('catalog_chapters')
                .select('id, book_id, chapter_number, volume_number, title, release_date, external_id')
                .eq('book_id', bookId)
                .order('chapter_number', { ascending: true })
                .order('id', { ascending: true })
                .range(from, from + pageSize - 1);

            if (error || !data || data.length === 0) break;
            allChapters.push(...data);
            if (data.length < pageSize) break;
            from += pageSize;
        }

        if (allChapters.length === 0) return [];

        const userChapterMap = new Map<string, { id: string; read: boolean; read_at: string | null }>();
        if (userId) {
            let ucFrom = 0;
            while (true) {
                const { data: userChapters, error: ucError } = await this.supabase.client
                    .from('user_chapters')
                    .select('id, chapter_id, read, read_at')
                    .eq('user_id', userId)
                    .eq('book_id', bookId)
                    .range(ucFrom, ucFrom + pageSize - 1);

                if (ucError || !userChapters || userChapters.length === 0) break;
                for (const uc of userChapters) {
                    userChapterMap.set(uc.chapter_id, {
                        id: uc.id,
                        read: uc.read,
                        read_at: uc.read_at
                    });
                }
                if (userChapters.length < pageSize) break;
                ucFrom += pageSize;
            }
        }

        return allChapters
            .map((ch) => {
                const userState = userChapterMap.get(ch.id);
                const parsedVolume =
                    ch.volume_number !== null && ch.volume_number !== undefined && Number.isFinite(Number(ch.volume_number))
                        ? Number(ch.volume_number)
                        : null;
                return {
                    id: ch.id,
                    book_id: ch.book_id,
                    chapter_number: Number(ch.chapter_number),
                    volume_number: parsedVolume,
                    title: ch.title ?? null,
                    release_date: ch.release_date ?? null,
                    external_id: ch.external_id ?? null,
                    read: Boolean(userState?.read),
                    read_at: userState?.read_at ?? null,
                    user_chapter_id: userState?.id
                };
            })
            .sort((a, b) => a.chapter_number - b.chapter_number);
    }

    /**
     * Marca o desmarca un capítulo como leído en `trackverse.user_chapters`.
     */
    async toggleChapterRead(userId: string, bookId: string, chapterId: string, read: boolean) {
        return await this.supabase.client
            .from('user_chapters')
            .upsert(
                {
                    user_id: userId,
                    book_id: bookId,
                    chapter_id: chapterId,
                    read,
                    read_at: read ? new Date().toISOString() : null
                },
                { onConflict: 'user_id,chapter_id' }
            )
            .select()
            .single();
    }

    /**
     * Marca o desmarca en bloque múltiples capítulos (ej. volumen completo o "Hasta aquí")
     * usando `upsert` en `trackverse.user_chapters` con conflicto `(user_id, chapter_id)`.
     */
    async markChaptersRead(userId: string, bookId: string, chapterIds: string[], read = true) {
        if (!userId || !bookId || !chapterIds?.length) {
            return { data: [] as { id: string; chapter_id: string; read: boolean; read_at: string | null }[], error: null };
        }

        const uniqueIds = Array.from(new Set(chapterIds.filter(Boolean)));
        if (uniqueIds.length === 0) {
            return { data: [] as { id: string; chapter_id: string; read: boolean; read_at: string | null }[], error: null };
        }

        const nowIso = read ? new Date().toISOString() : null;
        const chunkSize = 500;
        const syncedRows: { id: string; chapter_id: string; read: boolean; read_at: string | null }[] = [];

        for (let i = 0; i < uniqueIds.length; i += chunkSize) {
            const chunk = uniqueIds.slice(i, i + chunkSize).map((chapterId) => ({
                user_id: userId,
                book_id: bookId,
                chapter_id: chapterId,
                read,
                read_at: nowIso
            }));

            const { data, error } = await this.supabase.client
                .from('user_chapters')
                .upsert(chunk, { onConflict: 'user_id,chapter_id' })
                .select('id, chapter_id, read, read_at');

            if (error) {
                return { data: syncedRows, error };
            }

            if (data) {
                syncedRows.push(...data);
            }
        }

        return { data: syncedRows, error: null };
    }

    /**
     * Obtiene las notificaciones del usuario ordenadas de más reciente a más antigua.
     */
    async getNotifications(userId: string): Promise<UserNotification[]> {
        if (!userId) return [];

        const { data, error } = await this.supabase.client
            .from('user_notifications')
            .select('*')
            .eq('user_id', userId)
            .order('created_at', { ascending: false })
            .limit(50);

        if (error || !data) return [];
        return data;
    }

    /**
     * Marca una notificación como leída.
     */
    async markNotificationRead(notificationId: string) {
        return await this.supabase.client
            .from('user_notifications')
            .update({ read: true })
            .eq('id', notificationId);
    }

    /**
     * Marca todas las notificaciones no leídas del usuario como leídas.
     */
    async markAllNotificationsRead(userId: string) {
        return await this.supabase.client
            .from('user_notifications')
            .update({ read: true })
            .eq('user_id', userId)
            .eq('read', false);
    }

    /**
     * Normaliza una fila de `user_media_items` (con joins de catálogo) a `UniversalMediaItem`.
     */
    mapToUniversal(dbItem: any): UniversalMediaItem {
        let type: MediaType = 'game';
        let title = '';
        let cover: string | null = null;
        let backdrop: string | null = null;
        let description: string | null = null;
        let provider: string | undefined;
        let metadata: UniversalMediaItem['metadata'] = {};
        let externalId: string | undefined;

        if (dbItem.game) {
            const total = Number(dbItem.game.time_to_beat) || 0;
            type = 'game';
            title = dbItem.game.title;
            cover = dbItem.game.cover_url ?? null;
            backdrop = dbItem.game.backdrop_url ?? null;
            description = dbItem.game.description ?? null;
            provider = 'igdb';
            externalId = dbItem.game.external_id ?? undefined;
            metadata = {
                creator: dbItem.game.developer,
                extra_info: dbItem.game.platforms?.join(', ') || (dbItem.game.release_year ? String(dbItem.game.release_year) : 'Videojuego'),
                total_prog: total,
                year: dbItem.game.release_year ?? null,
                original_title: dbItem.game.original_title ?? null,
                alt_titles: dbItem.game.alt_titles ?? null,
                rating: dbItem.game.rating ?? null,
                release_status: dbItem.game.release_status ?? null
            };
        } else if (dbItem.show) {
            const isAnime =
                Boolean(dbItem.show.is_anime) ||
                dbItem.show.provider === 'anilist' ||
                Boolean(dbItem.show.external_id?.startsWith('anime-'));
            const total = dbItem.show.total_episodes || 0;
            const seasons = dbItem.show.total_seasons;
            type = isAnime ? 'anime' : 'show';
            title = dbItem.show.title;
            cover = dbItem.show.cover_url ?? null;
            backdrop = dbItem.show.backdrop_url ?? null;
            description = dbItem.show.description ?? null;
            provider = dbItem.show.provider ?? (isAnime ? 'anilist' : 'tmdb');
            externalId = dbItem.show.external_id ?? undefined;
            metadata = {
                creator: dbItem.show.network,
                extra_info: isAnime
                    ? (total ? `${total} eps · Anime` : 'Anime')
                    : (seasons ? `${seasons} temporadas` : 'Serie de TV'),
                total_prog: total,
                original_title: dbItem.show.original_title ?? null,
                alt_titles: dbItem.show.alt_titles ?? null,
                rating: dbItem.show.rating ?? null,
                release_status: dbItem.show.release_status ?? null
            };
        } else if (dbItem.book) {
            const isManga =
                dbItem.book.type === 'manga' ||
                Boolean(dbItem.book.external_id?.startsWith('manga-'));
            const total = isManga
                ? (dbItem.book.total_chapters || 0)
                : (dbItem.book.total_pages || 0);
            type = isManga ? 'manga' : 'book';
            title = dbItem.book.title;
            cover = dbItem.book.cover_url ?? null;
            backdrop = dbItem.book.backdrop_url ?? null;
            description = dbItem.book.description ?? null;
            provider = dbItem.book.provider ?? (isManga ? 'anilist' : 'google_books');
            externalId = dbItem.book.external_id ?? undefined;
            metadata = {
                creator: dbItem.book.author,
                extra_info: isManga
                    ? (dbItem.book.total_chapters ? `${dbItem.book.total_chapters} caps` : 'Manga')
                    : (dbItem.book.type === 'novel' ? 'Novela' : 'Libro'),
                total_prog: total,
                total_volumes: dbItem.book.total_volumes ?? null,
                year: dbItem.book.publish_year ?? null,
                isbn: dbItem.book.isbn ?? null,
                publisher: dbItem.book.publisher ?? null,
                genres: dbItem.book.genres ?? null,
                original_title: dbItem.book.original_title ?? null,
                alt_titles: dbItem.book.alt_titles ?? null,
                rating: dbItem.book.rating ?? null,
                release_status: dbItem.book.release_status ?? null
            };
        } else if (dbItem.movie) {
            const total = dbItem.movie.runtime || 0;
            const yearStr = dbItem.movie.release_date ? String(dbItem.movie.release_date).split('-')[0] : null;
            type = 'movie';
            title = dbItem.movie.title;
            cover = dbItem.movie.poster_path ?? null;
            backdrop = dbItem.movie.backdrop_url ?? null;
            description = dbItem.movie.overview ?? null;
            provider = 'tmdb';
            externalId = dbItem.movie.external_id ?? undefined;
            metadata = {
                creator: 'Película',
                extra_info: yearStr || 'Película',
                total_prog: total,
                year: yearStr ? Number(yearStr) : null,
                original_title: dbItem.movie.original_title ?? null,
                alt_titles: dbItem.movie.alt_titles ?? null,
                rating: dbItem.movie.vote_average ?? null,
                release_status: dbItem.movie.release_status ?? null
            };
        }

        return {
            id: dbItem.id,
            external_id: externalId,
            provider,
            type,
            title,
            cover_url: cover,
            backdrop_url: backdrop,
            description,
            metadata,
            tracking: {
                status: dbItem.status,
                progress: Number(dbItem.progress) || 0,
                rating: dbItem.rating !== null && dbItem.rating !== undefined ? Number(dbItem.rating) : null,
                notes: dbItem.notes ?? null,
                playback_mode: (dbItem.playback_mode === 'random' ? 'random' : 'sequential') as PlaybackMode,
                updated_at: dbItem.updated_at ?? null,
                id: dbItem.id
            }
        };
    }
}
