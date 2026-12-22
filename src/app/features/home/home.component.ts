import { Component, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { RecommendationService } from './services/recommendation.service';
import { SupabaseService } from '../../core/supabase.service';
import { MediaService } from '../../core/media.service';
import { UniversalMediaItem, UserNotification } from '../../models/media';
import { MediaCardComponent } from '../../shared/components/media-card/media-card.component';
import { MediaDetailModalComponent } from '../../shared/components/media-detail-modal/media-detail-modal.component';

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [CommonModule, MediaCardComponent, MediaDetailModalComponent],
  template: `
    <div class="min-h-screen bg-canvas text-ink px-5 sm:px-8 lg:px-10 py-6 pb-24">
      <div class="max-w-7xl mx-auto">

        <!-- Detail Modal -->
        <app-media-detail-modal
          [item]="selectedItem()"
          (close)="selectedItem.set(null)"
          (statusUpdated)="refreshLibrary()"
        ></app-media-detail-modal>

        <!-- Accessible live region kept mounted before loading toggles -->
        <p class="sr-only" role="status">{{ loadingStatusText() }}</p>

        <!-- Top Header -->
        <header class="flex items-center justify-between gap-4 mb-7">
          <div class="min-w-0">
            <p class="text-xs font-medium text-muted uppercase tracking-[0.14em]">Bienvenido,</p>
            <h1 class="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-ink truncate mt-0.5">
              {{ username() || 'Viajero' }}
            </h1>
          </div>

          <div class="flex items-center gap-2 shrink-0">
            <!-- Notifications Bell & Popover -->
            <div class="relative">
              <button
                type="button"
                (click)="toggleNotifications($event)"
                [attr.aria-expanded]="notificationsOpen()"
                aria-label="Novedades"
                class="relative w-10 h-10 rounded-xl bg-surface hover:bg-elevated border border-hairline flex items-center justify-center text-muted hover:text-ink transition-colors focus:outline-none focus:ring-1 focus:ring-accent"
              >
                <svg class="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/>
                  <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>
                </svg>
                <span
                  *ngIf="unreadCount() > 0"
                  class="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-gold text-[#0B0D12] text-[10px] font-display font-bold flex items-center justify-center tabular-nums border-2 border-canvas"
                >
                  {{ unreadCount() > 9 ? '9+' : unreadCount() }}
                </span>
              </button>

              <!-- Notifications Dropdown Panel -->
              <div
                *ngIf="notificationsOpen()"
                (click)="$event.stopPropagation()"
                class="absolute right-0 mt-2.5 w-[320px] sm:w-[370px] rounded-2xl bg-surface/95 backdrop-blur-2xl border border-hairline shadow-editorial z-50 overflow-hidden animate-scale-up"
              >
                <div class="flex items-center justify-between px-4 py-3 border-b border-hairline">
                  <div class="flex items-center gap-2">
                    <h2 class="font-display text-sm font-semibold text-ink">Novedades</h2>
                    <span *ngIf="unreadCount() > 0" class="px-1.5 py-0.5 rounded-md bg-gold/15 text-gold text-[10px] font-medium tabular-nums">
                      {{ unreadCount() }} sin leer
                    </span>
                  </div>
                  <button
                    *ngIf="unreadCount() > 0"
                    type="button"
                    (click)="markAllRead()"
                    class="text-xs font-medium text-accent hover:text-accent-hover transition-colors"
                  >
                    Marcar todas
                  </button>
                </div>

                <div class="max-h-[360px] overflow-y-auto divide-y divide-hairline">
                  <!-- Skeleton inside popover -->
                  <ng-container *ngIf="notificationsLoading()">
                    <div *ngFor="let i of [1, 2, 3]" class="flex gap-3 p-4">
                      <div class="w-8 h-8 rounded-lg skeleton-block shrink-0"></div>
                      <div class="flex-1 space-y-2">
                        <div class="h-3 w-3/4 rounded skeleton-block"></div>
                        <div class="h-2.5 w-1/2 rounded skeleton-block"></div>
                      </div>
                    </div>
                  </ng-container>

                  <!-- Notification Items -->
                  <ng-container *ngIf="!notificationsLoading() && notifications().length > 0">
                    <button
                      *ngFor="let n of notifications()"
                      type="button"
                      (click)="onNotificationClick(n)"
                      class="w-full text-left flex items-start gap-3 px-4 py-3.5 hover:bg-white/[0.04] transition-colors"
                      [ngClass]="n.read ? 'opacity-70' : 'bg-gold/[0.03]'"
                    >
                      <div
                        class="w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 mt-0.5"
                        [ngClass]="n.read ? 'bg-elevated border-hairline text-muted' : 'bg-gold/10 border-gold/25 text-gold'"
                      >
                        <ng-container [ngSwitch]="n.type">
                          <!-- Episode / Season -->
                          <svg *ngSwitchCase="'new_episode'" class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <rect x="2" y="7" width="20" height="14" rx="2"/>
                            <path d="m10 11 5 3-5 3v-6z"/>
                          </svg>
                          <svg *ngSwitchCase="'new_season'" class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <rect x="2" y="4" width="20" height="16" rx="2"/>
                            <path d="M2 10h20"/>
                            <path d="M8 4v6"/>
                          </svg>
                          <!-- Chapter -->
                          <svg *ngSwitchCase="'new_chapter'" class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <path d="M4 19.5V5a2 2 0 0 1 2-2h13.5v16H6a2 2 0 0 0-2 2"/>
                            <path d="M6 19.5a2 2 0 0 0 2 2h11.5"/>
                          </svg>
                          <!-- DLC -->
                          <svg *ngSwitchCase="'new_dlc'" class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <path d="m12 3 8 4.5v9L12 21l-8-4.5v-9L12 3z"/>
                            <path d="M12 12l8-4.5"/>
                            <path d="M12 12v9"/>
                            <path d="M12 12 4 7.5"/>
                          </svg>
                          <!-- Spin-off / Sequel -->
                          <svg *ngSwitchDefault class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <circle cx="18" cy="18" r="3"/>
                            <circle cx="6" cy="6" r="3"/>
                            <path d="M6 21V9a9 9 0 0 0 9 9"/>
                          </svg>
                        </ng-container>
                      </div>

                      <div class="flex-1 min-w-0">
                        <div class="flex items-start justify-between gap-2">
                          <p class="text-xs font-medium text-ink leading-snug">{{ n.title }}</p>
                          <span *ngIf="!n.read" class="w-2 h-2 rounded-full bg-gold shrink-0 mt-1" aria-label="Sin leer"></span>
                        </div>
                        <p *ngIf="n.message" class="text-[11px] text-muted mt-0.5 line-clamp-2">{{ n.message }}</p>
                        <div class="flex items-center gap-2 mt-1.5 text-[10px] text-muted/80">
                          <span class="uppercase tracking-wider">{{ getNotificationTypeLabel(n.type) }}</span>
                          <span>·</span>
                          <span class="tabular-nums">{{ formatRelativeDate(n.created_at) }}</span>
                        </div>
                      </div>
                    </button>
                  </ng-container>

                  <!-- Empty Notifications -->
                  <div *ngIf="!notificationsLoading() && notifications().length === 0" class="py-10 px-6 text-center">
                    <div class="w-10 h-10 rounded-xl bg-elevated border border-hairline flex items-center justify-center mx-auto mb-3 text-muted">
                      <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/>
                        <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>
                      </svg>
                    </div>
                    <p class="text-xs font-medium text-ink">Todo al día</p>
                    <p class="text-[11px] text-muted mt-1">Te avisaremos cuando salgan nuevos episodios, capítulos, DLCs o spin-offs.</p>
                  </div>
                </div>
              </div>
            </div>

            <!-- Search Button -->
            <button
              type="button"
              (click)="goToSearch()"
              aria-label="Buscar en el catálogo"
              class="w-10 h-10 rounded-xl bg-surface hover:bg-elevated border border-hairline flex items-center justify-center text-muted hover:text-ink transition-colors focus:outline-none focus:ring-1 focus:ring-accent"
            >
              <svg class="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="11" cy="11" r="7"/>
                <path d="m20 20-3.5-3.5"/>
              </svg>
            </button>
          </div>
        </header>

        <!-- LOADING SKELETONS -->
        <div *ngIf="loading()" aria-busy="true" inert aria-hidden="true" class="space-y-10">
          <!-- Hero Skeleton -->
          <div class="w-full h-[340px] md:h-[400px] rounded-2xl bg-surface border border-hairline p-7 sm:p-10 flex flex-col justify-end gap-4 overflow-hidden">
            <div class="h-3 w-24 rounded skeleton-block"></div>
            <div class="h-9 w-2/3 max-w-md rounded-lg skeleton-block"></div>
            <div class="h-4 w-1/2 max-w-xs rounded skeleton-block"></div>
            <div class="flex gap-3 pt-2">
              <div class="h-10 w-36 rounded-xl skeleton-block"></div>
              <div class="h-10 w-44 rounded-xl skeleton-block"></div>
            </div>
          </div>

          <!-- Carousel Skeleton Rows -->
          <div *ngFor="let row of [1, 2]" class="space-y-4">
            <div class="h-5 w-40 rounded skeleton-block"></div>
            <div class="flex gap-4 overflow-hidden">
              <div *ngFor="let card of [1, 2, 3, 4, 5, 6]" class="shrink-0 w-[148px] sm:w-[168px] md:w-[184px] space-y-2.5">
                <div class="aspect-[2/3] w-full rounded-xl skeleton-block"></div>
                <div class="h-3.5 w-4/5 rounded skeleton-block"></div>
                <div class="h-2.5 w-1/2 rounded skeleton-block"></div>
              </div>
            </div>
          </div>
        </div>

        <!-- LOADED CONTENT -->
        <ng-container *ngIf="!loading()">

          <!-- Empty Library State -->
          <div *ngIf="isLibraryEmpty()" class="relative rounded-2xl overflow-hidden bg-surface border border-hairline min-h-[420px] flex items-center animate-fade-in">
            <img
              src="assets/empty-library-art.jpg"
              alt=""
              aria-hidden="true"
              class="absolute inset-0 w-full h-full object-cover object-center opacity-70"
            >
            <div class="absolute inset-0 bg-gradient-to-r from-canvas via-canvas/85 to-canvas/30"></div>
            <div class="absolute inset-0 bg-gradient-to-t from-canvas/80 via-transparent to-transparent"></div>

            <div class="relative z-10 max-w-lg p-8 sm:p-12">
              <p class="text-[11px] font-medium uppercase tracking-[0.16em] text-gold mb-3">Tu colección</p>
              <h2 class="font-display text-2xl sm:text-4xl font-semibold tracking-tight text-ink mb-3">
                Tu archivo está vacío
              </h2>
              <p class="text-sm text-muted leading-relaxed mb-7">
                Añade tus juegos, series, películas, anime, libros y manga para llevar tu progreso al día y recibir alertas de nuevos estrenos.
              </p>
              <button
                type="button"
                (click)="goToSearch()"
                class="inline-flex items-center gap-2.5 px-5 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-white text-sm font-medium transition-colors"
              >
                <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <circle cx="11" cy="11" r="7"/>
                  <path d="m20 20-3.5-3.5"/>
                </svg>
                <span>Explorar catálogo</span>
              </button>
            </div>
          </div>

          <!-- Cinematic Hero (when user has library items) -->
          <ng-container *ngIf="!isLibraryEmpty()">
            <section
              *ngIf="featuredItem() as hero"
              class="relative rounded-2xl overflow-hidden bg-surface border border-hairline min-h-[340px] md:min-h-[400px] flex items-end mb-10 animate-fade-in shadow-editorial"
            >
              <!-- Backdrop Image (real backdrop or gracefully blurred portrait cover) -->
              <img
                *ngIf="getHeroBackdrop(hero); else blurredCover"
                [src]="getHeroBackdrop(hero)"
                [alt]="hero.title"
                fetchpriority="high"
                (error)="onBackdropError(hero.id)"
                class="absolute inset-0 w-full h-full object-cover object-center"
              >
              <ng-template #blurredCover>
                <img
                  *ngIf="hero.cover_url"
                  [src]="hero.cover_url"
                  [alt]="hero.title"
                  fetchpriority="high"
                  class="absolute inset-0 w-full h-full object-cover object-center blur-2xl scale-110 opacity-40"
                >
                <!-- Subtle sharp portrait anchor on the right when only portrait cover exists -->
                <div *ngIf="hero.cover_url" class="hidden md:block absolute right-10 bottom-8 top-8 aspect-[2/3] rounded-xl overflow-hidden border border-white/10 shadow-editorial">
                  <img [src]="hero.cover_url" [alt]="hero.title" class="w-full h-full object-cover">
                </div>
              </ng-template>

              <!-- Editorial Directional Gradients -->
              <div class="pointer-events-none absolute inset-0 bg-gradient-to-r from-canvas via-canvas/80 to-canvas/20"></div>
              <div class="pointer-events-none absolute inset-0 bg-gradient-to-t from-canvas via-canvas/30 to-transparent"></div>

              <!-- Hero Copy & Actions -->
              <div class="relative z-10 w-full p-6 sm:p-9 lg:p-11 flex flex-col justify-end max-w-2xl">
                <div class="flex flex-wrap items-center gap-2.5 mb-3">
                  <span class="inline-flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-[0.14em] text-ink/90">
                    <span class="w-1.5 h-1.5 rounded-full bg-accent"></span>
                    {{ hero.tracking?.status === 'watching' ? 'En curso' : 'Siguiente en tu lista' }}
                  </span>
                  <span class="text-white/25">·</span>
                  <span class="text-[11px] font-medium uppercase tracking-[0.12em] text-muted">
                    {{ getTypeLabel(hero.type) }}
                  </span>
                  <ng-container *ngIf="getHeroRating(hero) as rating">
                    <span class="text-white/25">·</span>
                    <span class="inline-flex items-center gap-1 text-xs font-display font-semibold text-gold tabular-nums">
                      <svg class="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M12 2.75l2.85 5.77 6.37.93-4.61 4.49 1.09 6.34L12 17.28l-5.7 3 1.09-6.34-4.61-4.49 6.37-.93L12 2.75z"/>
                      </svg>
                      {{ rating | number:'1.1-1' }}
                    </span>
                  </ng-container>
                </div>

                <h2 class="font-display text-3xl sm:text-4xl lg:text-[42px] font-semibold tracking-tight text-ink leading-[1.08] mb-3">
                  {{ hero.title }}
                </h2>

                <p class="text-sm text-muted leading-relaxed line-clamp-2 mb-5 max-w-xl">
                  {{ hero.description || getHeroFallbackMeta(hero) }}
                </p>

                <!-- Hero Progress Line -->
                <div *ngIf="hero.tracking && hero.metadata?.total_prog" class="mb-6 max-w-xs">
                  <div class="flex items-center justify-between text-[11px] text-muted mb-1.5 tabular-nums">
                    <span>Progreso</span>
                    <span class="text-ink/90 font-medium">{{ getProgressSummary(hero) }}</span>
                  </div>
                  <div class="h-[3px] w-full rounded-full bg-white/15 overflow-hidden">
                    <div
                      class="h-full bg-accent rounded-full transition-all duration-500"
                      [style.width.%]="getProgressPercent(hero)"
                    ></div>
                  </div>
                </div>

                <!-- Hero Actions -->
                <div class="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    (click)="onItemClick(hero)"
                    class="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-white text-sm font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-accent/60"
                  >
                    <svg class="w-4 h-4 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M8 5.5v13l10.5-6.5L8 5.5z"/>
                    </svg>
                    <span>{{ hero.tracking?.status === 'watching' ? 'Continuar' : 'Abrir ficha' }}</span>
                  </button>

                  <button
                    type="button"
                    (click)="onShuffle()"
                    [disabled]="recService.loading()"
                    class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/10 backdrop-blur-md text-ink text-sm font-medium transition-colors disabled:opacity-50 focus:outline-none focus:ring-1 focus:ring-accent"
                  >
                    <svg
                      class="w-4 h-4"
                      [class.animate-spin]="recService.loading()"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="1.75"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      aria-hidden="true"
                    >
                      <polyline points="16 3 21 3 21 8"/>
                      <line x1="4" y1="20" x2="21" y2="3"/>
                      <polyline points="21 16 21 21 16 21"/>
                      <line x1="15" y1="15" x2="21" y2="21"/>
                      <line x1="4" y1="4" x2="9" y2="9"/>
                    </svg>
                    <span>Sugerencia aleatoria</span>
                  </button>
                </div>
              </div>
            </section>

            <!-- Compact Random Recommendation Spotlight -->
            <section
              *ngIf="recService.recommendation() as rec"
              class="mb-10 rounded-2xl bg-surface border border-hairline p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center gap-4 animate-scale-up"
            >
              <div
                (click)="onItemClick(rec)"
                class="w-16 sm:w-20 aspect-[2/3] rounded-lg overflow-hidden bg-elevated border border-hairline shrink-0 cursor-pointer"
              >
                <img
                  [src]="rec.cover_url || 'assets/placeholder-portrait.svg'"
                  [alt]="rec.title"
                  class="w-full h-full object-cover"
                >
              </div>

              <div class="flex-1 min-w-0">
                <p class="text-[11px] font-medium uppercase tracking-[0.14em] text-gold mb-1">Sugerencia para hoy</p>
                <h3 class="font-display text-lg font-semibold text-ink truncate">{{ rec.title }}</h3>
                <p class="text-xs text-muted mt-0.5 truncate">
                  {{ getTypeLabel(rec.type) }}
                  <ng-container *ngIf="rec.metadata?.creator"> · {{ rec.metadata.creator }}</ng-container>
                </p>
              </div>

              <div class="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                <button
                  type="button"
                  (click)="onItemClick(rec)"
                  class="flex-1 sm:flex-initial px-4 py-2 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-medium transition-colors"
                >
                  Ver ficha
                </button>
                <button
                  type="button"
                  (click)="onShuffle()"
                  aria-label="Otra sugerencia"
                  title="Otra sugerencia"
                  class="w-9 h-9 rounded-xl bg-elevated hover:bg-white/10 border border-hairline flex items-center justify-center text-muted hover:text-ink transition-colors"
                >
                  <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <polyline points="16 3 21 3 21 8"/>
                    <line x1="4" y1="20" x2="21" y2="3"/>
                    <polyline points="21 16 21 21 16 21"/>
                    <line x1="15" y1="15" x2="21" y2="21"/>
                    <line x1="4" y1="4" x2="9" y2="9"/>
                  </svg>
                </button>
                <button
                  type="button"
                  (click)="recService.clearRecommendation()"
                  aria-label="Cerrar sugerencia"
                  class="w-9 h-9 rounded-xl hover:bg-white/[0.06] flex items-center justify-center text-muted hover:text-ink transition-colors"
                >
                  <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M18 6 6 18"/>
                    <path d="m6 6 12 12"/>
                  </svg>
                </button>
              </div>
            </section>

            <!-- Compact Novedades Inline Strip (only when there are unread items) -->
            <section *ngIf="unreadNotifications().length > 0" class="mb-10">
              <div class="flex items-center justify-between mb-3.5">
                <h3 class="font-display text-base sm:text-lg font-semibold text-ink flex items-center gap-2">
                  <span class="w-1.5 h-1.5 rounded-full bg-gold"></span>
                  <span>Novedades</span>
                  <span class="text-xs font-normal text-muted tabular-nums">{{ unreadNotifications().length }}</span>
                </h3>
                <button
                  type="button"
                  (click)="markAllRead()"
                  class="text-xs font-medium text-muted hover:text-ink transition-colors"
                >
                  Marcar leídas
                </button>
              </div>
              <div class="flex overflow-x-auto gap-3 pb-2 -mx-5 px-5 sm:mx-0 sm:px-0 scrollbar-hide snap-x">
                <button
                  *ngFor="let n of unreadNotifications().slice(0, 6)"
                  type="button"
                  (click)="onNotificationClick(n)"
                  class="snap-start shrink-0 w-[260px] sm:w-[290px] text-left rounded-xl bg-surface hover:bg-elevated border border-hairline hover:border-gold/30 p-3.5 transition-colors flex items-start gap-3"
                >
                  <div class="w-8 h-8 rounded-lg bg-gold/10 border border-gold/25 text-gold flex items-center justify-center shrink-0">
                    <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/>
                      <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>
                    </svg>
                  </div>
                  <div class="min-w-0 flex-1">
                    <p class="text-xs font-medium text-ink truncate">{{ n.title }}</p>
                    <p *ngIf="n.message" class="text-[11px] text-muted truncate mt-0.5">{{ n.message }}</p>
                    <p class="text-[10px] text-gold/90 uppercase tracking-wider mt-1.5">{{ getNotificationTypeLabel(n.type) }}</p>
                  </div>
                </button>
              </div>
            </section>

            <!-- Carousels -->
            <div class="space-y-11 animate-fade-in">
              <!-- En curso -->
              <section *ngIf="watching().length > 0">
                <div class="flex items-baseline justify-between mb-4">
                  <h3 class="font-display text-lg sm:text-xl font-semibold tracking-tight text-ink flex items-center gap-2.5">
                    <svg class="w-[18px] h-[18px] text-accent" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <circle cx="12" cy="12" r="9"/>
                      <path d="m10 9 5 3-5 3V9z"/>
                    </svg>
                    <span>En curso</span>
                  </h3>
                  <span class="font-display text-xs text-muted tabular-nums">{{ watching().length }}</span>
                </div>
                <div class="flex overflow-x-auto gap-4 pb-2 -mx-5 px-5 sm:mx-0 sm:px-0 scrollbar-hide snap-x">
                  <div *ngFor="let item of watching()" class="snap-start shrink-0 w-[148px] sm:w-[168px] md:w-[184px]">
                    <app-media-card [item]="item" (click)="onItemClick(item)"></app-media-card>
                  </div>
                </div>
              </section>

              <!-- Pendientes -->
              <section *ngIf="pending().length > 0">
                <div class="flex items-baseline justify-between mb-4">
                  <h3 class="font-display text-lg sm:text-xl font-semibold tracking-tight text-ink flex items-center gap-2.5">
                    <svg class="w-[18px] h-[18px] text-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/>
                    </svg>
                    <span>Pendientes</span>
                  </h3>
                  <span class="font-display text-xs text-muted tabular-nums">{{ pending().length }}</span>
                </div>
                <div class="flex overflow-x-auto gap-4 pb-2 -mx-5 px-5 sm:mx-0 sm:px-0 scrollbar-hide snap-x">
                  <div *ngFor="let item of pending()" class="snap-start shrink-0 w-[148px] sm:w-[168px] md:w-[184px]">
                    <app-media-card [item]="item" (click)="onItemClick(item)"></app-media-card>
                  </div>
                </div>
              </section>

              <!-- Completados -->
              <section *ngIf="completed().length > 0">
                <div class="flex items-baseline justify-between mb-4">
                  <h3 class="font-display text-lg sm:text-xl font-semibold tracking-tight text-ink flex items-center gap-2.5">
                    <svg class="w-[18px] h-[18px] text-emerald-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <circle cx="12" cy="12" r="9"/>
                      <path d="m9 12 2 2 4-4"/>
                    </svg>
                    <span>Completados</span>
                  </h3>
                  <span class="font-display text-xs text-muted tabular-nums">{{ completed().length }}</span>
                </div>
                <div class="flex overflow-x-auto gap-4 pb-2 -mx-5 px-5 sm:mx-0 sm:px-0 scrollbar-hide snap-x">
                  <div *ngFor="let item of completed()" class="snap-start shrink-0 w-[148px] sm:w-[168px] md:w-[184px]">
                    <app-media-card [item]="item" (click)="onItemClick(item)"></app-media-card>
                  </div>
                </div>
              </section>
            </div>
          </ng-container>
        </ng-container>

      </div>
    </div>
  `
})
export class HomeComponent implements OnInit {
  recService = inject(RecommendationService);
  mediaService = inject(MediaService);
  supabase = inject(SupabaseService);
  router = inject(Router);

  private currentUserId = '';
  private failedBackdrops = signal<Set<string>>(new Set());

  username = signal<string>('');
  watching = signal<UniversalMediaItem[]>([]);
  pending = signal<UniversalMediaItem[]>([]);
  completed = signal<UniversalMediaItem[]>([]);

  loading = signal(true);
  loadingStatusText = signal('');
  selectedItem = signal<UniversalMediaItem | null>(null);

  // Notifications state
  notifications = signal<UserNotification[]>([]);
  notificationsOpen = signal(false);
  notificationsLoading = signal(false);

  unreadNotifications = computed(() => this.notifications().filter(n => !n.read));
  unreadCount = computed(() => this.unreadNotifications().length);

  isLibraryEmpty = computed(() =>
    !this.loading() &&
    this.watching().length === 0 &&
    this.pending().length === 0 &&
    this.completed().length === 0
  );

  featuredItem = computed<UniversalMediaItem | null>(() => {
    return this.watching()[0] || this.pending()[0] || this.completed()[0] || null;
  });

  @HostListener('document:click')
  onDocumentClick() {
    if (this.notificationsOpen()) {
      this.notificationsOpen.set(false);
    }
  }

  @HostListener('document:keydown.escape')
  onEscape() {
    if (this.notificationsOpen()) {
      this.notificationsOpen.set(false);
    }
  }

  async ngOnInit() {
    await this.refreshLibrary();
  }

  async refreshLibrary() {
    this.loading.set(true);
    setTimeout(() => {
      if (this.loading()) this.loadingStatusText.set('Cargando tu biblioteca');
    }, 80);

    const { data: { session } } = await this.supabase.client.auth.getSession();

    if (session?.user) {
      this.currentUserId = session.user.id;
      this.username.set(session.user.user_metadata?.['full_name']?.split(' ')[0] || 'Viajero');

      try {
        const [library] = await Promise.all([
          this.mediaService.getLibrary(session.user.id),
          this.loadNotifications(session.user.id),
        ]);

        this.watching.set(library.filter(i => i.tracking?.status === 'watching'));
        this.pending.set(library.filter(i => i.tracking?.status === 'pending'));
        this.completed.set(library.filter(i => i.tracking?.status === 'completed' || i.tracking?.status === 'dropped'));
      } catch (e) {
        console.error('Error loading library', e);
      }
    }

    this.loading.set(false);
    this.loadingStatusText.set('');
  }

  async loadNotifications(userId: string) {
    this.notificationsLoading.set(true);
    try {
      const list = await this.mediaService.getNotifications(userId);
      this.notifications.set(list || []);
    } catch (e) {
      console.error('Error loading notifications', e);
    } finally {
      this.notificationsLoading.set(false);
    }
  }

  toggleNotifications(event: MouseEvent) {
    event.stopPropagation();
    const next = !this.notificationsOpen();
    this.notificationsOpen.set(next);
    if (next && this.currentUserId) {
      this.loadNotifications(this.currentUserId);
    }
  }

  async onNotificationClick(notification: UserNotification) {
    if (!notification.read) {
      this.notifications.update(items =>
        items.map(n => (n.id === notification.id ? { ...n, read: true } : n))
      );

      try {
        await this.mediaService.markNotificationRead(notification.id);
      } catch (e) {
        console.error('Error marking notification as read', e);
      }
    }

    // Try opening matching item from loaded library if present
    if (notification.external_id) {
      const allItems = [...this.watching(), ...this.pending(), ...this.completed()];
      const match = allItems.find(i => i.external_id === notification.external_id);
      if (match) {
        this.notificationsOpen.set(false);
        this.onItemClick(match);
      }
    }
  }

  async markAllRead() {
    if (!this.currentUserId) return;

    this.notifications.update(items => items.map(n => ({ ...n, read: true })));

    try {
      await this.mediaService.markAllNotificationsRead(this.currentUserId);
    } catch (e) {
      console.error('Error marking all notifications as read', e);
    }
  }

  async onShuffle() {
    const { data: { session } } = await this.supabase.client.auth.getSession();
    if (session?.user) {
      this.recService.rollDice(session.user.id);
    }
  }

  onItemClick(item: UniversalMediaItem) {
    this.selectedItem.set(item);
  }

  goToSearch() {
    this.router.navigate(['/search']);
  }

  getHeroBackdrop(item: UniversalMediaItem): string | null {
    if (this.failedBackdrops().has(item.id)) return null;
    return item.backdrop_url || null;
  }

  onBackdropError(itemId: string) {
    this.failedBackdrops.update(set => {
      const next = new Set(set);
      next.add(itemId);
      return next;
    });
  }

  getHeroRating(item: UniversalMediaItem): number | null {
    const raw = item.tracking?.rating ?? item.metadata?.rating;
    return typeof raw === 'number' && raw > 0 ? raw : null;
  }

  getHeroFallbackMeta(item: UniversalMediaItem): string {
    const parts: string[] = [];
    if (item.metadata?.creator) parts.push(item.metadata.creator);
    if (item.metadata?.extra_info) parts.push(item.metadata.extra_info);
    return parts.join(' · ') || 'Continúa tu progreso donde lo dejaste.';
  }

  getTypeLabel(type: string): string {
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

  getNotificationTypeLabel(type: string): string {
    switch (type) {
      case 'new_episode': return 'Nuevo episodio';
      case 'new_season': return 'Nueva temporada';
      case 'new_chapter': return 'Nuevo capítulo';
      case 'new_dlc': return 'Nuevo DLC';
      case 'new_spinoff': return 'Spin-off';
      case 'new_sequel': return 'Secuela';
      default: return 'Novedad';
    }
  }

  getUnitLabel(type: string): string {
    switch (type) {
      case 'game': return 'h';
      case 'show':
      case 'anime': return 'eps';
      case 'movie': return 'min';
      case 'book': return 'pgs';
      case 'manga': return 'caps';
      default: return '';
    }
  }

  getProgressSummary(item: UniversalMediaItem): string {
    const current = item.tracking?.progress || 0;
    const total = item.metadata?.total_prog;
    const unit = this.getUnitLabel(item.type as string);
    return total ? `${current} / ${total} ${unit}`.trim() : `${current} ${unit}`.trim();
  }

  getProgressPercent(item: UniversalMediaItem): number {
    const current = item.tracking?.progress || 0;
    const total = item.metadata?.total_prog;
    if (!total || total <= 0) return 0;
    return Math.min(Math.round((current / total) * 100), 100);
  }

  formatRelativeDate(iso: string): string {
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
