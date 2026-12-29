export type Json =
    | string
    | number
    | boolean
    | null
    | { [key: string]: Json | undefined }
    | Json[]

export type TrackverseMediaType = 'game' | 'show' | 'movie' | 'anime' | 'book' | 'manga'
export type TrackverseMediaStatus = 'pending' | 'watching' | 'completed' | 'dropped'
export type TrackversePlaybackMode = 'sequential' | 'random'
export type TrackverseDlcStatus = 'pending' | 'playing' | 'completed' | 'dropped'
export type TrackverseDlcType = 'dlc' | 'expansion' | 'season_pass'
export type TrackverseShowProvider = 'tmdb' | 'anilist'
export type TrackverseBookProvider = 'google_books' | 'open_library' | 'anilist'
export type TrackverseBookType = 'manga' | 'novel' | 'book'
export type TrackverseRelationType =
    | 'sequel'
    | 'prequel'
    | 'spinoff'
    | 'adaptation'
    | 'remake'
    | 'same_franchise'
export type TrackverseListVisibility = 'public' | 'friends' | 'private'
export type TrackverseNotificationType =
    | 'new_episode'
    | 'new_season'
    | 'new_chapter'
    | 'new_dlc'
    | 'new_spinoff'
    | 'new_sequel'

export type TrackNewItemResponse = {
    success: boolean
    tracking_id: string
    catalog_id: string
    is_new: boolean
}

type TrackverseSchema = {
    Tables: {
        custom_lists: {
            Row: {
                id: string
                user_id: string
                title: string
                description: string | null
                visibility: TrackverseListVisibility
                created_at: string
                updated_at: string
            }
            Insert: {
                id?: string
                user_id: string
                title: string
                description?: string | null
                visibility?: TrackverseListVisibility
                created_at?: string
                updated_at?: string
            }
            Update: {
                id?: string
                user_id?: string
                title?: string
                description?: string | null
                visibility?: TrackverseListVisibility
                created_at?: string
                updated_at?: string
            }
            Relationships: [
                {
                    foreignKeyName: 'custom_lists_user_id_fkey'
                    columns: ['user_id']
                    isOneToOne: false
                    referencedRelation: 'profiles'
                    referencedColumns: ['id']
                }
            ]
        }
        custom_list_items: {
            Row: {
                id: string
                list_id: string
                media_type: TrackverseMediaType
                external_id: string
                title: string
                cover_url: string | null
                position: number
                added_at: string
            }
            Insert: {
                id?: string
                list_id: string
                media_type: TrackverseMediaType
                external_id: string
                title: string
                cover_url?: string | null
                position?: number
                added_at?: string
            }
            Update: {
                id?: string
                list_id?: string
                media_type?: TrackverseMediaType
                external_id?: string
                title?: string
                cover_url?: string | null
                position?: number
                added_at?: string
            }
            Relationships: [
                {
                    foreignKeyName: 'custom_list_items_list_id_fkey'
                    columns: ['list_id']
                    isOneToOne: false
                    referencedRelation: 'custom_lists'
                    referencedColumns: ['id']
                }
            ]
        }
        profiles: {
            Row: {
                id: string
                username: string
                avatar_url: string | null
                bio: string | null
                is_private: boolean
                onboarding_completed: boolean
                updated_at: string
            }
            Insert: {
                id: string
                username: string
                avatar_url?: string | null
                bio?: string | null
                is_private?: boolean
                onboarding_completed?: boolean
                updated_at?: string
            }
            Update: {
                id?: string
                username?: string
                avatar_url?: string | null
                bio?: string | null
                is_private?: boolean
                onboarding_completed?: boolean
                updated_at?: string
            }
            Relationships: []
        }
        catalog_games: {
            Row: {
                id: string
                external_id: string | null
                title: string
                cover_url: string | null
                backdrop_url: string | null
                description: string | null
                developer: string | null
                release_year: number | null
                time_to_beat: number | null
                platforms: string[] | null
                rating: number | null
                release_status: string | null
                last_synced_at: string | null
                created_at: string
            }
            Insert: {
                id?: string
                external_id?: string | null
                title: string
                cover_url?: string | null
                backdrop_url?: string | null
                description?: string | null
                developer?: string | null
                release_year?: number | null
                time_to_beat?: number | null
                platforms?: string[] | null
                rating?: number | null
                release_status?: string | null
                last_synced_at?: string | null
                created_at?: string
            }
            Update: {
                id?: string
                external_id?: string | null
                title?: string
                cover_url?: string | null
                backdrop_url?: string | null
                description?: string | null
                developer?: string | null
                release_year?: number | null
                time_to_beat?: number | null
                platforms?: string[] | null
                rating?: number | null
                release_status?: string | null
                last_synced_at?: string | null
                created_at?: string
            }
            Relationships: []
        }
        catalog_shows: {
            Row: {
                id: string
                external_id: string | null
                provider: TrackverseShowProvider | null
                title: string
                cover_url: string | null
                backdrop_url: string | null
                description: string | null
                network: string | null
                total_seasons: number | null
                total_episodes: number | null
                is_anime: boolean
                rating: number | null
                release_status: string | null
                last_synced_at: string | null
                created_at: string
            }
            Insert: {
                id?: string
                external_id?: string | null
                provider?: TrackverseShowProvider | null
                title: string
                cover_url?: string | null
                backdrop_url?: string | null
                description?: string | null
                network?: string | null
                total_seasons?: number | null
                total_episodes?: number | null
                is_anime?: boolean
                rating?: number | null
                release_status?: string | null
                last_synced_at?: string | null
                created_at?: string
            }
            Update: {
                id?: string
                external_id?: string | null
                provider?: TrackverseShowProvider | null
                title?: string
                cover_url?: string | null
                backdrop_url?: string | null
                description?: string | null
                network?: string | null
                total_seasons?: number | null
                total_episodes?: number | null
                is_anime?: boolean
                rating?: number | null
                release_status?: string | null
                last_synced_at?: string | null
                created_at?: string
            }
            Relationships: []
        }
        catalog_movies: {
            Row: {
                id: string
                external_id: string | null
                title: string
                overview: string | null
                poster_path: string | null
                backdrop_url: string | null
                release_date: string | null
                runtime: number | null
                vote_average: number | null
                release_status: string | null
                last_synced_at: string | null
                created_at: string
            }
            Insert: {
                id?: string
                external_id?: string | null
                title: string
                overview?: string | null
                poster_path?: string | null
                backdrop_url?: string | null
                release_date?: string | null
                runtime?: number | null
                vote_average?: number | null
                release_status?: string | null
                last_synced_at?: string | null
                created_at?: string
            }
            Update: {
                id?: string
                external_id?: string | null
                title?: string
                overview?: string | null
                poster_path?: string | null
                backdrop_url?: string | null
                release_date?: string | null
                runtime?: number | null
                vote_average?: number | null
                release_status?: string | null
                last_synced_at?: string | null
                created_at?: string
            }
            Relationships: []
        }
        catalog_books: {
            Row: {
                id: string
                external_id: string | null
                provider: TrackverseBookProvider | null
                title: string
                cover_url: string | null
                backdrop_url: string | null
                description: string | null
                author: string | null
                total_pages: number | null
                total_chapters: number | null
                total_volumes: number | null
                type: TrackverseBookType | null
                rating: number | null
                isbn: string | null
                publisher: string | null
                publish_year: number | null
                genres: string[] | null
                release_status: string | null
                last_synced_at: string | null
                created_at: string
            }
            Insert: {
                id?: string
                external_id?: string | null
                provider?: TrackverseBookProvider | null
                title: string
                cover_url?: string | null
                backdrop_url?: string | null
                description?: string | null
                author?: string | null
                total_pages?: number | null
                total_chapters?: number | null
                total_volumes?: number | null
                type?: TrackverseBookType | null
                rating?: number | null
                isbn?: string | null
                publisher?: string | null
                publish_year?: number | null
                genres?: string[] | null
                release_status?: string | null
                last_synced_at?: string | null
                created_at?: string
            }
            Update: {
                id?: string
                external_id?: string | null
                provider?: TrackverseBookProvider | null
                title?: string
                cover_url?: string | null
                backdrop_url?: string | null
                description?: string | null
                author?: string | null
                total_pages?: number | null
                total_chapters?: number | null
                total_volumes?: number | null
                type?: TrackverseBookType | null
                rating?: number | null
                isbn?: string | null
                publisher?: string | null
                publish_year?: number | null
                genres?: string[] | null
                release_status?: string | null
                last_synced_at?: string | null
                created_at?: string
            }
            Relationships: []
        }
        catalog_seasons: {
            Row: {
                id: string
                show_id: string
                season_number: number
                title: string | null
                overview: string | null
                episode_count: number | null
                air_date: string | null
                poster_path: string | null
                external_id: string | null
                created_at: string
            }
            Insert: {
                id?: string
                show_id: string
                season_number: number
                title?: string | null
                overview?: string | null
                episode_count?: number | null
                air_date?: string | null
                poster_path?: string | null
                external_id?: string | null
                created_at?: string
            }
            Update: {
                id?: string
                show_id?: string
                season_number?: number
                title?: string | null
                overview?: string | null
                episode_count?: number | null
                air_date?: string | null
                poster_path?: string | null
                external_id?: string | null
                created_at?: string
            }
            Relationships: [
                {
                    foreignKeyName: 'catalog_seasons_show_id_fkey'
                    columns: ['show_id']
                    isOneToOne: false
                    referencedRelation: 'catalog_shows'
                    referencedColumns: ['id']
                }
            ]
        }
        catalog_episodes: {
            Row: {
                id: string
                show_id: string
                season_id: string
                episode_number: number
                title: string | null
                overview: string | null
                air_date: string | null
                still_path: string | null
                vote_average: number | null
                runtime: number | null
                external_id: string | null
                created_at: string
            }
            Insert: {
                id?: string
                show_id: string
                season_id: string
                episode_number: number
                title?: string | null
                overview?: string | null
                air_date?: string | null
                still_path?: string | null
                vote_average?: number | null
                runtime?: number | null
                external_id?: string | null
                created_at?: string
            }
            Update: {
                id?: string
                show_id?: string
                season_id?: string
                episode_number?: number
                title?: string | null
                overview?: string | null
                air_date?: string | null
                still_path?: string | null
                vote_average?: number | null
                runtime?: number | null
                external_id?: string | null
                created_at?: string
            }
            Relationships: [
                {
                    foreignKeyName: 'catalog_episodes_show_id_fkey'
                    columns: ['show_id']
                    isOneToOne: false
                    referencedRelation: 'catalog_shows'
                    referencedColumns: ['id']
                },
                {
                    foreignKeyName: 'catalog_episodes_season_id_fkey'
                    columns: ['season_id']
                    isOneToOne: false
                    referencedRelation: 'catalog_seasons'
                    referencedColumns: ['id']
                }
            ]
        }
        catalog_chapters: {
            Row: {
                id: string
                book_id: string
                chapter_number: number
                volume_number: number | null
                title: string | null
                release_date: string | null
                external_id: string | null
                created_at: string
            }
            Insert: {
                id?: string
                book_id: string
                chapter_number: number
                volume_number?: number | null
                title?: string | null
                release_date?: string | null
                external_id?: string | null
                created_at?: string
            }
            Update: {
                id?: string
                book_id?: string
                chapter_number?: number
                volume_number?: number | null
                title?: string | null
                release_date?: string | null
                external_id?: string | null
                created_at?: string
            }
            Relationships: [
                {
                    foreignKeyName: 'catalog_chapters_book_id_fkey'
                    columns: ['book_id']
                    isOneToOne: false
                    referencedRelation: 'catalog_books'
                    referencedColumns: ['id']
                }
            ]
        }
        catalog_dlcs: {
            Row: {
                id: string
                parent_game_id: string
                external_id: string | null
                title: string
                cover_url: string | null
                release_date: string | null
                time_to_beat_hours: number | null
                dlc_type: TrackverseDlcType
                created_at: string
            }
            Insert: {
                id?: string
                parent_game_id: string
                external_id?: string | null
                title: string
                cover_url?: string | null
                release_date?: string | null
                time_to_beat_hours?: number | null
                dlc_type: TrackverseDlcType
                created_at?: string
            }
            Update: {
                id?: string
                parent_game_id?: string
                external_id?: string | null
                title?: string
                cover_url?: string | null
                release_date?: string | null
                time_to_beat_hours?: number | null
                dlc_type?: TrackverseDlcType
                created_at?: string
            }
            Relationships: [
                {
                    foreignKeyName: 'catalog_dlcs_parent_game_id_fkey'
                    columns: ['parent_game_id']
                    isOneToOne: false
                    referencedRelation: 'catalog_games'
                    referencedColumns: ['id']
                }
            ]
        }
        media_relations: {
            Row: {
                id: string
                source_type: TrackverseMediaType
                source_external_id: string
                target_type: TrackverseMediaType
                target_external_id: string
                target_title: string
                target_cover_url: string | null
                relation_type: TrackverseRelationType
                release_date: string | null
                discovered_at: string
            }
            Insert: {
                id?: string
                source_type: TrackverseMediaType
                source_external_id: string
                target_type: TrackverseMediaType
                target_external_id: string
                target_title: string
                target_cover_url?: string | null
                relation_type: TrackverseRelationType
                release_date?: string | null
                discovered_at?: string
            }
            Update: {
                id?: string
                source_type?: TrackverseMediaType
                source_external_id?: string
                target_type?: TrackverseMediaType
                target_external_id?: string
                target_title?: string
                target_cover_url?: string | null
                relation_type?: TrackverseRelationType
                release_date?: string | null
                discovered_at?: string
            }
            Relationships: []
        }
        friendships: {
            Row: {
                id: string
                requester_id: string
                receiver_id: string
                status: 'pending' | 'accepted'
                created_at: string
            }
            Insert: {
                id?: string
                requester_id: string
                receiver_id: string
                status?: 'pending' | 'accepted'
                created_at?: string
            }
            Update: {
                id?: string
                requester_id?: string
                receiver_id?: string
                status?: 'pending' | 'accepted'
                created_at?: string
            }
            Relationships: [
                {
                    foreignKeyName: 'friendships_requester_id_fkey'
                    columns: ['requester_id']
                    isOneToOne: false
                    referencedRelation: 'profiles'
                    referencedColumns: ['id']
                },
                {
                    foreignKeyName: 'friendships_receiver_id_fkey'
                    columns: ['receiver_id']
                    isOneToOne: false
                    referencedRelation: 'profiles'
                    referencedColumns: ['id']
                }
            ]
        }
        user_media_items: {
            Row: {
                id: string
                user_id: string
                game_id: string | null
                show_id: string | null
                book_id: string | null
                movie_id: string | null
                status: TrackverseMediaStatus
                progress: number
                rating: number | null
                notes: string | null
                playback_mode: TrackversePlaybackMode
                updated_at: string
            }
            Insert: {
                id?: string
                user_id: string
                game_id?: string | null
                show_id?: string | null
                book_id?: string | null
                movie_id?: string | null
                status?: TrackverseMediaStatus
                progress?: number
                rating?: number | null
                notes?: string | null
                playback_mode?: TrackversePlaybackMode
                updated_at?: string
            }
            Update: {
                id?: string
                user_id?: string
                game_id?: string | null
                show_id?: string | null
                book_id?: string | null
                movie_id?: string | null
                status?: TrackverseMediaStatus
                progress?: number
                rating?: number | null
                notes?: string | null
                playback_mode?: TrackversePlaybackMode
                updated_at?: string
            }
            Relationships: [
                {
                    foreignKeyName: 'user_media_items_user_id_fkey'
                    columns: ['user_id']
                    isOneToOne: false
                    referencedRelation: 'profiles'
                    referencedColumns: ['id']
                },
                {
                    foreignKeyName: 'user_media_items_game_id_fkey'
                    columns: ['game_id']
                    isOneToOne: false
                    referencedRelation: 'catalog_games'
                    referencedColumns: ['id']
                },
                {
                    foreignKeyName: 'user_media_items_show_id_fkey'
                    columns: ['show_id']
                    isOneToOne: false
                    referencedRelation: 'catalog_shows'
                    referencedColumns: ['id']
                },
                {
                    foreignKeyName: 'user_media_items_book_id_fkey'
                    columns: ['book_id']
                    isOneToOne: false
                    referencedRelation: 'catalog_books'
                    referencedColumns: ['id']
                },
                {
                    foreignKeyName: 'user_media_items_movie_id_fkey'
                    columns: ['movie_id']
                    isOneToOne: false
                    referencedRelation: 'catalog_movies'
                    referencedColumns: ['id']
                }
            ]
        }
        user_episodes: {
            Row: {
                id: string
                user_id: string
                show_id: string
                season_id: string
                episode_id: string
                watched: boolean
                watched_at: string | null
                rating: number | null
                created_at: string
                updated_at: string
            }
            Insert: {
                id?: string
                user_id: string
                show_id: string
                season_id: string
                episode_id: string
                watched?: boolean
                watched_at?: string | null
                rating?: number | null
                created_at?: string
                updated_at?: string
            }
            Update: {
                id?: string
                user_id?: string
                show_id?: string
                season_id?: string
                episode_id?: string
                watched?: boolean
                watched_at?: string | null
                rating?: number | null
                created_at?: string
                updated_at?: string
            }
            Relationships: [
                {
                    foreignKeyName: 'user_episodes_user_id_fkey'
                    columns: ['user_id']
                    isOneToOne: false
                    referencedRelation: 'profiles'
                    referencedColumns: ['id']
                },
                {
                    foreignKeyName: 'user_episodes_show_id_fkey'
                    columns: ['show_id']
                    isOneToOne: false
                    referencedRelation: 'catalog_shows'
                    referencedColumns: ['id']
                },
                {
                    foreignKeyName: 'user_episodes_season_id_fkey'
                    columns: ['season_id']
                    isOneToOne: false
                    referencedRelation: 'catalog_seasons'
                    referencedColumns: ['id']
                },
                {
                    foreignKeyName: 'user_episodes_episode_id_fkey'
                    columns: ['episode_id']
                    isOneToOne: false
                    referencedRelation: 'catalog_episodes'
                    referencedColumns: ['id']
                }
            ]
        }
        user_chapters: {
            Row: {
                id: string
                user_id: string
                book_id: string
                chapter_id: string
                read: boolean
                read_at: string | null
            }
            Insert: {
                id?: string
                user_id: string
                book_id: string
                chapter_id: string
                read?: boolean
                read_at?: string | null
            }
            Update: {
                id?: string
                user_id?: string
                book_id?: string
                chapter_id?: string
                read?: boolean
                read_at?: string | null
            }
            Relationships: [
                {
                    foreignKeyName: 'user_chapters_user_id_fkey'
                    columns: ['user_id']
                    isOneToOne: false
                    referencedRelation: 'profiles'
                    referencedColumns: ['id']
                },
                {
                    foreignKeyName: 'user_chapters_book_id_fkey'
                    columns: ['book_id']
                    isOneToOne: false
                    referencedRelation: 'catalog_books'
                    referencedColumns: ['id']
                },
                {
                    foreignKeyName: 'user_chapters_chapter_id_fkey'
                    columns: ['chapter_id']
                    isOneToOne: false
                    referencedRelation: 'catalog_chapters'
                    referencedColumns: ['id']
                }
            ]
        }
        user_dlcs: {
            Row: {
                id: string
                user_id: string
                game_id: string
                dlc_id: string
                status: TrackverseDlcStatus
                progress_hours: number
                updated_at: string
            }
            Insert: {
                id?: string
                user_id: string
                game_id: string
                dlc_id: string
                status?: TrackverseDlcStatus
                progress_hours?: number
                updated_at?: string
            }
            Update: {
                id?: string
                user_id?: string
                game_id?: string
                dlc_id?: string
                status?: TrackverseDlcStatus
                progress_hours?: number
                updated_at?: string
            }
            Relationships: [
                {
                    foreignKeyName: 'user_dlcs_user_id_fkey'
                    columns: ['user_id']
                    isOneToOne: false
                    referencedRelation: 'profiles'
                    referencedColumns: ['id']
                },
                {
                    foreignKeyName: 'user_dlcs_game_id_fkey'
                    columns: ['game_id']
                    isOneToOne: false
                    referencedRelation: 'catalog_games'
                    referencedColumns: ['id']
                },
                {
                    foreignKeyName: 'user_dlcs_dlc_id_fkey'
                    columns: ['dlc_id']
                    isOneToOne: false
                    referencedRelation: 'catalog_dlcs'
                    referencedColumns: ['id']
                }
            ]
        }
        user_notifications: {
            Row: {
                id: string
                user_id: string
                type: TrackverseNotificationType
                title: string
                message: string | null
                media_type: TrackverseMediaType | null
                external_id: string | null
                read: boolean
                dedup_key: string | null
                created_at: string
            }
            Insert: {
                id?: string
                user_id: string
                type: TrackverseNotificationType
                title: string
                message?: string | null
                media_type?: TrackverseMediaType | null
                external_id?: string | null
                read?: boolean
                dedup_key?: string | null
                created_at?: string
            }
            Update: {
                id?: string
                user_id?: string
                type?: TrackverseNotificationType
                title?: string
                message?: string | null
                media_type?: TrackverseMediaType | null
                external_id?: string | null
                read?: boolean
                dedup_key?: string | null
                created_at?: string
            }
            Relationships: [
                {
                    foreignKeyName: 'user_notifications_user_id_fkey'
                    columns: ['user_id']
                    isOneToOne: false
                    referencedRelation: 'profiles'
                    referencedColumns: ['id']
                }
            ]
        }
    }
    Views: {
        [_ in never]: never
    }
    Functions: {
        track_new_item: {
            Args: {
                p_user_id: string
                p_type: TrackverseMediaType | string
                p_external_id: string
                p_title: string
                p_cover_url?: string | null
                p_creator?: string | null
                p_total?: number | null
                p_status?: TrackverseMediaStatus | string
                p_backdrop_url?: string | null
                p_description?: string | null
            }
            Returns: TrackNewItemResponse
        }
    }
    Enums: {
        [_ in never]: never
    }
    CompositeTypes: {
        [_ in never]: never
    }
}

export type Database = {
    trackverse: TrackverseSchema
    /**
     * @deprecated Transitional alias so existing callers referencing `Database['public']`
     * continue compiling until `supabase.service.ts`, `media.ts`, and
     * `edit-profile-modal.component.ts` switch to `Database['trackverse']`.
     */
    public: TrackverseSchema
}
