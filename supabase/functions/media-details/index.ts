import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const REQUEST_TIMEOUT_MS = 10000;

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
  dlcs?: DlcItem[];
  relations?: RelationItem[];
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
    `https://api.themoviedb.org/3/tv/${tmdbId}?api_key=${apiKey}&language=es-ES&append_to_response=recommendations`,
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
  };
}

// --- 3. Movies (TMDB) ---
async function fetchMovieDetails(externalId: string): Promise<MediaDetailsData | null> {
  const apiKey = Deno.env.get("TMDB_API");
  if (!apiKey) throw new Error("Variable TMDB_API no configurada");

  const tmdbId = extractNumericId(externalId, /^movie-/);

  const esRes = await fetchWithTimeout(
    `https://api.themoviedb.org/3/movie/${tmdbId}?api_key=${apiKey}&language=es-ES&append_to_response=recommendations`,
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
  };
}

// --- 4. Anime & Manga (AniList) ---
const ANILIST_RELATION_MAP: Record<string, RelationItem["relation_type"]> = {
  SEQUEL: "sequel",
  PREQUEL: "prequel",
  SIDE_STORY: "spinoff",
  SPIN_OFF: "spinoff",
  ADAPTATION: "adaptation",
};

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
    const knownEpisodes =
      m.episodes ??
      (m.nextAiringEpisode
        ? Math.max(0, m.nextAiringEpisode.episode - 1)
        : null);

    const seasons: SeasonItem[] = knownEpisodes
      ? [
          {
            id: `anilist-anime-${m.id}-s1`,
            external_id: `anilist-anime-${m.id}-s1`,
            name: "Temporada 1",
            title: "Temporada 1",
            overview: stripHtml(m.description),
            season_number: 1,
            episode_count: knownEpisodes,
            air_date: startDate,
            poster_path: null,
            cover_url: m.coverImage?.large || null,
          },
        ]
      : [];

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
        total_prog: knownEpisodes ?? 0,
        episodes: m.episodes ?? knownEpisodes ?? null,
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
    };
  }

  const authorEdge =
    (m.staff?.edges || []).find((e: any) => /story/i.test(e?.role || "")) ||
    m.staff?.edges?.[0];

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
      total_prog: m.chapters ?? 0,
      chapters: m.chapters ?? null,
      volumes: m.volumes ?? null,
      format: m.format || null,
      release_date: startDate,
      release_status: m.status || null,
      rating,
      genres: Array.isArray(m.genres) ? m.genres : [],
    },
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

async function fetchOpenLibraryDetails(
  olWorkId: string,
): Promise<MediaDetailsData | null> {
  const cleanId = olWorkId.replace(/^(?:book-)?ol-/, "").replace(/^\/works\//, "");
  const res = await fetchWithTimeout(
    `https://openlibrary.org/works/${encodeURIComponent(cleanId)}.json`,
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
        {},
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
  try {
    const edRes = await fetchWithTimeout(
      `https://openlibrary.org/works/${encodeURIComponent(cleanId)}/editions.json?limit=5`,
      {},
      5000,
    );
    if (edRes.ok) {
      const edData = await edRes.json();
      const found = (edData?.entries || []).find(
        (e: any) => typeof e?.number_of_pages === "number" && e.number_of_pages > 0,
      );
      if (found) pages = found.number_of_pages;
    }
  } catch {
    // Pages optional
  }

  const rawDesc =
    typeof work?.description === "string"
      ? work.description
      : work?.description?.value;
  const coverId = Array.isArray(work?.covers)
    ? work.covers.find((c: unknown) => typeof c === "number" && c > 0)
    : null;
  const releaseDate = work?.first_publish_date || null;

  return {
    provider: "open_library",
    id: `ol-${cleanId}`,
    title: cleanText(work?.title) || "Sin título",
    description: stripHtml(rawDesc),
    cover_url: coverId
      ? `https://covers.openlibrary.org/b/id/${coverId}-L.jpg`
      : null,
    backdrop_url: null,
    metadata: {
      creator: authorName,
      extra_info: pages ? `${pages} págs` : (releaseDate ? String(releaseDate) : "Libro"),
      total_prog: pages ?? 0,
      pages,
      author: authorName,
      release_date: releaseDate,
      genres: Array.isArray(work?.subjects) ? work.subjects.slice(0, 6) : [],
    },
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

  // Fallback to Open Library cover/pages if Google Books omitted them
  let coverUrl = normalizeGoogleBookCover(info.imageLinks);
  if (!coverUrl && isbn) {
    coverUrl = `https://covers.openlibrary.org/b/isbn/${isbn}-L.jpg`;
  }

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
    },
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
