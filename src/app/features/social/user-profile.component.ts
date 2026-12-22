import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterModule } from '@angular/router';
import { Subscription } from 'rxjs';
import { SupabaseService } from '../../core/supabase.service';
import { MediaService } from '../../core/media.service';
import { ToastService } from '../../core/toast.service';
import { FriendshipWithProfile, PublicProfile, SocialService } from '../../core/social.service';
import { CustomList, UniversalMediaItem } from '../../models/media';
import { MediaCardComponent } from '../../shared/components/media-card/media-card.component';

@Component({
  selector: 'app-user-profile',
  standalone: true,
  imports: [CommonModule, RouterModule, MediaCardComponent],
  template: `
    <div class="min-h-screen text-ink px-5 sm:px-8 md:px-10 py-6 md:py-8 pb-28 sm:pb-14 max-w-6xl mx-auto">

      <!-- Back Link -->
      <div class="mb-5">
        <a
          routerLink="/social"
          class="inline-flex items-center gap-1.5 text-xs font-medium text-muted hover:text-ink transition-colors"
        >
          <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="m15 18-6-6 6-6"/>
          </svg>
          Volver a Social
        </a>
      </div>

      <!-- Loading Skeletons -->
      <div *ngIf="loading()" aria-busy="true" inert aria-hidden="true" class="space-y-8">
        <section class="rounded-3xl bg-surface/80 border border-hairline p-6 md:p-8">
          <div class="flex flex-col sm:flex-row items-center sm:items-end gap-6">
            <div class="w-24 h-24 md:w-28 md:h-28 rounded-2xl skeleton-block shrink-0"></div>
            <div class="flex-1 w-full space-y-3 flex flex-col items-center sm:items-start">
              <div class="h-3 w-28 rounded skeleton-block"></div>
              <div class="h-8 w-48 rounded-lg skeleton-block"></div>
              <div class="h-4 w-72 max-w-full rounded skeleton-block"></div>
            </div>
            <div class="h-10 w-36 rounded-xl skeleton-block shrink-0"></div>
          </div>
        </section>

        <section class="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div *ngFor="let i of [1, 2, 3, 4]" class="rounded-2xl bg-surface/75 border border-hairline p-5 space-y-3">
            <div class="h-3 w-20 rounded skeleton-block"></div>
            <div class="h-8 w-12 rounded skeleton-block"></div>
          </div>
        </section>

        <section class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5">
          <div *ngFor="let card of [1, 2, 3, 4, 5]" class="space-y-2.5">
            <div class="aspect-[2/3] w-full rounded-xl skeleton-block"></div>
            <div class="h-3.5 w-4/5 rounded skeleton-block"></div>
            <div class="h-2.5 w-1/2 rounded skeleton-block"></div>
          </div>
        </section>
      </div>

      <!-- Not Found State -->
      <section
        *ngIf="!loading() && !profile()"
        class="rounded-3xl bg-surface/85 border border-hairline py-16 px-6 text-center animate-fade-in"
      >
        <div class="w-12 h-12 rounded-2xl bg-elevated border border-hairline flex items-center justify-center mx-auto mb-4 text-muted">
          <svg class="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="12" cy="8" r="4"/>
            <path d="M20 21a8 8 0 1 0-16 0"/>
          </svg>
        </div>
        <h1 class="font-display text-2xl font-semibold text-ink">Usuario no encontrado</h1>
        <p class="text-sm text-muted max-w-md mx-auto mt-2">
          No existe ningún perfil con el nombre de usuario solicitado o ya no está disponible.
        </p>
        <a
          routerLink="/social"
          class="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-white text-sm font-semibold transition-colors"
        >
          Explorar Social
        </a>
      </section>

      <!-- Loaded User Profile -->
      <ng-container *ngIf="!loading() && profile() as user">
        <!-- Hero Header -->
        <section class="relative overflow-hidden rounded-3xl bg-surface/80 border border-hairline p-6 md:p-8 mb-8 animate-fade-in">
          <div class="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-accent/15 blur-3xl"></div>
          <div class="pointer-events-none absolute -bottom-24 -left-16 w-64 h-64 rounded-full bg-gold/10 blur-3xl"></div>

          <div class="relative flex flex-col sm:flex-row items-center sm:items-end gap-6">
            <!-- Avatar -->
            <div class="w-24 h-24 md:w-28 md:h-28 rounded-2xl p-[2px] bg-gradient-to-br from-accent via-accent-hover to-gold shrink-0 shadow-editorial">
              <div class="w-full h-full rounded-[14px] overflow-hidden bg-elevated flex items-center justify-center">
                <img
                  *ngIf="user.avatar_url"
                  [src]="user.avatar_url"
                  [alt]="user.username"
                  class="w-full h-full object-cover"
                >
                <span *ngIf="!user.avatar_url" class="font-display text-3xl font-bold text-ink">
                  {{ getInitial(user.username) }}
                </span>
              </div>
            </div>

            <!-- Info -->
            <div class="flex-1 text-center sm:text-left min-w-0">
              <div class="flex flex-wrap items-center justify-center sm:justify-start gap-2 mb-1.5">
                <span class="text-[11px] uppercase tracking-[0.18em] text-muted font-medium">Perfil</span>
                <span
                  *ngIf="user.is_private"
                  class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-elevated border border-hairline text-muted"
                >
                  <svg class="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <rect width="18" height="11" x="3" y="11" rx="2" ry="2"/>
                    <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
                  </svg>
                  Privado
                </span>
                <span
                  *ngIf="!user.is_private"
                  class="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-elevated border border-hairline text-muted"
                >
                  <svg class="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="10"/>
                    <path d="M2 12h20"/>
                    <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>
                  </svg>
                  Público
                </span>
              </div>

              <h1 class="font-display text-3xl md:text-4xl font-semibold tracking-tight text-ink truncate">
                {{ user.username }}
              </h1>
              <p class="text-sm text-muted max-w-xl mt-2 leading-relaxed">
                {{ user.bio || 'Sin biografía por el momento.' }}
              </p>
            </div>

            <!-- Contextual Action Button -->
            <div class="shrink-0 flex flex-wrap items-center justify-center gap-2">
              <a
                *ngIf="isOwnProfile()"
                routerLink="/profile"
                class="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-elevated hover:bg-white/10 border border-hairline text-sm font-medium text-ink transition-colors"
              >
                <svg class="w-4 h-4 text-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M12 20h9"/>
                  <path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4Z"/>
                </svg>
                Editar perfil
              </a>

              <ng-container *ngIf="!isOwnProfile() && currentUserId">
                <!-- No relationship -->
                <button
                  *ngIf="!friendship()"
                  type="button"
                  (click)="sendRequest()"
                  [disabled]="actionBusy()"
                  class="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-accent hover:bg-accent-hover disabled:opacity-60 text-white text-sm font-semibold transition-colors shadow-[0_10px_28px_-8px_rgba(99,102,241,0.75)]"
                >
                  <span *ngIf="actionBusy()" class="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                  <svg *ngIf="!actionBusy()" class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/>
                    <circle cx="9" cy="7" r="4"/>
                    <path d="M19 8v6"/>
                    <path d="M22 11h-6"/>
                  </svg>
                  Añadir amigo
                </button>

                <!-- Sent pending request -->
                <ng-container *ngIf="friendship()?.status === 'pending' && friendship()?.direction === 'sent'">
                  <span class="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-elevated border border-hairline text-muted text-sm font-medium">
                    Solicitud enviada
                  </span>
                  <button
                    type="button"
                    (click)="cancelOrRejectRequest()"
                    [disabled]="actionBusy()"
                    class="px-3.5 py-2.5 rounded-xl bg-transparent hover:bg-white/[0.06] border border-hairline text-xs font-medium text-muted hover:text-ink transition-colors disabled:opacity-60"
                  >
                    Cancelar
                  </button>
                </ng-container>

                <!-- Received pending request -->
                <ng-container *ngIf="friendship()?.status === 'pending' && friendship()?.direction === 'received'">
                  <button
                    type="button"
                    (click)="acceptRequest()"
                    [disabled]="actionBusy()"
                    class="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-accent hover:bg-accent-hover disabled:opacity-60 text-white text-sm font-semibold transition-colors"
                  >
                    Aceptar solicitud
                  </button>
                  <button
                    type="button"
                    (click)="cancelOrRejectRequest()"
                    [disabled]="actionBusy()"
                    class="px-3.5 py-2.5 rounded-xl bg-elevated hover:bg-white/10 border border-hairline text-xs font-medium text-muted hover:text-ink transition-colors disabled:opacity-60"
                  >
                    Rechazar
                  </button>
                </ng-container>

                <!-- Accepted friendship -->
                <ng-container *ngIf="friendship()?.status === 'accepted'">
                  <span class="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-sm font-semibold">
                    <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M20 6 9 17l-5-5"/>
                    </svg>
                    Amigos
                  </span>
                  <button
                    *ngIf="!confirmRemove()"
                    type="button"
                    (click)="confirmRemove.set(true)"
                    class="px-3.5 py-2.5 rounded-xl bg-elevated hover:bg-rose-500/15 hover:text-rose-300 hover:border-rose-500/30 border border-hairline text-xs font-medium text-muted transition-colors"
                  >
                    Quitar
                  </button>
                  <ng-container *ngIf="confirmRemove()">
                    <button
                      type="button"
                      (click)="removeFriend()"
                      [disabled]="actionBusy()"
                      class="px-3.5 py-2.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-xs font-semibold text-rose-200 transition-colors disabled:opacity-60"
                    >
                      Confirmar
                    </button>
                    <button
                      type="button"
                      (click)="confirmRemove.set(false)"
                      class="px-3 py-2.5 rounded-xl bg-elevated hover:bg-white/10 border border-hairline text-xs font-medium text-muted transition-colors"
                    >
                      Cancelar
                    </button>
                  </ng-container>
                </ng-container>
              </ng-container>
            </div>
          </div>
        </section>

        <!-- Private Profile Gate -->
        <section
          *ngIf="!canViewContent()"
          class="rounded-3xl bg-surface/85 border border-hairline py-14 px-6 sm:px-10 text-center animate-fade-in"
        >
          <div class="w-12 h-12 rounded-2xl bg-elevated border border-hairline flex items-center justify-center mx-auto mb-4 text-accent">
            <svg class="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect width="18" height="11" x="3" y="11" rx="2" ry="2"/>
              <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
            </svg>
          </div>
          <p class="text-[11px] font-medium uppercase tracking-[0.16em] text-muted mb-2">Acceso restringido</p>
          <h2 class="font-display text-2xl font-semibold tracking-tight text-ink">Perfil privado</h2>
          <p class="text-sm text-muted max-w-md mx-auto mt-2 leading-relaxed">
            Solo los amigos aceptados de <span class="text-ink font-medium">{{ user.username }}</span> pueden ver su biblioteca, valoraciones y listas.
          </p>

          <div class="mt-6 flex flex-wrap items-center justify-center gap-3" *ngIf="currentUserId">
            <button
              *ngIf="!friendship()"
              type="button"
              (click)="sendRequest()"
              [disabled]="actionBusy()"
              class="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-accent hover:bg-accent-hover disabled:opacity-60 text-white text-sm font-semibold transition-colors shadow-[0_10px_28px_-8px_rgba(99,102,241,0.75)]"
            >
              Enviar solicitud de amistad
            </button>
            <button
              *ngIf="friendship()?.status === 'pending' && friendship()?.direction === 'received'"
              type="button"
              (click)="acceptRequest()"
              [disabled]="actionBusy()"
              class="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-accent hover:bg-accent-hover disabled:opacity-60 text-white text-sm font-semibold transition-colors"
            >
              Aceptar solicitud
            </button>
            <span
              *ngIf="friendship()?.status === 'pending' && friendship()?.direction === 'sent'"
              class="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-elevated border border-hairline text-muted text-sm font-medium"
            >
              Solicitud de amistad enviada
            </span>
          </div>
        </section>

        <!-- Visible Content -->
        <ng-container *ngIf="canViewContent()">
          <!-- Stats Row -->
          <section class="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-10 animate-fade-in">
            <div class="rounded-2xl bg-surface/75 backdrop-blur-md border border-hairline p-5">
              <span class="block text-[11px] uppercase tracking-wider text-muted font-medium mb-2">Total</span>
              <span class="font-display text-3xl font-semibold tabular-nums text-ink">{{ stats().total }}</span>
            </div>
            <div class="rounded-2xl bg-surface/75 backdrop-blur-md border border-hairline p-5">
              <span class="flex items-center gap-2 text-[11px] uppercase tracking-wider text-muted font-medium mb-2">
                <span class="w-1.5 h-1.5 rounded-full bg-[#38BDF8]"></span>En curso
              </span>
              <span class="font-display text-3xl font-semibold tabular-nums text-ink">{{ stats().watching }}</span>
            </div>
            <div class="rounded-2xl bg-surface/75 backdrop-blur-md border border-hairline p-5">
              <span class="flex items-center gap-2 text-[11px] uppercase tracking-wider text-muted font-medium mb-2">
                <span class="w-1.5 h-1.5 rounded-full bg-[#34D399]"></span>Completadas
              </span>
              <span class="font-display text-3xl font-semibold tabular-nums text-ink">{{ stats().completed }}</span>
            </div>
            <div class="rounded-2xl bg-surface/75 backdrop-blur-md border border-hairline p-5">
              <span class="flex items-center gap-2 text-[11px] uppercase tracking-wider text-muted font-medium mb-2">
                <span class="w-1.5 h-1.5 rounded-full bg-gold"></span>Pendientes
              </span>
              <span class="font-display text-3xl font-semibold tabular-nums text-ink">{{ stats().pending }}</span>
            </div>
          </section>

          <!-- Visible Custom Lists -->
          <section *ngIf="lists().length > 0" class="mb-10 animate-fade-in">
            <div class="flex items-center justify-between mb-4">
              <h2 class="font-display text-xl font-semibold tracking-tight text-ink">Listas</h2>
              <span class="text-xs text-muted tabular-nums">{{ lists().length }}</span>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <article
                *ngFor="let list of lists()"
                class="rounded-2xl bg-surface/85 border border-hairline p-4 flex flex-col gap-3"
              >
                <!-- Compact Cover Mosaic -->
                <div class="grid grid-cols-4 gap-1.5">
                  <div
                    *ngFor="let cover of getListCovers(list)"
                    class="aspect-[2/3] rounded-lg overflow-hidden bg-elevated border border-hairline"
                  >
                    <img
                      *ngIf="cover"
                      [src]="cover"
                      [alt]="list.title"
                      (error)="onCoverError($event)"
                      loading="lazy"
                      class="w-full h-full object-cover"
                    >
                  </div>
                </div>

                <div class="min-w-0">
                  <div class="flex items-start justify-between gap-2">
                    <h3 class="font-display text-base font-semibold text-ink truncate">{{ list.title }}</h3>
                    <span class="shrink-0 text-[10px] font-medium px-2 py-0.5 rounded-full bg-elevated border border-hairline text-muted">
                      {{ getVisibilityLabel(list.visibility) }}
                    </span>
                  </div>
                  <p *ngIf="list.description" class="text-xs text-muted mt-1 line-clamp-2 leading-relaxed">
                    {{ list.description }}
                  </p>
                  <p class="text-[11px] text-muted/80 mt-2 tabular-nums">
                    {{ list.items?.length || 0 }} {{ (list.items?.length || 0) === 1 ? 'obra' : 'obras' }}
                  </p>
                </div>
              </article>
            </div>
          </section>

          <!-- Media Library Grid -->
          <section class="animate-fade-in">
            <div class="flex items-center justify-between mb-4">
              <h2 class="font-display text-xl font-semibold tracking-tight text-ink">Obras</h2>
              <span class="text-xs text-muted tabular-nums">{{ items().length }}</span>
            </div>

            <div *ngIf="items().length > 0" class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5">
              <app-media-card
                *ngFor="let item of items()"
                [item]="item"
                [enableQuickActions]="false"
              ></app-media-card>
            </div>

            <div *ngIf="items().length === 0" class="rounded-2xl bg-surface/60 border border-dashed border-hairline p-10 text-center">
              <p class="text-sm text-muted">
                {{ user.username }} todavía no ha añadido obras a su colección.
              </p>
            </div>
          </section>
        </ng-container>
      </ng-container>
    </div>
  `
})
export class UserProfileComponent implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private supabase = inject(SupabaseService);
  private socialService = inject(SocialService);
  private mediaService = inject(MediaService);
  private toast = inject(ToastService);

  private routeSub: Subscription | null = null;
  private loadToken = 0;

  currentUserId: string | null = null;

  loading = signal(true);
  profile = signal<PublicProfile | null>(null);
  friendship = signal<FriendshipWithProfile | null>(null);
  items = signal<UniversalMediaItem[]>([]);
  lists = signal<CustomList[]>([]);
  actionBusy = signal(false);
  confirmRemove = signal(false);

  isOwnProfile = computed(() => {
    const p = this.profile();
    return Boolean(p && this.currentUserId && p.id === this.currentUserId);
  });

  canViewContent = computed(() => {
    const p = this.profile();
    if (!p) return false;
    if (this.isOwnProfile()) return true;
    if (!p.is_private) return true;
    return this.friendship()?.status === 'accepted';
  });

  stats = computed(() => {
    const list = this.items();
    return {
      total: list.length,
      watching: list.filter((i) => i.tracking?.status === 'watching').length,
      completed: list.filter((i) => i.tracking?.status === 'completed').length,
      pending: list.filter((i) => i.tracking?.status === 'pending').length
    };
  });

  ngOnInit() {
    this.routeSub = this.route.paramMap.subscribe((params) => {
      const username = params.get('username') || '';
      void this.loadProfile(username);
    });
  }

  ngOnDestroy() {
    this.routeSub?.unsubscribe();
  }

  private async loadProfile(username: string) {
    const token = ++this.loadToken;
    this.loading.set(true);
    this.confirmRemove.set(false);
    this.profile.set(null);
    this.friendship.set(null);
    this.items.set([]);
    this.lists.set([]);

    try {
      const { data: { session } } = await this.supabase.client.auth.getSession();
      if (token !== this.loadToken) return;
      this.currentUserId = session?.user?.id ?? null;

      const targetProfile = await this.socialService.getProfileByUsername(username);
      if (token !== this.loadToken) return;

      if (!targetProfile) {
        return;
      }

      this.profile.set(targetProfile);

      if (this.currentUserId && targetProfile.id !== this.currentUserId) {
        const allFriendships = await this.socialService.getFriendships(this.currentUserId);
        if (token !== this.loadToken) return;
        const match = allFriendships.find((f) => f.otherUserId === targetProfile.id) ?? null;
        this.friendship.set(match);
      }

      if (this.canViewContent()) {
        await this.loadVisibleContent(targetProfile.id, token);
      }
    } catch (e) {
      console.error('Error loading user profile:', e);
    } finally {
      if (token === this.loadToken) {
        this.loading.set(false);
      }
    }
  }

  private async loadVisibleContent(targetUserId: string, token?: number) {
    const [library, userLists] = await Promise.all([
      this.mediaService.getLibrary(targetUserId),
      this.socialService.getPublicUserLists(targetUserId)
    ]);

    if (token !== undefined && token !== this.loadToken) return;
    this.items.set(library);
    this.lists.set(userLists);
  }

  async sendRequest() {
    const target = this.profile();
    if (!this.currentUserId || !target || this.actionBusy()) return;

    this.actionBusy.set(true);
    try {
      const { data, error } = await this.socialService.sendFriendRequest(this.currentUserId, target.id);
      if (error || !data) {
        this.toast.error('No se pudo enviar la solicitud.');
        return;
      }

      this.friendship.set({
        id: data.id,
        requester_id: data.requester_id,
        receiver_id: data.receiver_id,
        status: data.status,
        created_at: data.created_at,
        direction: 'sent',
        otherUserId: target.id,
        profile: target
      });
      this.toast.success(`Solicitud enviada a ${target.username}.`);
    } catch (e) {
      console.error('Error sending request:', e);
      this.toast.error('No se pudo enviar la solicitud.');
    } finally {
      this.actionBusy.set(false);
    }
  }

  async acceptRequest() {
    const rel = this.friendship();
    const target = this.profile();
    if (!rel || !target || this.actionBusy()) return;

    this.actionBusy.set(true);
    try {
      const { error } = await this.socialService.respondRequest(rel.id, true);
      if (error) {
        this.toast.error('No se pudo aceptar la solicitud.');
        return;
      }

      this.friendship.set({ ...rel, status: 'accepted' });
      this.toast.success(`Ahora eres amigo de ${target.username}.`);
      await this.loadVisibleContent(target.id);
    } catch (e) {
      console.error('Error accepting request:', e);
      this.toast.error('No se pudo aceptar la solicitud.');
    } finally {
      this.actionBusy.set(false);
    }
  }

  async cancelOrRejectRequest() {
    const rel = this.friendship();
    if (!rel || this.actionBusy()) return;

    const wasSent = rel.direction === 'sent';
    this.actionBusy.set(true);
    try {
      const { error } = await this.socialService.respondRequest(rel.id, false);
      if (error) {
        this.toast.error(wasSent ? 'No se pudo cancelar la solicitud.' : 'No se pudo rechazar la solicitud.');
        return;
      }

      this.friendship.set(null);
      this.toast.info(wasSent ? 'Solicitud cancelada.' : 'Solicitud rechazada.');
    } catch (e) {
      console.error('Error removing request:', e);
      this.toast.error('No se pudo actualizar la solicitud.');
    } finally {
      this.actionBusy.set(false);
    }
  }

  async removeFriend() {
    const rel = this.friendship();
    const target = this.profile();
    if (!rel || !target || this.actionBusy()) return;

    this.actionBusy.set(true);
    try {
      const { error } = await this.socialService.removeFriendship(rel.id);
      if (error) {
        this.toast.error('No se pudo eliminar la amistad.');
        return;
      }

      this.friendship.set(null);
      this.confirmRemove.set(false);
      if (target.is_private) {
        this.items.set([]);
        this.lists.set([]);
      }
      this.toast.info(`Ya no eres amigo de ${target.username}.`);
    } catch (e) {
      console.error('Error removing friend:', e);
      this.toast.error('No se pudo eliminar la amistad.');
    } finally {
      this.actionBusy.set(false);
    }
  }

  getListCovers(list: CustomList): (string | null)[] {
    const covers: (string | null)[] = (list.items || [])
      .slice(0, 4)
      .map((i) => i.cover_url || 'assets/placeholder-portrait.svg');
    while (covers.length < 4) {
      covers.push(null);
    }
    return covers;
  }

  getVisibilityLabel(visibility: CustomList['visibility']): string {
    switch (visibility) {
      case 'public': return 'Pública';
      case 'friends': return 'Amigos';
      case 'private': return 'Privada';
      default: return 'Lista';
    }
  }

  getInitial(username: string | null | undefined): string {
    return (username || 'U').charAt(0).toUpperCase();
  }

  onCoverError(event: Event) {
    const img = event.target as HTMLImageElement | null;
    if (img && !img.src.endsWith('assets/placeholder-portrait.svg')) {
      img.src = 'assets/placeholder-portrait.svg';
    }
  }
}
