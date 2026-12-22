import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { SupabaseService } from '../../core/supabase.service';

type ActivityMediaType = 'game' | 'show' | 'movie' | 'anime' | 'book' | 'manga';

interface Activity {
  id: string;
  user: {
    username: string;
    avatar_url: string | null;
  };
  action: 'started' | 'completed' | 'rated' | 'want_to_play' | 'updated';
  rating?: number | null;
  item: {
    title: string;
    type: ActivityMediaType;
    cover_url: string | null;
  };
  timestamp: string;
}

@Component({
  selector: 'app-social',
  standalone: true,
  imports: [CommonModule, RouterModule],
  template: `
    <div class="min-h-screen bg-canvas text-ink px-5 sm:px-8 lg:px-10 py-6 pb-24">
      <div class="max-w-3xl mx-auto">

        <!-- Header -->
        <header class="mb-7 flex items-center justify-between gap-4">
          <div>
            <h1 class="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-ink">Actividad</h1>
            <p class="text-xs text-muted mt-1">Últimos movimientos de tu círculo.</p>
          </div>
          <button
            type="button"
            aria-label="Añadir amigo"
            title="Añadir amigo"
            class="w-10 h-10 rounded-xl bg-surface hover:bg-elevated border border-hairline flex items-center justify-center text-muted hover:text-ink transition-colors focus:outline-none focus:ring-1 focus:ring-accent"
          >
            <svg class="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/>
              <circle cx="9" cy="7" r="4"/>
              <line x1="19" y1="8" x2="19" y2="14"/>
              <line x1="22" y1="11" x2="16" y2="11"/>
            </svg>
          </button>
        </header>

        <!-- Friends Row -->
        <section *ngIf="!loading() && friends().length > 0" class="mb-8">
          <div class="flex gap-4 overflow-x-auto pb-2 -mx-5 px-5 sm:mx-0 sm:px-0 scrollbar-hide">
            <div *ngFor="let friend of friends()" class="flex flex-col items-center gap-2 shrink-0 group cursor-pointer">
              <div class="w-14 h-14 rounded-full p-[2px] bg-elevated border border-white/10 group-hover:border-accent/60 transition-colors">
                <div class="w-full h-full rounded-full overflow-hidden bg-surface flex items-center justify-center">
                  <img
                    *ngIf="friend.avatar"
                    [src]="friend.avatar"
                    [alt]="friend.name"
                    class="w-full h-full object-cover"
                  >
                  <span *ngIf="!friend.avatar" class="font-display text-sm font-semibold text-ink">
                    {{ (friend.name || 'U').charAt(0).toUpperCase() }}
                  </span>
                </div>
              </div>
              <span class="text-xs text-muted group-hover:text-ink transition-colors max-w-[68px] truncate">{{ friend.name }}</span>
            </div>
          </div>
        </section>

        <!-- Loading Skeleton Feed -->
        <div *ngIf="loading()" aria-busy="true" inert aria-hidden="true" class="flex flex-col gap-4">
          <div *ngFor="let i of [1, 2, 3]" class="rounded-2xl bg-surface border border-hairline p-4 flex gap-4">
            <div class="w-10 h-10 rounded-full skeleton-block shrink-0"></div>
            <div class="flex-1 space-y-3">
              <div class="h-3.5 w-3/5 rounded skeleton-block"></div>
              <div class="flex gap-3 p-3 rounded-xl bg-canvas/50 border border-hairline">
                <div class="w-12 aspect-[2/3] rounded-md skeleton-block shrink-0"></div>
                <div class="flex-1 flex flex-col justify-center gap-2">
                  <div class="h-3.5 w-1/2 rounded skeleton-block"></div>
                  <div class="h-2.5 w-16 rounded skeleton-block"></div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Activity Feed -->
        <section *ngIf="!loading()" class="flex flex-col gap-4 animate-fade-in">
          <article
            *ngFor="let activity of feed()"
            class="rounded-2xl bg-surface border border-hairline hover:border-white/10 transition-colors p-4 sm:p-5 flex gap-3.5 sm:gap-4"
          >
            <!-- Avatar -->
            <div class="w-10 h-10 rounded-full overflow-hidden bg-elevated border border-hairline shrink-0 flex items-center justify-center">
              <img
                *ngIf="activity.user.avatar_url"
                [src]="activity.user.avatar_url"
                [alt]="activity.user.username"
                class="w-full h-full object-cover"
              >
              <span *ngIf="!activity.user.avatar_url" class="font-display text-sm font-semibold text-ink">
                {{ (activity.user.username || 'U').charAt(0).toUpperCase() }}
              </span>
            </div>

            <!-- Body -->
            <div class="flex-1 min-w-0">
              <div class="flex items-start justify-between gap-3">
                <p class="text-sm text-muted leading-snug">
                  <span class="font-medium text-ink">{{ activity.user.username }}</span>
                  <span> {{ getActionText(activity.action) }} </span>
                </p>
                <span class="text-[11px] text-muted/80 shrink-0 tabular-nums">{{ activity.timestamp }}</span>
              </div>

              <!-- Media Embed -->
              <div class="mt-3 flex gap-3.5 bg-canvas/60 border border-hairline p-2.5 rounded-xl hover:bg-elevated/60 transition-colors cursor-pointer">
                <div class="w-12 aspect-[2/3] rounded-md overflow-hidden bg-elevated border border-hairline shrink-0">
                  <img
                    [src]="activity.item.cover_url || 'assets/placeholder-portrait.svg'"
                    [alt]="activity.item.title"
                    loading="lazy"
                    class="w-full h-full object-cover"
                  >
                </div>
                <div class="flex flex-col justify-center min-w-0 flex-1">
                  <h3 class="font-display text-sm font-semibold text-ink truncate leading-tight">
                    {{ activity.item.title }}
                  </h3>
                  <div class="flex items-center gap-2 mt-1">
                    <span class="text-[11px] font-medium uppercase tracking-wider text-muted">
                      {{ getTypeLabel(activity.item.type) }}
                    </span>
                    <ng-container *ngIf="activity.rating">
                      <span class="text-white/20">·</span>
                      <span class="inline-flex items-center gap-1 text-xs font-display font-semibold text-gold tabular-nums">
                        <svg class="w-3 h-3 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                          <path d="M12 2.75l2.85 5.77 6.37.93-4.61 4.49 1.09 6.34L12 17.28l-5.7 3 1.09-6.34-4.61-4.49 6.37-.93L12 2.75z"/>
                        </svg>
                        {{ activity.rating }}
                      </span>
                    </ng-container>
                  </div>
                </div>
              </div>

              <!-- Actions -->
              <div class="flex items-center gap-5 mt-3.5 text-muted">
                <button
                  type="button"
                  class="hover:text-ink transition-colors inline-flex items-center gap-1.5 text-xs font-medium"
                >
                  <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/>
                  </svg>
                  <span>Me gusta</span>
                </button>
                <button
                  type="button"
                  class="hover:text-ink transition-colors inline-flex items-center gap-1.5 text-xs font-medium"
                >
                  <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
                  </svg>
                  <span>Comentar</span>
                </button>
              </div>
            </div>
          </article>

          <!-- Empty State -->
          <div *ngIf="feed().length === 0" class="rounded-2xl bg-surface border border-hairline py-14 px-6 sm:px-10 text-center">
            <div class="w-12 h-12 rounded-2xl bg-elevated border border-hairline flex items-center justify-center mx-auto mb-4 text-accent">
              <svg class="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/>
                <circle cx="9" cy="7" r="4"/>
                <path d="M22 21v-2a4 4 0 0 0-3-3.87"/>
                <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
              </svg>
            </div>
            <p class="text-[11px] font-medium uppercase tracking-[0.16em] text-muted mb-2">Tu círculo</p>
            <h2 class="font-display text-xl sm:text-2xl font-semibold tracking-tight text-ink">
              {{ friends().length === 0 ? 'Aún no tienes amigos añadidos' : 'Sin actividad reciente' }}
            </h2>
            <p class="text-sm text-muted max-w-md mx-auto mt-2 leading-relaxed">
              {{
                friends().length === 0
                  ? 'Conecta con otras personas para ver qué juegan, ven o leen. Mientras tanto, sigue descubriendo obras para tu colección.'
                  : 'Cuando tus amigos actualicen su biblioteca o califiquen una obra, sus movimientos aparecerán aquí.'
              }}
            </p>
            <div class="mt-6 flex flex-wrap items-center justify-center gap-3">
              <a
                routerLink="/search"
                class="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-white text-sm font-semibold transition-colors shadow-[0_10px_28px_-8px_rgba(99,102,241,0.75)]"
              >
                Explorar catálogo
              </a>
              <a
                routerLink="/library"
                class="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-elevated hover:bg-white/10 border border-hairline text-sm font-medium text-ink transition-colors"
              >
                Ir a mi biblioteca
              </a>
            </div>
          </div>
        </section>

      </div>
    </div>
  `
})
export class SocialComponent implements OnInit {
  supabase = inject(SupabaseService);

  friends = signal<any[]>([]);
  feed = signal<Activity[]>([]);
  loading = signal(true);

  async ngOnInit() {
    try {
      const { data: { session } } = await this.supabase.client.auth.getSession();
      const user = session?.user;

      if (!user) {
        this.friends.set([]);
        this.feed.set([]);
        return;
      }

      // 1. Fetch Friendships (Accepted)
      const { data: friendships } = await this.supabase.client
        .from('friendships')
        .select('requester_id, receiver_id')
        .eq('status', 'accepted')
        .or(`requester_id.eq.${user.id},receiver_id.eq.${user.id}`);

      if (!friendships || friendships.length === 0) {
        this.friends.set([]);
        this.feed.set([]);
        return;
      }

      // 2. Extract Friend IDs
      const friendIds = friendships.map((f: any) =>
        f.requester_id === user.id ? f.receiver_id : f.requester_id
      );

      if (friendIds.length === 0) {
        this.friends.set([]);
        this.feed.set([]);
        return;
      }

      // 3. Fetch Friend Profiles
      const { data: profiles } = await this.supabase.client
        .from('profiles')
        .select('id, username, avatar_url')
        .in('id', friendIds);

      const profileMap = new Map((profiles || []).map((p: any) => [p.id, p]));
      this.friends.set((profiles || []).map((p: any) => ({ name: p.username, avatar: p.avatar_url })));

      // 4. Fetch Friend Activity (including movies, anime & manga)
      const { data: activity } = await this.supabase.client
        .from('user_media_items')
        .select(`
          *,
          game:catalog_games(title, cover_url),
          show:catalog_shows(title, cover_url, is_anime),
          book:catalog_books(title, cover_url, type),
          movie:catalog_movies(title, poster_path)
        `)
        .in('user_id', friendIds)
        .order('updated_at', { ascending: false })
        .limit(20);

      if (activity) {
        const mappedFeed: Activity[] = activity.map((item: any) => {
          const friendProfile = profileMap.get(item.user_id);

          let type: ActivityMediaType = 'game';
          let title = 'Obra desconocida';
          let cover: string | null = null;

          if (item.game) {
            type = 'game';
            title = item.game.title;
            cover = item.game.cover_url;
          } else if (item.show) {
            type = item.show.is_anime ? 'anime' : 'show';
            title = item.show.title;
            cover = item.show.cover_url;
          } else if (item.book) {
            type = item.book.type === 'manga' ? 'manga' : 'book';
            title = item.book.title;
            cover = item.book.cover_url;
          } else if (item.movie) {
            type = 'movie';
            title = item.movie.title;
            cover = item.movie.poster_path;
          }

          let action: Activity['action'] = 'updated';
          if (item.status === 'watching') action = 'started';
          if (item.status === 'pending') action = 'want_to_play';
          if (item.status === 'completed') action = 'completed';
          if (item.rating) action = 'rated';

          return {
            id: item.id,
            user: {
              username: friendProfile?.username || 'Usuario',
              avatar_url: friendProfile?.avatar_url || null
            },
            action,
            rating: item.rating ?? null,
            item: { title, type, cover_url: cover },
            timestamp: this.formatRelativeDate(item.updated_at)
          };
        });

        this.feed.set(mappedFeed);
      }
    } catch (e) {
      console.error('Error loading social feed:', e);
    } finally {
      this.loading.set(false);
    }
  }

  getActionText(action: Activity['action']): string {
    switch (action) {
      case 'started': return 'empezó';
      case 'completed': return 'completó';
      case 'rated': return 'calificó';
      case 'want_to_play': return 'añadió a pendientes';
      default: return 'actualizó';
    }
  }

  getTypeLabel(type: ActivityMediaType): string {
    switch (type) {
      case 'game': return 'Juego';
      case 'show': return 'Serie';
      case 'movie': return 'Película';
      case 'anime': return 'Anime';
      case 'book': return 'Libro';
      case 'manga': return 'Manga';
      default: return 'Obra';
    }
  }

  private formatRelativeDate(iso: string): string {
    if (!iso) return '';
    const diffMs = Date.now() - new Date(iso).getTime();
    const diffMin = Math.floor(diffMs / 60000);
    if (diffMin < 1) return 'ahora';
    if (diffMin < 60) return `hace ${diffMin} min`;
    const diffH = Math.floor(diffMin / 60);
    if (diffH < 24) return `hace ${diffH} h`;
    const diffD = Math.floor(diffH / 24);
    if (diffD < 30) return `hace ${diffD} d`;
    return new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });
  }
}
