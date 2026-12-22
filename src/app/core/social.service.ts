import { Injectable, inject } from '@angular/core';
import { SupabaseService } from './supabase.service';
import { CustomList, CustomListItem, MediaStatus, MediaType } from '../models/media';

export interface PublicProfile {
  id: string;
  username: string;
  avatar_url: string | null;
  bio: string | null;
  is_private: boolean;
  updated_at?: string;
}

export type FriendshipStatus = 'pending' | 'accepted';

export interface FriendshipWithProfile {
  id: string;
  requester_id: string;
  receiver_id: string;
  status: FriendshipStatus;
  created_at: string;
  direction: 'sent' | 'received';
  otherUserId: string;
  profile: PublicProfile;
}

export type FeedAction = 'started' | 'completed' | 'rated' | 'pending' | 'updated';

export interface SocialActivityItem {
  id: string;
  user_id: string;
  action: FeedAction;
  status: MediaStatus;
  progress: number;
  rating: number | null;
  updated_at: string;
  type: MediaType;
  title: string;
  cover_url: string | null;
}

export interface FriendItemOpinion {
  username: string;
  avatar_url: string | null;
  status: MediaStatus;
  progress: number;
  rating: number | null;
  notes: string | null;
  updated_at: string;
}

@Injectable({
  providedIn: 'root'
})
export class SocialService {
  private supabase = inject(SupabaseService);

  async searchUsers(query: string, currentUserId: string): Promise<PublicProfile[]> {
    const trimmed = query.trim();
    if (!trimmed) return [];

    const escaped = trimmed.replace(/[\\%_]/g, '\\$&');
    const { data, error } = await this.supabase.client
      .from('profiles')
      .select('id, username, avatar_url, bio, is_private, updated_at')
      .ilike('username', `%${escaped}%`)
      .neq('id', currentUserId)
      .order('username', { ascending: true })
      .limit(15);

    if (error || !data) {
      if (error) console.error('Error searching users:', error);
      return [];
    }

    return data.map((row) => ({
      id: row.id,
      username: row.username,
      avatar_url: row.avatar_url ?? null,
      bio: row.bio ?? null,
      is_private: Boolean(row.is_private),
      updated_at: row.updated_at
    }));
  }

  async getFriendships(userId: string): Promise<FriendshipWithProfile[]> {
    const { data: rows, error } = await this.supabase.client
      .from('friendships')
      .select('id, requester_id, receiver_id, status, created_at')
      .or(`requester_id.eq.${userId},receiver_id.eq.${userId}`)
      .order('created_at', { ascending: false });

    if (error || !rows || rows.length === 0) {
      if (error) console.error('Error loading friendships:', error);
      return [];
    }

    const otherIds = Array.from(
      new Set(
        rows.map((r) => (r.requester_id === userId ? r.receiver_id : r.requester_id))
      )
    );

    const { data: profiles, error: profilesError } = await this.supabase.client
      .from('profiles')
      .select('id, username, avatar_url, bio, is_private, updated_at')
      .in('id', otherIds);

    if (profilesError) {
      console.error('Error loading friend profiles:', profilesError);
    }

    const profileMap = new Map<string, PublicProfile>();
    for (const p of profiles || []) {
      profileMap.set(p.id, {
        id: p.id,
        username: p.username,
        avatar_url: p.avatar_url ?? null,
        bio: p.bio ?? null,
        is_private: Boolean(p.is_private),
        updated_at: p.updated_at
      });
    }

    return rows.map((row) => {
      const direction: 'sent' | 'received' = row.requester_id === userId ? 'sent' : 'received';
      const otherUserId = direction === 'sent' ? row.receiver_id : row.requester_id;
      const profile: PublicProfile = profileMap.get(otherUserId) ?? {
        id: otherUserId,
        username: 'Usuario',
        avatar_url: null,
        bio: null,
        is_private: false
      };

      return {
        id: row.id,
        requester_id: row.requester_id,
        receiver_id: row.receiver_id,
        status: row.status,
        created_at: row.created_at,
        direction,
        otherUserId,
        profile
      };
    });
  }

  async sendFriendRequest(requesterId: string, receiverId: string) {
    return await this.supabase.client
      .from('friendships')
      .insert({
        requester_id: requesterId,
        receiver_id: receiverId,
        status: 'pending'
      })
      .select('id, requester_id, receiver_id, status, created_at')
      .single();
  }

  async respondRequest(friendshipId: string, accept: boolean) {
    if (accept) {
      return await this.supabase.client
        .from('friendships')
        .update({ status: 'accepted' })
        .eq('id', friendshipId)
        .select('id, requester_id, receiver_id, status, created_at')
        .single();
    }

    return await this.supabase.client
      .from('friendships')
      .delete()
      .eq('id', friendshipId);
  }

  async removeFriendship(friendshipId: string) {
    return await this.supabase.client
      .from('friendships')
      .delete()
      .eq('id', friendshipId);
  }

  async getFriendsFeed(friendIds: string[]): Promise<SocialActivityItem[]> {
    if (!friendIds || friendIds.length === 0) return [];

    const { data, error } = await this.supabase.client
      .from('user_media_items')
      .select(`
        id,
        user_id,
        status,
        progress,
        rating,
        updated_at,
        game:catalog_games(title, cover_url),
        show:catalog_shows(title, cover_url, is_anime, provider, external_id),
        book:catalog_books(title, cover_url, type, provider, external_id),
        movie:catalog_movies(title, poster_path)
      `)
      .in('user_id', friendIds)
      .order('updated_at', { ascending: false })
      .limit(30);

    if (error || !data) {
      if (error) console.error('Error loading friends feed:', error);
      return [];
    }

    return data.map((item: any): SocialActivityItem => {
      let type: MediaType = 'game';
      let title = 'Obra desconocida';
      let coverUrl: string | null = null;

      if (item.game) {
        type = 'game';
        title = item.game.title;
        coverUrl = item.game.cover_url ?? null;
      } else if (item.show) {
        const isAnime =
          Boolean(item.show.is_anime) ||
          item.show.provider === 'anilist' ||
          Boolean(item.show.external_id?.startsWith('anime-'));
        type = isAnime ? 'anime' : 'show';
        title = item.show.title;
        coverUrl = item.show.cover_url ?? null;
      } else if (item.book) {
        const isManga =
          item.book.type === 'manga' ||
          Boolean(item.book.external_id?.startsWith('manga-'));
        type = isManga ? 'manga' : 'book';
        title = item.book.title;
        coverUrl = item.book.cover_url ?? null;
      } else if (item.movie) {
        type = 'movie';
        title = item.movie.title;
        coverUrl = item.movie.poster_path ?? null;
      }

      const rating =
        item.rating !== null && item.rating !== undefined && Number(item.rating) > 0
          ? Number(item.rating)
          : null;

      let action: FeedAction = 'updated';
      if (rating !== null) {
        action = 'rated';
      } else if (item.status === 'completed') {
        action = 'completed';
      } else if (item.status === 'watching') {
        action = 'started';
      } else if (item.status === 'pending') {
        action = 'pending';
      }

      return {
        id: item.id,
        user_id: item.user_id,
        action,
        status: item.status,
        progress: Number(item.progress) || 0,
        rating,
        updated_at: item.updated_at,
        type,
        title,
        cover_url: coverUrl
      };
    });
  }

  async getProfileByUsername(username: string): Promise<PublicProfile | null> {
    const clean = username.trim();
    if (!clean) return null;

    const { data, error } = await this.supabase.client
      .from('profiles')
      .select('id, username, avatar_url, bio, is_private, updated_at')
      .eq('username', clean)
      .maybeSingle();

    if (error) {
      console.error('Error loading profile by username:', error);
      return null;
    }

    if (!data) return null;

    return {
      id: data.id,
      username: data.username,
      avatar_url: data.avatar_url ?? null,
      bio: data.bio ?? null,
      is_private: Boolean(data.is_private),
      updated_at: data.updated_at
    };
  }

  async getPublicUserLists(userId: string): Promise<CustomList[]> {
    const { data, error } = await this.supabase.client
      .from('custom_lists')
      .select('*, items:custom_list_items(*)')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false });

    if (error || !data) {
      if (error) console.error('Error loading public user lists:', error);
      return [];
    }

    return data.map((row: any): CustomList => {
      const items: CustomListItem[] = Array.isArray(row.items)
        ? [...row.items].sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
        : [];

      return {
        id: row.id,
        user_id: row.user_id,
        title: row.title,
        description: row.description ?? null,
        visibility: row.visibility,
        created_at: row.created_at,
        updated_at: row.updated_at,
        items
      };
    });
  }

  async getFriendsOpinionsForItem(
    currentUserId: string,
    itemType: MediaType,
    externalId: string
  ): Promise<FriendItemOpinion[]> {
    const cleanExternalId = externalId?.trim();
    if (!currentUserId || !cleanExternalId) return [];

    const friendships = await this.getFriendships(currentUserId);
    const accepted = friendships.filter((f) => f.status === 'accepted');
    if (accepted.length === 0) return [];

    const friendProfileMap = new Map<string, PublicProfile>();
    const friendIds: string[] = [];
    for (const f of accepted) {
      friendIds.push(f.otherUserId);
      friendProfileMap.set(f.otherUserId, f.profile);
    }

    const catalogMapping: Record<
      MediaType,
      {
        table: 'catalog_games' | 'catalog_shows' | 'catalog_books' | 'catalog_movies';
        fk: 'game_id' | 'show_id' | 'book_id' | 'movie_id';
      }
    > = {
      game: { table: 'catalog_games', fk: 'game_id' },
      show: { table: 'catalog_shows', fk: 'show_id' },
      anime: { table: 'catalog_shows', fk: 'show_id' },
      book: { table: 'catalog_books', fk: 'book_id' },
      manga: { table: 'catalog_books', fk: 'book_id' },
      movie: { table: 'catalog_movies', fk: 'movie_id' }
    };

    const target = catalogMapping[itemType];
    if (!target) return [];

    const { data: catalogRow, error: catalogError } = await (this.supabase.client
      .from(target.table) as any)
      .select('id')
      .eq('external_id', cleanExternalId)
      .limit(1)
      .maybeSingle();

    if (catalogError || !catalogRow?.id) {
      if (catalogError) {
        console.error('Error resolving catalog id for friends opinions:', catalogError);
      }
      return [];
    }

    const { data: items, error: itemsError } = await (this.supabase.client
      .from('user_media_items') as any)
      .select('user_id, status, progress, rating, notes, updated_at')
      .in('user_id', friendIds)
      .eq(target.fk, catalogRow.id)
      .order('updated_at', { ascending: false });

    if (itemsError || !items) {
      if (itemsError) {
        console.error('Error loading friends opinions for item:', itemsError);
      }
      return [];
    }

    return items.map((row: any): FriendItemOpinion => {
      const profile = friendProfileMap.get(row.user_id);
      const rating =
        row.rating !== null && row.rating !== undefined && Number(row.rating) > 0
          ? Number(row.rating)
          : null;

      return {
        username: profile?.username ?? 'Usuario',
        avatar_url: profile?.avatar_url ?? null,
        status: row.status,
        progress: Number(row.progress) || 0,
        rating,
        notes: row.notes ?? null,
        updated_at: row.updated_at
      };
    });
  }
}
