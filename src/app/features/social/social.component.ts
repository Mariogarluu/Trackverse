import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { SupabaseService } from '../../core/supabase.service';
import { ToastService } from '../../core/toast.service';
import {
  FeedAction,
  FriendshipWithProfile,
  PublicProfile,
  SocialActivityItem,
  SocialService
} from '../../core/social.service';
import { MediaType } from '../../models/media';

interface FeedEntry extends SocialActivityItem {
  user: PublicProfile;
  relativeTime: string;
}

type SearchRelationshipState = 'none' | 'pending' | 'accepted';

@Component({
  selector: 'app-social',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  template: `
    <div class="min-h-screen text-ink px-5 sm:px-8 lg:px-10 py-6 pb-28 sm:pb-14">
      <div class="max-w-3xl mx-auto">

        <!-- Header -->
        <header class="mb-7">
          <p class="text-[11px] font-medium uppercase tracking-[0.18em] text-muted mb-1">Comunidad</p>
          <h1 class="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-ink">Social</h1>
          <p class="text-sm text-muted mt-1">Conecta con otras personas y sigue los últimos movimientos de tu círculo.</p>
        </header>

        <!-- Search Users -->
        <section class="mb-8" aria-label="Buscar usuarios">
          <div class="relative">
            <svg
              class="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-muted"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="8"/>
              <path d="m21 21-4.3-4.3"/>
            </svg>
            <input
              #userSearchInput
              type="text"
              [ngModel]="searchQuery()"
              (ngModelChange)="onSearchChange($event)"
              (keydown.enter)="executeSearch()"
              placeholder="Buscar usuarios por username..."
              aria-label="Buscar usuarios por username"
              class="w-full h-12 pl-11 pr-10 rounded-2xl bg-surface/90 border border-hairline focus:border-accent/60 focus:ring-2 focus:ring-accent/20 outline-none text-sm text-ink placeholder:text-muted/75 transition-all"
            >
            <button
              *ngIf="searchQuery()"
              type="button"
              (click)="clearSearch()"
              aria-label="Limpiar búsqueda"
              class="absolute right-3 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg hover:bg-white/[0.06] text-muted hover:text-ink flex items-center justify-center transition-colors"
            >
              <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M18 6 6 18"/>
                <path d="m6 6 12 12"/>
              </svg>
            </button>
          </div>

          <!-- Search Results Panel -->
          <div
            *ngIf="searchQuery().trim().length > 0"
            class="mt-3 rounded-2xl bg-surface/95 border border-hairline overflow-hidden animate-fade-in"
          >
            <div *ngIf="searching()" class="p-4 space-y-3" aria-busy="true">
              <div *ngFor="let i of [1, 2]" class="flex items-center gap-3">
                <div class="w-10 h-10 rounded-full skeleton-block shrink-0"></div>
                <div class="flex-1 space-y-2">
                  <div class="h-3.5 w-32 rounded skeleton-block"></div>
                  <div class="h-2.5 w-48 rounded skeleton-block"></div>
                </div>
                <div class="h-8 w-20 rounded-xl skeleton-block shrink-0"></div>
              </div>
            </div>

            <div *ngIf="!searching() && searchResults().length === 0" class="p-6 text-center text-sm text-muted">
              No se encontraron usuarios que coincidan con «{{ searchQuery().trim() }}».
            </div>

            <ul *ngIf="!searching() && searchResults().length > 0" class="divide-y divide-hairline">
              <li
                *ngFor="let user of searchResults()"
                class="flex items-center justify-between gap-3 px-4 py-3 hover:bg-white/[0.02] transition-colors"
              >
                <a
                  [routerLink]="['/user', user.username]"
                  class="flex items-center gap-3 min-w-0 flex-1 group"
                >
                  <div class="w-10 h-10 rounded-full overflow-hidden bg-elevated border border-hairline shrink-0 flex items-center justify-center">
                    <img
                      *ngIf="user.avatar_url"
                      [src]="user.avatar_url"
                      [alt]="user.username"
                      class="w-full h-full object-cover"
                    >
                    <span *ngIf="!user.avatar_url" class="font-display text-sm font-semibold text-ink">
                      {{ getInitial(user.username) }}
                    </span>
                  </div>
                  <div class="min-w-0">
                    <div class="flex items-center gap-1.5">
                      <span class="text-sm font-semibold text-ink group-hover:text-accent transition-colors truncate">
                        {{ user.username }}
                      </span>
                      <svg
                        *ngIf="user.is_private"
                        class="w-3.5 h-3.5 text-muted shrink-0"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="1.8"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                        role="img"
                        aria-label="Perfil privado"
                      >
                        <rect width="18" height="11" x="3" y="11" rx="2" ry="2"/>
                        <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
                      </svg>
                    </div>
                    <p *ngIf="user.bio" class="text-xs text-muted truncate mt-0.5">{{ user.bio }}</p>
                    <p *ngIf="!user.bio" class="text-xs text-muted/70 mt-0.5">Ver perfil</p>
                  </div>
                </a>

                <ng-container [ngSwitch]="getRelationshipState(user.id)">
                  <button
                    *ngSwitchCase="'accepted'"
                    type="button"
                    disabled
                    class="shrink-0 h-8 px-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-default"
                  >
                    <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M20 6 9 17l-5-5"/>
                    </svg>
                    Amigos
                  </button>

                  <button
                    *ngSwitchCase="'pending'"
                    type="button"
                    disabled
                    class="shrink-0 h-8 px-3.5 rounded-xl bg-elevated border border-hairline text-muted text-xs font-semibold cursor-default"
                  >
                    Pendiente
                  </button>

                  <button
                    *ngSwitchDefault
                    type="button"
                    (click)="sendRequest(user)"
                    [disabled]="busyIds().has(user.id)"
                    class="shrink-0 h-8 px-3.5 rounded-xl bg-accent hover:bg-accent-hover disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <span *ngIf="busyIds().has(user.id)" class="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                    <svg *ngIf="!busyIds().has(user.id)" class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/>
                      <circle cx="9" cy="7" r="4"/>
                      <path d="M19 8v6"/>
                      <path d="M22 11h-6"/>
                    </svg>
                    Añadir
                  </button>
                </ng-container>
              </li>
            </ul>
          </div>
        </section>

        <!-- Loading Skeleton -->
        <div *ngIf="loading()" aria-busy="true" inert aria-hidden="true" class="space-y-6">
          <div class="flex gap-4 overflow-hidden">
            <div *ngFor="let i of [1, 2, 3, 4]" class="flex flex-col items-center gap-2 shrink-0">
              <div class="w-14 h-14 rounded-full skeleton-block"></div>
              <div class="h-2.5 w-12 rounded skeleton-block"></div>
            </div>
          </div>
          <div class="flex flex-col gap-4">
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
        </div>

        <ng-container *ngIf="!loading()">
          <!-- Friend Requests Inbox -->
          <section
            *ngIf="incomingRequests().length > 0 || outgoingRequests().length > 0"
            class="mb-8 rounded-2xl bg-surface/85 border border-hairline p-4 sm:p-5 space-y-5 animate-fade-in"
          >
            <div class="flex items-center justify-between">
              <h2 class="font-display text-base font-semibold text-ink">Solicitudes de amistad</h2>
              <span class="text-xs text-muted tabular-nums">
                {{ incomingRequests().length + outgoingRequests().length }}
              </span>
            </div>

            <!-- Incoming Requests -->
            <div *ngIf="incomingRequests().length > 0" class="space-y-2.5">
              <p class="text-[11px] font-medium uppercase tracking-[0.14em] text-muted">Recibidas</p>
              <div
                *ngFor="let req of incomingRequests()"
                class="flex items-center justify-between gap-3 rounded-xl bg-canvas/60 border border-hairline px-3.5 py-2.5"
              >
                <a [routerLink]="['/user', req.profile.username]" class="flex items-center gap-3 min-w-0 flex-1 group">
                  <div class="w-9 h-9 rounded-full overflow-hidden bg-elevated border border-hairline shrink-0 flex items-center justify-center">
                    <img
                      *ngIf="req.profile.avatar_url"
                      [src]="req.profile.avatar_url"
                      [alt]="req.profile.username"
                      class="w-full h-full object-cover"
                    >
                    <span *ngIf="!req.profile.avatar_url" class="font-display text-xs font-semibold text-ink">
                      {{ getInitial(req.profile.username) }}
                    </span>
                  </div>
                  <div class="min-w-0">
                    <span class="block text-sm font-semibold text-ink group-hover:text-accent transition-colors truncate">
                      {{ req.profile.username }}
                    </span>
                    <span class="block text-[11px] text-muted">Quiere conectar contigo</span>
                  </div>
                </a>

                <div class="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    (click)="acceptRequest(req)"
                    [disabled]="busyIds().has(req.id)"
                    class="h-8 px-3 rounded-lg bg-accent hover:bg-accent-hover disabled:opacity-60 text-white text-xs font-semibold transition-colors"
                  >
                    Aceptar
                  </button>
                  <button
                    type="button"
                    (click)="rejectOrCancelRequest(req, 'rejected')"
                    [disabled]="busyIds().has(req.id)"
                    class="h-8 px-3 rounded-lg bg-elevated hover:bg-white/10 disabled:opacity-60 border border-hairline text-xs font-medium text-muted hover:text-ink transition-colors"
                  >
                    Rechazar
                  </button>
                </div>
              </div>
            </div>

            <!-- Outgoing Requests -->
            <div *ngIf="outgoingRequests().length > 0" class="space-y-2.5">
              <p class="text-[11px] font-medium uppercase tracking-[0.14em] text-muted">Enviadas</p>
              <div
                *ngFor="let req of outgoingRequests()"
                class="flex items-center justify-between gap-3 rounded-xl bg-canvas/60 border border-hairline px-3.5 py-2.5"
              >
                <a [routerLink]="['/user', req.profile.username]" class="flex items-center gap-3 min-w-0 flex-1 group">
                  <div class="w-9 h-9 rounded-full overflow-hidden bg-elevated border border-hairline shrink-0 flex items-center justify-center">
                    <img
                      *ngIf="req.profile.avatar_url"
                      [src]="req.profile.avatar_url"
                      [alt]="req.profile.username"
                      class="w-full h-full object-cover"
                    >
                    <span *ngIf="!req.profile.avatar_url" class="font-display text-xs font-semibold text-ink">
                      {{ getInitial(req.profile.username) }}
                    </span>
                  </div>
                  <div class="min-w-0">
                    <span class="block text-sm font-semibold text-ink group-hover:text-accent transition-colors truncate">
                      {{ req.profile.username }}
                    </span>
                    <span class="block text-[11px] text-muted">Solicitud pendiente</span>
                  </div>
                </a>

                <button
                  type="button"
                  (click)="rejectOrCancelRequest(req, 'cancelled')"
                  [disabled]="busyIds().has(req.id)"
                  class="shrink-0 h-8 px-3 rounded-lg bg-elevated hover:bg-white/10 disabled:opacity-60 border border-hairline text-xs font-medium text-muted hover:text-ink transition-colors"
                >
                  Cancelar
                </button>
              </div>
            </div>
          </section>

          <!-- Accepted Friends Strip -->
          <section *ngIf="acceptedFriends().length > 0" class="mb-8">
            <div class="flex items-center justify-between mb-3">
              <h2 class="text-[11px] font-medium uppercase tracking-[0.16em] text-muted">
                Amigos · {{ acceptedFriends().length }}
              </h2>
            </div>
            <div class="flex gap-4 overflow-x-auto pb-2 -mx-5 px-5 sm:mx-0 sm:px-0 scrollbar-hide">
              <a
                *ngFor="let friend of acceptedFriends()"
                [routerLink]="['/user', friend.profile.username]"
                class="flex flex-col items-center gap-2 shrink-0 group focus-visible:outline-none"
              >
                <div class="w-14 h-14 rounded-full p-[2px] bg-elevated border border-white/10 group-hover:border-accent/70 group-focus-visible:border-accent transition-colors">
                  <div class="w-full h-full rounded-full overflow-hidden bg-surface flex items-center justify-center">
                    <img
                      *ngIf="friend.profile.avatar_url"
                      [src]="friend.profile.avatar_url"
                      [alt]="friend.profile.username"
                      class="w-full h-full object-cover"
                    >
                    <span *ngIf="!friend.profile.avatar_url" class="font-display text-sm font-semibold text-ink">
                      {{ getInitial(friend.profile.username) }}
                    </span>
                  </div>
                </div>
                <span class="text-xs text-muted group-hover:text-ink transition-colors max-w-[72px] truncate">
                  {{ friend.profile.username }}
                </span>
              </a>
            </div>
          </section>

          <!-- Activity Feed -->
          <section class="flex flex-col gap-4 animate-fade-in">
            <div *ngIf="feed().length > 0" class="flex items-center justify-between">
              <h2 class="font-display text-lg font-semibold tracking-tight text-ink">Actividad reciente</h2>
              <span class="text-xs text-muted tabular-nums">{{ feed().length }}</span>
            </div>

            <article
              *ngFor="let activity of feed()"
              class="rounded-2xl bg-surface/90 border border-hairline hover:border-white/15 transition-colors p-4 sm:p-5 flex gap-3.5 sm:gap-4"
            >
              <!-- Friend Avatar -->
              <a
                [routerLink]="['/user', activity.user.username]"
                class="w-10 h-10 rounded-full overflow-hidden bg-elevated border border-hairline hover:border-accent/60 shrink-0 flex items-center justify-center transition-colors"
                [attr.aria-label]="'Ver perfil de ' + activity.user.username"
              >
                <img
                  *ngIf="activity.user.avatar_url"
                  [src]="activity.user.avatar_url"
                  [alt]="activity.user.username"
                  class="w-full h-full object-cover"
                >
                <span *ngIf="!activity.user.avatar_url" class="font-display text-sm font-semibold text-ink">
                  {{ getInitial(activity.user.username) }}
                </span>
              </a>

              <!-- Body -->
              <div class="flex-1 min-w-0">
                <div class="flex items-start justify-between gap-3">
                  <p class="text-sm text-muted leading-snug">
                    <a
                      [routerLink]="['/user', activity.user.username]"
                      class="font-semibold text-ink hover:text-accent transition-colors"
                    >
                      {{ activity.user.username }}
                    </a>
                    <span class="mx-1.5 text-white/20">·</span>
                    <span class="font-medium text-ink/90">{{ getActionLabel(activity) }}</span>
                  </p>
                  <span class="text-[11px] text-muted/80 shrink-0 tabular-nums">{{ activity.relativeTime }}</span>
                </div>

                <!-- Media Card Embed -->
                <div class="mt-3 flex gap-3.5 bg-canvas/65 border border-hairline p-2.5 rounded-xl">
                  <div class="w-12 aspect-[2/3] rounded-md overflow-hidden bg-elevated border border-hairline shrink-0">
                    <img
                      [src]="activity.cover_url || 'assets/placeholder-portrait.svg'"
                      [alt]="activity.title"
                      (error)="onCoverError($event)"
                      loading="lazy"
                      class="w-full h-full object-cover"
                    >
                  </div>
                  <div class="flex flex-col justify-center min-w-0 flex-1">
                    <h3 class="font-display text-sm font-semibold text-ink truncate leading-tight">
                      {{ activity.title }}
                    </h3>
                    <div class="flex flex-wrap items-center gap-2 mt-1.5">
                      <span class="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-muted">
                        <span
                          class="w-1.5 h-1.5 rounded-full shrink-0"
                          [style.backgroundColor]="getTypeAccentColor(activity.type)"
                        ></span>
                        {{ getTypeLabel(activity.type) }}
                      </span>

                      <ng-container *ngIf="activity.rating">
                        <span class="text-white/20">·</span>
                        <span class="inline-flex items-center gap-1 text-xs font-display font-semibold text-gold tabular-nums">
                          <svg class="w-3 h-3 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                            <path d="M12 2.75l2.85 5.77 6.37.93-4.61 4.49 1.09 6.34L12 17.28l-5.7 3 1.09-6.34-4.61-4.49 6.37-.93L12 2.75z"/>
                          </svg>
                          {{ formatRating(activity.rating) }}
                        </span>
                      </ng-container>
                    </div>
                  </div>
                </div>
              </div>
            </article>

            <!-- Empty State -->
            <div *ngIf="feed().length === 0" class="rounded-2xl bg-surface/85 border border-hairline py-14 px-6 sm:px-10 text-center">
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
                {{ acceptedFriends().length === 0 ? 'Aún no tienes amigos añadidos' : 'Sin actividad reciente' }}
              </h2>
              <p class="text-sm text-muted max-w-md mx-auto mt-2 leading-relaxed">
                {{
                  acceptedFriends().length === 0
                    ? 'Usa el buscador superior para encontrar a otras personas por su username y ver qué juegan, ven o leen.'
                    : 'Cuando tus amigos añadan, avancen o valoren una obra, sus movimientos aparecerán aquí.'
                }}
              </p>
              <div class="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button
                  *ngIf="acceptedFriends().length === 0"
                  type="button"
                  (click)="userSearchInput.focus()"
                  class="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-white text-sm font-semibold transition-colors shadow-[0_10px_28px_-8px_rgba(99,102,241,0.75)]"
                >
                  Buscar usuarios
                </button>
                <a
                  routerLink="/search"
                  class="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-elevated hover:bg-white/10 border border-hairline text-sm font-medium text-ink transition-colors"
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
        </ng-container>

      </div>
    </div>
  `
})
export class SocialComponent implements OnInit, OnDestroy {
  private supabase = inject(SupabaseService);
  private socialService = inject(SocialService);
  private toast = inject(ToastService);

  private currentUserId: string | null = null;
  private searchTimer: ReturnType<typeof setTimeout> | null = null;
  private latestSearchToken = 0;

  loading = signal(true);
  friendships = signal<FriendshipWithProfile[]>([]);
  feed = signal<FeedEntry[]>([]);

  searchQuery = signal('');
  searching = signal(false);
  searchResults = signal<PublicProfile[]>([]);
  busyIds = signal<Set<string>>(new Set());

  acceptedFriends = computed(() =>
    this.friendships().filter((f) => f.status === 'accepted')
  );

  incomingRequests = computed(() =>
    this.friendships().filter((f) => f.status === 'pending' && f.direction === 'received')
  );

  outgoingRequests = computed(() =>
    this.friendships().filter((f) => f.status === 'pending' && f.direction === 'sent')
  );

  async ngOnInit() {
    try {
      const { data: { session } } = await this.supabase.client.auth.getSession();
      const user = session?.user;

      if (!user) {
        this.friendships.set([]);
        this.feed.set([]);
        return;
      }

      this.currentUserId = user.id;
      await this.loadSocialData();
    } catch (e) {
      console.error('Error initializing social page:', e);
    } finally {
      this.loading.set(false);
    }
  }

  ngOnDestroy() {
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
    }
  }

  private async loadSocialData() {
    if (!this.currentUserId) return;

    const allFriendships = await this.socialService.getFriendships(this.currentUserId);
    this.friendships.set(allFriendships);

    const accepted = allFriendships.filter((f) => f.status === 'accepted');
    if (accepted.length === 0) {
      this.feed.set([]);
      return;
    }

    const friendMap = new Map<string, PublicProfile>(
      accepted.map((f) => [f.otherUserId, f.profile])
    );
    const rawFeed = await this.socialService.getFriendsFeed(accepted.map((f) => f.otherUserId));

    this.feed.set(
      rawFeed.map((entry) => ({
        ...entry,
        user: friendMap.get(entry.user_id) ?? {
          id: entry.user_id,
          username: 'Usuario',
          avatar_url: null,
          bio: null,
          is_private: false
        },
        relativeTime: this.formatRelativeDate(entry.updated_at)
      }))
    );
  }

  onSearchChange(value: string) {
    this.searchQuery.set(value);
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
    }

    if (!value.trim()) {
      this.latestSearchToken++;
      this.searching.set(false);
      this.searchResults.set([]);
      return;
    }

    this.searching.set(true);
    this.searchTimer = setTimeout(() => {
      void this.executeSearch();
    }, 280);
  }

  async executeSearch() {
    const query = this.searchQuery().trim();
    if (!query || !this.currentUserId) {
      this.searching.set(false);
      this.searchResults.set([]);
      return;
    }

    const token = ++this.latestSearchToken;
    this.searching.set(true);

    try {
      const results = await this.socialService.searchUsers(query, this.currentUserId);
      if (token === this.latestSearchToken) {
        this.searchResults.set(results);
      }
    } finally {
      if (token === this.latestSearchToken) {
        this.searching.set(false);
      }
    }
  }

  clearSearch() {
    if (this.searchTimer) {
      clearTimeout(this.searchTimer);
    }
    this.latestSearchToken++;
    this.searchQuery.set('');
    this.searching.set(false);
    this.searchResults.set([]);
  }

  getRelationshipState(userId: string): SearchRelationshipState {
    const match = this.friendships().find((f) => f.otherUserId === userId);
    if (!match) return 'none';
    return match.status === 'accepted' ? 'accepted' : 'pending';
  }

  async sendRequest(target: PublicProfile) {
    if (!this.currentUserId || this.busyIds().has(target.id)) return;
    if (this.getRelationshipState(target.id) !== 'none') return;

    this.setBusy(target.id, true);
    try {
      const { data, error } = await this.socialService.sendFriendRequest(this.currentUserId, target.id);
      if (error || !data) {
        this.toast.error('No se pudo enviar la solicitud.');
        return;
      }

      const created: FriendshipWithProfile = {
        id: data.id,
        requester_id: data.requester_id,
        receiver_id: data.receiver_id,
        status: data.status,
        created_at: data.created_at,
        direction: 'sent',
        otherUserId: target.id,
        profile: target
      };

      this.friendships.update((list) => [created, ...list]);
      this.toast.success(`Solicitud enviada a ${target.username}.`);
    } catch (e) {
      console.error('Error sending friend request:', e);
      this.toast.error('No se pudo enviar la solicitud.');
    } finally {
      this.setBusy(target.id, false);
    }
  }

  async acceptRequest(req: FriendshipWithProfile) {
    if (this.busyIds().has(req.id)) return;
    this.setBusy(req.id, true);

    try {
      const { error } = await this.socialService.respondRequest(req.id, true);
      if (error) {
        this.toast.error('No se pudo aceptar la solicitud.');
        return;
      }

      this.toast.success(`Ahora eres amigo de ${req.profile.username}.`);
      await this.loadSocialData();
    } catch (e) {
      console.error('Error accepting friend request:', e);
      this.toast.error('No se pudo aceptar la solicitud.');
    } finally {
      this.setBusy(req.id, false);
    }
  }

  async rejectOrCancelRequest(req: FriendshipWithProfile, mode: 'rejected' | 'cancelled') {
    if (this.busyIds().has(req.id)) return;
    this.setBusy(req.id, true);

    try {
      const { error } = await this.socialService.respondRequest(req.id, false);
      if (error) {
        this.toast.error(
          mode === 'rejected'
            ? 'No se pudo rechazar la solicitud.'
            : 'No se pudo cancelar la solicitud.'
        );
        return;
      }

      this.friendships.update((list) => list.filter((f) => f.id !== req.id));
      this.toast.info(mode === 'rejected' ? 'Solicitud rechazada.' : 'Solicitud cancelada.');
    } catch (e) {
      console.error('Error removing friend request:', e);
      this.toast.error('No se pudo actualizar la solicitud.');
    } finally {
      this.setBusy(req.id, false);
    }
  }

  private setBusy(id: string, busy: boolean) {
    this.busyIds.update((prev) => {
      const next = new Set(prev);
      if (busy) {
        next.add(id);
      } else {
        next.delete(id);
      }
      return next;
    });
  }

  getInitial(username: string | null | undefined): string {
    return (username || 'U').charAt(0).toUpperCase();
  }

  getActionLabel(activity: FeedEntry): string {
    const action: FeedAction = activity.action;
    switch (action) {
      case 'rated':
        return activity.rating !== null ? `Valoró con ${this.formatRating(activity.rating)}` : 'Valoró';
      case 'completed':
        return 'Completó';
      case 'started':
        return 'En curso';
      case 'pending':
        return 'Añadió';
      default:
        return 'Actualizó';
    }
  }

  formatRating(rating: number): string {
    return Number.isInteger(rating) ? String(rating) : rating.toFixed(1);
  }

  getTypeLabel(type: MediaType): string {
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

  getTypeAccentColor(type: MediaType): string {
    switch (type) {
      case 'game': return '#818CF8';
      case 'show': return '#38BDF8';
      case 'movie': return '#F59E0B';
      case 'anime': return '#F472B6';
      case 'book': return '#34D399';
      case 'manga': return '#FB923C';
      default: return '#818CF8';
    }
  }

  onCoverError(event: Event) {
    const img = event.target as HTMLImageElement | null;
    if (img && !img.src.endsWith('assets/placeholder-portrait.svg')) {
      img.src = 'assets/placeholder-portrait.svg';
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
