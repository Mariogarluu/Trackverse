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
const DEFAULT_BATCH_SIZE = 20;
const MAX_BATCH_SIZE = 50;

type CandidateKind = "show" | "anime" | "manga" | "game";

interface SyncCandidate {
  kind: CandidateKind;
  id: string;
  external_id: string;
  title: string;
  last_synced_at: string | null;
  followers: string[];
}

interface NotificationRow {
  user_id: string;
  type:
    | "new_episode"
    | "new_season"
    | "new_chapter"
    | "new_dlc"
    | "new_spinoff"
    | "new_sequel";
  title: string;
  message: string;
  media_type: CandidateKind;
  external_id: string;
  read: boolean;
  dedup_key: string;
}

interface RelationRow {
  source_type: CandidateKind;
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

async function upsertInChunks(
  supabase: any,
  table: string,
  rows: any[],
  onConflict: string,
  ignoreDuplicates = false,
): Promise<void> {
  for (let i = 0; i < rows.length; i += BULK_CHUNK_SIZE) {
    const chunk = rows.slice(i, i + BULK_CHUNK_SIZE);
    const { error } = await supabase
      .from(table)
      .upsert(chunk, { onConflict, ignoreDuplicates });
    if (error) {
      console.error(`Error upserting ${table} chunk ${i}:`, error);
    }
  }
}

async function insertNotifications(
  supabase: any,
  rows: NotificationRow[],
  dryRun: boolean,
): Promise<number> {
  if (rows.length === 0) return 0;
  if (dryRun) return rows.length;

  await upsertInChunks(
    supabase,
    "user_notifications",
    rows,
    "dedup_key",
    true, // ON CONFLICT (dedup_key) DO NOTHING
  );
  return rows.length;
}

function isNotifiableRelation(relationType: string): boolean {
  return relationType === "sequel" || relationType === "spinoff";
}

function relationLabel(relationType: string): string {
  if (relationType === "sequel") return "secuela";
  if (relationType === "spinoff") return "spin-off";
  return "obra relacionada";
}

function buildRelationNotifications(
  candidate: SyncCandidate,
  newRelations: RelationRow[],
): NotificationRow[] {
  const rows: NotificationRow[] = [];
  for (const rel of newRelations) {
    if (!isNotifiableRelation(rel.relation_type)) continue;
    const notifType: "new_sequel" | "new_spinoff" =
      rel.relation_type === "sequel" ? "new_sequel" : "new_spinoff";
    const label = relationLabel(rel.relation_type);
    for (const userId of candidate.followers) {
      rows.push({
        user_id: userId,
        type: notifType,
        title: `Nueva ${label} de ${candidate.title}`,
        message: `Se ha añadido "${rel.target_title}" como ${label}.`,
        media_type: candidate.kind,
        external_id: rel.target_external_id,
        read: false,
        dedup_key: `${notifType}:${userId}:${candidate.external_id}:${rel.target_external_id}`,
      });
    }
  }
  return rows;
}

const ANILIST_RELATION_MAP: Record<string, string> = {
  SEQUEL: "sequel",
  PREQUEL: "prequel",
  SIDE_STORY: "spinoff",
  SPIN_OFF: "spinoff",
  ADAPTATION: "adaptation",
};

// --- Load tracked candidates ordered by oldest last_synced_at ---
async function collectOldestCandidates(
  supabase: any,
  batchSize: number,
): Promise<SyncCandidate[]> {
  const { data: trackedRows, error: trackError } = await supabase
    .from("user_media_items")
    .select("user_id, show_id, book_id, game_id");

  if (trackError) {
    throw new Error(`Error leyendo user_media_items: ${trackError.message}`);
  }

  const showFollowers = new Map<string, Set<string>>();
  const bookFollowers = new Map<string, Set<string>>();
  const gameFollowers = new Map<string, Set<string>>();

  const addFollower = (
    map: Map<string, Set<string>>,
    itemId: string | null,
    userId: string | null,
  ) => {
    if (!itemId || !userId) return;
    let set = map.get(itemId);
    if (!set) {
      set = new Set<string>();
      map.set(itemId, set);
    }
    set.add(userId);
  };

  for (const row of trackedRows || []) {
    addFollower(showFollowers, row.show_id, row.user_id);
    addFollower(bookFollowers, row.book_id, row.user_id);
    addFollower(gameFollowers, row.game_id, row.user_id);
  }

  const candidates: SyncCandidate[] = [];

  if (showFollowers.size > 0) {
    const { data: shows, error } = await supabase
      .from("catalog_shows")
      .select("id, title, external_id, is_anime, last_synced_at")
      .in("id", Array.from(showFollowers.keys()))
      .not("external_id", "is", null)
      .order("last_synced_at", { ascending: true, nullsFirst: true })
      .limit(batchSize);

    if (error) {
      console.error("Error leyendo catalog_shows:", error);
    } else {
      for (const s of shows || []) {
        const ext = String(s.external_id || "");
        const isAniListId = ext.startsWith("anime-") || ext.endsWith("-anime");
        const isTmdbShowId = ext.startsWith("show-") && !ext.endsWith("-anime");
        if (!isAniListId && !isTmdbShowId) continue;
        const isAnime = isAniListId;
        candidates.push({
          kind: isAnime ? "anime" : "show",
          id: s.id,
          external_id: ext,
          title: s.title || "Serie",
          last_synced_at: s.last_synced_at || null,
          followers: Array.from(showFollowers.get(s.id) || []),
        });
      }
    }
  }

  if (bookFollowers.size > 0) {
    const { data: books, error } = await supabase
      .from("catalog_books")
      .select("id, title, external_id, type, last_synced_at")
      .in("id", Array.from(bookFollowers.keys()))
      .not("external_id", "is", null)
      .order("last_synced_at", { ascending: true, nullsFirst: true })
      .limit(batchSize);

    if (error) {
      console.error("Error leyendo catalog_books:", error);
    } else {
      for (const b of books || []) {
        const ext = String(b.external_id || "");
        // Only AniList manga supports chapter/relation update polling
        if (b.type !== "manga" && !ext.startsWith("manga-")) continue;
        candidates.push({
          kind: "manga",
          id: b.id,
          external_id: ext,
          title: b.title || "Manga",
          last_synced_at: b.last_synced_at || null,
          followers: Array.from(bookFollowers.get(b.id) || []),
        });
      }
    }
  }

  if (gameFollowers.size > 0) {
    const { data: games, error } = await supabase
      .from("catalog_games")
      .select("id, title, external_id, last_synced_at")
      .in("id", Array.from(gameFollowers.keys()))
      .not("external_id", "is", null)
      .order("last_synced_at", { ascending: true, nullsFirst: true })
      .limit(batchSize);

    if (error) {
      console.error("Error leyendo catalog_games:", error);
    } else {
      for (const g of games || []) {
        const ext = String(g.external_id || "");
        if (!ext.startsWith("game-")) continue;
        candidates.push({
          kind: "game",
          id: g.id,
          external_id: ext,
          title: g.title || "Juego",
          last_synced_at: g.last_synced_at || null,
          followers: Array.from(gameFollowers.get(g.id) || []),
        });
      }
    }
  }

  // Sort globally by oldest last_synced_at (NULLS FIRST)
  candidates.sort((a, b) => {
    if (!a.last_synced_at && b.last_synced_at) return -1;
    if (a.last_synced_at && !b.last_synced_at) return 1;
    if (!a.last_synced_at && !b.last_synced_at) return 0;
    return a.last_synced_at!.localeCompare(b.last_synced_at!);
  });

  return candidates.slice(0, batchSize);
}

// --- Process TMDB Show Updates ---
async function processTmdbShowUpdate(
  supabase: any,
  candidate: SyncCandidate,
  dryRun: boolean,
): Promise<{ notifications: number; new_items: number }> {
  const tmdbKey = Deno.env.get("TMDB_API");
  if (!tmdbKey) throw new Error("Variable TMDB_API no configurada");

  if (
    candidate.external_id.startsWith("anime-") ||
    candidate.external_id.startsWith("manga-") ||
    candidate.external_id.endsWith("-anime")
  ) {
    throw new Error(
      `Guard: ID de AniList en cola TMDB: ${candidate.external_id}`,
    );
  }

  const tmdbId = extractNumericId(candidate.external_id, /^show-/);
  const hadPreviousSync = candidate.last_synced_at !== null;

  // Snapshot existing seasons & episodes
  const [{ data: existingSeasons }, { data: existingEpisodes }] =
    await Promise.all([
      supabase
        .from("catalog_seasons")
        .select("id, season_number")
        .eq("show_id", candidate.id),
      supabase
        .from("catalog_episodes")
        .select("season_id, episode_number, external_id")
        .eq("show_id", candidate.id),
    ]);

  const existingSeasonNums = new Set<number>();
  const seasonNumById = new Map<string, number>();
  for (const s of existingSeasons || []) {
    existingSeasonNums.add(s.season_number);
    seasonNumById.set(s.id, s.season_number);
  }

  const existingEpKeys = new Set<string>();
  for (const ep of existingEpisodes || []) {
    const sNum = seasonNumById.get(ep.season_id);
    if (sNum !== undefined) {
      existingEpKeys.add(`${sNum}:${ep.episode_number}`);
    }
    if (ep.external_id) existingEpKeys.add(ep.external_id);
  }

  const showRes = await fetchWithTimeout(
    `https://api.themoviedb.org/3/tv/${tmdbId}?api_key=${tmdbKey}&language=es-ES`,
  );
  if (!showRes.ok) throw new Error(`TMDB TV error: ${showRes.status}`);
  const showData = await showRes.json();
  const seasons: any[] = Array.isArray(showData.seasons)
    ? showData.seasons
    : [];

  const notifications: NotificationRow[] = [];
  let newItemsCount = 0;
  let totalFetchedEpisodes = 0;

  await runWithConcurrency(seasons, TMDB_SEASON_CONCURRENCY, async (season) => {
    const isNewSeason =
      hadPreviousSync && !existingSeasonNums.has(season.season_number);

    const esRes = await fetchWithTimeout(
      `https://api.themoviedb.org/3/tv/${tmdbId}/season/${season.season_number}?api_key=${tmdbKey}&language=es-ES`,
    );
    if (!esRes.ok) return;
    const seasonEs = await esRes.json();
    const esEpisodes: any[] = Array.isArray(seasonEs.episodes)
      ? seasonEs.episodes
      : [];
    totalFetchedEpisodes += esEpisodes.length;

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
      } catch {
        // Non-fatal fallback failure
      }
    }

    if (!dryRun) {
      const { data: seasonRecord, error: sErr } = await supabase
        .from("catalog_seasons")
        .upsert(
          {
            show_id: candidate.id,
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

      if (sErr || !seasonRecord?.id) {
        console.error(`Error syncing season ${season.season_number}:`, sErr);
        return;
      }

      const episodeRows = esEpisodes.map((ep: any) => {
        const enEp = enEpByNum.get(ep.episode_number);
        return {
          show_id: candidate.id,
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
    }

    if (isNewSeason) {
      newItemsCount++;
      for (const userId of candidate.followers) {
        notifications.push({
          user_id: userId,
          type: "new_season",
          title: `Nueva temporada de ${candidate.title}`,
          message: `Se ha añadido ${cleanText(seasonEs.name) || `Temporada ${season.season_number}`}.`,
          media_type: "show",
          external_id: candidate.external_id,
          read: false,
          dedup_key: `new_season:${userId}:${candidate.id}:s${season.season_number}`,
        });
      }
    } else if (hadPreviousSync) {
      for (const ep of esEpisodes) {
        const key = `${season.season_number}:${ep.episode_number}`;
        const extKey = `ep/${ep.id}`;
        if (!existingEpKeys.has(key) && !existingEpKeys.has(extKey)) {
          newItemsCount++;
          const enEp = enEpByNum.get(ep.episode_number);
          const epTitle =
            cleanText(ep.name) ||
            cleanText(enEp?.name) ||
            `Episodio ${ep.episode_number}`;
          for (const userId of candidate.followers) {
            notifications.push({
              user_id: userId,
              type: "new_episode",
              title: `Nuevo episodio de ${candidate.title}`,
              message: `T${season.season_number}E${ep.episode_number}: ${epTitle}`,
              media_type: "show",
              external_id: candidate.external_id,
              read: false,
              dedup_key: `new_episode:${userId}:${candidate.id}:s${season.season_number}e${ep.episode_number}`,
            });
          }
        }
      }
    }
  });

  if (!dryRun) {
    await supabase
      .from("catalog_shows")
      .update({
        provider: "tmdb",
        total_seasons:
          typeof showData.number_of_seasons === "number"
            ? showData.number_of_seasons
            : seasons.filter((s) => s.season_number > 0).length,
        total_episodes:
          typeof showData.number_of_episodes === "number"
            ? showData.number_of_episodes
            : totalFetchedEpisodes,
        release_status: showData.status || null,
        last_synced_at: new Date().toISOString(),
      })
      .eq("id", candidate.id);
  }

  const insertedNotifs = await insertNotifications(
    supabase,
    notifications,
    dryRun,
  );
  return { notifications: insertedNotifs, new_items: newItemsCount };
}

// --- Fetch AniList Media ---
async function fetchAniListMedia(anilistId: number, type: "ANIME" | "MANGA") {
  const gqlQuery = `
    query ($id: Int, $type: MediaType) {
      Media(id: $id, type: $type) {
        id
        type
        status
        description(asHtml: false)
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
  sourceType: CandidateKind,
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

// --- Process AniList Anime Updates ---
async function processAniListAnimeUpdate(
  supabase: any,
  candidate: SyncCandidate,
  dryRun: boolean,
): Promise<{ notifications: number; new_items: number }> {
  const anilistId = extractNumericId(candidate.external_id, /^(?:anime-|show-)/);
  const sourceExtId = `anime-${anilistId}`;
  const hadPreviousSync = candidate.last_synced_at !== null;

  const [{ data: existingEpisodes }, { data: existingRelations }] =
    await Promise.all([
      supabase
        .from("catalog_episodes")
        .select("episode_number")
        .eq("show_id", candidate.id),
      supabase
        .from("media_relations")
        .select("target_external_id, relation_type")
        .eq("source_external_id", sourceExtId),
    ]);

  const existingEpNums = new Set<number>(
    (existingEpisodes || []).map((e: any) => e.episode_number),
  );
  const existingRelKeys = new Set<string>(
    (existingRelations || []).map(
      (r: any) => `${r.target_external_id}:${r.relation_type}`,
    ),
  );

  const media = await fetchAniListMedia(anilistId, "ANIME");
  const knownEpisodes = Math.min(
    MAX_GENERATED_ITEMS,
    media.episodes ??
      (media.nextAiringEpisode
        ? Math.max(0, media.nextAiringEpisode.episode - 1)
        : 0),
  );

  const newEpNums: number[] = [];
  for (let n = 1; n <= knownEpisodes; n++) {
    if (!existingEpNums.has(n)) newEpNums.push(n);
  }

  const allRelations = buildAniListRelations(media, "anime", sourceExtId);
  const newRelations = allRelations.filter(
    (r) => !existingRelKeys.has(`${r.target_external_id}:${r.relation_type}`),
  );

  if (!dryRun) {
    const { data: seasonRecord, error: sErr } = await supabase
      .from("catalog_seasons")
      .upsert(
        {
          show_id: candidate.id,
          season_number: 1,
          title: "Temporada 1",
          overview: cleanText(media.description),
          episode_count: knownEpisodes,
          air_date: formatAniListDate(media.startDate),
          poster_path: null,
          external_id: `anilist-anime-${anilistId}-s1`,
        },
        { onConflict: "show_id,season_number" },
      )
      .select("id")
      .single();

    if (sErr || !seasonRecord?.id) {
      throw new Error(`Error upserting anime season: ${sErr?.message}`);
    }

    if (newEpNums.length > 0) {
      const episodeRows = newEpNums.map((epNum) => ({
        show_id: candidate.id,
        season_id: seasonRecord.id,
        episode_number: epNum,
        title: `Episodio ${epNum}`,
        overview: null,
        air_date: null,
        still_path: null,
        vote_average: null,
        runtime: typeof media.duration === "number" ? media.duration : null,
        external_id: `anilist-anime-${anilistId}-ep-${epNum}`,
      }));
      await upsertInChunks(
        supabase,
        "catalog_episodes",
        episodeRows,
        "season_id,episode_number",
      );
    }

    if (allRelations.length > 0) {
      await upsertInChunks(
        supabase,
        "media_relations",
        allRelations,
        "source_external_id,target_external_id,relation_type",
      );
    }

    await supabase
      .from("catalog_shows")
      .update({
        provider: "anilist",
        is_anime: true,
        total_seasons: 1,
        total_episodes: knownEpisodes || null,
        release_status: media.status || null,
        last_synced_at: new Date().toISOString(),
      })
      .eq("id", candidate.id);
  }

  const notifications: NotificationRow[] = [];
  if (hadPreviousSync) {
    if (newEpNums.length > 0 && newEpNums.length <= 5) {
      for (const epNum of newEpNums) {
        for (const userId of candidate.followers) {
          notifications.push({
            user_id: userId,
            type: "new_episode",
            title: `Nuevo episodio de ${candidate.title}`,
            message: `Episodio ${epNum} disponible.`,
            media_type: "anime",
            external_id: sourceExtId,
            read: false,
            dedup_key: `new_episode:${userId}:${candidate.id}:s1e${epNum}`,
          });
        }
      }
    } else if (newEpNums.length > 5) {
      const minEp = newEpNums[0];
      const maxEp = newEpNums[newEpNums.length - 1];
      for (const userId of candidate.followers) {
        notifications.push({
          user_id: userId,
          type: "new_episode",
          title: `${newEpNums.length} nuevos episodios de ${candidate.title}`,
          message: `Episodios ${minEp} a ${maxEp} disponibles.`,
          media_type: "anime",
          external_id: sourceExtId,
          read: false,
          dedup_key: `new_episode:${userId}:${candidate.id}:s1e${minEp}-${maxEp}`,
        });
      }
    }

    notifications.push(...buildRelationNotifications(candidate, newRelations));
  }

  const insertedNotifs = await insertNotifications(
    supabase,
    notifications,
    dryRun,
  );
  return {
    notifications: insertedNotifs,
    new_items: newEpNums.length + newRelations.length,
  };
}

// --- Process AniList Manga Updates ---
async function processAniListMangaUpdate(
  supabase: any,
  candidate: SyncCandidate,
  dryRun: boolean,
): Promise<{ notifications: number; new_items: number }> {
  const anilistId = extractNumericId(candidate.external_id, /^manga-/);
  const sourceExtId = `manga-${anilistId}`;
  const hadPreviousSync = candidate.last_synced_at !== null;

  const [{ data: existingChapters }, { data: existingRelations }] =
    await Promise.all([
      supabase
        .from("catalog_chapters")
        .select("chapter_number")
        .eq("book_id", candidate.id),
      supabase
        .from("media_relations")
        .select("target_external_id, relation_type")
        .eq("source_external_id", sourceExtId),
    ]);

  const existingChNums = new Set<number>(
    (existingChapters || []).map((c: any) => Number(c.chapter_number)),
  );
  const existingRelKeys = new Set<string>(
    (existingRelations || []).map(
      (r: any) => `${r.target_external_id}:${r.relation_type}`,
    ),
  );

  const media = await fetchAniListMedia(anilistId, "MANGA");
  const totalChapters =
    typeof media.chapters === "number" ? media.chapters : null;
  const totalVolumes = typeof media.volumes === "number" ? media.volumes : null;
  const knownChapters = Math.min(MAX_GENERATED_ITEMS, totalChapters ?? 0);

  const newChNums: number[] = [];
  for (let n = 1; n <= knownChapters; n++) {
    if (!existingChNums.has(n)) newChNums.push(n);
  }

  const allRelations = buildAniListRelations(media, "manga", sourceExtId);
  const newRelations = allRelations.filter(
    (r) => !existingRelKeys.has(`${r.target_external_id}:${r.relation_type}`),
  );

  if (!dryRun) {
    if (newChNums.length > 0) {
      const chapterRows = newChNums.map((chNum) => ({
        book_id: candidate.id,
        chapter_number: chNum,
        title: `Capítulo ${chNum}`,
        release_date: null,
        external_id: `anilist-manga-${anilistId}-ch-${chNum}`,
      }));
      await upsertInChunks(
        supabase,
        "catalog_chapters",
        chapterRows,
        "book_id,chapter_number",
      );
    }

    if (allRelations.length > 0) {
      await upsertInChunks(
        supabase,
        "media_relations",
        allRelations,
        "source_external_id,target_external_id,relation_type",
      );
    }

    await supabase
      .from("catalog_books")
      .update({
        provider: "anilist",
        type: "manga",
        total_chapters: totalChapters,
        total_volumes: totalVolumes,
        release_status: media.status || null,
        last_synced_at: new Date().toISOString(),
      })
      .eq("id", candidate.id);
  }

  const notifications: NotificationRow[] = [];
  if (hadPreviousSync) {
    if (newChNums.length > 0 && newChNums.length <= 5) {
      for (const chNum of newChNums) {
        for (const userId of candidate.followers) {
          notifications.push({
            user_id: userId,
            type: "new_chapter",
            title: `Nuevo capítulo de ${candidate.title}`,
            message: `Capítulo ${chNum} disponible.`,
            media_type: "manga",
            external_id: sourceExtId,
            read: false,
            dedup_key: `new_chapter:${userId}:${candidate.id}:ch${chNum}`,
          });
        }
      }
    } else if (newChNums.length > 5) {
      const minCh = newChNums[0];
      const maxCh = newChNums[newChNums.length - 1];
      for (const userId of candidate.followers) {
        notifications.push({
          user_id: userId,
          type: "new_chapter",
          title: `${newChNums.length} nuevos capítulos de ${candidate.title}`,
          message: `Capítulos ${minCh} a ${maxCh} disponibles.`,
          media_type: "manga",
          external_id: sourceExtId,
          read: false,
          dedup_key: `new_chapter:${userId}:${candidate.id}:ch${minCh}-${maxCh}`,
        });
      }
    }

    notifications.push(...buildRelationNotifications(candidate, newRelations));
  }

  const insertedNotifs = await insertNotifications(
    supabase,
    notifications,
    dryRun,
  );
  return {
    notifications: insertedNotifs,
    new_items: newChNums.length + newRelations.length,
  };
}

// --- Process IGDB Game Updates ---
async function processIgdbGameUpdate(
  supabase: any,
  candidate: SyncCandidate,
  dryRun: boolean,
): Promise<{ notifications: number; new_items: number }> {
  const igdbId = extractNumericId(candidate.external_id, /^game-/);
  const sourceExtId = `game-${igdbId}`;
  const hadPreviousSync = candidate.last_synced_at !== null;

  const [{ data: existingDlcs }, { data: existingRelations }] =
    await Promise.all([
      supabase
        .from("catalog_dlcs")
        .select("external_id")
        .eq("parent_game_id", candidate.id),
      supabase
        .from("media_relations")
        .select("target_external_id, relation_type")
        .eq("source_external_id", sourceExtId),
    ]);

  const existingDlcIds = new Set<string>(
    (existingDlcs || []).map((d: any) => d.external_id),
  );
  const existingRelKeys = new Set<string>(
    (existingRelations || []).map(
      (r: any) => `${r.target_external_id}:${r.relation_type}`,
    ),
  );

  const games = await igdbPost(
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
  );

  const game = games[0];
  if (!game) throw new Error(`Juego IGDB ${igdbId} no encontrado`);

  const dlcsMap = new Map<string, any>();
  const addDlcs = (list: any[] | undefined, dlcType: "dlc" | "expansion" | "season_pass") => {
    for (const d of list || []) {
      if (!d?.id || !d?.name) continue;
      const extId = `game-${d.id}`;
      if (!dlcsMap.has(extId)) {
        dlcsMap.set(extId, {
          parent_game_id: candidate.id,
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

  const allDlcs = Array.from(dlcsMap.values());
  const newDlcs = allDlcs.filter((d) => !existingDlcIds.has(d.external_id));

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
    } catch {
      // Non-fatal
    }
  }

  const allRelations = Array.from(relationsMap.values());
  const newRelations = allRelations.filter(
    (r) => !existingRelKeys.has(`${r.target_external_id}:${r.relation_type}`),
  );

  if (!dryRun) {
    if (allDlcs.length > 0) {
      await upsertInChunks(
        supabase,
        "catalog_dlcs",
        allDlcs,
        "external_id",
      );
    }

    if (allRelations.length > 0) {
      await upsertInChunks(
        supabase,
        "media_relations",
        allRelations,
        "source_external_id,target_external_id,relation_type",
      );
    }

    await supabase
      .from("catalog_games")
      .update({ last_synced_at: new Date().toISOString() })
      .eq("id", candidate.id);
  }

  const notifications: NotificationRow[] = [];
  if (hadPreviousSync) {
    for (const dlc of newDlcs) {
      for (const userId of candidate.followers) {
        notifications.push({
          user_id: userId,
          type: "new_dlc",
          title: `Nuevo DLC para ${candidate.title}`,
          message: `${dlc.title} (${dlc.dlc_type})`,
          media_type: "game",
          external_id: sourceExtId,
          read: false,
          dedup_key: `new_dlc:${userId}:${candidate.id}:${dlc.external_id}`,
        });
      }
    }

    notifications.push(...buildRelationNotifications(candidate, newRelations));
  }

  const insertedNotifs = await insertNotifications(
    supabase,
    notifications,
    dryRun,
  );
  return {
    notifications: insertedNotifs,
    new_items: newDlcs.length + newRelations.length,
  };
}

// --- Handler ---
serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    let body: Record<string, unknown> = {};
    if (req.method === "POST") {
      const raw = await req.text();
      if (raw.trim()) {
        body = JSON.parse(raw);
      }
    }

    const requestedBatch = Number(body?.batch_size);
    const batchSize = Number.isFinite(requestedBatch) && requestedBatch > 0
      ? Math.min(MAX_BATCH_SIZE, Math.floor(requestedBatch))
      : DEFAULT_BATCH_SIZE;
    const dryRun = body?.dry_run === true;

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey, {
      db: { schema: "trackverse" },
    });

    const candidates = await collectOldestCandidates(supabase, batchSize);

    let notificationsCreated = 0;
    let totalNewItems = 0;
    const errors: Array<{ id: string; kind: string; error: string }> = [];
    const results: Array<{
      id: string;
      kind: CandidateKind;
      external_id: string;
      new_items: number;
      notifications: number;
    }> = [];

    for (const candidate of candidates) {
      try {
        let outcome: { notifications: number; new_items: number };
        if (candidate.kind === "show") {
          outcome = await processTmdbShowUpdate(supabase, candidate, dryRun);
        } else if (candidate.kind === "anime") {
          outcome = await processAniListAnimeUpdate(supabase, candidate, dryRun);
        } else if (candidate.kind === "manga") {
          outcome = await processAniListMangaUpdate(supabase, candidate, dryRun);
        } else {
          outcome = await processIgdbGameUpdate(supabase, candidate, dryRun);
        }

        notificationsCreated += outcome.notifications;
        totalNewItems += outcome.new_items;
        results.push({
          id: candidate.id,
          kind: candidate.kind,
          external_id: candidate.external_id,
          new_items: outcome.new_items,
          notifications: outcome.notifications,
        });
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : "Error desconocido";
        console.error(
          `sync-catalog-updates failed for ${candidate.kind}/${candidate.id}:`,
          err,
        );
        errors.push({
          id: candidate.id,
          kind: candidate.kind,
          error: message,
        });
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        dry_run: dryRun,
        batch_size: batchSize,
        processed: results.length,
        new_items_detected: totalNewItems,
        notifications_created: notificationsCreated,
        errors,
        results,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (e: unknown) {
    const message = e instanceof Error ? e.message : "Error desconocido";
    console.error("sync-catalog-updates fatal error:", e);
    return new Response(JSON.stringify({ error: message }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 500,
    });
  }
});
