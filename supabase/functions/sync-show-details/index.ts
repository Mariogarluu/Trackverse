import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const REQUEST_TIMEOUT_MS = 10000;
const TMDB_SEASON_CONCURRENCY = 4;
const BULK_CHUNK_SIZE = 500;
const MAX_GENERATED_ITEMS = 3000;

type MediaKind = "show" | "anime" | "manga" | "game";
type Provider = "tmdb" | "anilist" | "igdb";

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
  ADAPTATION: "adaptation",
};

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

// --- Sync AniList Anime ---
async function syncAniListAnime(
  supabase: any,
  showId: string,
  externalId: string,
) {
  const anilistId = extractNumericId(externalId, /^(?:anime-|show-)/);
  const media = await fetchAniListMedia(anilistId, "ANIME");

  const knownEpisodes = Math.min(
    MAX_GENERATED_ITEMS,
    media.episodes ??
      (media.nextAiringEpisode
        ? Math.max(0, media.nextAiringEpisode.episode - 1)
        : 0),
  );
  const airDate = formatAniListDate(media.startDate);

  const { data: seasonRecord, error: seasonError } = await supabase
    .from("catalog_seasons")
    .upsert(
      {
        show_id: showId,
        season_number: 1,
        title: "Temporada 1",
        overview: cleanText(media.description),
        episode_count: knownEpisodes,
        air_date: airDate,
        poster_path: null,
        external_id: `anilist-anime-${anilistId}-s1`,
      },
      { onConflict: "show_id,season_number" },
    )
    .select("id")
    .single();

  if (seasonError || !seasonRecord?.id) {
    throw new Error(`Error creando temporada 1 de anime: ${seasonError?.message}`);
  }

  if (knownEpisodes > 0) {
    const episodeRows = Array.from({ length: knownEpisodes }, (_, i) => {
      const epNum = i + 1;
      return {
        show_id: showId,
        season_id: seasonRecord.id,
        episode_number: epNum,
        title: `Episodio ${epNum}`,
        overview: null,
        air_date: null,
        still_path: null,
        vote_average: null,
        runtime: typeof media.duration === "number" ? media.duration : null,
        external_id: `anilist-anime-${anilistId}-ep-${epNum}`,
      };
    });
    await upsertInChunks(
      supabase,
      "catalog_episodes",
      episodeRows,
      "season_id,episode_number",
    );
  }

  const relations = buildAniListRelations(media, "anime", `anime-${anilistId}`);
  const relationsCount = await saveRelations(supabase, relations);

  const { error: updateError } = await supabase
    .from("catalog_shows")
    .update({
      provider: "anilist",
      is_anime: true,
      total_seasons: 1,
      total_episodes: knownEpisodes || null,
      release_status: media.status || null,
      last_synced_at: new Date().toISOString(),
    })
    .eq("id", showId);

  if (updateError) {
    console.error("Error updating catalog_shows for anime:", updateError);
  }

  return {
    provider: "anilist",
    kind: "anime",
    seasons_synced: 1,
    episodes_synced: knownEpisodes,
    relations_synced: relationsCount,
    release_status: media.status || null,
  };
}

// --- Sync AniList Manga ---
async function syncAniListManga(
  supabase: any,
  bookId: string,
  externalId: string,
) {
  const anilistId = extractNumericId(externalId, /^manga-/);
  const media = await fetchAniListMedia(anilistId, "MANGA");

  const totalChapters =
    typeof media.chapters === "number" ? media.chapters : null;
  const totalVolumes = typeof media.volumes === "number" ? media.volumes : null;
  const chaptersToCreate = Math.min(MAX_GENERATED_ITEMS, totalChapters ?? 0);

  if (chaptersToCreate > 0) {
    const chapterRows = Array.from({ length: chaptersToCreate }, (_, i) => {
      const chNum = i + 1;
      return {
        book_id: bookId,
        chapter_number: chNum,
        title: `Capítulo ${chNum}`,
        release_date: null,
        external_id: `anilist-manga-${anilistId}-ch-${chNum}`,
      };
    });
    await upsertInChunks(
      supabase,
      "catalog_chapters",
      chapterRows,
      "book_id,chapter_number",
    );
  }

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
    chapters_synced: chaptersToCreate,
    total_chapters: totalChapters,
    total_volumes: totalVolumes,
    relations_synced: relationsCount,
    release_status: media.status || null,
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
