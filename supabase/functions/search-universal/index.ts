import { serve } from "https://deno.land/std@0.168.0/http/server.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const REQUEST_TIMEOUT_MS = 8000;

type MediaType = "game" | "show" | "movie" | "anime" | "manga" | "book";
type Provider =
  | "igdb"
  | "tmdb"
  | "anilist"
  | "google_books"
  | "open_library";

interface SearchResultItem {
  id: string;
  external_id: string;
  provider: Provider;
  type: MediaType;
  title: string;
  cover_url: string | null;
  backdrop_url: string | null;
  description: string | null;
  metadata: {
    creator: string | null;
    extra_info: string;
    total_prog: number | null;
    rating: number | null;
    year: number | null;
    original_title?: string | null;
    alt_titles?: string[] | null;
    vote_count?: number | null;
    popularity?: number | null;
    release_status?: string | null;
    total_volumes?: number | null;
  };
}

interface InternalCandidate {
  item: SearchResultItem;
  altTitles: string[];
  originalLanguage?: string | null;
  isAnimeFormat?: boolean;
  providerRank: number;
}

// --- Module-level Twitch OAuth token cache for IGDB ---
let cachedToken: string | null = null;
let tokenExpiry = 0;

async function getTwitchToken(forceRefresh = false): Promise<string | null> {
  const clientId = Deno.env.get("IGDB_CLIENT");
  const clientSecret = Deno.env.get("IGDB_API");

  if (!clientId || !clientSecret) {
    console.warn("IGDB credentials (IGDB_CLIENT / IGDB_API) not configured");
    return null;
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
    throw new Error(`Twitch OAuth token request failed: ${tokenRes.status}`);
  }

  const tokenData = await tokenRes.json();
  if (!tokenData?.access_token) {
    throw new Error("Twitch OAuth access_token missing in response");
  }

  cachedToken = tokenData.access_token;
  const expiresInSec = Number(tokenData.expires_in) || 3600;
  tokenExpiry = Date.now() + expiresInSec * 1000;
  return cachedToken;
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

function escapeApicalypse(input: string): string {
  return input
    .replace(/\\/g, "\\\\")
    .replace(/"/g, '\\"')
    .replace(/[\r\n\t;]+/g, " ")
    .trim();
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

function extractYear(dateStr: string | null | undefined): number | null {
  if (!dateStr) return null;
  const match = String(dateStr).match(/\b(1[89]\d{2}|20\d{2})\b/);
  return match ? Number(match[1]) : null;
}

const SUFFIX_PATTERNS: RegExp[] = [
  /\s*\(\s*(?:tv|anime|manga|ova|ona|special|movie|film|series|remaster(?:ed)?|remake|hd|4k|definitive|complete|goty|game of the year|director'?s cut|extended|enhanced|special|anniversary|digital|ultimate|deluxe)\s*(?:edition)?\s*\)\s*/gi,
  /\s*[-:–—]?\s*\b(?:remastered|remake|hd remaster|definitive edition|goty edition|game of the year edition|complete edition|director'?s cut|enhanced edition|special edition|anniversary edition|extended edition|ultimate edition|deluxe edition|season\s*1|temporada\s*1|1st\s*season|s1|cour\s*1|tv\s*series|tv)\b\s*$/gi,
];

function canonicalKey(raw: string): string {
  let s = raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  // Strip common Japanese theatrical prefixes like 映画 / 劇場版
  s = s.replace(/^(?:映画|劇場版)\s*[『「【(]?\s*/u, "");

  for (let pass = 0; pass < 2; pass++) {
    for (const pattern of SUFFIX_PATTERNS) {
      s = s.replace(pattern, " ");
    }
  }

  return s
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Romaji-friendly normalization for matching manga/book editions
 * (e.g. "Takopii no Genzai" <-> "Takopī no Genzai" <-> "Takopi no Genzai").
 */
function romajiKey(raw: string): string {
  return canonicalKey(raw)
    .replace(/([aeiou])\1+/g, "$1")
    .replace(/\bou\b/g, "o")
    .replace(/ou/g, "o")
    .replace(/uu/g, "u");
}

function normCreator(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\p{L}\p{N}]/gu, "");
}

function yearsSimilar(a: number | null, b: number | null): boolean {
  if (a === null || b === null) return true;
  return Math.abs(a - b) <= 1;
}

function getAllKeys(candidate: InternalCandidate): string[] {
  const keys = new Set<string>();
  const primary = canonicalKey(candidate.item.title);
  if (primary) keys.add(primary);
  for (const alt of candidate.altTitles) {
    const k = canonicalKey(alt);
    if (k) keys.add(k);
  }
  return Array.from(keys);
}

function mergeMissingFields(
  target: SearchResultItem,
  fallback: SearchResultItem,
): void {
  if (!target.description && fallback.description) {
    target.description = fallback.description;
  }
  if (!target.cover_url && fallback.cover_url) {
    target.cover_url = fallback.cover_url;
  }
  if (!target.backdrop_url && fallback.backdrop_url) {
    target.backdrop_url = fallback.backdrop_url;
  }
  if (target.metadata.rating === null && fallback.metadata.rating !== null) {
    target.metadata.rating = fallback.metadata.rating;
  }
  if (
    target.metadata.total_prog === null &&
    fallback.metadata.total_prog !== null
  ) {
    target.metadata.total_prog = fallback.metadata.total_prog;
  }
}

function richnessScore(item: SearchResultItem): number {
  let score = 0;
  if (item.cover_url) score += 2;
  if (item.backdrop_url) score += 2;
  if (item.description) score += 2;
  if (item.metadata.rating !== null) score += 1;
  if (item.metadata.total_prog !== null) score += 1;
  if (item.metadata.year !== null) score += 1;
  return score;
}

function relevanceScore(candidate: InternalCandidate, queryKey: string): number {
  if (!queryKey) return 0;
  const keys = getAllKeys(candidate);
  let best = 0;
  for (const k of keys) {
    if (k === queryKey) return 3;
    if (k.startsWith(queryKey)) best = Math.max(best, 2);
    else if (k.includes(queryKey)) best = Math.max(best, 1);
  }
  return best;
}

const VALID_TYPES = new Set<MediaType>([
  "game",
  "show",
  "movie",
  "anime",
  "manga",
  "book",
]);

function parseRequestedTypes(rawTypes: unknown): Set<MediaType> | null {
  if (!Array.isArray(rawTypes) || rawTypes.length === 0) return null;
  const parsed = new Set<MediaType>();
  for (const t of rawTypes) {
    if (typeof t === "string") {
      const normalized = t.trim().toLowerCase() as MediaType;
      if (VALID_TYPES.has(normalized)) {
        parsed.add(normalized);
      }
    }
  }
  return parsed.size > 0 ? parsed : null;
}

const logError = (apiName: string) => (e: unknown): InternalCandidate[] => {
  console.error(`${apiName} search error:`, e);
  return [];
};

// --- 1. IGDB (Games) ---
async function searchIGDB(query: string): Promise<InternalCandidate[]> {
  const clientId = Deno.env.get("IGDB_CLIENT");
  if (!clientId) {
    console.warn("IGDB_CLIENT not configured");
    return [];
  }

  const escaped = escapeApicalypse(query);
  if (!escaped) return [];

  const runSearch = async (token: string) => {
    const rawSearch = `
      search "${escaped}";
      fields name, alternative_names.name, cover.url, artworks.url, screenshots.url,
             summary, first_release_date, involved_companies.company.name,
             aggregated_rating, rating;
      limit 8;
    `;
    return await fetchWithTimeout("https://api.igdb.com/v4/games", {
      method: "POST",
      headers: {
        "Client-ID": clientId,
        Authorization: `Bearer ${token}`,
        "Content-Type": "text/plain",
      },
      body: rawSearch,
    });
  };

  let token = await getTwitchToken();
  if (!token) return [];

  let searchRes = await runSearch(token);
  if (searchRes.status === 401) {
    token = await getTwitchToken(true);
    if (!token) return [];
    searchRes = await runSearch(token);
  }

  if (!searchRes.ok) {
    throw new Error(`IGDB search failed: ${searchRes.status}`);
  }

  const data = await searchRes.json();
  if (!Array.isArray(data)) return [];

  return data.map((g: any) => {
    const year = g.first_release_date
      ? new Date(g.first_release_date * 1000).getUTCFullYear()
      : null;
    const ratingRaw = g.aggregated_rating ?? g.rating ?? null;
    const rating =
      typeof ratingRaw === "number" ? Math.round(ratingRaw) / 10 : null;
    const backdropSource = g.artworks?.[0]?.url || g.screenshots?.[0]?.url;
    const id = `game-${g.id}`;

    return {
      item: {
        id,
        external_id: id,
        provider: "igdb",
        type: "game",
        title: cleanText(g.name) || "Sin título",
        cover_url: normalizeIgdbImage(g.cover?.url, "t_cover_big"),
        backdrop_url: normalizeIgdbImage(backdropSource, "t_1080p"),
        description: cleanText(g.summary),
        metadata: {
          creator: g.involved_companies?.[0]?.company?.name || null,
          extra_info: year ? String(year) : "Videojuego",
          total_prog: null,
          rating,
          year,
        },
      },
      altTitles: Array.isArray(g.alternative_names)
        ? g.alternative_names.map((a: any) => a?.name).filter(Boolean)
        : [],
      providerRank: 1,
    };
  });
}

// --- 2. TMDB (Shows & Movies) ---
async function searchTMDB(
  query: string,
  allowedTypes: Set<MediaType> | null,
): Promise<InternalCandidate[]> {
  const apiKey = Deno.env.get("TMDB_API");
  if (!apiKey) {
    console.warn("TMDB_API not configured");
    return [];
  }

  const wantShows = !allowedTypes || allowedTypes.has("show");
  const wantMovies = !allowedTypes || allowedTypes.has("movie");
  if (!wantShows && !wantMovies) return [];

  const esUrl =
    `https://api.themoviedb.org/3/search/multi?api_key=${apiKey}&query=${encodeURIComponent(query)}&language=es-ES&include_adult=false&page=1`;
  const res = await fetchWithTimeout(esUrl);
  if (!res.ok) throw new Error(`TMDB API error: ${res.status}`);

  const data = await res.json();
  const rawResults = (Array.isArray(data?.results) ? data.results : []).filter(
    (item: any) => {
      if (item.media_type === "tv") return wantShows;
      if (item.media_type === "movie") return wantMovies;
      return false;
    },
  );

  const selected = rawResults.slice(0, 10);

  // Fallback to en-US if any item is missing title or overview in es-ES
  const needsEnglishFallback = selected.some((item: any) => {
    const isMovie = item.media_type === "movie";
    const t = cleanText(isMovie ? item.title : item.name);
    const o = cleanText(item.overview);
    return !t || !o;
  });

  const enByKey = new Map<string, any>();
  if (needsEnglishFallback && selected.length > 0) {
    try {
      const enUrl =
        `https://api.themoviedb.org/3/search/multi?api_key=${apiKey}&query=${encodeURIComponent(query)}&language=en-US&include_adult=false&page=1`;
      const enRes = await fetchWithTimeout(enUrl, {}, 5000);
      if (enRes.ok) {
        const enData = await enRes.json();
        for (const r of enData?.results || []) {
          if (r.media_type === "tv" || r.media_type === "movie") {
            enByKey.set(`${r.media_type}:${r.id}`, r);
          }
        }
      }
    } catch (err) {
      console.warn("TMDB en-US fallback failed:", err);
    }
  }

  return selected.map((item: any) => {
    const isMovie = item.media_type === "movie";
    const enItem = enByKey.get(`${item.media_type}:${item.id}`);
    const title =
      cleanText(isMovie ? item.title : item.name) ||
      cleanText(isMovie ? enItem?.title : enItem?.name) ||
      cleanText(isMovie ? item.original_title : item.original_name) ||
      "Sin título";
    const description =
      cleanText(item.overview) || cleanText(enItem?.overview) || null;
    const releaseDate = isMovie ? item.release_date : item.first_air_date;
    const year = extractYear(releaseDate);
    const id = isMovie ? `movie-${item.id}` : `show-${item.id}`;
    const rating =
      typeof item.vote_average === "number" && item.vote_average > 0
        ? Math.round(item.vote_average * 10) / 10
        : null;

    const altTitles: string[] = [];
    for (const candidate of [
      isMovie ? item.original_title : item.original_name,
      isMovie ? enItem?.title : enItem?.name,
    ]) {
      const c = cleanText(candidate);
      if (c && c !== title) altTitles.push(c);
    }

    return {
      item: {
        id,
        external_id: id,
        provider: "tmdb",
        type: isMovie ? "movie" : "show",
        title,
        cover_url: item.poster_path
          ? `https://image.tmdb.org/t/p/w500${item.poster_path}`
          : null,
        backdrop_url: item.backdrop_path
          ? `https://image.tmdb.org/t/p/w1280${item.backdrop_path}`
          : null,
        description,
        metadata: {
          creator: isMovie ? "Película" : "Serie de TV",
          extra_info: year ? String(year) : (isMovie ? "Película" : "Serie"),
          total_prog: null,
          rating,
          year,
          original_title: cleanText(isMovie ? item.original_title : item.original_name) || null,
          vote_count: typeof item.vote_count === "number" ? item.vote_count : null,
          popularity: typeof item.popularity === "number" ? Math.round(item.popularity * 10) / 10 : null,
        },
      },
      altTitles,
      originalLanguage: item.original_language || null,
      providerRank: 2,
    };
  });
}

// --- 3. AniList (Anime & Manga) ---
async function searchAniList(
  query: string,
  allowedTypes: Set<MediaType> | null,
): Promise<InternalCandidate[]> {
  const wantAnime = !allowedTypes || allowedTypes.has("anime");
  const wantManga = !allowedTypes || allowedTypes.has("manga");
  if (!wantAnime && !wantManga) return [];

  const fields = `
    id
    format
    status
    title { romaji english native }
    coverImage { extraLarge large }
    bannerImage
    description(asHtml: false)
    seasonYear
    startDate { year }
    averageScore
  `;

  const parts: string[] = [];
  if (wantAnime) {
    parts.push(`
      animePage: Page(page: 1, perPage: 10) {
        media(search: $search, type: ANIME, sort: [SEARCH_MATCH, POPULARITY_DESC]) {
          ${fields}
          episodes
          studios(isMain: true) { nodes { name } }
        }
      }
    `);
  }
  if (wantManga) {
    parts.push(`
      mangaPage: Page(page: 1, perPage: 6) {
        media(search: $search, type: MANGA, sort: [SEARCH_MATCH, POPULARITY_DESC]) {
          ${fields}
          chapters
          volumes
          staff(perPage: 3, sort: [FAVOURITES_DESC]) {
            edges { role node { name { full } } }
          }
        }
      }
    `);
  }

  const gqlQuery = `query ($search: String) { ${parts.join("\n")} }`;

  const res = await fetchWithTimeout("https://graphql.anilist.co", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify({ query: gqlQuery, variables: { search: query } }),
  });

  if (!res.ok) throw new Error(`AniList API error: ${res.status}`);

  const result = await res.json();
  if (result.errors) {
    throw new Error(`AniList GraphQL error: ${JSON.stringify(result.errors)}`);
  }

  const out: InternalCandidate[] = [];

  for (const a of result?.data?.animePage?.media || []) {
    const title =
      cleanText(a.title?.english) ||
      cleanText(a.title?.romaji) ||
      cleanText(a.title?.native) ||
      "Sin título";
    const year = a.seasonYear ?? a.startDate?.year ?? null;
    const rating =
      typeof a.averageScore === "number" ? a.averageScore / 10 : null;
    const id = `anime-${a.id}`;

    out.push({
      item: {
        id,
        external_id: id,
        provider: "anilist",
        type: "anime",
        title,
        cover_url: a.coverImage?.extraLarge || a.coverImage?.large || null,
        backdrop_url: a.bannerImage || null,
        description: stripHtml(a.description),
        metadata: {
          creator: a.studios?.nodes?.[0]?.name || "Estudio de Anime",
          extra_info: year ? `${year} · Anime` : "Anime",
          total_prog: a.episodes ?? null,
          rating,
          year,
          release_status: a.status || null,
        },
      },
      altTitles: [a.title?.english, a.title?.romaji, a.title?.native].filter(
        Boolean,
      ),
      isAnimeFormat: a.format === "MOVIE",
      providerRank: 3, // Prioritized over TMDB for matching anime
    });
  }

  for (const m of result?.data?.mangaPage?.media || []) {
    const title =
      cleanText(m.title?.english) ||
      cleanText(m.title?.romaji) ||
      cleanText(m.title?.native) ||
      "Sin título";
    const year = m.seasonYear ?? m.startDate?.year ?? null;
    const rating =
      typeof m.averageScore === "number" ? m.averageScore / 10 : null;
    const authorEdge =
      (m.staff?.edges || []).find((e: any) =>
        /story/i.test(e?.role || "")
      ) || m.staff?.edges?.[0];
    const id = `manga-${m.id}`;

    out.push({
      item: {
        id,
        external_id: id,
        provider: "anilist",
        type: "manga",
        title,
        cover_url: m.coverImage?.extraLarge || m.coverImage?.large || null,
        backdrop_url: m.bannerImage || null,
        description: stripHtml(m.description),
        metadata: {
          creator: authorEdge?.node?.name?.full || "Manga",
          extra_info: year ? `${year} · Manga` : "Manga",
          total_prog: m.chapters ?? null,
          rating,
          year,
          release_status: m.status || null,
          total_volumes: m.volumes ?? null,
        },
      },
      altTitles: [m.title?.english, m.title?.romaji, m.title?.native].filter(
        Boolean,
      ),
      providerRank: 3,
    });
  }

  return out;
}

// --- 4. Google Books + Open Library Fallback ---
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
  return raw
    .replace(/^http:/i, "https:")
    .replace(/&edge=curl/gi, "");
}

async function searchOpenLibrary(query: string): Promise<InternalCandidate[]> {
  const url =
    `https://openlibrary.org/search.json?q=${encodeURIComponent(query)}&limit=6&fields=key,title,subtitle,author_name,first_publish_year,cover_i,number_of_pages_median,ratings_average`;
  const res = await fetchWithTimeout(url);
  if (!res.ok) throw new Error(`Open Library API error: ${res.status}`);

  const data = await res.json();
  const docs = Array.isArray(data?.docs) ? data.docs : [];

  return docs
    .filter((doc: any) => doc?.key && doc?.title)
    .map((doc: any) => {
      const workKey = String(doc.key).replace(/^\/works\//, "");
      const id = `ol-${workKey}`;
      const year = typeof doc.first_publish_year === "number"
        ? doc.first_publish_year
        : null;
      const pages = typeof doc.number_of_pages_median === "number"
        ? doc.number_of_pages_median
        : null;
      const rating = typeof doc.ratings_average === "number"
        ? Math.round(doc.ratings_average * 2 * 10) / 10
        : null;

      return {
        item: {
          id,
          external_id: id,
          provider: "open_library",
          type: "book",
          title: cleanText(doc.title) || "Sin título",
          cover_url: doc.cover_i
            ? `https://covers.openlibrary.org/b/id/${doc.cover_i}-L.jpg`
            : null,
          backdrop_url: null,
          description: null,
          metadata: {
            creator: doc.author_name?.[0] || "Autor desconocido",
            extra_info: pages
              ? `${pages} págs`
              : (year ? String(year) : "Libro"),
            total_prog: pages,
            rating,
            year,
          },
        },
        altTitles: doc.subtitle ? [`${doc.title}: ${doc.subtitle}`] : [],
        providerRank: 0,
      };
    });
}

async function searchBooks(query: string): Promise<InternalCandidate[]> {
  try {
    const apiKey = Deno.env.get("GOOGLE_BOOKS_API_KEY");
    let url =
      `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(query)}&maxResults=6`;
    if (apiKey) {
      url += `&key=${encodeURIComponent(apiKey)}`;
    }

    const res = await fetchWithTimeout(url);
    if (res.status === 429 || !res.ok) {
      console.warn(
        `Google Books returned ${res.status}, falling back to Open Library`,
      );
      return await searchOpenLibrary(query);
    }

    const data = await res.json();
    const items = Array.isArray(data?.items) ? data.items : [];
    if (items.length === 0) {
      return await searchOpenLibrary(query);
    }

    return items
      .filter((item: any) => item?.id && item?.volumeInfo?.title)
      .map((item: any) => {
        const info = item.volumeInfo;
        const year = extractYear(info.publishedDate);
        const pages = typeof info.pageCount === "number"
          ? info.pageCount
          : null;
        const rating = typeof info.averageRating === "number"
          ? Math.round(info.averageRating * 2 * 10) / 10
          : null;
        const id = `book-${item.id}`;

        return {
          item: {
            id,
            external_id: id,
            provider: "google_books",
            type: "book",
            title: cleanText(info.title) || "Sin título",
            cover_url: normalizeGoogleBookCover(info.imageLinks),
            backdrop_url: null,
            description: stripHtml(info.description),
            metadata: {
              creator: info.authors?.[0] || "Autor desconocido",
              extra_info: pages
                ? `${pages} págs`
                : (year ? String(year) : "Libro"),
              total_prog: pages,
              rating,
              year,
            },
          },
          altTitles: info.subtitle ? [`${info.title}: ${info.subtitle}`] : [],
          providerRank: 1,
        };
      });
  } catch (err) {
    console.warn("Google Books error, falling back to Open Library:", err);
    return await searchOpenLibrary(query);
  }
}

// --- Deduplication & Ranking ---
function deduplicateAndSort(
  candidates: InternalCandidate[],
  query: string,
): SearchResultItem[] {
  // Pass 1: Strict deduplication by (provider, external_id)
  const byProviderExt = new Map<string, InternalCandidate>();
  for (const c of candidates) {
    if (!c?.item?.title || !c.item.external_id) continue;
    const key = `${c.item.provider}::${c.item.external_id}`;
    if (!byProviderExt.has(key)) {
      byProviderExt.set(key, c);
    }
  }

  let deduped = Array.from(byProviderExt.values());

  // Pass 2: Cross-provider TMDB <-> AniList anime deduplication (prioritize AniList)
  const anilistAnimes = deduped.filter(
    (c) => c.item.provider === "anilist" && c.item.type === "anime",
  );
  if (anilistAnimes.length > 0) {
    const kept: InternalCandidate[] = [];
    for (const c of deduped) {
      if (
        c.item.provider === "tmdb" &&
        (c.item.type === "show" || c.item.type === "movie")
      ) {
        const tmdbKeys = new Set(getAllKeys(c));
        const tmdbRomaji = new Set(
          [c.item.title, ...c.altTitles].map((t) => romajiKey(t)).filter(Boolean),
        );
        const match = anilistAnimes.find((a) => {
          if (c.item.type === "movie" && !a.isAnimeFormat) return false;
          if (!yearsSimilar(c.item.metadata.year, a.item.metadata.year)) {
            return false;
          }
          const aniKeys = getAllKeys(a);
          if (aniKeys.some((ak) => tmdbKeys.has(ak))) return true;
          const aniRomaji = [a.item.title, ...a.altTitles]
            .map((t) => romajiKey(t))
            .filter(Boolean);
          if (aniRomaji.some((ar) => tmdbRomaji.has(ar))) return true;
          // Safe prefix/contains check for native Japanese movie titles (e.g. "タコピーの原罪 ありがとう...")
          for (const tk of tmdbKeys) {
            if (tk.length < 4) continue;
            for (const ak of aniKeys) {
              if (ak.length < 4) continue;
              const minLen = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(tk)
                ? 4
                : 10;
              if (tk.length >= minLen && ak.length >= minLen) {
                if (tk.includes(ak) || ak.includes(tk)) return true;
              }
            }
          }
          return false;
        });

        if (match) {
          // Keep AniList, enriching any missing metadata from TMDB
          mergeMissingFields(match.item, c.item);
          continue;
        }
      }
      kept.push(c);
    }
    deduped = kept;
  }

  // Pass 2.5: Cross-provider Books (Google Books / Open Library) <-> AniList Manga deduplication
  // Prevents manga editions like "Takopī no Genzai" (Taizan5) from showing up again as a Book
  const anilistMangas = deduped.filter(
    (c) => c.item.provider === "anilist" && c.item.type === "manga",
  );
  if (anilistMangas.length > 0) {
    const kept: InternalCandidate[] = [];
    for (const c of deduped) {
      if (
        c.item.type === "book" &&
        (c.item.provider === "google_books" || c.item.provider === "open_library")
      ) {
        const bookRomajiKeys = [c.item.title, ...c.altTitles]
          .map((t) => romajiKey(t))
          .filter(Boolean);
        const bookKeySet = new Set(bookRomajiKeys);
        const bookCreator = normCreator(c.item.metadata.creator);
        const bookFirstWord = bookRomajiKeys[0]?.split(" ")[0] || "";

        const match = anilistMangas.find((m) => {
          const mangaRomajiKeys = [m.item.title, ...m.altTitles]
            .map((t) => romajiKey(t))
            .filter(Boolean);
          if (mangaRomajiKeys.some((mk) => bookKeySet.has(mk))) return true;

          // Match when same creator (e.g. Taizan5 / Taizan 5) and matching title prefix
          const mangaCreator = normCreator(m.item.metadata.creator);
          if (bookCreator && mangaCreator && bookCreator === mangaCreator) {
            if (
              bookFirstWord.length >= 4 &&
              mangaRomajiKeys.some((mk) => mk.split(" ")[0] === bookFirstWord)
            ) {
              return true;
            }
          }
          return false;
        });

        if (match) {
          mergeMissingFields(match.item, c.item);
          continue;
        }
      }
      kept.push(c);
    }
    deduped = kept;
  }

  // Pass 3: Deduplicate within same type by canonicalKey
  const byTypeCanon = new Map<string, InternalCandidate>();
  for (const c of deduped) {
    const canon = canonicalKey(c.item.title);
    if (!canon) {
      byTypeCanon.set(`__raw__::${c.item.provider}::${c.item.external_id}`, c);
      continue;
    }
    const key = `${c.item.type}::${canon}`;
    const existing = byTypeCanon.get(key);
    if (!existing) {
      byTypeCanon.set(key, c);
      continue;
    }

    const preferNew =
      c.providerRank > existing.providerRank ||
      (c.providerRank === existing.providerRank &&
        richnessScore(c.item) > richnessScore(existing.item));

    if (preferNew) {
      mergeMissingFields(c.item, existing.item);
      byTypeCanon.set(key, c);
    } else {
      mergeMissingFields(existing.item, c.item);
    }
  }

  // Pass 3.5: Filter obvious IGDB secondary editions/variants when a matching base game exists
  const IGDB_VARIANT_CONTENT_RE =
    /\b(?:collector'?s\s+edition|limited\s+edition|tarnished\s+edition|day\s+one\s+edition|launch\s+edition|pre-?order|soundtrack|artbook|bundle|season\s+pass)\b/i;
  const IGDB_VARIANT_PLATFORM_RE = /\s+(?:gb|ds|gba)$/i;
  const IGDB_VARIANT_STRIP_RE =
    /\s*[-:–—(\[]?\s*(?:the\s+|digital\s+|original\s+|official\s+|complete\s+|ultimate\s+|deluxe\s+|special\s+)*\b(?:collector'?s\s+edition|limited\s+edition|tarnished\s+edition|day\s+one\s+edition|launch\s+edition|pre-?order|soundtrack|artbook|bundle|season\s+pass)\b.*$/i;

  const isIgdbSecondaryVariant = (rawTitle: string): boolean => {
    const trimmed = rawTitle.trim();
    return (
      IGDB_VARIANT_CONTENT_RE.test(trimmed) ||
      IGDB_VARIANT_PLATFORM_RE.test(trimmed)
    );
  };

  const extractIgdbVariantBaseKey = (rawTitle: string): string => {
    let base = rawTitle.trim();
    if (IGDB_VARIANT_PLATFORM_RE.test(base)) {
      base = base.replace(IGDB_VARIANT_PLATFORM_RE, "").trim();
    }
    if (IGDB_VARIANT_CONTENT_RE.test(base)) {
      base = base.replace(IGDB_VARIANT_STRIP_RE, "").trim();
    }
    return canonicalKey(base);
  };

  const baseIgdbKeys = new Set<string>();
  for (const c of byTypeCanon.values()) {
    if (
      c.item.provider === "igdb" &&
      c.item.type === "game" &&
      !isIgdbSecondaryVariant(c.item.title)
    ) {
      const k = canonicalKey(c.item.title);
      if (k) baseIgdbKeys.add(k);
    }
  }

  const afterVariantFilter: InternalCandidate[] = [];
  for (const c of byTypeCanon.values()) {
    if (
      c.item.provider === "igdb" &&
      c.item.type === "game" &&
      isIgdbSecondaryVariant(c.item.title)
    ) {
      const variantBase = extractIgdbVariantBaseKey(c.item.title);
      if (variantBase && baseIgdbKeys.has(variantBase)) {
        continue;
      }
    }
    afterVariantFilter.push(c);
  }

  // Pass 4: Collapse multiple seasons of the same anime into one entry using title + altTitles
  // (e.g. "Attack on Titan Season 2", "Season 3", or romaji "Maomao no Hitorigoto" / "The Apothecary Diaries")
  const seasonSuffixPattern =
    /\s*[-:–—]?\s*(?:(?:the\s+)?final\s+season|season\s*\d+|temporada\s*\d+|\d+(?:st|nd|rd|th)\s+season|s\d+|part\s*\d+|parte\s*\d+|cour\s*\d+|\b(?:ii|iii|iv|v)\b)\s*$/i;

  const stripSeasonBase = (raw: string): { base: string; hasSeasonSuffix: boolean } => {
    let s = canonicalKey(raw);
    let stripped = false;
    for (let pass = 0; pass < 3; pass++) {
      const next = s.replace(seasonSuffixPattern, "").trim();
      if (next !== s && next.length >= 3) {
        s = next;
        stripped = true;
      } else {
        break;
      }
    }
    return { base: s, hasSeasonSuffix: stripped };
  };

  interface AnimeGroup {
    candidate: InternalCandidate;
    hasSuffix: boolean;
    count: number;
    keys: Set<string>;
  }

  const preferAnimeEntry = (
    current: { candidate: InternalCandidate; hasSuffix: boolean },
    incoming: { candidate: InternalCandidate; hasSuffix: boolean },
  ): boolean => {
    if (current.hasSuffix && !incoming.hasSuffix) return true;
    if (!current.hasSuffix && incoming.hasSuffix) return false;
    const cYear = current.candidate.item.metadata.year ?? 9999;
    const iYear = incoming.candidate.item.metadata.year ?? 9999;
    if (iYear !== cYear) return iYear < cYear;
    return (
      richnessScore(incoming.candidate.item) >
      richnessScore(current.candidate.item)
    );
  };

  const mergeAltTitles = (
    target: InternalCandidate,
    fallback: InternalCandidate,
  ): void => {
    const seen = new Set(target.altTitles.map((t) => canonicalKey(t)));
    for (const alt of fallback.altTitles) {
      const k = canonicalKey(alt);
      if (k && !seen.has(k)) {
        seen.add(k);
        target.altTitles.push(alt);
      }
    }
  };

  const animeGroups = new Map<number, AnimeGroup>();
  const keyToGroupId = new Map<string, number>();
  let nextGroupId = 1;
  const finalCandidates: InternalCandidate[] = [];

  for (const c of afterVariantFilter) {
    if (c.item.type !== "anime" || c.isAnimeFormat) {
      finalCandidates.push(c);
      continue;
    }

    const primary = stripSeasonBase(c.item.title);
    const allBaseKeys = new Set<string>();
    if (primary.base) allBaseKeys.add(primary.base);
    for (const alt of c.altTitles) {
      const { base } = stripSeasonBase(alt);
      if (base) allBaseKeys.add(base);
    }

    if (allBaseKeys.size === 0) {
      finalCandidates.push(c);
      continue;
    }

    const matchedGroupIds = new Set<number>();
    for (const k of allBaseKeys) {
      const gid = keyToGroupId.get(k);
      if (gid !== undefined) matchedGroupIds.add(gid);
    }

    if (matchedGroupIds.size === 0) {
      const gid = nextGroupId++;
      animeGroups.set(gid, {
        candidate: c,
        hasSuffix: primary.hasSeasonSuffix,
        count: 1,
        keys: new Set(allBaseKeys),
      });
      for (const k of allBaseKeys) {
        keyToGroupId.set(k, gid);
      }
      continue;
    }

    const matchedIds = Array.from(matchedGroupIds);
    const targetId = matchedIds[0];
    const target = animeGroups.get(targetId)!;

    // Transitive merge if this entry bridges multiple previously separate groups via altTitles
    for (let i = 1; i < matchedIds.length; i++) {
      const otherId = matchedIds[i];
      const other = animeGroups.get(otherId);
      if (!other) continue;
      target.count += other.count;
      if (preferAnimeEntry(target, other)) {
        mergeMissingFields(other.candidate.item, target.candidate.item);
        mergeAltTitles(other.candidate, target.candidate);
        target.candidate = other.candidate;
        target.hasSuffix = other.hasSuffix;
      } else {
        mergeMissingFields(target.candidate.item, other.candidate.item);
        mergeAltTitles(target.candidate, other.candidate);
      }
      for (const k of other.keys) {
        target.keys.add(k);
        keyToGroupId.set(k, targetId);
      }
      animeGroups.delete(otherId);
    }

    target.count += 1;
    const incoming = { candidate: c, hasSuffix: primary.hasSeasonSuffix };
    if (preferAnimeEntry(target, incoming)) {
      mergeMissingFields(c.item, target.candidate.item);
      mergeAltTitles(c, target.candidate);
      target.candidate = c;
      target.hasSuffix = primary.hasSeasonSuffix;
    } else {
      mergeMissingFields(target.candidate.item, c.item);
      mergeAltTitles(target.candidate, c);
    }
    for (const k of allBaseKeys) {
      target.keys.add(k);
      keyToGroupId.set(k, targetId);
    }
  }

  for (const group of animeGroups.values()) {
    if (group.count > 1) {
      const year = group.candidate.item.metadata.year;
      group.candidate.item.metadata.extra_info = year
        ? `${year} · ${group.count} temps`
        : `${group.count} temps`;
    }
    finalCandidates.push(group.candidate);
  }

  const qKey = canonicalKey(query);
  const EXTRA_PENALTY_RE =
    /\b(making of|behind the scenes|featurette|como se hizo|cómo se hizo|inside look|special look|sneak peek|soundtrack|banda sonora|artbook|collector'?s edition|demo|trailer|teaser|preview)\b/i;

  function computeUnifiedSearchScore(c: InternalCandidate): number {
    let score = relevanceScore(c, qKey) * 35;

    const title = c.item.title || "";
    const origTitle = c.item.metadata.original_title || "";
    const combinedTitle = `${title} ${origTitle}`;

    // Exact match boost on original_title or any altTitle too
    if (canonicalKey(origTitle) === qKey) {
      score += 40;
    } else if (c.altTitles.some((alt) => canonicalKey(alt) === qKey)) {
      score += 36;
    }

    // Completitud de metadatos
    if (c.item.cover_url) score += 20;
    if (c.item.metadata.year) score += 6;
    if (c.item.description && c.item.description.length > 40) score += 6;
    score += richnessScore(c.item) * 4;

    // Popularidad y votos (evita que cortos o extras superen a la obra principal)
    const voteCount = Number(c.item.metadata.vote_count) || 0;
    const popularity = Number(c.item.metadata.popularity) || 0;
    if (voteCount >= 5000) score += 32;
    else if (voteCount >= 1000) score += 24;
    else if (voteCount >= 200) score += 16;
    else if (voteCount >= 50) score += 8;

    if (popularity >= 50) score += 12;
    else if (popularity >= 20) score += 8;
    else if (popularity >= 5) score += 4;

    const rating = Number(c.item.metadata.rating) || 0;
    if (rating >= 8) score += 6;
    else if (rating >= 7) score += 3;

    // Penalización fuerte a making-of, featurettes, bandas sonoras y demos
    if (EXTRA_PENALTY_RE.test(combinedTitle) && !EXTRA_PENALTY_RE.test(query)) {
      score -= 80;
    }

    return score;
  }

  // Unified score sort (relevance + completeness + popularity/votes - extras)
  finalCandidates.sort((a, b) => computeUnifiedSearchScore(b) - computeUnifiedSearchScore(a));

  return finalCandidates.map((c) => {
    const titleKey = canonicalKey(c.item.title);
    const seen = new Set<string>(titleKey ? [titleKey] : []);
    const cleanAlts: string[] = [];
    const rawAlts = [
      ...(c.item.metadata.original_title ? [c.item.metadata.original_title] : []),
      ...c.altTitles,
    ];
    for (const alt of rawAlts) {
      const trimmed = (alt || "").trim();
      const k = canonicalKey(trimmed);
      if (!trimmed || !k || seen.has(k)) continue;
      seen.add(k);
      cleanAlts.push(trimmed);
      if (cleanAlts.length >= 8) break;
    }
    if (!c.item.metadata.original_title && cleanAlts.length > 0) {
      c.item.metadata.original_title = cleanAlts[0];
    }
    if (cleanAlts.length > 0) {
      c.item.metadata.alt_titles = cleanAlts;
    }
    return c.item;
  });
}

// --- Handler ---
serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const body = await req.json();
    const query = typeof body?.query === "string" ? body.query.trim() : "";
    if (!query) {
      throw new Error("El parámetro query es obligatorio");
    }

    const requestedTypes = parseRequestedTypes(body?.types);

    const tasks: Promise<InternalCandidate[]>[] = [];

    if (!requestedTypes || requestedTypes.has("game")) {
      tasks.push(searchIGDB(query).catch(logError("IGDB")));
    }
    if (
      !requestedTypes ||
      requestedTypes.has("show") ||
      requestedTypes.has("movie")
    ) {
      tasks.push(searchTMDB(query, requestedTypes).catch(logError("TMDB")));
    }
    if (
      !requestedTypes ||
      requestedTypes.has("anime") ||
      requestedTypes.has("manga")
    ) {
      tasks.push(searchAniList(query, requestedTypes).catch(logError("AniList")));
    }
    if (!requestedTypes || requestedTypes.has("book")) {
      tasks.push(searchBooks(query).catch(logError("Books")));
    }

    const providerBatches = await Promise.all(tasks);
    let merged = providerBatches.flat();

    if (requestedTypes) {
      merged = merged.filter((c) => requestedTypes.has(c.item.type));
    }

    const results = deduplicateAndSort(merged, query);

    return new Response(JSON.stringify(results), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Error desconocido";
    console.error("search-universal fatal error:", error);
    return new Response(JSON.stringify({ error: message }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      status: 400,
    });
  }
});
