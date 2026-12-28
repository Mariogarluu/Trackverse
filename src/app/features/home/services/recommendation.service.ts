import { Injectable, signal, inject } from '@angular/core';
import { SupabaseService } from '../../../core/supabase.service';
import { MediaService } from '../../../core/media.service';
import {
    EpisodeSuggestion,
    ShuffleFilter,
    UniversalMediaItem,
    WatchProvidersEs
} from '../../../models/media';
import { detectEpisodicSeries } from '../../../core/episodic-detector';
import { getActionablePlatformLinks, PlatformLinkItem } from '../../../core/platform-links';

const SHUFFLE_HISTORY_KEY = 'trackverse_shuffle_history_v1';
const RANDOM_EP_HISTORY_KEY = 'trackverse_random_ep_history_v1';
const MAX_SHUFFLE_HISTORY = 5;
const MAX_EP_HISTORY_PER_SHOW = 15;

interface CachedShowDetails {
    seasons: {
        season_number: number;
        episode_count: number;
        episodes?: { episode_number: number; name?: string; title?: string; overview?: string; runtime?: number }[];
    }[];
    watch_providers_es: WatchProvidersEs | null;
}

@Injectable({
    providedIn: 'root'
})
/**
 * Servicio de recomendación inteligente ("Sugerencia aleatoria" v5).
 *
 * - Filtros rápidos: Todo, Algo corto (< 2h), Pelis pendientes, Episodio al azar, En curso.
 * - Ruleta ponderada: prioriza obras en curso estancadas, películas pendientes bien valoradas
 *   y series en modo episódico (`playback_mode === 'random'`).
 * - Anti-repetición en `localStorage` (últimos 5 descartados y últimos episodios aleatorios).
 * - En series, calcula el siguiente episodio (`sequential`) o un episodio real al azar (`random`)
 *   con enlaces directos con logo a las plataformas en España.
 */
export class RecommendationService {
    private supabase = inject(SupabaseService);
    private mediaService = inject(MediaService);

    private showDetailsCache = new Map<string, CachedShowDetails>();

    private _recommendation = signal<UniversalMediaItem | null>(null);
    readonly recommendation = this._recommendation.asReadonly();

    private _episodeSuggestion = signal<EpisodeSuggestion | null>(null);
    readonly episodeSuggestion = this._episodeSuggestion.asReadonly();

    private _platformLinks = signal<PlatformLinkItem[]>([]);
    readonly platformLinks = this._platformLinks.asReadonly();

    private _activeFilter = signal<ShuffleFilter>('all');
    readonly activeFilter = this._activeFilter.asReadonly();

    private _loading = signal<boolean>(false);
    readonly loading = this._loading.asReadonly();

    setFilter(filter: ShuffleFilter) {
        this._activeFilter.set(filter);
    }

    async rollDice(userId: string, filter?: ShuffleFilter) {
        const currentFilter = filter ?? this._activeFilter();
        this._activeFilter.set(currentFilter);
        this._loading.set(true);

        try {
            const { data, error } = await this.supabase.client
                .from('user_media_items')
                .select(`
          *,
          game:catalog_games(*),
          show:catalog_shows(*),
          book:catalog_books(*),
          movie:catalog_movies(*)
        `)
                .eq('user_id', userId)
                .in('status', ['watching', 'pending']);

            if (error || !data || data.length === 0) {
                this.clearRecommendation();
                return;
            }

            const items = data.map((row: any) => this.mediaService.mapToUniversal(row));
            const candidates = this.filterCandidates(items, currentFilter);

            if (candidates.length === 0) {
                this._recommendation.set(null);
                this._episodeSuggestion.set(null);
                this._platformLinks.set([]);
                return;
            }

            const history = this.readStringArray(SHUFFLE_HISTORY_KEY);
            const chosen = this.pickWeighted(candidates, history);
            this._recommendation.set(chosen);
            this._episodeSuggestion.set(null);
            this._platformLinks.set([]);

            if (chosen) {
                this.pushShuffleHistory(chosen.id);
                if (chosen.type === 'show' || chosen.type === 'anime' || chosen.type === 'movie') {
                    await this.hydrateSuggestionDetails(chosen);
                }
            }
        } catch (e) {
            console.error('Error rolling dice', e);
            this.clearRecommendation();
        } finally {
            this._loading.set(false);
        }
    }

    private filterCandidates(items: UniversalMediaItem[], filter: ShuffleFilter): UniversalMediaItem[] {
        const watching = items.filter(i => i.tracking?.status === 'watching');
        const pendingMovies = items.filter(i => i.tracking?.status === 'pending' && i.type === 'movie');
        const randomSeries = items.filter(
            i => (i.type === 'show' || i.type === 'anime') && i.tracking?.playback_mode === 'random'
        );

        switch (filter) {
            case 'pending_movies':
                return pendingMovies;
            case 'in_progress':
                return watching;
            case 'random_episode': {
                if (randomSeries.length > 0) return randomSeries;
                return items.filter(
                    i =>
                        (i.type === 'show' || i.type === 'anime') &&
                        detectEpisodicSeries(i.type, i.title, i.metadata?.original_title).classification !== 'serialized'
                );
            }
            case 'short':
                return items.filter(i => {
                    if (i.type === 'movie') {
                        const runtime = Number(i.metadata?.total_prog) || 0;
                        return runtime > 0 ? runtime <= 120 : true;
                    }
                    if (i.type === 'show' || i.type === 'anime') {
                        return i.tracking?.status === 'watching' || i.tracking?.playback_mode === 'random';
                    }
                    return false;
                });
            case 'all':
            default: {
                const map = new Map<string, UniversalMediaItem>();
                for (const item of [...watching, ...pendingMovies, ...randomSeries]) {
                    map.set(item.id, item);
                }
                const combined = Array.from(map.values());
                return combined.length > 0 ? combined : items.filter(i => i.tracking?.status === 'pending');
            }
        }
    }

    private pickWeighted(candidates: UniversalMediaItem[], recentIds: string[]): UniversalMediaItem | null {
        if (candidates.length === 0) return null;
        if (candidates.length === 1) return candidates[0];

        const now = Date.now();
        const recentSet = new Set(recentIds.slice(0, MAX_SHUFFLE_HISTORY));

        const weights = candidates.map(item => {
            let weight = 1.0;

            // Priorizar obras en curso que llevan más de 7 días sin actualizarse
            if (item.tracking?.status === 'watching' && item.tracking?.updated_at) {
                const daysSince = (now - new Date(item.tracking.updated_at).getTime()) / 86_400_000;
                if (daysSince > 7) weight += 0.8;
            }

            // Bonus a películas pendientes con buena valoración de catálogo
            if (item.type === 'movie' && item.tracking?.status === 'pending') {
                const rating = Number(item.metadata?.rating) || 0;
                if (rating >= 7.5) weight += 0.5;
            }

            // Bonus a series en modo episódico / aleatorio para que aparezcan con frecuencia real
            if (item.tracking?.playback_mode === 'random') {
                weight += 0.4;
            }

            // Penalización fuerte a los últimos 5 descartados (pero nunca 0 si todos están en el historial)
            if (recentSet.has(item.id)) {
                weight *= 0.2;
            }

            return Math.max(weight, 0.05);
        });

        const totalWeight = weights.reduce((sum, w) => sum + w, 0);
        let r = Math.random() * totalWeight;
        for (let i = 0; i < candidates.length; i++) {
            r -= weights[i];
            if (r <= 0) return candidates[i];
        }
        return candidates[candidates.length - 1];
    }

    private async hydrateSuggestionDetails(item: UniversalMediaItem) {
        const externalId = item.external_id || item.id;
        let cached = this.showDetailsCache.get(externalId);

        if (!cached) {
            try {
                const { data, error } = await this.supabase.client.functions.invoke('media-details', {
                    body: {
                        type: item.type,
                        external_id: externalId
                    }
                });
                if (!error && data) {
                    const payload = (data as any).data ?? data;
                    cached = {
                        seasons: Array.isArray(payload?.seasons) ? payload.seasons : [],
                        watch_providers_es: payload?.watch_providers_es ?? null
                    };
                    this.showDetailsCache.set(externalId, cached);
                }
            } catch (e) {
                console.warn('Could not hydrate recommendation details:', e);
            }
        }

        let suggestion: EpisodeSuggestion | null = null;
        if (item.type === 'show' || item.type === 'anime') {
            const isRandomMode = item.tracking?.playback_mode === 'random';
            const seasons = cached?.seasons ?? [];
            suggestion = isRandomMode
                ? this.pickRandomEpisode(externalId, seasons, Number(item.metadata?.total_prog) || 0)
                : this.computeNextSequentialEpisode(seasons, Number(item.tracking?.progress) || 0, Number(item.metadata?.total_prog) || 0);
        }

        // Only update if the recommendation hasn't changed while awaiting
        if (this._recommendation()?.id !== item.id) return;

        this._episodeSuggestion.set(suggestion);
        this._platformLinks.set(
            getActionablePlatformLinks(cached?.watch_providers_es, item.title, suggestion, 4)
        );
    }

    private pickRandomEpisode(
        externalId: string,
        seasons: CachedShowDetails['seasons'],
        totalEpisodesFallback: number
    ): EpisodeSuggestion | null {
        const validSeasons = seasons.filter(s => (s.season_number ?? 0) > 0 && (s.episode_count ?? 0) > 0);
        const candidates: EpisodeSuggestion[] = [];

        for (const s of validSeasons) {
            const seasonNum = Number(s.season_number);
            if (Array.isArray(s.episodes) && s.episodes.length > 0) {
                for (const ep of s.episodes) {
                    candidates.push({
                        season_number: seasonNum,
                        episode_number: Number(ep.episode_number),
                        title: ep.name || ep.title || null,
                        overview: ep.overview || null,
                        runtime: ep.runtime || null,
                        is_random: true
                    });
                }
            } else {
                for (let epNum = 1; epNum <= Number(s.episode_count); epNum++) {
                    candidates.push({
                        season_number: seasonNum,
                        episode_number: epNum,
                        title: null,
                        is_random: true
                    });
                }
            }
        }

        if (candidates.length === 0 && totalEpisodesFallback > 0) {
            for (let epNum = 1; epNum <= totalEpisodesFallback; epNum++) {
                candidates.push({
                    season_number: 1,
                    episode_number: epNum,
                    title: null,
                    is_random: true
                });
            }
        }

        if (candidates.length === 0) return null;

        const epHistory = this.readEpHistory(externalId);
        const recentSet = new Set(epHistory);
        const filtered = candidates.filter(c => !recentSet.has(`${c.season_number}-${c.episode_number}`));
        const pool = filtered.length > 0 ? filtered : candidates;
        const chosen = pool[Math.floor(Math.random() * pool.length)];

        this.pushEpHistory(externalId, `${chosen.season_number}-${chosen.episode_number}`);
        return chosen;
    }

    private computeNextSequentialEpisode(
        seasons: CachedShowDetails['seasons'],
        progress: number,
        totalEpisodesFallback: number
    ): EpisodeSuggestion | null {
        const nextAbs = Math.max(1, Math.floor(progress) + 1);
        const validSeasons = seasons
            .filter(s => (s.season_number ?? 0) > 0 && (s.episode_count ?? 0) > 0)
            .sort((a, b) => a.season_number - b.season_number);

        let remaining = nextAbs;
        for (const s of validSeasons) {
            const count = Number(s.episode_count) || 0;
            if (remaining <= count) {
                const epObj = s.episodes?.find(e => Number(e.episode_number) === remaining);
                return {
                    season_number: s.season_number,
                    episode_number: remaining,
                    title: epObj?.name || epObj?.title || null,
                    runtime: epObj?.runtime || null,
                    is_random: false
                };
            }
            remaining -= count;
        }

        if (totalEpisodesFallback > 0 && nextAbs <= totalEpisodesFallback) {
            return {
                season_number: 1,
                episode_number: nextAbs,
                title: null,
                is_random: false
            };
        }

        return null;
    }

    async dismissCurrent(userId: string) {
        const current = this._recommendation();
        if (current) {
            this.pushShuffleHistory(current.id);
        }
        await this.rollDice(userId);
    }

    clearRecommendation() {
        this._recommendation.set(null);
        this._episodeSuggestion.set(null);
        this._platformLinks.set([]);
    }

    private readStringArray(key: string): string[] {
        try {
            const raw = localStorage.getItem(key);
            if (!raw) return [];
            const parsed = JSON.parse(raw);
            return Array.isArray(parsed) ? parsed.filter(v => typeof v === 'string') : [];
        } catch {
            return [];
        }
    }

    private pushShuffleHistory(id: string) {
        try {
            const current = this.readStringArray(SHUFFLE_HISTORY_KEY).filter(x => x !== id);
            const next = [id, ...current].slice(0, MAX_SHUFFLE_HISTORY);
            localStorage.setItem(SHUFFLE_HISTORY_KEY, JSON.stringify(next));
        } catch {
            // ignore storage quota errors
        }
    }

    private readEpHistory(externalId: string): string[] {
        try {
            const raw = localStorage.getItem(RANDOM_EP_HISTORY_KEY);
            if (!raw) return [];
            const map = JSON.parse(raw);
            return Array.isArray(map?.[externalId]) ? map[externalId] : [];
        } catch {
            return [];
        }
    }

    private pushEpHistory(externalId: string, epKey: string) {
        try {
            const raw = localStorage.getItem(RANDOM_EP_HISTORY_KEY);
            const map = raw ? JSON.parse(raw) : {};
            const current = Array.isArray(map[externalId]) ? map[externalId].filter((x: string) => x !== epKey) : [];
            map[externalId] = [epKey, ...current].slice(0, MAX_EP_HISTORY_PER_SHOW);
            localStorage.setItem(RANDOM_EP_HISTORY_KEY, JSON.stringify(map));
        } catch {
            // ignore storage quota errors
        }
    }
}
