import { Database } from './supabase';

export type UserMediaItem = Database['trackverse']['Tables']['user_media_items']['Row'];
export type Game = Database['trackverse']['Tables']['catalog_games']['Row'];
export type Show = Database['trackverse']['Tables']['catalog_shows']['Row'];
export type Movie = Database['trackverse']['Tables']['catalog_movies']['Row'];
export type Book = Database['trackverse']['Tables']['catalog_books']['Row'];

export type MediaType = 'game' | 'show' | 'movie' | 'anime' | 'book' | 'manga';
export type MediaStatus = 'pending' | 'watching' | 'completed' | 'dropped';
export type PlaybackMode = 'sequential' | 'random';
export type ShuffleFilter = 'all' | 'short' | 'pending_movies' | 'random_episode' | 'in_progress';
export type DlcStatus = 'pending' | 'playing' | 'completed' | 'dropped';
export type DlcType = 'dlc' | 'expansion' | 'season_pass';
export type RelationType =
    | 'sequel'
    | 'prequel'
    | 'spinoff'
    | 'adaptation'
    | 'remake'
    | 'same_franchise'
    | 'recommendation';
export type NotificationType =
    | 'new_episode'
    | 'new_season'
    | 'new_chapter'
    | 'new_dlc'
    | 'new_spinoff'
    | 'new_sequel';

export interface MediaDlc {
    id?: string;
    parent_game_id?: string;
    external_id: string | null;
    title: string;
    cover_url?: string | null;
    release_date?: string | null;
    time_to_beat_hours?: number | null;
    dlc_type: DlcType;
    status?: DlcStatus;
    progress_hours?: number;
    user_dlc_id?: string;
}

export interface MediaRelation {
    id?: string;
    provider?: string;
    source_type?: MediaType;
    source_external_id?: string;
    target_type?: MediaType;
    target_external_id?: string;
    target_title?: string;
    target_cover_url?: string | null;
    external_id: string;
    type: MediaType;
    title: string;
    cover_url: string | null;
    relation_type: RelationType;
    release_date?: string | null;
}

export interface UserNotification {
    id: string;
    user_id: string;
    type: NotificationType;
    title: string;
    message: string | null;
    media_type: MediaType | null;
    external_id: string | null;
    read: boolean;
    dedup_key?: string | null;
    created_at: string;
}

export type ListVisibility = 'public' | 'friends' | 'private';

export interface CustomListItem {
    id: string;
    list_id: string;
    media_type: MediaType;
    external_id: string;
    title: string;
    cover_url: string | null;
    position: number;
    added_at: string;
}

export interface CustomList {
    id: string;
    user_id: string;
    title: string;
    description: string | null;
    visibility: ListVisibility;
    created_at: string;
    updated_at: string;
    items?: CustomListItem[];
}

export interface MediaChapter {
    id: string;
    book_id: string;
    chapter_number: number;
    volume_number?: number | null;
    title: string | null;
    release_date?: string | null;
    external_id?: string | null;
    read: boolean;
    read_at?: string | null;
    user_chapter_id?: string;
}

export interface WatchProviderItem {
    provider_id: number;
    provider_name: string;
    logo_url: string;
}

export interface WatchProvidersEs {
    link: string | null;
    flatrate: WatchProviderItem[];
    free: WatchProviderItem[];
    rent: WatchProviderItem[];
    buy: WatchProviderItem[];
    in_theaters: boolean;
    theatrical_release_date: string | null;
}

export interface EpisodeSuggestion {
    season_number: number;
    episode_number: number;
    title: string | null;
    overview?: string | null;
    runtime?: number | null;
    is_random: boolean;
}

// Combined interface for UI/Search logic
export interface UniversalMediaItem {
    id: string;
    external_id?: string;
    provider?: string;
    type: MediaType;
    title: string;
    cover_url: string | null;
    backdrop_url?: string | null;
    metadata: {
        creator?: string | null; // developer/author/network/studio
        total_prog?: number | null; // hours (game) / episodes (show, anime) / minutes (movie) / pages (book) / chapters (manga)
        total_volumes?: number | null;
        year?: number | null;
        isbn?: string | null;
        publisher?: string | null;
        genres?: string[] | null;
        original_title?: string | null;
        alt_titles?: string[] | null;
        vote_count?: number | null;
        popularity?: number | null;
        release_status?: string | null;
        extra_info?: string | null; // platform/seasons/type/year
        rating?: number | null;
    };
    description?: string | null;
    // User context (if tracked)
    tracking?: {
        status: MediaStatus;
        progress: number;
        rating: number | null;
        notes?: string | null;
        playback_mode?: PlaybackMode;
        updated_at?: string | null;
        id: string; // user_media_item id
    } | null;
}
