import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const REQUEST_TIMEOUT_MS = 10000;
const EXTERNAL_API_TIMEOUT_MS = 9000;
const TMDB_SEASON_CONCURRENCY = 4;
const BULK_CHUNK_SIZE = 500;
const MAX_GENERATED_ITEMS = 3000;
const MANGADEX_API_BASE = "https://api.mangadex.org";
const MANGADEX_PAGE_LIMIT = 500;
const MANGADEX_MAX_PAGES = 12;
const MANGADEX_TOTAL_BUDGET_MS = 25000;
const EXTERNAL_USER_AGENT = "Trackverse/1.0";

type MediaKind = "show" | "anime" | "manga" | "book" | "game";
type Provider = "tmdb" | "anilist" | "igdb" | "open_library" | "google_books";

interface ExternalChapter {
  chapter_number: number;
  volume_number: number | null;
  title: string;
  release_date: string | null;
}

interface MangaDexChaptersResult {
  mangadexId: string;
  chapters: ExternalChapter[];
}

interface RelationRow {
  source_type: MediaKind;
  source_external_id: string;
  target_type: string;
  target_external_id: string;
  target_title: string;
  target_cover_url: string | null;
  relation_type: string;
  release_date: string | null;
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

  if (!forceRefresh && cachedToken && Date.now() < tokenExpiry - 60_000) {
    return cachedToken;
  }

  const res = await fetchWithTimeout("https://id.twitch.tv/oauth2/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "client_credentials",
    }),
  });
  if (!res.ok) throw new Error(`Twitch OAuth error: ${res.status}`);
  const data = await res.json();
  if (!data?.access_token) throw new Error("access_token de Twitch ausente");

  cachedToken = data.access_token;
  tokenExpiry = Date.now() + (Number(data.expires_in) || 3600) * 1000;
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
  if (!res.ok) throw new Error(`IGDB ${endpoint} error: ${res.status}`);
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

async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let nextIndex = 0;
  const workers = Array.from(
    { length: Math.min(limit, items.length) },
    async () => {
      while (nextIndex < items.length) {
        const idx = nextIndex++;
        results[idx] = await worker(items[idx]);
      }
    },
  );
  await Promise.all(workers);
  return results;
}

function cleanText(text: string | null | undefined): string | null {
  if (!text) return null;
  const trimmed = text.trim();
  return trimmed || null;
}

function normalizeIgdbCover(url: string | undefined | null): string | null {
  if (!url) return null;
  const withProto = url.startsWith("//") ? `https:${url}` : url;
  return withProto
    .replace(/^http:/i, "https:")
    .replace(/\/t_[a-z0-9_]+\//i, "/t_cover_big/");
}

function unixToIsoDate(ts: number | undefined | null): string | null {
  if (typeof ts !== "number" || !Number.isFinite(ts)) return null;
  return new Date(ts * 1000).toISOString().split("T")[0];
}

function formatAniListDate(
  d: { year?: number | null; month?: number | null; day?: number | null } | null,
): string | null {
  if (!d?.year) return null;
  return `${String(d.year).padStart(4, "0")}-${String(d.month || 1).padStart(2, "0")}-${String(d.day || 1).padStart(2, "0")}`;
}

function extractNumericId(externalId: string, prefixPattern: RegExp): number {
  const cleaned = externalId.replace(prefixPattern, "").replace(/-anime$/, "");
  const parsed = parseInt(cleaned, 10);
  if (!Number.isFinite(parsed) || parsed <= 0 || String(parsed) !== cleaned) {
    throw new Error(`ID numérico inválido: ${externalId}`);
  }
  return parsed;
}

function resolveProviderAndKind(
  externalId: string,
  explicitProvider?: string,
  explicitType?: string,
): { provider: Provider; kind: MediaKind } {
  const p = explicitProvider?.toLowerCase();
  const t = explicitType?.toLowerCase();

  if (externalId.startsWith("manga-") || t === "manga") {
    return { provider: "anilist", kind: "manga" };
  }
  if (
    externalId.startsWith("anime-") ||
    externalId.endsWith("-anime") ||
    t === "anime"
  ) {
    return { provider: "anilist", kind: "anime" };
  }
  if (externalId.startsWith("game-") || t === "game" || p === "igdb") {
    return { provider: "igdb", kind: "game" };
  }
  if (
    /^(?:book-)?ol-/.test(externalId) ||
    externalId.startsWith("openlibrary-") ||
    p === "open_library"
  ) {
    return { provider: "open_library", kind: "book" };
  }
  if (
    externalId.startsWith("book-") ||
    t === "book" ||
    t === "novel" ||
    p === "google_books"
  ) {
    return { provider: "google_books", kind: "book" };
  }
  if (p === "anilist") {
    return { provider: "anilist", kind: t === "manga" ? "manga" : "anime" };
  }
  if (externalId.startsWith("show-") || t === "show" || p === "tmdb") {
    return { provider: "tmdb", kind: "show" };
  }

  throw new Error(
    `No se pudo determinar el proveedor para external_id="${externalId}"`,
  );
}

async function upsertInChunks(
  supabase: any,
  table: string,
  rows: any[],
  onConflict: string,
): Promise<void> {
  for (let i = 0; i < rows.length; i += BULK_CHUNK_SIZE) {
    const chunk = rows.slice(i, i + BULK_CHUNK_SIZE);
    const { error } = await supabase
      .from(table)
      .upsert(chunk, { onConflict });
    if (error) {
      console.error(`Error upserting ${table} chunk ${i}:`, error);
    }
  }
}

async function saveRelations(
  supabase: any,
  rows: RelationRow[],
): Promise<number> {
  if (rows.length === 0) return 0;
  await upsertInChunks(
    supabase,
    "media_relations",
    rows,
    "source_external_id,target_external_id,relation_type",
  );
  return rows.length;
}

const ANILIST_RELATION_MAP: Record<string, string> = {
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

// --- Sync TMDB Show ---
async function syncTmdbShow(
  supabase: any,
  showId: string,
  externalId: string,
) {
  // Hard safety guard: never send AniList IDs to TMDB
  if (
    externalId.startsWith("anime-") ||
    externalId.startsWith("manga-") ||
    externalId.endsWith("-anime")
  ) {
    throw new Error(`Se intentó enviar un ID de AniList a TMDB: ${externalId}`);
  }

  const tmdbKey = Deno.env.get("TMDB_API");
  if (!tmdbKey) throw new Error("Variable TMDB_API no configurada");

  const tmdbId = extractNumericId(externalId, /^show-/);

  const showRes = await fetchWithTimeout(
    `https://api.themoviedb.org/3/tv/${tmdbId}?api_key=${tmdbKey}&language=es-ES`,
  );
  if (!showRes.ok) throw new Error(`TMDB TV error: ${showRes.status}`);
  const showData = await showRes.json();

  const seasons: any[] = Array.isArray(showData.seasons)
    ? showData.seasons
    : [];

  console.log(
    `Syncing TMDB show ${showId} (${tmdbId}): ${seasons.length} seasons`,
  );

  let syncedEpisodes = 0;

  const results = await runWithConcurrency(
    seasons,
    TMDB_SEASON_CONCURRENCY,
    async (season: any) => {
      const esRes = await fetchWithTimeout(
        `https://api.themoviedb.org/3/tv/${tmdbId}/season/${season.season_number}?api_key=${tmdbKey}&language=es-ES`,
      );
      if (!esRes.ok) {
        console.error(
          `TMDB season ${season.season_number} failed: ${esRes.status}`,
        );
        return { synced: false, episodesCount: 0 };
      }
      const seasonEs = await esRes.json();
      const esEpisodes: any[] = Array.isArray(seasonEs.episodes)
        ? seasonEs.episodes
        : [];

      const needsEnFallback =
        !cleanText(seasonEs.overview) ||
        esEpisodes.some((ep) => !cleanText(ep.overview) || !cleanText(ep.name));

      const enEpByNum = new Map<number, any>();
      let seasonEnOverview: string | null = null;
      if (needsEnFallback) {
        try {
          const enRes = await fetchWithTimeout(
            `https://api.themoviedb.org/3/tv/${tmdbId}/season/${season.season_number}?api_key=${tmdbKey}&language=en-US`,
          );
          if (enRes.ok) {
            const seasonEn = await enRes.json();
            seasonEnOverview = cleanText(seasonEn.overview);
            for (const ep of seasonEn.episodes || []) {
              enEpByNum.set(ep.episode_number, ep);
            }
          }
        } catch (err) {
          console.warn(
            `TMDB en-US fallback failed for S${season.season_number}:`,
            err,
          );
        }
      }

      const { data: seasonRecord, error: seasonError } = await supabase
        .from("catalog_seasons")
        .upsert(
          {
            show_id: showId,
            season_number: season.season_number,
            title:
              cleanText(seasonEs.name) ||
              cleanText(season.name) ||
              `Temporada ${season.season_number}`,
            overview: cleanText(seasonEs.overview) || seasonEnOverview || null,
            episode_count: season.episode_count ?? esEpisodes.length,
            air_date: season.air_date || null,
            poster_path: season.poster_path || null,
            external_id: `season/${season.id}`,
          },
          { onConflict: "show_id,season_number" },
        )
        .select("id")
        .single();

      if (seasonError || !seasonRecord?.id) {
        console.error(
          `Error upserting season ${season.season_number}:`,
          seasonError,
        );
        return { synced: false, episodesCount: 0 };
      }

      const episodeRows = esEpisodes.map((ep: any) => {
        const enEp = enEpByNum.get(ep.episode_number);
        return {
          show_id: showId,
          season_id: seasonRecord.id,
          episode_number: ep.episode_number,
          title:
            cleanText(ep.name) ||
            cleanText(enEp?.name) ||
            `Episodio ${ep.episode_number}`,
          overview: cleanText(ep.overview) || cleanText(enEp?.overview) || null,
          air_date: ep.air_date || null,
          still_path: ep.still_path || null,
          vote_average:
            typeof ep.vote_average === "number" ? ep.vote_average : null,
          runtime: typeof ep.runtime === "number" ? ep.runtime : null,
          external_id: `ep/${ep.id}`,
        };
      });

      if (episodeRows.length > 0) {
        await upsertInChunks(
          supabase,
          "catalog_episodes",
          episodeRows,
          "season_id,episode_number",
        );
      }

      return { synced: true, episodesCount: episodeRows.length };
    },
  );

  let syncedSeasons = 0;
  for (const r of results) {
    if (r.synced) syncedSeasons++;
    syncedEpisodes += r.episodesCount;
  }

  const totalSeasons =
    typeof showData.number_of_seasons === "number"
      ? showData.number_of_seasons
      : seasons.filter((s) => s.season_number > 0).length;
  const totalEpisodes =
    typeof showData.number_of_episodes === "number"
      ? showData.number_of_episodes
      : syncedEpisodes;

  const { error: updateError } = await supabase
    .from("catalog_shows")
    .update({
      provider: "tmdb",
      total_seasons: totalSeasons,
      total_episodes: totalEpisodes,
      release_status: showData.status || null,
      last_synced_at: new Date().toISOString(),
    })
    .eq("id", showId);

  if (updateError) {
    console.error("Error updating catalog_shows metadata:", updateError);
  }

  return {
    provider: "tmdb",
    kind: "show",
    seasons_synced: syncedSeasons,
    episodes_synced: syncedEpisodes,
    total_seasons: totalSeasons,
    total_episodes: totalEpisodes,
    release_status: showData.status || null,
  };
}

// --- Fetch AniList Media ---
async function fetchAniListMedia(anilistId: number, type: "ANIME" | "MANGA") {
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
        episodes
        chapters
        volumes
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
    body: JSON.stringify({ query: gqlQuery, variables: { id: anilistId, type } }),
  });
  if (!res.ok) throw new Error(`AniList API error: ${res.status}`);
  const result = await res.json();
  if (result.errors) {
    throw new Error(`AniList GraphQL error: ${JSON.stringify(result.errors)}`);
  }
  const media = result?.data?.Media;
  if (!media) throw new Error(`AniList ${type} ${anilistId} no encontrado`);
  return media;
}

function buildAniListRelations(
  media: any,
  sourceType: MediaKind,
  sourceExternalId: string,
): RelationRow[] {
  const rows: RelationRow[] = [];
  const seen = new Set<string>();
  for (const edge of media.relations?.edges || []) {
    const relationType = ANILIST_RELATION_MAP[edge?.relationType];
    const node = edge?.node;
    if (!relationType || !node?.id) continue;
    const nodeKind = node.type === "MANGA" ? "manga" : "anime";
    const targetExtId = `${nodeKind}-${node.id}`;
    const dedup = `${targetExtId}:${relationType}`;
    if (seen.has(dedup)) continue;
    seen.add(dedup);

    rows.push({
      source_type: sourceType,
      source_external_id: sourceExternalId,
      target_type: nodeKind,
      target_external_id: targetExtId,
      target_title:
        cleanText(node.title?.english) ||
        cleanText(node.title?.romaji) ||
        cleanText(node.title?.native) ||
        "Sin título",
      target_cover_url: node.coverImage?.large || null,
      relation_type: relationType,
      release_date: formatAniListDate(node.startDate),
    });
  }
  return rows;
}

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
              title { romaji english native }
              coverImage { large }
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

// --- Sync AniList Anime ---
async function syncAniListAnime(
  supabase: any,
  showId: string,
  externalId: string,
) {
  const anilistId = extractNumericId(externalId, /^(?:anime-|show-)/);
  const baseMedia = await fetchAniListMedia(anilistId, "ANIME");
  const fetchedChain = await fetchAniListAnimeChain(anilistId, baseMedia);
  const chain = fetchedChain.length > 0 ? fetchedChain : [baseMedia];

  let syncedSeasons = 0;
  let totalEpisodes = 0;
  let totalEpisodesSynced = 0;

  for (let i = 0; i < chain.length; i++) {
    const item = chain[i];
    const seasonNum = i + 1;
    const isMovie = item.format === "MOVIE";
    const linkTitle =
      cleanText(item.title?.english) ||
      cleanText(item.title?.romaji) ||
      cleanText(item.title?.native) ||
      (isMovie ? `Película ${seasonNum}` : `Temporada ${seasonNum}`);
    const seasonTitle = isMovie ? `Película: ${linkTitle}` : linkTitle;
    const rawEpisodeCount = isMovie
      ? 1
      : (item.episodes ??
        (item.nextAiringEpisode
          ? Math.max(0, item.nextAiringEpisode.episode - 1)
          : 0));
    const episodeCount = Math.max(0, rawEpisodeCount);
    totalEpisodes += episodeCount;

    const airDate = formatAniListDate(item.startDate);

    const { data: seasonRecord, error: seasonError } = await supabase
      .from("catalog_seasons")
      .upsert(
        {
          show_id: showId,
          season_number: seasonNum,
          title: seasonTitle,
          overview: cleanText(item.description),
          episode_count: episodeCount,
          air_date: airDate,
          poster_path: null,
          external_id: `anilist-anime-${item.id}-s${seasonNum}`,
        },
        { onConflict: "show_id,season_number" },
      )
      .select("id")
      .single();

    if (seasonError || !seasonRecord?.id) {
      console.error(
        `Error creando temporada ${seasonNum} de anime (${item.id}):`,
        seasonError,
      );
      continue;
    }

    syncedSeasons += 1;

    const remaining = Math.max(0, MAX_GENERATED_ITEMS - totalEpisodesSynced);
    const genCount = Math.min(episodeCount, remaining);
    if (genCount > 0) {
      const episodeRows = Array.from({ length: genCount }, (_, idx) => {
        const epNum = idx + 1;
        return {
          show_id: showId,
          season_id: seasonRecord.id,
          episode_number: epNum,
          title: isMovie ? "Película" : `Episodio ${epNum}`,
          overview: null,
          air_date: isMovie ? airDate : null,
          still_path: null,
          vote_average: null,
          runtime: typeof item.duration === "number" ? item.duration : null,
          external_id: `anilist-anime-${item.id}-ep-${epNum}`,
        };
      });
      await upsertInChunks(
        supabase,
        "catalog_episodes",
        episodeRows,
        "season_id,episode_number",
      );
      totalEpisodesSynced += episodeRows.length;
    }
  }

  if (syncedSeasons === 0) {
    throw new Error(`No se pudo sincronizar ninguna temporada del anime ${anilistId}`);
  }

  const relationMap = new Map<string, RelationRow>();
  const addMediaRelations = (mediaObj: any) => {
    const sourceExtId = `anime-${mediaObj.id}`;
    for (const rel of buildAniListRelations(mediaObj, "anime", sourceExtId)) {
      const dedupKey = `${rel.source_external_id}::${rel.target_external_id}::${rel.relation_type}`;
      if (!relationMap.has(dedupKey)) {
        relationMap.set(dedupKey, rel);
      }
    }
  };
  addMediaRelations(baseMedia);
  for (const link of chain) {
    if (link.id !== baseMedia.id) {
      addMediaRelations(link);
    }
  }

  const relationsCount = await saveRelations(
    supabase,
    Array.from(relationMap.values()),
  );

  const { error: updateError } = await supabase
    .from("catalog_shows")
    .update({
      provider: "anilist",
      is_anime: true,
      total_seasons: chain.length,
      total_episodes: totalEpisodes || null,
      release_status: baseMedia.status || null,
      last_synced_at: new Date().toISOString(),
    })
    .eq("id", showId);

  if (updateError) {
    console.error("Error updating catalog_shows for anime:", updateError);
  }

  return {
    provider: "anilist",
    kind: "anime",
    seasons_synced: syncedSeasons,
    episodes_synced: totalEpisodesSynced,
    total_seasons: chain.length,
    total_episodes: totalEpisodes,
    relations_synced: relationsCount,
    release_status: baseMedia.status || null,
  };
}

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

async function fetchMangaDexChapters(
  titles: { english?: string | null; romaji?: string | null; native?: string | null },
  options: { maxPages?: number; totalBudgetMs?: number } = {},
): Promise<MangaDexChaptersResult | null> {
  const maxPages = options.maxPages ?? MANGADEX_MAX_PAGES;
  const deadline = Date.now() + (options.totalBudgetMs ?? MANGADEX_TOTAL_BUDGET_MS);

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
  for (let pageIdx = 0; pageIdx < maxPages; pageIdx++) {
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

  const chapters: ExternalChapter[] = Array.from(merged.values())
    .sort((a, b) => a.chapter_number - b.chapter_number)
    .slice(0, MAX_GENERATED_ITEMS)
    .map((entry) => ({
      chapter_number: entry.chapter_number,
      volume_number: entry.volume_number,
      title: entry.title || `Capítulo ${entry.chapter_number}`,
      release_date: entry.release_date,
    }));

  return { mangadexId: bestId, chapters };
}

function parseOpenLibraryToc(rawToc: unknown): ExternalChapter[] {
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
  return titles.slice(0, MAX_GENERATED_ITEMS).map((title, idx) => ({
    chapter_number: idx + 1,
    volume_number: null,
    title,
    release_date: null,
  }));
}

function extractBestTocFromEditions(entries: unknown): ExternalChapter[] {
  if (!Array.isArray(entries)) return [];
  let best: ExternalChapter[] = [];
  for (const edition of entries) {
    const parsed = parseOpenLibraryToc((edition as any)?.table_of_contents);
    if (parsed.length > best.length) {
      best = parsed;
    }
  }
  return best;
}

async function fetchOpenLibraryWorkToc(cleanWorkId: string): Promise<ExternalChapter[]> {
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
): Promise<ExternalChapter[]> {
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

// --- Sync AniList Manga ---
async function syncAniListManga(
  supabase: any,
  bookId: string,
  externalId: string,
) {
  const anilistId = extractNumericId(externalId, /^manga-/);
  const media = await fetchAniListMedia(anilistId, "MANGA");

  const mdResult = await fetchMangaDexChapters({
    english: media.title?.english,
    romaji: media.title?.romaji,
    native: media.title?.native,
  }).catch((err) => {
    console.warn(`MangaDex lookup failed for manga-${anilistId}:`, err);
    return null;
  });

  const mdChapters = mdResult?.chapters ?? [];
  const usedMangaDex = mdChapters.length > 0;

  const anilistTotalChapters =
    typeof media.chapters === "number" ? media.chapters : null;
  const anilistTotalVolumes =
    typeof media.volumes === "number" ? media.volumes : null;

  const chapterRowMap = new Map<
    number,
    {
      book_id: string;
      chapter_number: number;
      volume_number: number | null;
      title: string;
      release_date: string | null;
      external_id: string;
    }
  >();

  let maxMdChapter = 0;
  let maxMdVolume = 0;

  for (const ch of mdChapters) {
    if (ch.chapter_number > maxMdChapter) maxMdChapter = ch.chapter_number;
    if (ch.volume_number !== null && ch.volume_number > maxMdVolume) {
      maxMdVolume = ch.volume_number;
    }
    chapterRowMap.set(ch.chapter_number, {
      book_id: bookId,
      chapter_number: ch.chapter_number,
      volume_number: ch.volume_number,
      title: ch.title,
      release_date: ch.release_date,
      external_id: `mangadex-${anilistId}-ch-${ch.chapter_number}`,
    });
  }

  const fallbackCount = Math.min(MAX_GENERATED_ITEMS, anilistTotalChapters ?? 0);
  for (let chNum = 1; chNum <= fallbackCount; chNum++) {
    if (!chapterRowMap.has(chNum)) {
      chapterRowMap.set(chNum, {
        book_id: bookId,
        chapter_number: chNum,
        volume_number: null,
        title: `Capítulo ${chNum}`,
        release_date: null,
        external_id: `anilist-manga-${anilistId}-ch-${chNum}`,
      });
    }
  }

  const chapterRows = Array.from(chapterRowMap.values())
    .sort((a, b) => a.chapter_number - b.chapter_number)
    .slice(0, MAX_GENERATED_ITEMS);

  if (chapterRows.length > 0) {
    await upsertInChunks(
      supabase,
      "catalog_chapters",
      chapterRows,
      "book_id,chapter_number",
    );
  }

  const mdChapterCount =
    maxMdChapter > 0 ? Math.floor(maxMdChapter) : (mdChapters.length || null);
  const totalChapters =
    anilistTotalChapters !== null && mdChapterCount !== null
      ? Math.max(anilistTotalChapters, mdChapterCount)
      : (anilistTotalChapters ?? mdChapterCount);

  const mdVolumeCount = maxMdVolume > 0 ? maxMdVolume : null;
  const totalVolumes =
    anilistTotalVolumes !== null && mdVolumeCount !== null
      ? Math.max(anilistTotalVolumes, mdVolumeCount)
      : (anilistTotalVolumes ?? mdVolumeCount);

  const relations = buildAniListRelations(media, "manga", `manga-${anilistId}`);
  const relationsCount = await saveRelations(supabase, relations);

  const { error: updateError } = await supabase
    .from("catalog_books")
    .update({
      provider: "anilist",
      type: "manga",
      total_chapters: totalChapters,
      total_volumes: totalVolumes,
      release_status: media.status || null,
      last_synced_at: new Date().toISOString(),
    })
    .eq("id", bookId);

  if (updateError) {
    console.error("Error updating catalog_books for manga:", updateError);
  }

  return {
    provider: "anilist",
    kind: "manga",
    chapters_source: usedMangaDex ? "mangadex" : "anilist",
    mangadex_id: mdResult?.mangadexId ?? null,
    chapters_synced: chapterRows.length,
    total_chapters: totalChapters,
    total_volumes: totalVolumes,
    relations_synced: relationsCount,
    release_status: media.status || null,
  };
}

// --- Sync Book Chapters (Open Library table_of_contents) ---
async function syncBookChapters(
  supabase: any,
  bookId: string,
  externalId: string,
  provider: Provider,
  body: Record<string, unknown>,
) {
  let chapters: ExternalChapter[] = [];

  if (/^(?:book-)?ol-/.test(externalId) || externalId.startsWith("openlibrary-") || provider === "open_library") {
    const cleanId = externalId
      .replace(/^(?:book-)?ol-/, "")
      .replace(/^openlibrary-/, "")
      .replace(/^\/works\//, "");
    chapters = await fetchOpenLibraryWorkToc(cleanId);
  } else {
    let isbn = typeof body?.isbn === "string" ? cleanText(body.isbn) : null;
    let title = typeof body?.title === "string" ? cleanText(body.title) : null;

    if (!isbn) {
      const gbId = externalId.replace(/^book-/, "");
      const apiKey = Deno.env.get("GOOGLE_BOOKS_API_KEY");
      let url = `https://www.googleapis.com/books/v1/volumes/${encodeURIComponent(gbId)}`;
      if (apiKey) url += `?key=${encodeURIComponent(apiKey)}`;
      try {
        const res = await fetchWithTimeout(url, {}, EXTERNAL_API_TIMEOUT_MS);
        if (res.ok) {
          const vol = await res.json();
          const info = vol?.volumeInfo;
          title = cleanText(info?.title) || title;
          isbn =
            (info?.industryIdentifiers || []).find((i: any) => i?.type === "ISBN_13")
              ?.identifier ||
            info?.industryIdentifiers?.[0]?.identifier ||
            isbn;
        }
      } catch (err) {
        console.warn(`Google Books metadata lookup failed for ${externalId}:`, err);
      }
    }

    if (!title) {
      const { data: bookRow } = await supabase
        .from("catalog_books")
        .select("title")
        .eq("id", bookId)
        .maybeSingle();
      title = cleanText(bookRow?.title);
    }

    chapters = await fetchOpenLibraryTocByIsbnOrTitle(isbn, title);
  }

  if (chapters.length > 0) {
    const prefix = provider === "open_library" ? "ol" : "book";
    const chapterRows = chapters.map((ch) => ({
      book_id: bookId,
      chapter_number: ch.chapter_number,
      volume_number: null,
      title: ch.title,
      release_date: null,
      external_id: `${prefix}-${bookId}-ch-${ch.chapter_number}`,
    }));
    await upsertInChunks(
      supabase,
      "catalog_chapters",
      chapterRows,
      "book_id,chapter_number",
    );
  }

  const bookUpdate: Record<string, unknown> = {
    last_synced_at: new Date().toISOString(),
  };
  if (chapters.length > 0) {
    bookUpdate.total_chapters = chapters.length;
  }

  const { error: updateError } = await supabase
    .from("catalog_books")
    .update(bookUpdate)
    .eq("id", bookId);

  if (updateError) {
    console.error("Error updating catalog_books for book:", updateError);
  }

  return {
    provider,
    kind: "book",
    chapters_source: chapters.length > 0 ? "open_library" : null,
    chapters_synced: chapters.length,
    total_chapters: chapters.length > 0 ? chapters.length : null,
  };
}

// --- Sync IGDB Game ---
async function syncIgdbGame(
  supabase: any,
  gameId: string,
  externalId: string,
) {
  const igdbId = extractNumericId(externalId, /^game-/);

  const [games, ttbRows] = await Promise.all([
    igdbPost(
      "games",
      `
        fields id, name,
               dlcs.id, dlcs.name, dlcs.cover.url, dlcs.first_release_date,
               expansions.id, expansions.name, expansions.cover.url, expansions.first_release_date,
               standalone_expansions.id, standalone_expansions.name, standalone_expansions.cover.url, standalone_expansions.first_release_date,
               parent_game.id, parent_game.name, parent_game.cover.url, parent_game.first_release_date,
               remakes.id, remakes.name, remakes.cover.url, remakes.first_release_date,
               remasters.id, remasters.name, remasters.cover.url, remasters.first_release_date,
               ports.id, ports.name, ports.cover.url, ports.first_release_date,
               franchises.id;
        where id = ${igdbId};
        limit 1;
      `,
    ),
    igdbPost(
      "game_time_to_beats",
      `fields game_id, hastily, normally, completely; where game_id = ${igdbId}; limit 1;`,
    ).catch(() => []),
  ]);

  const game = games[0];
  if (!game) throw new Error(`Juego IGDB ${igdbId} no encontrado`);

  // Collect DLCs (matches trackverse.catalog_dlcs schema)
  const dlcsMap = new Map<string, any>();
  const addDlcs = (list: any[] | undefined, dlcType: "dlc" | "expansion" | "season_pass") => {
    for (const d of list || []) {
      if (!d?.id || !d?.name) continue;
      const extId = `game-${d.id}`;
      if (!dlcsMap.has(extId)) {
        dlcsMap.set(extId, {
          parent_game_id: gameId,
          external_id: extId,
          title: d.name,
          cover_url: normalizeIgdbCover(d.cover?.url),
          release_date: unixToIsoDate(d.first_release_date),
          dlc_type: dlcType,
        });
      }
    }
  };
  addDlcs(game.dlcs, "dlc");
  addDlcs(game.expansions, "expansion");
  addDlcs(game.standalone_expansions, "expansion");

  const dlcRows = Array.from(dlcsMap.values());
  if (dlcRows.length > 0) {
    await upsertInChunks(supabase, "catalog_dlcs", dlcRows, "external_id");
  }

  // Collect Relations (matches trackverse.media_relations schema)
  const sourceExtId = `game-${igdbId}`;
  const relationsMap = new Map<string, RelationRow>();
  const addRel = (item: any, relationType: string) => {
    if (!item?.id || !item?.name || item.id === igdbId) return;
    const extId = `game-${item.id}`;
    if (dlcsMap.has(extId) || relationsMap.has(extId)) return;
    relationsMap.set(extId, {
      source_type: "game",
      source_external_id: sourceExtId,
      target_type: "game",
      target_external_id: extId,
      target_title: item.name,
      target_cover_url: normalizeIgdbCover(item.cover?.url),
      relation_type: relationType,
      release_date: unixToIsoDate(item.first_release_date),
    });
  };

  if (game.parent_game) addRel(game.parent_game, "same_franchise");
  for (const r of game.remakes || []) addRel(r, "remake");
  for (const r of game.remasters || []) addRel(r, "remake");
  for (const p of game.ports || []) addRel(p, "remake");

  const franchiseIds: number[] = (game.franchises || [])
    .map((f: any) => f?.id)
    .filter((id: unknown): id is number => typeof id === "number")
    .slice(0, 3);

  if (franchiseIds.length > 0) {
    try {
      const siblingGames = await igdbPost(
        "games",
        `
          fields id, name, cover.url, first_release_date;
          where franchises = (${franchiseIds.join(",")}) & id != ${igdbId};
          sort first_release_date desc;
          limit 10;
        `,
      );
      for (const sg of siblingGames) addRel(sg, "same_franchise");
    } catch (err) {
      console.warn("IGDB franchise sync error:", err);
    }
  }

  const relationsCount = await saveRelations(
    supabase,
    Array.from(relationsMap.values()),
  );

  const ttb = ttbRows[0] || null;
  const hours = ttb
    ? Math.round((ttb.normally || ttb.completely || ttb.hastily || 0) / 3600)
    : 0;

  const gameUpdate: Record<string, unknown> = {
    last_synced_at: new Date().toISOString(),
  };
  if (hours > 0) {
    gameUpdate.time_to_beat = hours;
  }

  const { error: updateError } = await supabase
    .from("catalog_games")
    .update(gameUpdate)
    .eq("id", gameId);

  if (updateError) {
    console.error("Error updating catalog_games:", updateError);
  }

  return {
    provider: "igdb",
    kind: "game",
    dlcs_synced: dlcRows.length,
    relations_synced: relationsCount,
    time_to_beat_hours: hours > 0 ? hours : null,
  };
}

// --- Handler ---
serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const body = await req.json();
    const externalId = typeof body?.external_id === "string"
      ? body.external_id.trim()
      : "";
    if (!externalId) {
      throw new Error("external_id es obligatorio");
    }

    const { provider, kind } = resolveProviderAndKind(
      externalId,
      body?.provider,
      body?.type,
    );

    const catalogId =
      body?.show_id || body?.book_id || body?.game_id || body?.catalog_id;
    if (!catalogId || typeof catalogId !== "string") {
      throw new Error(
        "Se requiere show_id / book_id / game_id / catalog_id según el tipo de obra",
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey, {
      db: { schema: "trackverse" },
    });

    let summary: Record<string, unknown>;
    if (provider === "tmdb" && kind === "show") {
      summary = await syncTmdbShow(supabase, catalogId, externalId);
    } else if (provider === "anilist" && kind === "anime") {
      summary = await syncAniListAnime(supabase, catalogId, externalId);
    } else if (provider === "anilist" && kind === "manga") {
      summary = await syncAniListManga(supabase, catalogId, externalId);
    } else if (kind === "book") {
      summary = await syncBookChapters(supabase, catalogId, externalId, provider, body);
    } else if (provider === "igdb" && kind === "game") {
      summary = await syncIgdbGame(supabase, catalogId, externalId);
    } else {
      throw new Error(`Combinación no soportada: ${provider}/${kind}`);
    }

    return new Response(JSON.stringify({ success: true, ...summary }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Error desconocido";
    console.error("sync-show-details error:", e);
    return new Response(JSON.stringify({ error: message }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 400,
    });
  }
});
