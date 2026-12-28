import { EpisodeSuggestion, WatchProviderItem, WatchProvidersEs } from '../models/media';

/**
 * Mapa de URLs de búsqueda/catálogo directo en plataformas disponibles en España
 * indexado por `provider_id` oficial de TMDB.
 *
 * Nota técnica: TMDB y JustWatch no exponen deep-links exactos a un episodio
 * individual dentro de cada app, por lo que usamos búsqueda directa por título
 * en la plataforma oficial (y JustWatch como fallback principal).
 */
const PROVIDER_URL_BUILDERS: Record<number, (encodedTitle: string, episodeCode?: string) => string> = {
    // Netflix
    8: (q) => `https://www.netflix.com/search?q=${q}`,
    1796: (q) => `https://www.netflix.com/search?q=${q}`,
    // Disney+
    337: (q) => `https://www.disneyplus.com/search?q=${q}`,
    // Amazon Prime Video
    119: (q) => `https://www.primevideo.com/search/ref=atv_nb_sr?phrase=${q}`,
    9: (q) => `https://www.primevideo.com/search/ref=atv_nb_sr?phrase=${q}`,
    10: (q) => `https://www.primevideo.com/search/ref=atv_nb_sr?phrase=${q}`,
    // Max / HBO Max
    1899: (q) => `https://play.max.com/search?q=${q}`,
    384: (q) => `https://play.max.com/search?q=${q}`,
    // Movistar Plus+
    149: (q) => `https://ver.movistarplus.es/buscar?q=${q}`,
    // Apple TV+ / Apple TV
    350: (q) => `https://tv.apple.com/es/search?term=${q}`,
    2: (q) => `https://tv.apple.com/es/search?term=${q}`,
    // Crunchyroll
    283: (q) => `https://www.crunchyroll.com/es/search?q=${q}`,
    // Filmin
    63: (q) => `https://www.filmin.es/buscar/${q}`,
    // SkyShowtime
    1773: (q) => `https://www.skyshowtime.com/es/search?q=${q}`,
    // RTVE Play
    457: (q) => `https://www.rtve.es/play/buscador/?q=${q}`,
    // Atresplayer
    62: (q) => `https://www.atresplayer.com/buscar/?q=${q}`,
    // Pluto TV (su buscador oficial vive en /es/search, sin /details/)
    300: () => `https://pluto.tv/es/search`,
    // Rakuten TV
    35: (q) => `https://www.rakuten.tv/es/search?q=${q}`,
    // Google Play Movies
    3: (q) => `https://play.google.com/store/search?q=${q}&c=movies`
};

export interface PlatformLinkItem {
    provider_id: number;
    provider_name: string;
    logo_url: string;
    url: string;
    label: string;
}

/**
 * Construye la URL externa hacia una plataforma concreta usando el título
 * de la obra y, si no está mapeada, el enlace de JustWatch de TMDB.
 */
export function buildProviderUrl(
    provider: WatchProviderItem,
    title: string,
    fallbackLink?: string | null,
    episode?: EpisodeSuggestion | null
): string {
    const encodedTitle = encodeURIComponent(title.trim());
    const episodeCode = episode
        ? `T${episode.season_number}E${episode.episode_number}`
        : undefined;

    const builder = PROVIDER_URL_BUILDERS[provider.provider_id];
    if (builder) {
        return builder(encodedTitle, episodeCode);
    }

    if (fallbackLink) {
        return fallbackLink;
    }

    const searchQuery = episodeCode ? `${title} ${episodeCode}` : title;
    return `https://www.justwatch.com/es/buscar?q=${encodeURIComponent(searchQuery.trim())}`;
}

/**
 * Devuelve una lista deduplicada de plataformas clicables (priorizando
 * suscripción `flatrate`, después gratis `free`, y si no alquiler/compra).
 */
export function getActionablePlatformLinks(
    providers: WatchProvidersEs | null | undefined,
    title: string,
    episode?: EpisodeSuggestion | null,
    maxItems = 4
): PlatformLinkItem[] {
    if (!providers) return [];

    const ordered: WatchProviderItem[] = [
        ...(providers.flatrate || []),
        ...(providers.free || []),
        ...(providers.rent || []),
        ...(providers.buy || [])
    ];

    const seen = new Set<number>();
    const result: PlatformLinkItem[] = [];
    const episodeSuffix = episode
        ? ` (T${episode.season_number} · E${episode.episode_number})`
        : '';

    for (const p of ordered) {
        if (seen.has(p.provider_id)) continue;
        seen.add(p.provider_id);
        result.push({
            provider_id: p.provider_id,
            provider_name: p.provider_name,
            logo_url: p.logo_url,
            url: buildProviderUrl(p, title, providers.link, episode),
            label: `Abrir ${title}${episodeSuffix} en ${p.provider_name}`
        });
        if (result.length >= maxItems) break;
    }

    return result;
}
