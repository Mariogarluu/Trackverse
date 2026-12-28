import { Injectable, inject, signal } from '@angular/core';
import { SupabaseService } from '../../../core/supabase.service';
import { SocialService } from '../../../core/social.service';
import { MediaType, UniversalMediaItem } from '../../../models/media';

const DISMISSED_FOR_YOU_KEY = 'trackverse_dismissed_for_you_v1';

export interface ForYouItem {
  item: UniversalMediaItem;
  score: number;
  reason: string;
  source: 'relation' | 'friend';
}

@Injectable({
  providedIn: 'root'
})
/**
 * Construye recomendaciones híbridas "Para ti" excluyendo obras que ya
 * están en la biblioteca del usuario:
 * 1. Relaciones (`media_relations`) de sus obras mejor valoradas (`rating >= 4.0`).
 * 2. Obras que sus amigos aceptados han valorado con `>= 4.0`.
 */
export class ForYouService {
  private supabase = inject(SupabaseService);
  private socialService = inject(SocialService);

  private _items = signal<ForYouItem[]>([]);
  readonly items = this._items.asReadonly();

  private _loading = signal<boolean>(false);
  readonly loading = this._loading.asReadonly();

  async loadForYou(userId: string, library: UniversalMediaItem[], maxItems = 14) {
    this._loading.set(true);
    try {
      const ownedExternalIds = new Set<string>();
      const ownedTitles = new Set<string>();
      const dismissedKeys = this.readDismissedKeys();

      for (const libItem of library) {
        if (libItem.external_id) {
          ownedExternalIds.add(`${libItem.type}:${libItem.external_id}`);
          ownedExternalIds.add(libItem.external_id);
        }
        ownedTitles.add(this.normTitle(libItem.title));
      }

      const candidates = new Map<string, ForYouItem>();

      // 1. Señal personal: relaciones de tus obras con rating >= 4.0
      const favorites = library
        .filter(i => (i.tracking?.rating ?? 0) >= 4 && !!i.external_id)
        .sort((a, b) => (b.tracking?.rating ?? 0) - (a.tracking?.rating ?? 0))
        .slice(0, 15);

      if (favorites.length > 0) {
        const favExtIds = favorites.map(f => f.external_id!).filter(Boolean);
        const favByExt = new Map<string, UniversalMediaItem>();
        for (const f of favorites) {
          favByExt.set(f.external_id!, f);
        }

        const { data: relRows } = await this.supabase.client
          .from('media_relations')
          .select('source_external_id, target_type, target_external_id, target_title, target_cover_url, relation_type')
          .in('source_external_id', favExtIds)
          .in('relation_type', ['sequel', 'prequel', 'spinoff', 'adaptation', 'remake', 'same_franchise'])
          .limit(60);

        for (const row of relRows || []) {
          const targetExt = row.target_external_id as string;
          const targetType = (row.target_type || 'show') as MediaType;
          const targetTitle = (row.target_title || '').trim();
          if (!targetExt || !targetTitle) continue;
          if (ownedExternalIds.has(`${targetType}:${targetExt}`) || ownedExternalIds.has(targetExt)) continue;
          if (ownedTitles.has(this.normTitle(targetTitle))) continue;

          const sourceFav = favByExt.get(row.source_external_id as string);
          const key = `${targetType}:${targetExt}`;
          if (dismissedKeys.has(key)) continue;
          const existing = candidates.get(key);
          const baseBoost =
            row.relation_type === 'sequel' || row.relation_type === 'spinoff' ? 2.5 :
            row.relation_type === 'prequel' || row.relation_type === 'adaptation' ? 2.0 : 1.5;

          if (existing) {
            existing.score += baseBoost;
          } else {
            candidates.set(key, {
              score: baseBoost + ((sourceFav?.tracking?.rating ?? 4) - 3.5),
              source: 'relation',
              reason: sourceFav
                ? `Relacionado con ${sourceFav.title}`
                : 'De una saga que te gustó',
              item: {
                id: `${targetType}-${targetExt}`,
                external_id: targetExt,
                type: targetType,
                title: targetTitle,
                cover_url: row.target_cover_url ?? null,
                metadata: {
                  creator: null,
                  extra_info: this.relationLabel(row.relation_type)
                },
                tracking: null
              }
            });
          }
        }
      }

      // 2. Señal social: obras valoradas >= 4.0 por amigos aceptados
      const friendships = await this.socialService.getFriendships(userId);
      const acceptedFriends = friendships.filter(f => f.status === 'accepted').slice(0, 20);

      if (acceptedFriends.length > 0) {
        const friendIds = acceptedFriends.map(f => f.otherUserId);
        const friendById = new Map<string, string>();
        for (const f of acceptedFriends) {
          friendById.set(f.otherUserId, f.profile.username);
        }

        const { data: friendRows } = await this.supabase.client
          .from('user_media_items')
          .select(`
            user_id,
            rating,
            game:catalog_games(external_id, title, cover_url, backdrop_url, developer, time_to_beat),
            show:catalog_shows(external_id, title, cover_url, backdrop_url, network, total_episodes, is_anime, provider),
            book:catalog_books(external_id, title, cover_url, backdrop_url, author, total_pages, total_chapters, type),
            movie:catalog_movies(external_id, title, poster_path, backdrop_url, runtime, release_date)
          `)
          .in('user_id', friendIds)
          .gte('rating', 4)
          .order('rating', { ascending: false })
          .limit(60);

        for (const raw of (friendRows || []) as any[]) {
          const mapped = this.mapFriendRow(raw);
          if (!mapped) continue;
          const key = `${mapped.type}:${mapped.external_id}`;
          if (dismissedKeys.has(key)) continue;
          if (ownedExternalIds.has(key) || ownedExternalIds.has(mapped.external_id!)) continue;
          if (ownedTitles.has(this.normTitle(mapped.title))) continue;

          const username = friendById.get(raw.user_id) || 'un amigo';
          const rating = Number(raw.rating) || 4;
          const boost = 2.0 + (rating - 3.5);
          const existing = candidates.get(key);

          if (existing) {
            existing.score += boost;
          } else {
            candidates.set(key, {
              score: boost,
              source: 'friend',
              reason: `Valorado ${rating.toFixed(1)} por @${username}`,
              item: mapped
            });
          }
        }
      }

      const sorted = Array.from(candidates.values())
        .sort((a, b) => b.score - a.score);

      // Limitar a máximo 2 recomendaciones por obra origen para mayor variedad
      const MAX_PER_REASON = 2;
      const reasonCounts = new Map<string, number>();
      const diverse: ForYouItem[] = [];
      for (const entry of sorted) {
        const key = `${entry.source}:${entry.reason}`;
        const count = reasonCounts.get(key) ?? 0;
        if (count >= MAX_PER_REASON) continue;
        reasonCounts.set(key, count + 1);
        diverse.push(entry);
        if (diverse.length >= maxItems) break;
      }

      this._items.set(diverse);
    } catch (e) {
      console.error('Error loading For You recommendations:', e);
      this._items.set([]);
    } finally {
      this._loading.set(false);
    }
  }

  private mapFriendRow(row: any): UniversalMediaItem | null {
    if (row.game?.external_id) {
      return {
        id: row.game.external_id,
        external_id: row.game.external_id,
        provider: 'igdb',
        type: 'game',
        title: row.game.title,
        cover_url: row.game.cover_url ?? null,
        backdrop_url: row.game.backdrop_url ?? null,
        metadata: { creator: row.game.developer, total_prog: Number(row.game.time_to_beat) || 0 },
        tracking: null
      };
    }
    if (row.show?.external_id) {
      const isAnime = Boolean(row.show.is_anime) || row.show.provider === 'anilist' || String(row.show.external_id).startsWith('anime-');
      return {
        id: row.show.external_id,
        external_id: row.show.external_id,
        provider: row.show.provider ?? (isAnime ? 'anilist' : 'tmdb'),
        type: isAnime ? 'anime' : 'show',
        title: row.show.title,
        cover_url: row.show.cover_url ?? null,
        backdrop_url: row.show.backdrop_url ?? null,
        metadata: { creator: row.show.network, total_prog: row.show.total_episodes || 0 },
        tracking: null
      };
    }
    if (row.movie?.external_id) {
      return {
        id: row.movie.external_id,
        external_id: row.movie.external_id,
        provider: 'tmdb',
        type: 'movie',
        title: row.movie.title,
        cover_url: row.movie.poster_path ?? null,
        backdrop_url: row.movie.backdrop_url ?? null,
        metadata: { creator: 'Película', total_prog: row.movie.runtime || 0 },
        tracking: null
      };
    }
    if (row.book?.external_id) {
      const isManga = row.book.type === 'manga';
      return {
        id: row.book.external_id,
        external_id: row.book.external_id,
        type: isManga ? 'manga' : 'book',
        title: row.book.title,
        cover_url: row.book.cover_url ?? null,
        backdrop_url: row.book.backdrop_url ?? null,
        metadata: {
          creator: row.book.author,
          total_prog: isManga ? (row.book.total_chapters || 0) : (row.book.total_pages || 0)
        },
        tracking: null
      };
    }
    return null;
  }

  itemKey(item: UniversalMediaItem): string {
    return `${item.type}:${item.external_id || item.id}`;
  }

  dismissItem(entry: ForYouItem) {
    const key = this.itemKey(entry.item);
    const set = this.readDismissedKeys();
    set.add(key);
    this.writeDismissedKeys(set);
    this._items.update(list => list.filter(i => this.itemKey(i.item) !== key));
  }

  undoDismiss(entry: ForYouItem, previousIndex = 0) {
    const key = this.itemKey(entry.item);
    const set = this.readDismissedKeys();
    set.delete(key);
    this.writeDismissedKeys(set);
    this._items.update(list => {
      if (list.some(i => this.itemKey(i.item) === key)) return list;
      const copy = [...list];
      const insertAt = Math.max(0, Math.min(previousIndex, copy.length));
      copy.splice(insertAt, 0, entry);
      return copy;
    });
  }

  removeItem(item: UniversalMediaItem) {
    const key = this.itemKey(item);
    this._items.update(list => list.filter(i => this.itemKey(i.item) !== key));
  }

  getDismissedCount(): number {
    return this.readDismissedKeys().size;
  }

  clearDismissed() {
    try {
      localStorage.removeItem(DISMISSED_FOR_YOU_KEY);
    } catch {
      // ignore storage errors
    }
  }

  private readDismissedKeys(): Set<string> {
    try {
      const raw = localStorage.getItem(DISMISSED_FOR_YOU_KEY);
      if (!raw) return new Set();
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? new Set(parsed.filter(v => typeof v === 'string')) : new Set();
    } catch {
      return new Set();
    }
  }

  private writeDismissedKeys(keys: Set<string>) {
    try {
      localStorage.setItem(DISMISSED_FOR_YOU_KEY, JSON.stringify(Array.from(keys)));
    } catch {
      // ignore storage errors
    }
  }

  private relationLabel(rel: string | null | undefined): string {
    switch (rel) {
      case 'sequel': return 'Secuela';
      case 'prequel': return 'Precuela';
      case 'spinoff': return 'Spin-off';
      case 'adaptation': return 'Adaptación';
      case 'remake': return 'Remake';
      case 'same_franchise': return 'Misma saga';
      default: return 'Relacionado';
    }
  }

  private normTitle(raw: string): string {
    return raw.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  }
}
