import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const REQUEST_TIMEOUT_MS = 10000;
const EXTERNAL_API_TIMEOUT_MS = 9000;
const MAX_CHAPTER_ITEMS = 3000;
const MEDIA_DETAILS_MAX_CHAPTERS = 500;
const MANGADEX_API_BASE = "https://api.mangadex.org";
const MANGADEX_PAGE_LIMIT = 500;
const MANGADEX_MAX_PAGES = 6;
const MANGADEX_TOTAL_BUDGET_MS = 10000;
const EXTERNAL_USER_AGENT = "Trackverse/1.0";

interface ChapterItem {
  chapter_number: number;
  volume_number: number | null;
  title: string;
  release_date: string | null;
}

interface MangaDexChaptersResult {
  mangadexId: string;
  chapters: ChapterItem[];
}

interface DlcItem {
  external_id: string;
  title: string;
  cover_url: string | null;
  release_date: string | null;
  dlc_type: "dlc" | "expansion" | "season_pass";
}

interface RelationItem {
  provider: "igdb" | "tmdb" | "anilist";
  external_id: string;
  type: "game" | "show" | "movie" | "anime" | "manga";
  title: string;
  cover_url: string | null;
  release_date: string | null;
  relation_type:
    | "sequel"
    | "prequel"
    | "spinoff"
    | "remake"
    | "adaptation"
    | "same_franchise"
    | "recommendation";
}

interface SeasonItem {
  id: number | string;
  external_id: string;
  name: string;
  title: string;
  overview: string | null;
  season_number: number;
  episode_count: number;
  air_date: string | null;
  poster_path: string | null;
  cover_url: string | null;
  episodes?: EpisodeItem[];
}

interface EpisodeItem {
  id: number | string;
  external_id: string;
  episode_number: number;
  title: string;
  overview: string | null;
  still_path: string | null;
  vote_average: number | null;
  air_date: string | null;
  runtime: number | null;
}

interface WatchProviderItem {
  provider_id: number;
  provider_name: string;
  logo_url: string;
}

interface WatchProvidersEs {
  link: string | null;
  flatrate: WatchProviderItem[];
  free: WatchProviderItem[];
  rent: WatchProviderItem[];
  buy: WatchProviderItem[];
  in_theaters: boolean;
  theatrical_release_date: string | null;
}

interface MediaDetailsData {
  provider: string;
  id: string;
  title: string;
  description: string | null;
  cover_url: string | null;
  backdrop_url: string | null;
  metadata: Record<string, unknown>;
  seasons?: SeasonItem[];
  episodes?: EpisodeItem[];
  chapters?: ChapterItem[];
  dlcs?: DlcItem[];
  relations?: RelationItem[];
  watch_providers_es?: WatchProvidersEs;
}

// --- Module-level Twitch OAuth token cache ---
let cachedToken: string | null = null;
let tokenExpiry = 0;

async function getTwitchToken(forceRefresh = false): Promise<string> {
  const clientId = Deno.env.get("IGDB_CLIENT");
  const clientSecret = Deno.env.get("IGDB_API");

  if (!clientId || !clientSecret) {
    throw new Error("Variables IGDB_CLIENT / IGDB_API no configuradas");
  }

  const now = Date.now();
  if (!forceRefresh && cachedToken && now < tokenExpiry - 60_000) {
    return cachedToken;
  }

  const tokenRes = await fetchWithTimeout("https://id.twitch.tv/oauth2/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "client_credentials",
    }),
  });

  if (!tokenRes.ok) {
    throw new Error(`Twitch OAuth error: ${tokenRes.status}`);
  }

  const tokenData = await tokenRes.json();
  if (!tokenData?.access_token) {
    throw new Error("No se recibió access_token de Twitch");
  }

  cachedToken = tokenData.access_token;
  const expiresInSec = Number(tokenData.expires_in) || 3600;
  tokenExpiry = Date.now() + expiresInSec * 1000;
  return cachedToken;
}

async function igdbPost(endpoint: string, body: string): Promise<any[]> {
  const clientId = Deno.env.get("IGDB_CLIENT");
  if (!clientId) throw new Error("IGDB_CLIENT no configurada");

  const exec = async (token: string) =>
    await fetchWithTimeout(`https://api.igdb.com/v4/${endpoint}`, {
      method: "POST",
      headers: {
        "Client-ID": clientId,
        Authorization: `Bearer ${token}`,
        "Content-Type": "text/plain",
      },
      body,
    });

  let token = await getTwitchToken();
  let res = await exec(token);
  if (res.status === 401) {
    token = await getTwitchToken(true);
    res = await exec(token);
  }
  if (!res.ok) {
    throw new Error(`IGDB ${endpoint} error: ${res.status}`);
  }
  const json = await res.json();
  return Array.isArray(json) ? json : [];
}

// --- Helpers ---
async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = REQUEST_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function normalizeIgdbImage(
  url: string | undefined | null,
  size: "t_cover_big" | "t_1080p",
): string | null {
  if (!url) return null;
  const withProtocol = url.startsWith("//") ? `https:${url}` : url;
  return withProtocol
    .replace(/^http:/i, "https:")
    .replace(/\/t_[a-z0-9_]+\//i, `/${size}/`);
}

function unixToIsoDate(ts: number | undefined | null): string | null {
  if (typeof ts !== "number" || !Number.isFinite(ts)) return null;
  return new Date(ts * 1000).toISOString().split("T")[0];
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) =>
      String.fromCharCode(parseInt(hex, 16))
    );
}

function stripHtml(text: string | null | undefined): string | null {
  if (!text) return null;
  const cleaned = decodeHtmlEntities(
    text
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/p>/gi, "\n")
      .replace(/<[^>]*>/g, ""),
  )
    .replace(/\r/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return cleaned || null;
}

function cleanText(text: string | null | undefined): string | null {
  if (!text) return null;
  const trimmed = text.trim();
  return trimmed || null;
}

function formatAniListDate(
  d: { year?: number | null; month?: number | null; day?: number | null } | null,
): string | null {
  if (!d?.year) return null;
  const y = String(d.year).padStart(4, "0");
  const m = String(d.month || 1).padStart(2, "0");
  const day = String(d.day || 1).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function extractNumericId(externalId: string, prefixPattern: RegExp): number {
  const cleaned = externalId.replace(prefixPattern, "").replace(/-anime$/, "");
  const parsed = parseInt(cleaned, 10);
  if (!Number.isFinite(parsed) || parsed <= 0 || String(parsed) !== cleaned) {
    throw new Error(`ID numérico inválido: ${externalId}`);
  }
  return parsed;
}

// --- 1. Games (IGDB) ---
async function fetchGameDetails(externalId: string): Promise<MediaDetailsData | null> {
  const igdbId = extractNumericId(externalId, /^game-/);

  const gameQuery = `
    fields name, summary, involved_companies.company.name, first_release_date,
           cover.url, artworks.url, screenshots.url,
           game_modes.name, genres.name, platforms.name,
           aggregated_rating, rating,
           dlcs.id, dlcs.name, dlcs.cover.url, dlcs.first_release_date,
           expansions.id, expansions.name, expansions.cover.url, expansions.first_release_date,
           standalone_expansions.id, standalone_expansions.name, standalone_expansions.cover.url, standalone_expansions.first_release_date,
           parent_game.id, parent_game.name, parent_game.cover.url, parent_game.first_release_date,
           remakes.id, remakes.name, remakes.cover.url, remakes.first_release_date,
           remasters.id, remasters.name, remasters.cover.url, remasters.first_release_date,
           ports.id, ports.name, ports.cover.url, ports.first_release_date,
           franchises.id, franchises.name;
    where id = ${igdbId};
    limit 1;
  `;

  const ttbQuery = `
    fields game_id, hastily, normally, completely, count;
    where game_id = ${igdbId};
    limit 1;
  `;

  const [games, ttbRows] = await Promise.all([
    igdbPost("games", gameQuery),
    igdbPost("game_time_to_beats", ttbQuery).catch((err) => {
      console.warn("IGDB game_time_to_beats error:", err);
      return [];
    }),
  ]);

  const game = games[0];
  if (!game) return null;

  const ttb = ttbRows[0] || null;
  const toHours = (sec: number | undefined | null): number | null =>
    typeof sec === "number" && sec > 0 ? Math.round(sec / 3600) : null;

  const normallyHours = toHours(ttb?.normally);
  const completelyHours = toHours(ttb?.completely);
  const hastilyHours = toHours(ttb?.hastily);
  const primaryHours = normallyHours ?? completelyHours ?? hastilyHours ?? 0;

  // Build deduplicated DLCs/expansions list
  const dlcsMap = new Map<string, DlcItem>();
  const addDlcs = (
    list: any[] | undefined,
    dlcType: DlcItem["dlc_type"],
  ) => {
    for (const d of list || []) {
      if (!d?.id || !d?.name) continue;
      const extId = `game-${d.id}`;
      if (!dlcsMap.has(extId)) {
        dlcsMap.set(extId, {
          external_id: extId,
          title: d.name,
          cover_url: normalizeIgdbImage(d.cover?.url, "t_cover_big"),
          release_date: unixToIsoDate(d.first_release_date),
          dlc_type: dlcType,
        });
      }
    }
  };
  addDlcs(game.dlcs, "dlc");
  addDlcs(game.expansions, "expansion");
  addDlcs(game.standalone_expansions, "expansion");

  // Build deduplicated relations list
  const relationsMap = new Map<string, RelationItem>();
  const addRelation = (
    item: any,
    relationType: RelationItem["relation_type"],
  ) => {
    if (!item?.id || !item?.name || item.id === igdbId) return;
    const extId = `game-${item.id}`;
    if (dlcsMap.has(extId) || relationsMap.has(extId)) return;
    relationsMap.set(extId, {
      provider: "igdb",
      external_id: extId,
      type: "game",
      title: item.name,
      cover_url: normalizeIgdbImage(item.cover?.url, "t_cover_big"),
      release_date: unixToIsoDate(item.first_release_date),
      relation_type: relationType,
    });
  };

  if (game.parent_game) addRelation(game.parent_game, "same_franchise");
  for (const r of game.remakes || []) addRelation(r, "remake");
  for (const r of game.remasters || []) addRelation(r, "remake");
  for (const p of game.ports || []) addRelation(p, "remake");

  // Limited franchise sibling lookup
  const franchiseIds: number[] = (game.franchises || [])
    .map((f: any) => f?.id)
    .filter((id: unknown): id is number => typeof id === "number")
    .slice(0, 3);

  if (franchiseIds.length > 0) {
    try {
      const franchiseGames = await igdbPost(
        "games",
        `
          fields id, name, cover.url, first_release_date;
          where franchises = (${franchiseIds.join(",")}) & id != ${igdbId};
          sort first_release_date desc;
          limit 10;
        `,
      );
      for (const fg of franchiseGames) {
        addRelation(fg, "same_franchise");
      }
    } catch (err) {
      console.warn("IGDB franchise lookup error:", err);
    }
  }

  const releaseDate = unixToIsoDate(game.first_release_date);
  const year = releaseDate ? releaseDate.slice(0, 4) : "";
  const ratingRaw = game.aggregated_rating ?? game.rating ?? null;
  const rating =
    typeof ratingRaw === "number" ? Math.round(ratingRaw) / 10 : null;
  const backdropSource = game.artworks?.[0]?.url || game.screenshots?.[0]?.url;

  return {
    provider: "igdb",
    id: `game-${game.id}`,
    title: game.name,
    description: cleanText(game.summary),
    cover_url: normalizeIgdbImage(game.cover?.url, "t_cover_big"),
    backdrop_url: normalizeIgdbImage(backdropSource, "t_1080p"),
    metadata: {
      creator: game.involved_companies?.[0]?.company?.name || null,
      extra_info: year || "Videojuego",
      total_prog: primaryHours,
      rating,
      release_date: releaseDate,
      genres: (game.genres || []).map((g: any) => g.name).filter(Boolean),
      platforms: (game.platforms || []).map((p: any) => p.name).filter(Boolean),
      game_modes: (game.game_modes || []).map((m: any) => m.name).filter(Boolean),
      time_to_beat: {
        normally_hours: normallyHours,
        completely_hours: completelyHours,
        hastily_hours: hastilyHours,
      },
    },
    dlcs: Array.from(dlcsMap.values()),
    relations: Array.from(relationsMap.values()),
  };
}

function mapTmdbWatchProviders(
  resultsEs: any,
  inTheaters = false,
  theatricalDate: string | null = null,
): WatchProvidersEs {
  const mapList = (items: any[]): WatchProviderItem[] => {
    if (!Array.isArray(items)) return [];
    const seen = new Set<number>();
    const mapped: WatchProviderItem[] = [];
    for (const p of items) {
      if (
        typeof p?.provider_id !== "number" ||
        !p?.provider_name ||
        !p?.logo_path
      ) {
        continue;
      }
      if (seen.has(p.provider_id)) continue;
      seen.add(p.provider_id);
      mapped.push({
        provider_id: p.provider_id,
        provider_name: String(p.provider_name),
        logo_url: `https://image.tmdb.org/t/p/w92${p.logo_path}`,
      });
    }
    return mapped;
  };

  const freeCombined = [
    ...(Array.isArray(resultsEs?.free) ? resultsEs.free : []),
    ...(Array.isArray(resultsEs?.ads) ? resultsEs.ads : []),
  ];

  return {
    link:
      typeof resultsEs?.link === "string" && resultsEs.link
        ? resultsEs.link
        : null,
    flatrate: mapList(resultsEs?.flatrate),
    free: mapList(freeCombined),
    rent: mapList(resultsEs?.rent),
    buy: mapList(resultsEs?.buy),
    in_theaters: inTheaters,
    theatrical_release_date: theatricalDate,
  };
}

function parseDateOnlyUtcMs(isoDate: string): number | null {
  const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function detectMovieTheatricalEs(
  releaseDatesResults: any,
  hasFlatrate: boolean,
): { inTheaters: boolean; theatricalReleaseDate: string | null } {
  if (!Array.isArray(releaseDatesResults)) {
    return { inTheaters: false, theatricalReleaseDate: null };
  }

  const esEntry = releaseDatesResults.find((r: any) => r?.iso_3166_1 === "ES");
  const esDates: any[] = Array.isArray(esEntry?.release_dates)
    ? esEntry.release_dates
    : [];

  const now = new Date();
  const todayMs = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate(),
  );
  const MS_PER_DAY = 86_400_000;
  const maxCutoffMs = todayMs + 7 * MS_PER_DAY;

  const candidates: Array<{ dateStr: string; dateMs: number }> = [];
  for (const item of esDates) {
    if (item?.type !== 3 && item?.type !== 2) continue;
    const dateStr = formatIsoDateOnly(item?.release_date);
    if (!dateStr) continue;
    const dateMs = parseDateOnlyUtcMs(dateStr);
    if (dateMs === null) continue;
    candidates.push({ dateStr, dateMs });
  }

  if (candidates.length === 0) {
    return { inTheaters: false, theatricalReleaseDate: null };
  }

  const withinWindow = candidates
    .filter((c) => c.dateMs <= maxCutoffMs)
    .sort((a, b) => b.dateMs - a.dateMs);

  let chosen = withinWindow[0] ?? null;
  if (!chosen) {
    const upcoming = candidates
      .filter((c) => c.dateMs > maxCutoffMs)
      .sort((a, b) => a.dateMs - b.dateMs);
    chosen = upcoming[0] ?? null;
  }

  if (!chosen) {
    return { inTheaters: false, theatricalReleaseDate: null };
  }

  const daysSinceRelease = (todayMs - chosen.dateMs) / MS_PER_DAY;
  const inTheaters =
    !hasFlatrate && daysSinceRelease >= 0 && daysSinceRelease <= 100;

  return {
    inTheaters,
    theatricalReleaseDate: chosen.dateStr,
  };
}

// --- 2. Shows (TMDB) ---
async function fetchShowDetails(
  externalId: string,
  seasonNumber?: number,
): Promise<MediaDetailsData | null> {
  const apiKey = Deno.env.get("TMDB_API");
  if (!apiKey) throw new Error("Variable TMDB_API no configurada");

  const tmdbId = extractNumericId(externalId, /^show-/);

  if (seasonNumber !== undefined && seasonNumber !== null) {
    const [esRes, showRes] = await Promise.all([
      fetchWithTimeout(
        `https://api.themoviedb.org/3/tv/${tmdbId}/season/${seasonNumber}?api_key=${apiKey}&language=es-ES`,
      ),
      fetchWithTimeout(
        `https://api.themoviedb.org/3/tv/${tmdbId}?api_key=${apiKey}&language=es-ES`,
      ),
    ]);
    if (!esRes.ok) throw new Error(`TMDB Season error: ${esRes.status}`);
    const seasonEs = await esRes.json();
    const showEs = showRes.ok ? await showRes.json() : null;

    const esEpisodes = Array.isArray(seasonEs.episodes) ? seasonEs.episodes : [];
    const needsEn =
      !cleanText(seasonEs.overview) ||
      esEpisodes.some((e: any) => !cleanText(e.overview) || !cleanText(e.name));

    let seasonEn: any = null;
    if (needsEn) {
      try {
        const enRes = await fetchWithTimeout(
          `https://api.themoviedb.org/3/tv/${tmdbId}/season/${seasonNumber}?api_key=${apiKey}&language=en-US`,
        );
        if (enRes.ok) seasonEn = await enRes.json();
      } catch (err) {
        console.warn("TMDB season en-US fallback failed:", err);
      }
    }

    const enEpByNum = new Map<number, any>();
    for (const e of seasonEn?.episodes || []) {
      enEpByNum.set(e.episode_number, e);
    }

    const episodes: EpisodeItem[] = esEpisodes.map((e: any) => {
      const enEp = enEpByNum.get(e.episode_number);
      return {
        id: e.id,
        external_id: `ep/${e.id}`,
        episode_number: e.episode_number,
        title:
          cleanText(e.name) ||
          cleanText(enEp?.name) ||
          `Episodio ${e.episode_number}`,
        overview: cleanText(e.overview) || cleanText(enEp?.overview) || null,
        still_path: e.still_path || null,
        vote_average:
          typeof e.vote_average === "number" ? e.vote_average : null,
        air_date: e.air_date || null,
        runtime: typeof e.runtime === "number" ? e.runtime : null,
      };
    });

    return {
      provider: "tmdb",
      id: `show-${tmdbId}-s${seasonNumber}`,
      title:
        cleanText(seasonEs.name) ||
        cleanText(seasonEn?.name) ||
        `Temporada ${seasonNumber}`,
      description:
        cleanText(seasonEs.overview) || cleanText(seasonEn?.overview) || null,
      cover_url: seasonEs.poster_path
        ? `https://image.tmdb.org/t/p/w500${seasonEs.poster_path}`
        : null,
      backdrop_url: showEs?.backdrop_path
        ? `https://image.tmdb.org/t/p/w1280${showEs.backdrop_path}`
        : null,
      metadata: {
        season_number: seasonEs.season_number,
        air_date: seasonEs.air_date || null,
        episode_count: episodes.length,
      },
      episodes,
    };
  }

  const esRes = await fetchWithTimeout(
    `https://api.themoviedb.org/3/tv/${tmdbId}?api_key=${apiKey}&language=es-ES&append_to_response=recommendations,watch/providers`,
  );
  if (!esRes.ok) throw new Error(`TMDB TV error: ${esRes.status}`);
  const tvEs = await esRes.json();

  let tvEn: any = null;
  if (!cleanText(tvEs.overview) || !cleanText(tvEs.name)) {
    try {
      const enRes = await fetchWithTimeout(
        `https://api.themoviedb.org/3/tv/${tmdbId}?api_key=${apiKey}&language=en-US`,
      );
      if (enRes.ok) tvEn = await enRes.json();
    } catch (err) {
      console.warn("TMDB TV en-US fallback failed:", err);
    }
  }

  const enSeasonsByNum = new Map<number, any>();
  for (const s of tvEn?.seasons || []) {
    enSeasonsByNum.set(s.season_number, s);
  }

  const seasons: SeasonItem[] = (tvEs.seasons || []).map((s: any) => {
    const enS = enSeasonsByNum.get(s.season_number);
    const title =
      cleanText(s.name) || cleanText(enS?.name) || `Temporada ${s.season_number}`;
    return {
      id: s.id,
      external_id: `season/${s.id}`,
      name: title,
      title,
      overview: cleanText(s.overview) || cleanText(enS?.overview) || null,
      season_number: s.season_number,
      episode_count: s.episode_count ?? 0,
      air_date: s.air_date || null,
      poster_path: s.poster_path || null,
      cover_url: s.poster_path
        ? `https://image.tmdb.org/t/p/w500${s.poster_path}`
        : null,
    };
  });

  const relations: RelationItem[] = (tvEs.recommendations?.results || [])
    .slice(0, 8)
    .map((r: any) => ({
      provider: "tmdb" as const,
      external_id: `show-${r.id}`,
      type: "show" as const,
      title: cleanText(r.name) || cleanText(r.original_name) || "Sin título",
      cover_url: r.poster_path
        ? `https://image.tmdb.org/t/p/w500${r.poster_path}`
        : null,
      release_date: r.first_air_date || null,
      relation_type: "recommendation" as const,
    }));

  const year = tvEs.first_air_date ? tvEs.first_air_date.slice(0, 4) : "";

  const watchProvidersEs = mapTmdbWatchProviders(
    tvEs["watch/providers"]?.results?.ES,
  );

  return {
    provider: "tmdb",
    id: `show-${tvEs.id}`,
    title:
      cleanText(tvEs.name) ||
      cleanText(tvEn?.name) ||
      cleanText(tvEs.original_name) ||
      "Sin título",
    description:
      cleanText(tvEs.overview) || cleanText(tvEn?.overview) || null,
    cover_url: tvEs.poster_path
      ? `https://image.tmdb.org/t/p/w500${tvEs.poster_path}`
      : null,
    backdrop_url: tvEs.backdrop_path
      ? `https://image.tmdb.org/t/p/w1280${tvEs.backdrop_path}`
      : null,
    metadata: {
      creator: tvEs.networks?.[0]?.name || "Serie de TV",
      extra_info: year || "Serie de TV",
      total_prog: tvEs.number_of_episodes ?? 0,
      total_seasons: tvEs.number_of_seasons ?? seasons.length,
      total_episodes: tvEs.number_of_episodes ?? 0,
      episode_run_time: tvEs.episode_run_time?.[0] ?? null,
      release_date: tvEs.first_air_date || null,
      release_status: tvEs.status || null,
      rating:
        typeof tvEs.vote_average === "number" && tvEs.vote_average > 0
          ? Math.round(tvEs.vote_average * 10) / 10
          : null,
      genres: (tvEs.genres || []).map((g: any) => g.name).filter(Boolean),
    },
    seasons,
    relations,
    watch_providers_es: watchProvidersEs,
  };
}

// --- 3. Movies (TMDB) ---
async function fetchMovieDetails(externalId: string): Promise<MediaDetailsData | null> {
  const apiKey = Deno.env.get("TMDB_API");
  if (!apiKey) throw new Error("Variable TMDB_API no configurada");

  const tmdbId = extractNumericId(externalId, /^movie-/);

  const esRes = await fetchWithTimeout(
    `https://api.themoviedb.org/3/movie/${tmdbId}?api_key=${apiKey}&language=es-ES&append_to_response=recommendations,watch/providers,release_dates`,
  );
  if (!esRes.ok) {
    if (esRes.status === 404) return null;
    throw new Error(`TMDB Movie error: ${esRes.status}`);
  }
  const movieEs = await esRes.json();

  let movieEn: any = null;
  if (!cleanText(movieEs.overview) || !cleanText(movieEs.title)) {
    try {
      const enRes = await fetchWithTimeout(
        `https://api.themoviedb.org/3/movie/${tmdbId}?api_key=${apiKey}&language=en-US`,
      );
      if (enRes.ok) movieEn = await enRes.json();
    } catch (err) {
      console.warn("TMDB movie en-US fallback failed:", err);
    }
  }

  const relationsMap = new Map<string, RelationItem>();

  // Saga / Collection relations
  if (movieEs.belongs_to_collection?.id) {
    try {
      const colRes = await fetchWithTimeout(
        `https://api.themoviedb.org/3/collection/${movieEs.belongs_to_collection.id}?api_key=${apiKey}&language=es-ES`,
      );
      if (colRes.ok) {
        const collection = await colRes.json();
        const parts = (collection?.parts || [])
          .filter((p: any) => p?.id && p.id !== tmdbId)
          .sort((a: any, b: any) =>
            String(a.release_date || "9999").localeCompare(
              String(b.release_date || "9999"),
            )
          );
        for (const p of parts) {
          const extId = `movie-${p.id}`;
          relationsMap.set(extId, {
            provider: "tmdb",
            external_id: extId,
            type: "movie",
            title: cleanText(p.title) || cleanText(p.original_title) || "Sin título",
            cover_url: p.poster_path
              ? `https://image.tmdb.org/t/p/w500${p.poster_path}`
              : null,
            release_date: p.release_date || null,
            relation_type: "same_franchise",
          });
        }
      }
    } catch (err) {
      console.warn("TMDB collection fetch error:", err);
    }
  }

  // Recommendations
  for (const r of (movieEs.recommendations?.results || []).slice(0, 8)) {
    if (!r?.id || r.id === tmdbId) continue;
    const extId = `movie-${r.id}`;
    if (!relationsMap.has(extId)) {
      relationsMap.set(extId, {
        provider: "tmdb",
        external_id: extId,
        type: "movie",
        title: cleanText(r.title) || cleanText(r.original_title) || "Sin título",
        cover_url: r.poster_path
          ? `https://image.tmdb.org/t/p/w500${r.poster_path}`
          : null,
        release_date: r.release_date || null,
        relation_type: "recommendation",
      });
    }
  }

  const year = movieEs.release_date ? movieEs.release_date.slice(0, 4) : "";
  const baseProviders = mapTmdbWatchProviders(
    movieEs["watch/providers"]?.results?.ES,
  );
  const { inTheaters, theatricalReleaseDate } = detectMovieTheatricalEs(
    movieEs.release_dates?.results,
    baseProviders.flatrate.length > 0,
  );
  const watchProvidersEs: WatchProvidersEs = {
    ...baseProviders,
    in_theaters: inTheaters,
    theatrical_release_date: theatricalReleaseDate,
  };

  return {
    provider: "tmdb",
    id: `movie-${movieEs.id}`,
    title:
      cleanText(movieEs.title) ||
      cleanText(movieEn?.title) ||
      cleanText(movieEs.original_title) ||
      "Sin título",
    description:
      cleanText(movieEs.overview) || cleanText(movieEn?.overview) || null,
    cover_url: movieEs.poster_path
      ? `https://image.tmdb.org/t/p/w500${movieEs.poster_path}`
      : null,
    backdrop_url: movieEs.backdrop_path
      ? `https://image.tmdb.org/t/p/w1280${movieEs.backdrop_path}`
      : null,
    metadata: {
      creator: movieEs.production_companies?.[0]?.name || "Película",
      extra_info: year || "Película",
      total_prog: movieEs.runtime ?? 0,
      runtime: movieEs.runtime ?? null,
      release_date: movieEs.release_date || null,
      release_status: movieEs.status || null,
      collection_name: movieEs.belongs_to_collection?.name || null,
      rating:
        typeof movieEs.vote_average === "number" && movieEs.vote_average > 0
          ? Math.round(movieEs.vote_average * 10) / 10
          : null,
      genres: (movieEs.genres || []).map((g: any) => g.name).filter(Boolean),
    },
    relations: Array.from(relationsMap.values()),
    watch_providers_es: watchProvidersEs,
  };
}

// --- MangaDex & Open Library chapter helpers ---
const MANGADEX_LANG_PRIORITY: Record<string, number> = {
  es: 3,
  "es-la": 2,
  en: 1,
};

function normalizeTitle(value: string | null | undefined): string {
  if (!value) return "";
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function formatIsoDateOnly(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const match = raw.trim().match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : null;
}

function parseVolumeNumber(raw: unknown): number | null {
  if (raw === null || raw === undefined) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;
  const parsed = parseInt(trimmed, 10);
  return Number.isFinite(parsed) && parsed > 0 && parsed < 10000
    ? parsed
    : null;
}

function scoreTitleMatch(candidateRaw: string, targets: string[]): number {
  const candidate = normalizeTitle(candidateRaw);
  if (!candidate) return 0;
  let best = 0;
  for (const target of targets) {
    if (!target) continue;
    if (candidate === target) return 100;
    const minLen = Math.min(candidate.length, target.length);
    const maxLen = Math.max(candidate.length, target.length);
    if (minLen >= 4 && (candidate.includes(target) || target.includes(candidate))) {
      best = Math.max(best, 60 + Math.round((minLen / maxLen) * 20));
      continue;
    }
    const cTokens = new Set(candidate.split(" ").filter(Boolean));
    const tTokens = new Set(target.split(" ").filter(Boolean));
    if (cTokens.size > 0 && tTokens.size > 0) {
      let overlap = 0;
      for (const tok of cTokens) {
        if (tTokens.has(tok)) overlap++;
      }
      if (overlap > 0) {
        const dice = (2 * overlap) / (cTokens.size + tTokens.size);
        best = Math.max(best, Math.round(dice * 65));
      }
    }
  }
  return best;
}

function scoreMangaDexCandidate(manga: any, targets: string[]): number {
  const attrs = manga?.attributes;
  if (!attrs) return 0;

  let best = 0;
  const titleObj = attrs.title && typeof attrs.title === "object"
    ? (attrs.title as Record<string, unknown>)
    : {};

  for (const key of ["en", "ja-ro"]) {
    const val = titleObj[key];
    if (typeof val === "string") {
      best = Math.max(best, scoreTitleMatch(val, targets));
    }
  }

  if (Array.isArray(attrs.altTitles)) {
    for (const altObj of attrs.altTitles) {
      if (!altObj || typeof altObj !== "object") continue;
      for (const val of Object.values(altObj as Record<string, unknown>)) {
        if (typeof val === "string") {
          const s = scoreTitleMatch(val, targets);
          best = Math.max(best, s === 100 ? 90 : Math.max(0, s - 8));
        }
      }
    }
  }

  for (const [key, val] of Object.entries(titleObj)) {
    if (key === "en" || key === "ja-ro") continue;
    if (typeof val === "string") {
      const s = scoreTitleMatch(val, targets);
      best = Math.max(best, s === 100 ? 85 : Math.max(0, s - 10));
    }
  }

  return best;
}

async function fetchMangaDexChapters(titles: {
  english?: string | null;
  romaji?: string | null;
  native?: string | null;
}): Promise<MangaDexChaptersResult | null> {
  const deadline = Date.now() + MANGADEX_TOTAL_BUDGET_MS;
  const rawQueries: string[] = [];
  for (const t of [titles.english, titles.romaji, titles.native]) {
    const cleaned = cleanText(t);
    if (cleaned && !rawQueries.some((q) => normalizeTitle(q) === normalizeTitle(cleaned))) {
      rawQueries.push(cleaned);
    }
  }
  if (rawQueries.length === 0) return null;

  const normalizedTargets = rawQueries.map((q) => normalizeTitle(q)).filter(Boolean);
  const headers = { "User-Agent": EXTERNAL_USER_AGENT, Accept: "application/json" };

  let bestId: string | null = null;
  let bestScore = 0;

  for (const queryTitle of rawQueries.slice(0, 2)) {
    if (Date.now() >= deadline) break;
    const searchUrl =
      `${MANGADEX_API_BASE}/manga?title=${encodeURIComponent(queryTitle)}&limit=5&order[relevance]=desc`;
    let res: Response;
    try {
      res = await fetchWithTimeout(searchUrl, { headers }, EXTERNAL_API_TIMEOUT_MS);
    } catch (err) {
      console.warn(`MangaDex search failed for "${queryTitle}":`, err);
      continue;
    }
    if (!res.ok) continue;

    const json = await res.json();
    const candidates: any[] = Array.isArray(json?.data) ? json.data : [];
    for (const candidate of candidates) {
      if (!candidate?.id || typeof candidate.id !== "string") continue;
      const score = scoreMangaDexCandidate(candidate, normalizedTargets);
      if (score > bestScore) {
        bestScore = score;
        bestId = candidate.id;
      }
    }
    if (bestScore >= 85) break;
  }

  if (!bestId || bestScore < 45) return null;

  const merged = new Map<
    number,
    {
      chapter_number: number;
      title: string | null;
      titlePriority: number;
      volume_number: number | null;
      volumePriority: number;
      release_date: string | null;
      datePriority: number;
    }
  >();

  let offset = 0;
  for (let pageIdx = 0; pageIdx < MANGADEX_MAX_PAGES; pageIdx++) {
    if (Date.now() >= deadline) break;
    const feedUrl =
      `${MANGADEX_API_BASE}/manga/${encodeURIComponent(bestId)}/feed` +
      `?translatedLanguage[]=es&translatedLanguage[]=es-la&translatedLanguage[]=en` +
      `&order[chapter]=asc&limit=${MANGADEX_PAGE_LIMIT}&offset=${offset}&includeEmptyPages=0`;

    let res: Response;
    try {
      res = await fetchWithTimeout(feedUrl, { headers }, EXTERNAL_API_TIMEOUT_MS);
    } catch (err) {
      console.warn(`MangaDex feed failed at offset ${offset} for ${bestId}:`, err);
      break;
    }
    if (!res.ok) break;

    const page = await res.json();
    const batch: any[] = Array.isArray(page?.data) ? page.data : [];
    if (batch.length === 0) break;

    for (const item of batch) {
      const attrs = item?.attributes;
      if (!attrs) continue;
      const rawCh = attrs.chapter;
      if (rawCh === null || rawCh === undefined || String(rawCh).trim() === "") {
        continue;
      }
      const parsedCh = parseFloat(String(rawCh).trim());
      if (!Number.isFinite(parsedCh) || parsedCh < 0 || parsedCh >= 100000) {
        continue;
      }
      const chNum = Math.round(parsedCh * 100) / 100;
      const lang = typeof attrs.translatedLanguage === "string"
        ? attrs.translatedLanguage.toLowerCase()
        : "";
      const langPriority = MANGADEX_LANG_PRIORITY[lang] ?? 0;
      const chTitle = cleanText(typeof attrs.title === "string" ? attrs.title : null);
      const volNum = parseVolumeNumber(attrs.volume);
      const relDate = formatIsoDateOnly(attrs.publishAt);

      const existing = merged.get(chNum);
      if (!existing) {
        merged.set(chNum, {
          chapter_number: chNum,
          title: chTitle,
          titlePriority: chTitle ? langPriority : -1,
          volume_number: volNum,
          volumePriority: volNum !== null ? langPriority : -1,
          release_date: relDate,
          datePriority: relDate !== null ? langPriority : -1,
        });
        continue;
      }

      if (chTitle && (existing.title === null || langPriority > existing.titlePriority)) {
        existing.title = chTitle;
        existing.titlePriority = langPriority;
      }
      if (volNum !== null && (existing.volume_number === null || langPriority > existing.volumePriority)) {
        existing.volume_number = volNum;
        existing.volumePriority = langPriority;
      }
      if (
        relDate !== null &&
        (existing.release_date === null ||
          langPriority > existing.datePriority ||
          (langPriority === existing.datePriority && relDate < existing.release_date))
      ) {
        existing.release_date = relDate;
        existing.datePriority = langPriority;
      }
    }

    offset += batch.length;
    const total = typeof page?.total === "number" ? page.total : 0;
    if (batch.length < MANGADEX_PAGE_LIMIT || (total > 0 && offset >= total)) {
      break;
    }
  }

  if (merged.size === 0) return null;

  const chapters: ChapterItem[] = Array.from(merged.values())
    .sort((a, b) => a.chapter_number - b.chapter_number)
    .slice(0, MAX_CHAPTER_ITEMS)
    .map((entry) => ({
      chapter_number: entry.chapter_number,
      volume_number: entry.volume_number,
      title: entry.title || `Capítulo ${entry.chapter_number}`,
      release_date: entry.release_date,
    }));

  return { mangadexId: bestId, chapters };
}

function parseOpenLibraryToc(rawToc: unknown): ChapterItem[] {
  if (!Array.isArray(rawToc) || rawToc.length === 0) return [];
  const titles: string[] = [];

  for (const entry of rawToc) {
    let title: string | null = null;
    if (typeof entry === "string") {
      title = cleanText(entry);
    } else if (entry && typeof entry === "object") {
      const obj = entry as Record<string, unknown>;
      const rawTitle = typeof obj.title === "string" ? cleanText(obj.title) : null;
      const rawLabel = typeof obj.label === "string" ? cleanText(obj.label) : null;
      const rawValue = typeof obj.value === "string" ? cleanText(obj.value) : null;
      if (rawLabel && rawTitle) {
        title = rawTitle.toLowerCase().startsWith(rawLabel.toLowerCase())
          ? rawTitle
          : `${rawLabel}: ${rawTitle}`;
      } else {
        title = rawTitle || rawLabel || rawValue;
      }
    }
    if (title) titles.push(title);
  }

  if (titles.length === 0) return [];
  return titles.slice(0, MAX_CHAPTER_ITEMS).map((title, idx) => ({
    chapter_number: idx + 1,
    volume_number: null,
    title,
    release_date: null,
  }));
}

function extractBestTocFromEditions(entries: unknown): ChapterItem[] {
  if (!Array.isArray(entries)) return [];
  let best: ChapterItem[] = [];
  for (const edition of entries) {
    const parsed = parseOpenLibraryToc((edition as any)?.table_of_contents);
    if (parsed.length > best.length) {
      best = parsed;
    }
  }
  return best;
}

async function fetchOpenLibraryWorkToc(cleanWorkId: string): Promise<ChapterItem[]> {
  if (!cleanWorkId) return [];
  const headers = { "User-Agent": EXTERNAL_USER_AGENT, Accept: "application/json" };
  try {
    const res = await fetchWithTimeout(
      `https://openlibrary.org/works/${encodeURIComponent(cleanWorkId)}/editions.json?limit=15`,
      { headers },
      EXTERNAL_API_TIMEOUT_MS,
    );
    if (!res.ok) return [];
    const data = await res.json();
    return extractBestTocFromEditions(data?.entries);
  } catch (err) {
    console.warn(`Open Library editions TOC failed for ${cleanWorkId}:`, err);
    return [];
  }
}

async function fetchOpenLibraryTocByIsbnOrTitle(
  isbn?: string | null,
  title?: string | null,
): Promise<ChapterItem[]> {
  const headers = { "User-Agent": EXTERNAL_USER_AGENT, Accept: "application/json" };
  const cleanIsbn = typeof isbn === "string" ? isbn.replace(/[^0-9Xx]/g, "") : "";

  if (cleanIsbn) {
    try {
      const res = await fetchWithTimeout(
        `https://openlibrary.org/isbn/${encodeURIComponent(cleanIsbn)}.json`,
        { headers },
        EXTERNAL_API_TIMEOUT_MS,
      );
      if (res.ok) {
        const edition = await res.json();
        const directToc = parseOpenLibraryToc(edition?.table_of_contents);
        if (directToc.length > 0) return directToc;
        const workKey = edition?.works?.[0]?.key;
        if (typeof workKey === "string") {
          const workId = workKey.replace(/^\/works\//, "");
          const workToc = await fetchOpenLibraryWorkToc(workId);
          if (workToc.length > 0) return workToc;
        }
      }
    } catch (err) {
      console.warn(`Open Library ISBN TOC failed for ${cleanIsbn}:`, err);
    }
  }

  const cleanTitle = cleanText(title);
  if (cleanTitle) {
    try {
      const res = await fetchWithTimeout(
        `https://openlibrary.org/search.json?title=${encodeURIComponent(cleanTitle)}&limit=3`,
        { headers },
        EXTERNAL_API_TIMEOUT_MS,
      );
      if (res.ok) {
        const data = await res.json();
        const docs: any[] = Array.isArray(data?.docs) ? data.docs : [];
        for (const doc of docs) {
          const docKey = typeof doc?.key === "string" ? doc.key : "";
          const workId = docKey.replace(/^\/works\//, "");
          if (!workId) continue;
          const workToc = await fetchOpenLibraryWorkToc(workId);
          if (workToc.length > 0) return workToc;
        }
      }
    } catch (err) {
      console.warn(`Open Library search TOC failed for "${cleanTitle}":`, err);
    }
  }

  return [];
}

// --- 4. Anime & Manga (AniList) ---
const ANILIST_RELATION_MAP: Record<string, RelationItem["relation_type"]> = {
  SEQUEL: "sequel",
  PREQUEL: "prequel",
  SIDE_STORY: "spinoff",
  SPIN_OFF: "spinoff",
  OVA: "spinoff",
  SPECIAL: "spinoff",
  ADAPTATION: "adaptation",
};

const ANILIST_CHAIN_ALLOWED_FORMATS = new Set([
  "TV",
  "TV_SHORT",
  "ONA",
  "MOVIE",
]);
const ANILIST_CHAIN_FORMAT_PRIORITY: Record<string, number> = {
  TV: 0,
  TV_SHORT: 1,
  ONA: 2,
  MOVIE: 3,
};
const ANILIST_CHAIN_MAX_ITEMS = 12;
const ANILIST_CHAIN_REQUEST_TIMEOUT_MS = 4500;
const ANILIST_CHAIN_TOTAL_BUDGET_MS = 12000;

function pickNextAniListSequelId(
  media: any,
  visited: Set<number>,
): number | null {
  const candidates: Array<{ id: number; date: string; formatRank: number }> = [];
  for (const edge of media?.relations?.edges || []) {
    if (edge?.relationType !== "SEQUEL") continue;
    const node = edge?.node;
    if (!node || node.type !== "ANIME" || typeof node.id !== "number") continue;
    if (visited.has(node.id)) continue;
    if (!ANILIST_CHAIN_ALLOWED_FORMATS.has(node.format)) continue;
    candidates.push({
      id: node.id,
      date: formatAniListDate(node.startDate) || "9999-99-99",
      formatRank: ANILIST_CHAIN_FORMAT_PRIORITY[node.format] ?? 9,
    });
  }
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => {
    const dateDiff = a.date.localeCompare(b.date);
    if (dateDiff !== 0) return dateDiff;
    return a.formatRank - b.formatRank;
  });
  return candidates[0].id;
}

async function fetchAniListAnimeChain(
  startId: number,
  initialMedia?: any,
): Promise<any[]> {
  const chainGqlQuery = `
    query ($id: Int) {
      Media(id: $id, type: ANIME) {
        id
        type
        format
        status
        title { romaji english native }
        description(asHtml: false)
        coverImage { extraLarge large }
        episodes
        duration
        startDate { year month day }
        nextAiringEpisode { episode airingAt }
        relations {
          edges {
            relationType(version: 2)
            node {
              id
              type
              format
              startDate { year month day }
            }
          }
        }
      }
    }
  `;

  const fetchNode = async (id: number, timeoutMs: number): Promise<any | null> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch("https://graphql.anilist.co", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ query: chainGqlQuery, variables: { id } }),
        signal: controller.signal,
      });
      if (!res.ok) {
        console.warn(`AniList chain fetch failed for ${id}: HTTP ${res.status}`);
        return null;
      }
      const json = await res.json();
      if (json.errors) {
        console.warn(`AniList chain GraphQL error for ${id}:`, json.errors);
        return null;
      }
      return json?.data?.Media ?? null;
    } catch (err) {
      console.warn(`AniList chain request aborted/failed for ${id}:`, err);
      return null;
    } finally {
      clearTimeout(timer);
    }
  };

  const deadline = Date.now() + ANILIST_CHAIN_TOTAL_BUDGET_MS;
  const visited = new Set<number>();
  const chain: any[] = [];
  let nextId: number | null = startId;

  while (nextId !== null && chain.length < ANILIST_CHAIN_MAX_ITEMS) {
    if (visited.has(nextId)) break;
    visited.add(nextId);

    let current: any = null;
    if (chain.length === 0 && initialMedia && initialMedia.id === nextId) {
      current = initialMedia;
    } else {
      const remainingMs = deadline - Date.now();
      if (remainingMs <= 0) break;
      current = await fetchNode(
        nextId,
        Math.min(ANILIST_CHAIN_REQUEST_TIMEOUT_MS, remainingMs),
      );
    }

    if (!current) break;
    chain.push(current);
    nextId = pickNextAniListSequelId(current, visited);
  }

  return chain
    .map((item, idx) => ({
      item,
      idx,
      date: formatAniListDate(item.startDate),
    }))
    .sort((a, b) => {
      if (a.date && b.date && a.date !== b.date) {
        return a.date.localeCompare(b.date);
      }
      if (a.date && !b.date) return -1;
      if (!a.date && b.date) return 1;
      return a.idx - b.idx;
    })
    .map((entry) => entry.item);
}

const ANIME_TMDB_PROVIDERS_TIMEOUT_MS = 4000;

async function fetchAnimeWatchProvidersEs(
  aniMedia: any,
): Promise<WatchProvidersEs | undefined> {
  const apiKey = Deno.env.get("TMDB_API");
  if (!apiKey) return undefined;

  const baseTitle =
    cleanText(aniMedia?.title?.english) || cleanText(aniMedia?.title?.romaji);
  if (!baseTitle) return undefined;

  const deadline = Date.now() + ANIME_TMDB_PROVIDERS_TIMEOUT_MS;
  try {
    const searchRemaining = deadline - Date.now();
    if (searchRemaining <= 0) return undefined;

    const searchUrl =
      `https://api.themoviedb.org/3/search/tv?api_key=${apiKey}` +
      `&query=${encodeURIComponent(baseTitle)}&language=es-ES&page=1`;
    const searchRes = await fetchWithTimeout(searchUrl, {}, searchRemaining);
    if (!searchRes.ok) return undefined;

    const searchJson = await searchRes.json();
    const results: any[] = Array.isArray(searchJson?.results)
      ? searchJson.results
      : [];
    if (results.length === 0) return undefined;

    const targets = [
      aniMedia?.title?.english,
      aniMedia?.title?.romaji,
      aniMedia?.title?.native,
    ]
      .map((t: unknown) => (typeof t === "string" ? normalizeTitle(t) : ""))
      .filter(Boolean);
    const anilistYear: number | null =
      typeof aniMedia?.seasonYear === "number"
        ? aniMedia.seasonYear
        : typeof aniMedia?.startDate?.year === "number"
          ? aniMedia.startDate.year
          : null;

    let bestId: number | null = null;
    let bestScore = 0;

    for (const item of results) {
      if (typeof item?.id !== "number") continue;
      const titleScore = Math.max(
        scoreTitleMatch(typeof item.name === "string" ? item.name : "", targets),
        scoreTitleMatch(
          typeof item.original_name === "string" ? item.original_name : "",
          targets,
        ),
      );
      if (titleScore < 50) continue;

      let score = titleScore;
      const tmdbYear =
        typeof item.first_air_date === "string" &&
        item.first_air_date.length >= 4
          ? parseInt(item.first_air_date.slice(0, 4), 10)
          : null;
      if (anilistYear !== null && tmdbYear !== null && Number.isFinite(tmdbYear)) {
        const diff = Math.abs(anilistYear - tmdbYear);
        if (diff === 0) score += 20;
        else if (diff <= 1) score += 10;
        else if (diff > 3) score -= 20;
      }

      if (Array.isArray(item.genre_ids) && item.genre_ids.length > 0) {
        if (item.genre_ids.includes(16)) score += 15;
        else score -= 15;
      }

      if (score > bestScore) {
        bestScore = score;
        bestId = item.id;
      }
    }

    if (!bestId) return undefined;

    const providersRemaining = deadline - Date.now();
    if (providersRemaining <= 0) return undefined;

    const providersRes = await fetchWithTimeout(
      `https://api.themoviedb.org/3/tv/${bestId}/watch/providers?api_key=${apiKey}`,
      {},
      providersRemaining,
    );
    if (!providersRes.ok) return undefined;

    const providersJson = await providersRes.json();
    return mapTmdbWatchProviders(providersJson?.results?.ES);
  } catch (err) {
    console.warn(`TMDB watch/providers lookup failed for anime-${aniMedia?.id}:`, err);
    return undefined;
  }
}

async function fetchAniListDetails(
  externalId: string,
  mediaKind: "anime" | "manga",
): Promise<MediaDetailsData | null> {
  const anilistId = extractNumericId(
    externalId,
    /^(?:anime-|manga-|show-)/,
  );
  const aniType = mediaKind === "anime" ? "ANIME" : "MANGA";

  const gqlQuery = `
    query ($id: Int, $type: MediaType) {
      Media(id: $id, type: $type) {
        id
        type
        format
        status
        title { romaji english native }
        description(asHtml: false)
        coverImage { extraLarge large }
        bannerImage
        episodes
        chapters
        volumes
        duration
        averageScore
        seasonYear
        startDate { year month day }
        endDate { year month day }
        genres
        nextAiringEpisode { episode airingAt }
        studios(isMain: true) { nodes { name } }
        staff(perPage: 5, sort: [FAVOURITES_DESC]) {
          edges { role node { name { full } } }
        }
        relations {
          edges {
            relationType(version: 2)
            node {
              id
              type
              format
              status
              title { romaji english native }
              coverImage { large }
              startDate { year month day }
            }
          }
        }
      }
    }
  `;

  const res = await fetchWithTimeout("https://graphql.anilist.co", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({
      query: gqlQuery,
      variables: { id: anilistId, type: aniType },
    }),
  });

  if (!res.ok) {
    if (res.status === 404) return null;
    throw new Error(`AniList API error: ${res.status}`);
  }

  const result = await res.json();
  if (result.errors) {
    const isNotFound = result.errors.some((e: any) => e.status === 404);
    if (isNotFound) return null;
    throw new Error(`AniList GraphQL error: ${JSON.stringify(result.errors)}`);
  }

  const m = result?.data?.Media;
  if (!m) return null;

  const relations: RelationItem[] = [];
  const seenRel = new Set<string>();
  for (const edge of m.relations?.edges || []) {
    const mappedType = ANILIST_RELATION_MAP[edge?.relationType];
    const node = edge?.node;
    if (!mappedType || !node?.id) continue;
    const nodeType: "anime" | "manga" =
      node.type === "MANGA" ? "manga" : "anime";
    const extId = `${nodeType}-${node.id}`;
    const dedupKey = `${extId}:${mappedType}`;
    if (seenRel.has(dedupKey)) continue;
    seenRel.add(dedupKey);

    relations.push({
      provider: "anilist",
      external_id: extId,
      type: nodeType,
      title:
        cleanText(node.title?.english) ||
        cleanText(node.title?.romaji) ||
        cleanText(node.title?.native) ||
        "Sin título",
      cover_url: node.coverImage?.large || null,
      release_date: formatAniListDate(node.startDate),
      relation_type: mappedType,
    });
  }

  const startDate = formatAniListDate(m.startDate);
  const year = m.seasonYear ?? m.startDate?.year ?? null;
  const rating =
    typeof m.averageScore === "number" ? m.averageScore / 10 : null;
  const title =
    cleanText(m.title?.english) ||
    cleanText(m.title?.romaji) ||
    cleanText(m.title?.native) ||
    "Sin título";

  if (mediaKind === "anime") {
    const [chain, watchProvidersEs] = await Promise.all([
      fetchAniListAnimeChain(m.id, m),
      fetchAnimeWatchProvidersEs(m),
    ]);
    const orderedChain = chain.length > 0 ? chain : [m];

    const seasons: SeasonItem[] = orderedChain.map((item: any, idx: number) => {
      const seasonNum = idx + 1;
      const isMovie = item.format === "MOVIE";
      const linkTitle =
        cleanText(item.title?.english) ||
        cleanText(item.title?.romaji) ||
        cleanText(item.title?.native) ||
        (isMovie ? `Película ${seasonNum}` : `Temporada ${seasonNum}`);
      const seasonTitle = isMovie ? `Película: ${linkTitle}` : linkTitle;
      const episodeCount = isMovie
        ? 1
        : (item.episodes ??
          (item.nextAiringEpisode
            ? Math.max(0, item.nextAiringEpisode.episode - 1)
            : 0));

      return {
        id: `anilist-anime-${item.id}-s${seasonNum}`,
        external_id: `anilist-anime-${item.id}-s${seasonNum}`,
        name: seasonTitle,
        title: seasonTitle,
        overview: stripHtml(item.description),
        season_number: seasonNum,
        episode_count: episodeCount,
        air_date: formatAniListDate(item.startDate),
        poster_path: null,
        cover_url: item.coverImage?.large || item.coverImage?.extraLarge || null,
      };
    });

    const totalEpisodes = seasons.reduce((sum, s) => sum + s.episode_count, 0);

    return {
      provider: "anilist",
      id: `anime-${m.id}`,
      title,
      description: stripHtml(m.description),
      cover_url: m.coverImage?.extraLarge || m.coverImage?.large || null,
      backdrop_url: m.bannerImage || null,
      metadata: {
        creator: m.studios?.nodes?.[0]?.name || "Estudio de Anime",
        extra_info: year ? `${year} · Anime` : "Anime",
        total_prog: totalEpisodes,
        total_episodes: totalEpisodes,
        total_seasons: seasons.length,
        episodes: totalEpisodes,
        duration: m.duration ?? null,
        format: m.format || null,
        release_date: startDate,
        release_status: m.status || null,
        rating,
        genres: Array.isArray(m.genres) ? m.genres : [],
        next_airing_episode: m.nextAiringEpisode || null,
      },
      seasons,
      relations,
      ...(watchProvidersEs ? { watch_providers_es: watchProvidersEs } : {}),
    };
  }

  const authorEdge =
    (m.staff?.edges || []).find((e: any) => /story/i.test(e?.role || "")) ||
    m.staff?.edges?.[0];

  const mdResult = await fetchMangaDexChapters({
    english: m.title?.english,
    romaji: m.title?.romaji,
    native: m.title?.native,
  }).catch((err) => {
    console.warn(`MangaDex lookup failed for manga-${m.id}:`, err);
    return null;
  });

  const mdChapters = mdResult?.chapters ?? [];
  const usedMangaDex = mdChapters.length > 0;

  let maxMdChapter = 0;
  let maxMdVolume = 0;
  for (const ch of mdChapters) {
    if (ch.chapter_number > maxMdChapter) maxMdChapter = ch.chapter_number;
    if (ch.volume_number !== null && ch.volume_number > maxMdVolume) {
      maxMdVolume = ch.volume_number;
    }
  }

  const anilistChapters = typeof m.chapters === "number" ? m.chapters : null;
  const anilistVolumes = typeof m.volumes === "number" ? m.volumes : null;
  const mdChapterCount =
    maxMdChapter > 0 ? Math.floor(maxMdChapter) : (mdChapters.length || null);
  const mdVolumeCount = maxMdVolume > 0 ? maxMdVolume : null;

  const chaptersCount =
    anilistChapters !== null && mdChapterCount !== null
      ? Math.max(anilistChapters, mdChapterCount)
      : (anilistChapters ?? mdChapterCount);
  const volumesCount =
    anilistVolumes !== null && mdVolumeCount !== null
      ? Math.max(anilistVolumes, mdVolumeCount)
      : (anilistVolumes ?? mdVolumeCount);

  return {
    provider: "anilist",
    id: `manga-${m.id}`,
    title,
    description: stripHtml(m.description),
    cover_url: m.coverImage?.extraLarge || m.coverImage?.large || null,
    backdrop_url: m.bannerImage || null,
    metadata: {
      creator: authorEdge?.node?.name?.full || "Manga",
      extra_info: year ? `${year} · Manga` : "Manga",
      total_prog: chaptersCount ?? 0,
      chapters: chaptersCount,
      volumes: volumesCount,
      volumes_count: volumesCount,
      chapters_count: usedMangaDex ? mdChapters.length : chaptersCount,
      source: usedMangaDex ? "mangadex" : "anilist",
      mangadex_id: mdResult?.mangadexId ?? null,
      format: m.format || null,
      release_date: startDate,
      release_status: m.status || null,
      rating,
      genres: Array.isArray(m.genres) ? m.genres : [],
    },
    ...(usedMangaDex && mdChapters.length <= MEDIA_DETAILS_MAX_CHAPTERS
      ? { chapters: mdChapters }
      : {}),
    relations,
  };
}

// --- 5. Books (Google Books + Open Library fallback) ---
function normalizeGoogleBookCover(imageLinks: any): string | null {
  if (!imageLinks) return null;
  const raw =
    imageLinks.extraLarge ||
    imageLinks.large ||
    imageLinks.medium ||
    imageLinks.small ||
    imageLinks.thumbnail ||
    imageLinks.smallThumbnail;
  if (!raw || typeof raw !== "string") return null;
  return raw.replace(/^http:/i, "https:").replace(/&edge=curl/gi, "");
}

async function fetchGoogleBooksEnrichment(
  title: string,
  author: string,
  isbn: string | null,
): Promise<{
  description: string | null;
  pages: number | null;
  publisher: string | null;
  release_date: string | null;
  isbn: string | null;
  cover_url: string | null;
  rating: number | null;
  genres: string[];
} | null> {
  const apiKey = Deno.env.get("GOOGLE_BOOKS_API_KEY");
  const queries: string[] = [];
  if (isbn) queries.push(`isbn:${isbn}`);
  if (title) {
    const cleanAuthor = author && author !== "Autor desconocido" ? author : "";
    queries.push(
      cleanAuthor
        ? `intitle:${title} inauthor:${cleanAuthor}`
        : `intitle:${title}`,
    );
  }

  for (const q of queries) {
    try {
      let url =
        `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=3`;
      if (apiKey) url += `&key=${encodeURIComponent(apiKey)}`;

      const res = await fetchWithTimeout(url, {}, 5000);
      if (!res.ok) continue;
      const data = await res.json();
      const items = Array.isArray(data?.items) ? data.items : [];
      const best =
        items.find((it: any) => it?.volumeInfo?.description) || items[0];
      const info = best?.volumeInfo;
      if (!info) continue;

      const foundIsbn =
        (info.industryIdentifiers || []).find((i: any) => i?.type === "ISBN_13")
          ?.identifier ||
        info.industryIdentifiers?.[0]?.identifier ||
        isbn ||
        null;

      return {
        description: stripHtml(info.description),
        pages: typeof info.pageCount === "number" && info.pageCount > 0
          ? info.pageCount
          : null,
        publisher: cleanText(info.publisher) || null,
        release_date: info.publishedDate || null,
        isbn: foundIsbn,
        cover_url: normalizeGoogleBookCover(info.imageLinks),
        rating: typeof info.averageRating === "number"
          ? Math.round(info.averageRating * 2 * 10) / 10
          : null,
        genres: Array.isArray(info.categories) ? info.categories.slice(0, 6) : [],
      };
    } catch {
      // Silent fallback to Open Library
    }
  }
  return null;
}

async function fetchOpenLibraryDetails(
  olWorkId: string,
): Promise<MediaDetailsData | null> {
  const cleanId = olWorkId.replace(/^(?:book-)?ol-/, "").replace(/^\/works\//, "");
  const res = await fetchWithTimeout(
    `https://openlibrary.org/works/${encodeURIComponent(cleanId)}.json`,
    { headers: { "User-Agent": EXTERNAL_USER_AGENT, Accept: "application/json" } },
  );
  if (!res.ok) {
    if (res.status === 404) return null;
    throw new Error(`Open Library error: ${res.status}`);
  }
  const work = await res.json();

  let authorName = "Autor desconocido";
  const authorKey = work?.authors?.[0]?.author?.key;
  if (authorKey) {
    try {
      const aRes = await fetchWithTimeout(
        `https://openlibrary.org${authorKey}.json`,
        { headers: { "User-Agent": EXTERNAL_USER_AGENT, Accept: "application/json" } },
        5000,
      );
      if (aRes.ok) {
        const aData = await aRes.json();
        if (aData?.name) authorName = aData.name;
      }
    } catch {
      // Keep default author name
    }
  }

  let pages: number | null = null;
  let isbn: string | null = null;
  let publisher: string | null = null;
  let editionDate: string | null = null;
  let editionCoverId: number | null = null;
  let chapters: ChapterItem[] = [];

  try {
    const edRes = await fetchWithTimeout(
      `https://openlibrary.org/works/${encodeURIComponent(cleanId)}/editions.json?limit=25`,
      { headers: { "User-Agent": EXTERNAL_USER_AGENT, Accept: "application/json" } },
      EXTERNAL_API_TIMEOUT_MS,
    );
    if (edRes.ok) {
      const edData = await edRes.json();
      const entries = Array.isArray(edData?.entries) ? edData.entries : [];

      const pageValues = entries
        .map((e: any) => (typeof e?.number_of_pages === "number" && e.number_of_pages > 0 ? e.number_of_pages : null))
        .filter((n: number | null): n is number => n !== null)
        .sort((a: number, b: number) => a - b);
      if (pageValues.length > 0) {
        pages = pageValues[Math.floor(pageValues.length / 2)];
      }

      for (const e of entries) {
        if (!isbn) {
          const i13 = Array.isArray(e?.isbn_13) ? e.isbn_13.find(Boolean) : null;
          const i10 = Array.isArray(e?.isbn_10) ? e.isbn_10.find(Boolean) : null;
          if (i13 || i10) isbn = String(i13 || i10);
        }
        if (!publisher && Array.isArray(e?.publishers) && e.publishers.length > 0) {
          publisher = cleanText(e.publishers[0]) || null;
        }
        if (!editionDate && e?.publish_date) {
          editionDate = String(e.publish_date);
        }
        if (!editionCoverId && Array.isArray(e?.covers)) {
          const c = e.covers.find((v: unknown) => typeof v === "number" && v > 0);
          if (c) editionCoverId = c;
        }
      }

      chapters = extractBestTocFromEditions(entries);
    }
  } catch {
    // Pages, ISBN and TOC optional
  }

  const rawDesc =
    typeof work?.description === "string"
      ? work.description
      : work?.description?.value;
  let description = stripHtml(rawDesc);
  const workCoverId = Array.isArray(work?.covers)
    ? work.covers.find((c: unknown) => typeof c === "number" && c > 0)
    : null;
  let coverUrl = (workCoverId || editionCoverId)
    ? `https://covers.openlibrary.org/b/id/${workCoverId || editionCoverId}-L.jpg`
    : (isbn ? `https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg` : null);
  let releaseDate: string | null = work?.first_publish_date || editionDate || null;
  let genres: string[] = Array.isArray(work?.subjects)
    ? work.subjects.slice(0, 6)
    : [];
  let rating: number | null = null;

  const title = cleanText(work?.title) || "Sin título";

  // Step 2: Cross-enrich missing metadata from Google Books (ISBN first, then title+author)
  if (!description || !pages || !coverUrl || !publisher || !releaseDate || genres.length === 0) {
    const gb = await fetchGoogleBooksEnrichment(title, authorName, isbn);
    if (gb) {
      if (!description && gb.description) description = gb.description;
      if (!pages && gb.pages) pages = gb.pages;
      if (!isbn && gb.isbn) isbn = gb.isbn;
      if (!publisher && gb.publisher) publisher = gb.publisher;
      if (!releaseDate && gb.release_date) releaseDate = gb.release_date;
      if (!coverUrl && gb.cover_url) coverUrl = gb.cover_url;
      if (genres.length === 0 && gb.genres.length > 0) genres = gb.genres;
      if (rating === null && gb.rating !== null) rating = gb.rating;
    }
  }

  // Step 3 & 4: Query Open Library by author for missing self-metadata AND same-author/saga relations
  const relations: RelationItem[] = [];
  if (authorName && authorName !== "Autor desconocido") {
    try {
      const sUrl =
        `https://openlibrary.org/search.json?author=${encodeURIComponent(authorName)}&limit=12&fields=key,title,first_publish_year,cover_i,number_of_pages_median,ratings_average,subject,isbn,publisher`;
      const sRes = await fetchWithTimeout(
        sUrl,
        { headers: { "User-Agent": EXTERNAL_USER_AGENT, Accept: "application/json" } },
        6000,
      );
      if (sRes.ok) {
        const sData = await sRes.json();
        const docs = Array.isArray(sData?.docs) ? sData.docs : [];
        const normSelf = title.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
        const seriesGenreNames = new Set(
          genres
            .filter((g) => /^series:/i.test(g))
            .map((g) => g.replace(/^series:/i, "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim())
            .filter(Boolean),
        );

        for (const doc of docs) {
          const docWorkId = String(doc?.key || "").replace(/^\/works\//, "");
          if (!docWorkId) continue;
          const docTitle = cleanText(doc?.title);
          if (!docTitle) continue;
          const normDoc = docTitle.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
          const isSelf = docWorkId === cleanId || normDoc === normSelf;

          if (isSelf) {
            if (!coverUrl && doc.cover_i) {
              coverUrl = `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg`;
            }
            if (!pages && typeof doc.number_of_pages_median === "number" && doc.number_of_pages_median > 0) {
              pages = doc.number_of_pages_median;
            }
            if (!releaseDate && doc.first_publish_year) {
              releaseDate = String(doc.first_publish_year);
            }
            if (!rating && typeof doc.ratings_average === "number" && doc.ratings_average > 0) {
              rating = Math.round(doc.ratings_average * 2 * 10) / 10;
            }
            if (!isbn && Array.isArray(doc.isbn) && doc.isbn.length > 0) {
              isbn = String(doc.isbn[0]);
            }
            if (!publisher && Array.isArray(doc.publisher) && doc.publisher.length > 0) {
              publisher = cleanText(doc.publisher[0]) || null;
            }
            if (genres.length === 0 && Array.isArray(doc.subject)) {
              genres = doc.subject.slice(0, 6);
            }
            continue;
          }

          // Skip English/original duplicate matching the exact series name (e.g. "Dungeon Crawler Carl" on "Carl el Mazmorrero")
          if (seriesGenreNames.has(normDoc)) {
            continue;
          }

          if (relations.length < 12) {
            relations.push({
              external_id: `ol-${docWorkId}`,
              type: "book",
              title: docTitle,
              cover_url: doc.cover_i
                ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg`
                : null,
              relation_type: "same_franchise",
              release_date: doc.first_publish_year ? String(doc.first_publish_year) : null,
            });
          }
        }

        // Order saga books chronologically by release year (oldest first)
        relations.sort((a, b) => {
          const ya = a.release_date ? parseInt(a.release_date.slice(0, 4), 10) : 9999;
          const yb = b.release_date ? parseInt(b.release_date.slice(0, 4), 10) : 9999;
          return ya - yb;
        });
      }
    } catch {
      // Optional relations & enrichment
    }
  }

  const firstSeriesName = genres
    .find((g) => /^series:/i.test(g))
    ?.replace(/^series:/i, "")
    .trim() || null;
  const originalTitle =
    firstSeriesName && firstSeriesName.toLowerCase() !== title.toLowerCase()
      ? firstSeriesName
      : null;

  return {
    provider: "open_library",
    id: `ol-${cleanId}`,
    title,
    description,
    cover_url: coverUrl,
    backdrop_url: null,
    metadata: {
      creator: authorName,
      extra_info: pages ? `${pages} págs` : (releaseDate ? String(releaseDate) : "Libro"),
      total_prog: pages ?? 0,
      pages,
      author: authorName,
      release_date: releaseDate,
      publisher,
      isbn,
      rating,
      genres,
      ...(originalTitle ? { original_title: originalTitle, alt_titles: [originalTitle] } : {}),
      ...(chapters.length > 0 ? { chapters_count: chapters.length } : {}),
    },
    ...(chapters.length > 0 ? { chapters } : {}),
    ...(relations.length > 0 ? { relations } : {}),
  };
}

async function fetchBookDetails(
  externalId: string,
): Promise<MediaDetailsData | null> {
  if (/^(?:book-)?ol-/.test(externalId)) {
    return await fetchOpenLibraryDetails(externalId);
  }

  const bookId = externalId.replace(/^book-/, "");
  const apiKey = Deno.env.get("GOOGLE_BOOKS_API_KEY");
  let url = `https://www.googleapis.com/books/v1/volumes/${encodeURIComponent(bookId)}`;
  if (apiKey) {
    url += `?key=${encodeURIComponent(apiKey)}`;
  }

  const res = await fetchWithTimeout(url);
  if (!res.ok) {
    if (res.status === 404) return null;
    if (res.status === 429) {
      throw new Error("Google Books rate limit (429)");
    }
    throw new Error(`Google Books error: ${res.status}`);
  }

  const book = await res.json();
  const info = book?.volumeInfo;
  if (!info) return null;

  const authors = Array.isArray(info.authors) ? info.authors : [];
  const author = authors.join(", ") || "Autor desconocido";
  const pages = typeof info.pageCount === "number" ? info.pageCount : null;
  const isbn =
    (info.industryIdentifiers || []).find((i: any) => i?.type === "ISBN_13")
      ?.identifier ||
    info.industryIdentifiers?.[0]?.identifier ||
    null;

  // Fallback to Open Library cover/TOC if available
  let coverUrl = normalizeGoogleBookCover(info.imageLinks);
  if (!coverUrl && isbn) {
    coverUrl = `https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg`;
  }

  const chapters = await fetchOpenLibraryTocByIsbnOrTitle(
    isbn,
    cleanText(info.title),
  ).catch(() => []);

  return {
    provider: "google_books",
    id: `book-${book.id}`,
    title: cleanText(info.title) || "Sin título",
    description: stripHtml(info.description),
    cover_url: coverUrl,
    backdrop_url: null,
    metadata: {
      creator: author,
      author,
      extra_info: pages ? `${pages} págs` : "Libro",
      total_prog: pages ?? 0,
      pages,
      release_date: info.publishedDate || null,
      publisher: info.publisher || null,
      isbn,
      rating:
        typeof info.averageRating === "number"
          ? Math.round(info.averageRating * 2 * 10) / 10
          : null,
      genres: Array.isArray(info.categories) ? info.categories : [],
      ...(chapters.length > 0 ? { chapters_count: chapters.length } : {}),
    },
    ...(chapters.length > 0 ? { chapters } : {}),
  };
}

// --- Handler ---
serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const body = await req.json();
    const rawType = typeof body?.type === "string"
      ? body.type.trim().toLowerCase()
      : "";
    const externalId = typeof body?.external_id === "string"
      ? body.external_id.trim()
      : "";
    const seasonNumber = body?.season_number;

    if (!rawType || !externalId) {
      throw new Error("type y external_id son obligatorios");
    }

    let data: MediaDetailsData | null = null;

    if (
      rawType === "anime" ||
      externalId.startsWith("anime-") ||
      (rawType === "show" && externalId.endsWith("-anime"))
    ) {
      data = await fetchAniListDetails(externalId, "anime");
    } else if (rawType === "manga" || externalId.startsWith("manga-")) {
      data = await fetchAniListDetails(externalId, "manga");
    } else if (rawType === "show") {
      data = await fetchShowDetails(externalId, seasonNumber);
    } else if (rawType === "movie") {
      data = await fetchMovieDetails(externalId);
    } else if (rawType === "game") {
      data = await fetchGameDetails(externalId);
    } else if (rawType === "book") {
      data = await fetchBookDetails(externalId);
    } else {
      throw new Error(`Tipo no soportado: ${rawType}`);
    }

    return new Response(JSON.stringify({ data }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Error desconocido";
    console.error("media-details error:", e);
    return new Response(JSON.stringify({ error: message }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 400,
    });
  }
});
