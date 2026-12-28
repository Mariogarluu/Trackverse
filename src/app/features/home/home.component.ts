import { Component, HostListener, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterModule } from '@angular/router';
import { RecommendationService } from './services/recommendation.service';
import { ForYouService } from './services/for-you.service';
import { SupabaseService } from '../../core/supabase.service';
import { MediaService } from '../../core/media.service';
import { CalendarEntry, CalendarService } from '../../core/calendar.service';
import { ToastService } from '../../core/toast.service';
import { MediaStatus, MediaType, ShuffleFilter, UniversalMediaItem, UserNotification } from '../../models/media';
import { MediaCardComponent } from '../../shared/components/media-card/media-card.component';
import { MediaDetailModalComponent } from '../../shared/components/media-detail-modal/media-detail-modal.component';

interface UniverseCategory {
  id: MediaType;
  label: string;
  caption: string;
  color: string;
  glowClass: string;
  bgGradient: string;
}

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [CommonModule, RouterModule, MediaCardComponent, MediaDetailModalComponent],
  template: `
    <div class="min-h-screen text-ink px-5 sm:px-8 lg:px-10 py-6 pb-24">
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
            <p class="text-[11px] font-semibold text-muted uppercase tracking-[0.16em]">Bienvenido,</p>
            <h1 class="font-display text-2xl sm:text-3xl font-bold tracking-tight text-ink truncate mt-0.5">
              {{ username() || 'Viajero' }}
            </h1>
          </div>

          <div class="flex items-center gap-2.5 shrink-0">
            <!-- Notifications Bell & Popover -->
            <div class="relative">
              <button
                type="button"
                (click)="toggleNotifications($event)"
                [attr.aria-expanded]="notificationsOpen()"
                aria-label="Novedades"
                class="relative w-10 h-10 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] backdrop-blur-md border border-white/[0.09] hover:border-white/[0.18] flex items-center justify-center text-muted hover:text-ink transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <svg class="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/>
                  <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>
                </svg>
                <span
                  *ngIf="unreadCount() > 0"
                  class="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-gold text-[#0B0D12] text-[10px] font-display font-bold flex items-center justify-center tabular-nums border-2 border-canvas shadow-[0_0_10px_rgba(229,169,60,0.55)]"
                >
                  {{ unreadCount() > 9 ? '9+' : unreadCount() }}
                </span>
              </button>

              <!-- Notifications Dropdown Panel -->
              <div
                *ngIf="notificationsOpen()"
                (click)="$event.stopPropagation()"
                class="absolute right-0 mt-2.5 w-[320px] sm:w-[370px] rounded-2xl bg-[#10131B]/95 backdrop-blur-2xl border border-white/[0.1] shadow-editorial z-50 overflow-hidden animate-scale-up"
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

                <!-- Discreet Sync Footer -->
                <div class="px-4 py-2.5 border-t border-hairline bg-white/[0.02] flex items-center justify-between gap-2">
                  <span class="text-[11px] text-muted">Sincronización manual</span>
                  <button
                    type="button"
                    (click)="checkCatalogUpdates()"
                    [disabled]="syncingUpdates()"
                    class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium text-muted hover:text-ink hover:bg-white/[0.06] border border-transparent hover:border-white/[0.08] disabled:opacity-60 disabled:cursor-not-allowed transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <svg
                      class="w-3.5 h-3.5 shrink-0"
                      [class.animate-spin]="syncingUpdates()"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="1.85"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8"/>
                      <path d="M21 3v5h-5"/>
                    </svg>
                    <span>{{ syncingUpdates() ? 'Buscando...' : 'Buscar novedades' }}</span>
                  </button>
                </div>
              </div>
            </div>

            <!-- Search Button -->
            <button
              type="button"
              (click)="goToSearch()"
              aria-label="Buscar en el catálogo"
              class="h-10 px-3 sm:px-3.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] backdrop-blur-md border border-white/[0.09] hover:border-white/[0.18] flex items-center gap-2 text-muted hover:text-ink transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              <svg class="w-[17px] h-[17px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="11" cy="11" r="7"/>
                <path d="m20 20-3.5-3.5"/>
              </svg>
              <span class="hidden sm:inline text-xs font-medium">Explorar</span>
            </button>
          </div>
        </header>

        <!-- LOADING SKELETONS -->
        <div *ngIf="loading()" aria-busy="true" inert aria-hidden="true" class="space-y-8">
          <!-- Hero Skeleton -->
          <div class="w-full h-[360px] md:h-[420px] rounded-2xl bg-white/[0.03] border border-white/[0.08] p-7 sm:p-10 flex flex-col justify-end gap-4 overflow-hidden">
            <div class="h-4 w-28 rounded-full skeleton-block"></div>
            <div class="h-10 w-2/3 max-w-md rounded-lg skeleton-block"></div>
            <div class="h-4 w-1/2 max-w-xs rounded skeleton-block"></div>
            <div class="flex gap-3 pt-2">
              <div class="h-10 w-36 rounded-xl skeleton-block"></div>
              <div class="h-10 w-44 rounded-xl skeleton-block"></div>
            </div>
          </div>

          <!-- Metrics Skeleton -->
          <div class="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div *ngFor="let m of [1, 2, 3, 4]" class="h-24 rounded-2xl bg-white/[0.03] border border-white/[0.08] p-4 space-y-3">
              <div class="h-3 w-20 rounded skeleton-block"></div>
              <div class="h-7 w-12 rounded skeleton-block"></div>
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
          <div class="space-y-10 animate-fade-in">

            <!-- Empty Library Hero -->
            <section
              *ngIf="isLibraryEmpty()"
              class="relative rounded-2xl overflow-hidden bg-surface/80 border border-white/[0.1] min-h-[340px] sm:min-h-[380px] flex items-center shadow-editorial"
            >
              <img
                src="assets/empty-library-art.jpg"
                alt=""
                aria-hidden="true"
                class="absolute inset-0 w-full h-full object-cover object-center opacity-80"
              >
              <div
                class="pointer-events-none absolute inset-0"
                style="background: radial-gradient(circle at 18% 82%, rgba(99,102,241,0.28), transparent 52%), radial-gradient(circle at 80% 18%, rgba(229,169,60,0.14), transparent 48%);"
              ></div>
              <div class="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0B0D12]/95 via-[#0B0D12]/[0.72] to-[#0B0D12]/20"></div>
              <div class="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B0D12]/80 via-transparent to-transparent"></div>

              <div class="relative z-10 max-w-xl p-7 sm:p-11">
                <span class="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-black/[0.45] backdrop-blur-md border border-gold/25 text-[11px] font-semibold uppercase tracking-[0.14em] text-gold mb-4">
                  <span class="w-1.5 h-1.5 rounded-full bg-gold"></span>
                  Tu colección
                </span>
                <h2 class="font-display text-3xl sm:text-5xl font-bold tracking-tight text-ink leading-[1.06] mb-3.5">
                  Da vida a tu universo
                </h2>
                <p class="text-sm sm:text-[15px] text-ink/75 leading-relaxed mb-7 max-w-md">
                  Reúne tus juegos, series, películas, anime, libros y manga en un solo lugar. Empieza con una obra destacada aquí abajo o busca cualquier título.
                </p>
                <div class="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    (click)="goToSearch()"
                    class="inline-flex items-center gap-2.5 px-5 py-3 rounded-xl bg-accent hover:bg-accent-hover text-white text-sm font-semibold transition-all shadow-[0_10px_28px_-8px_rgba(99,102,241,0.75)] motion-safe:hover:-translate-y-0.5 active:scale-[0.98]"
                  >
                    <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <circle cx="11" cy="11" r="7"/>
                      <path d="m20 20-3.5-3.5"/>
                    </svg>
                    <span>Explorar catálogo</span>
                  </button>
                </div>
              </div>
            </section>

            <!-- Cinematic Hero (when user has library items) -->
            <ng-container *ngIf="!isLibraryEmpty()">
              <section
                *ngIf="featuredItem() as hero"
                class="relative rounded-2xl overflow-hidden bg-surface/80 border border-white/[0.11] min-h-[360px] md:min-h-[430px] flex items-end shadow-editorial"
              >
                <!-- Backdrop Image (real backdrop or luminous blurred portrait cover) -->
                <img
                  *ngIf="getHeroBackdrop(hero); else blurredCover"
                  [src]="getHeroBackdrop(hero)"
                  [alt]="hero.title"
                  fetchpriority="high"
                  (error)="onBackdropError(hero.id)"
                  class="absolute inset-0 w-full h-full object-cover object-center opacity-90"
                >
                <ng-template #blurredCover>
                  <img
                    *ngIf="hero.cover_url"
                    [src]="hero.cover_url"
                    [alt]="hero.title"
                    fetchpriority="high"
                    class="absolute inset-0 w-full h-full object-cover object-center blur-2xl scale-110 opacity-55"
                  >
                  <!-- Sharp floating portrait anchor on the right when only portrait cover exists -->
                  <div
                    *ngIf="hero.cover_url"
                    class="hidden md:block absolute right-10 lg:right-14 bottom-8 top-8 aspect-[2/3] rounded-xl overflow-hidden border border-white/20 shadow-[0_24px_60px_-10px_rgba(0,0,0,0.85)]"
                    [style.boxShadow]="'0 24px 60px -10px rgba(0,0,0,0.85), 0 0 40px -12px ' + getTypeColor(hero.type) + '66'"
                  >
                    <img [src]="hero.cover_url" [alt]="hero.title" class="w-full h-full object-cover">
                  </div>
                </ng-template>

                <!-- Luminous ambient wash keyed to the hero's media type -->
                <div
                  class="pointer-events-none absolute inset-0"
                  [style.background]="'radial-gradient(ellipse 60% 70% at 14% 88%, ' + getTypeColor(hero.type) + '30 0%, transparent 62%)'"
                ></div>

                <!-- Lighter directional gradients so backdrop shines through -->
                <div class="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0B0D12]/95 via-[#0B0D12]/[0.62] to-[#0B0D12]/10"></div>
                <div class="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0B0D12]/95 via-[#0B0D12]/[0.28] to-transparent"></div>

                <!-- Hero Copy & Actions -->
                <div class="relative z-10 w-full p-6 sm:p-9 lg:p-12 flex flex-col justify-end max-w-2xl">
                  <div class="flex flex-wrap items-center gap-2 mb-4">
                    <span
                      class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold uppercase tracking-[0.12em] bg-[#0B0D12]/[0.65] backdrop-blur-md border border-white/[0.14] text-ink"
                    >
                      <span
                        class="w-1.5 h-1.5 rounded-full"
                        [style.backgroundColor]="getTypeColor(hero.type)"
                        [style.boxShadow]="'0 0 8px ' + getTypeColor(hero.type)"
                      ></span>
                      {{ getTypeLabel(hero.type) }}
                    </span>

                    <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-white/[0.08] backdrop-blur-md border border-white/[0.1] text-ink/90">
                      {{ hero.tracking?.status === 'watching' ? 'En curso' : 'Siguiente en tu lista' }}
                    </span>

                    <span
                      *ngIf="getHeroRating(hero) as rating"
                      class="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-display font-semibold text-gold bg-[#0B0D12]/[0.65] backdrop-blur-md border border-gold/25 tabular-nums"
                    >
                      <svg class="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M12 2.75l2.85 5.77 6.37.93-4.61 4.49 1.09 6.34L12 17.28l-5.7 3 1.09-6.34-4.61-4.49 6.37-.93L12 2.75z"/>
                      </svg>
                      {{ rating | number:'1.1-1' }}
                    </span>
                  </div>

                  <h2 class="font-display text-3xl sm:text-5xl lg:text-[52px] font-bold tracking-tight text-white leading-[1.04] mb-3.5 drop-shadow-[0_4px_20px_rgba(0,0,0,0.45)]">
                    {{ hero.title }}
                  </h2>

                  <p class="text-sm sm:text-[15px] text-ink/80 leading-relaxed line-clamp-3 mb-6 max-w-xl">
                    {{ hero.description || getHeroFallbackMeta(hero) }}
                  </p>

                  <!-- Stylized Hero Progress Bar -->
                  <div *ngIf="hero.tracking && hero.metadata?.total_prog" class="mb-7 max-w-sm">
                    <div class="flex items-center justify-between text-xs text-ink/75 mb-2 tabular-nums">
                      <span class="font-medium">{{ getProgressSummary(hero) }}</span>
                      <span class="font-display font-semibold" [style.color]="getTypeColor(hero.type)">
                        {{ getProgressPercent(hero) }}%
                      </span>
                    </div>
                    <div class="h-1.5 w-full rounded-full bg-white/15 backdrop-blur-sm overflow-hidden">
                      <div
                        class="h-full rounded-full transition-all duration-500"
                        [style.width.%]="getProgressPercent(hero)"
                        [style.backgroundColor]="getTypeColor(hero.type)"
                        [style.boxShadow]="'0 0 14px ' + getTypeColor(hero.type)"
                      ></div>
                    </div>
                  </div>

                  <!-- Hero Actions -->
                  <div class="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      (click)="onItemClick(hero)"
                      class="inline-flex items-center gap-2.5 px-6 py-3 rounded-xl bg-accent hover:bg-accent-hover text-white text-sm font-semibold transition-all shadow-[0_10px_28px_-6px_rgba(99,102,241,0.75)] motion-safe:hover:-translate-y-0.5 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
                    >
                      <svg class="w-4 h-4 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M8 5.5v13l10.5-6.5L8 5.5z"/>
                      </svg>
                      <span>{{ hero.tracking?.status === 'watching' ? 'Continuar ahora' : 'Abrir ficha' }}</span>
                    </button>

                    <button
                      type="button"
                      (click)="onShuffle()"
                      [disabled]="recService.loading()"
                      class="inline-flex items-center gap-2 px-4 py-3 rounded-xl bg-white/[0.1] hover:bg-white/[0.16] border border-white/[0.14] backdrop-blur-md text-ink text-sm font-medium transition-all disabled:opacity-50 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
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

              <!-- Shuffle quick filter chips -->
              <div class="flex flex-wrap items-center gap-2 -mt-2" role="group" aria-label="Filtros de sugerencia aleatoria">
                <button
                  *ngFor="let chip of shuffleFilterOptions"
                  type="button"
                  (click)="onSelectShuffleFilter(chip.id)"
                  class="px-3 py-1.5 rounded-full text-xs font-medium border transition-colors"
                  [ngClass]="recService.activeFilter() === chip.id
                    ? 'bg-gold/15 border-gold/40 text-gold'
                    : 'bg-white/[0.03] hover:bg-white/[0.08] border-white/[0.08] text-muted hover:text-ink'"
                >
                  {{ chip.label }}
                </button>
              </div>

              <!-- Compact Random Recommendation Spotlight -->
              <section
                *ngIf="recService.recommendation() as rec"
                class="relative overflow-hidden rounded-2xl border border-gold/25 p-4 sm:p-5 flex flex-col sm:flex-row items-start sm:items-center gap-4 backdrop-blur-xl animate-scale-up shadow-card"
                style="background: radial-gradient(circle at 0% 50%, rgba(229,169,60,0.12), transparent 55%), rgba(18,21,28,0.82);"
              >
                <div
                  (click)="onItemClick(rec)"
                  class="w-16 sm:w-20 aspect-[2/3] rounded-lg overflow-hidden bg-elevated border border-white/[0.12] shrink-0 cursor-pointer shadow-card"
                >
                  <img
                    [src]="rec.cover_url || 'assets/placeholder-portrait.svg'"
                    [alt]="rec.title"
                    class="w-full h-full object-cover"
                  >
                </div>

                <div class="flex-1 min-w-0">
                  <div class="flex flex-wrap items-center gap-2 mb-1">
                    <span class="text-[11px] font-semibold uppercase tracking-[0.14em] text-gold">Sugerencia para hoy</span>
                    <span class="w-1 h-1 rounded-full bg-white/30"></span>
                    <span class="inline-flex items-center gap-1.5 text-[11px] font-medium text-ink/[0.85]">
                      <span class="w-1.5 h-1.5 rounded-full" [style.backgroundColor]="getTypeColor(rec.type)"></span>
                      {{ getTypeLabel(rec.type) }}
                    </span>
                    <span
                      *ngIf="recService.episodeSuggestion() as ep"
                      class="px-2 py-0.5 rounded-md text-[10px] font-semibold border"
                      [ngClass]="ep.is_random
                        ? 'bg-accent/15 border-accent/35 text-[#A5B4FC]'
                        : 'bg-emerald-500/12 border-emerald-500/30 text-emerald-300'"
                    >
                      {{ ep.is_random ? 'Episodio aleatorio' : 'Siguiente' }}: T{{ ep.season_number }} · E{{ ep.episode_number }}
                    </span>
                  </div>
                  <h3 class="font-display text-lg sm:text-xl font-semibold text-ink truncate">{{ rec.title }}</h3>
                  <p class="text-xs text-muted mt-0.5 truncate">
                    <ng-container *ngIf="recService.episodeSuggestion()?.title as epTitle; else recFallbackMeta">
                      {{ epTitle }}
                    </ng-container>
                    <ng-template #recFallbackMeta>
                      {{ rec.metadata.creator || rec.metadata.extra_info || 'Lista para retomar hoy' }}
                    </ng-template>
                  </p>
                  <div *ngIf="recService.platformLinks().length > 0" class="flex items-center gap-1.5 mt-2">
                    <span class="text-[10px] text-muted mr-0.5">Ver en:</span>
                    <a
                      *ngFor="let pl of recService.platformLinks()"
                      [href]="pl.url"
                      target="_blank"
                      rel="noopener noreferrer"
                      [title]="pl.label"
                      [attr.aria-label]="pl.label"
                      class="block rounded-md transition-transform hover:scale-110"
                    >
                      <img
                        [src]="pl.logo_url"
                        [alt]="pl.provider_name"
                        loading="lazy"
                        class="w-6 h-6 rounded-md border border-white/10 object-cover bg-[#12151C]"
                      >
                    </a>
                  </div>
                </div>

                <div class="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                  <button
                    type="button"
                    (click)="onItemClick(rec)"
                    class="flex-1 sm:flex-initial px-4 py-2 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold transition-colors"
                  >
                    Ver ficha
                  </button>
                  <button
                    type="button"
                    (click)="onDismissRecommendation()"
                    aria-label="Descartar recomendación"
                    title="Descartar y ver otra"
                    class="px-3 py-2 rounded-xl bg-white/[0.05] hover:bg-red-500/15 border border-white/[0.1] hover:border-red-500/30 text-xs font-medium text-muted hover:text-red-300 transition-colors shrink-0"
                  >
                    Descartar
                  </button>
                  <button
                    type="button"
                    (click)="onShuffle()"
                    aria-label="Otra sugerencia"
                    title="Otra sugerencia"
                    class="w-9 h-9 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] flex items-center justify-center text-muted hover:text-ink transition-colors"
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
            </ng-container>

            <!-- Compact Metrics Row (Glass cards with color accents) -->
            <section aria-label="Resumen de tu biblioteca" class="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <div
                class="relative rounded-2xl p-4 sm:p-5 bg-white/[0.035] backdrop-blur-md border border-white/[0.08] overflow-hidden"
                style="background-image: radial-gradient(circle at 100% 0%, rgba(129,140,248,0.14), transparent 58%);"
              >
                <div class="flex items-center justify-between gap-2 mb-3">
                  <span class="text-xs font-medium text-muted">En biblioteca</span>
                  <span class="w-7 h-7 rounded-lg bg-[#818CF8]/15 border border-[#818CF8]/25 text-[#818CF8] flex items-center justify-center">
                    <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M4 19.5V5a2 2 0 0 1 2-2h13.5v16H6a2 2 0 0 0-2 2"/>
                      <path d="M6 19.5a2 2 0 0 0 2 2h11.5"/>
                    </svg>
                  </span>
                </div>
                <p class="font-display text-2xl sm:text-3xl font-bold text-ink tabular-nums tracking-tight">{{ totalCount() }}</p>
              </div>

              <div
                class="relative rounded-2xl p-4 sm:p-5 bg-white/[0.035] backdrop-blur-md border border-white/[0.08] overflow-hidden"
                style="background-image: radial-gradient(circle at 100% 0%, rgba(56,189,248,0.14), transparent 58%);"
              >
                <div class="flex items-center justify-between gap-2 mb-3">
                  <span class="text-xs font-medium text-muted">En curso</span>
                  <span class="w-7 h-7 rounded-lg bg-[#38BDF8]/15 border border-[#38BDF8]/25 text-[#38BDF8] flex items-center justify-center">
                    <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <circle cx="12" cy="12" r="9"/>
                      <path d="m10 9 5 3-5 3V9z"/>
                    </svg>
                  </span>
                </div>
                <p class="font-display text-2xl sm:text-3xl font-bold text-ink tabular-nums tracking-tight">{{ watching().length }}</p>
              </div>

              <div
                class="relative rounded-2xl p-4 sm:p-5 bg-white/[0.035] backdrop-blur-md border border-white/[0.08] overflow-hidden"
                style="background-image: radial-gradient(circle at 100% 0%, rgba(52,211,153,0.14), transparent 58%);"
              >
                <div class="flex items-center justify-between gap-2 mb-3">
                  <span class="text-xs font-medium text-muted">Completadas</span>
                  <span class="w-7 h-7 rounded-lg bg-[#34D399]/15 border border-[#34D399]/25 text-[#34D399] flex items-center justify-center">
                    <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <circle cx="12" cy="12" r="9"/>
                      <path d="m9 12 2 2 4-4"/>
                    </svg>
                  </span>
                </div>
                <p class="font-display text-2xl sm:text-3xl font-bold text-ink tabular-nums tracking-tight">{{ completed().length }}</p>
              </div>

              <div
                class="relative rounded-2xl p-4 sm:p-5 bg-white/[0.035] backdrop-blur-md border border-white/[0.08] overflow-hidden"
                style="background-image: radial-gradient(circle at 100% 0%, rgba(245,158,11,0.14), transparent 58%);"
              >
                <div class="flex items-center justify-between gap-2 mb-3">
                  <span class="text-xs font-medium text-muted">Pendientes</span>
                  <span class="w-7 h-7 rounded-lg bg-[#F59E0B]/15 border border-[#F59E0B]/25 text-[#F59E0B] flex items-center justify-center">
                    <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/>
                    </svg>
                  </span>
                </div>
                <p class="font-display text-2xl sm:text-3xl font-bold text-ink tabular-nums tracking-tight">{{ pending().length }}</p>
              </div>
            </section>

            <!-- Compact Novedades Inline Strip (only when there are unread items) -->
            <section *ngIf="unreadNotifications().length > 0">
              <div class="flex items-center justify-between mb-3.5">
                <h3 class="font-display text-base sm:text-lg font-semibold text-ink flex items-center gap-2">
                  <span class="w-1.5 h-1.5 rounded-full bg-gold shadow-[0_0_8px_#E5A93C]"></span>
                  <span>Novedades</span>
                  <span class="px-2 py-0.5 rounded-full bg-gold/15 text-gold text-[11px] font-medium tabular-nums">{{ unreadNotifications().length }}</span>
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
                  class="snap-start shrink-0 w-[260px] sm:w-[290px] text-left rounded-xl bg-white/[0.035] hover:bg-white/[0.07] backdrop-blur-md border border-white/[0.08] hover:border-gold/[0.35] p-3.5 transition-all flex items-start gap-3"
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

            <!-- Compact Upcoming 7 Days Block (only visible if there are entries) -->
            <section *ngIf="upcomingWeekCards().length > 0">
              <div class="flex items-center justify-between gap-4 mb-3.5">
                <h3 class="font-display text-base sm:text-lg font-semibold text-ink flex items-center gap-2.5">
                  <span class="w-7 h-7 rounded-lg bg-accent/15 border border-accent/25 text-[#818CF8] flex items-center justify-center shrink-0">
                    <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <rect x="3" y="4" width="18" height="18" rx="2"/>
                      <path d="M16 2v4"/>
                      <path d="M8 2v4"/>
                      <path d="M3 10h18"/>
                    </svg>
                  </span>
                  <span>Próximos 7 días</span>
                </h3>
                <a
                  routerLink="/calendar"
                  class="text-xs font-medium text-accent hover:text-accent-hover transition-colors shrink-0"
                >
                  Ver calendario
                </a>
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <button
                  *ngFor="let entry of upcomingWeekCards()"
                  type="button"
                  (click)="onUpcomingEntryClick(entry)"
                  class="group text-left rounded-2xl bg-white/[0.035] hover:bg-white/[0.07] backdrop-blur-md border border-white/[0.08] hover:border-white/[0.16] p-3 transition-all flex items-center gap-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <div class="w-12 aspect-[2/3] rounded-lg overflow-hidden bg-elevated border border-white/[0.1] shrink-0">
                    <img
                      [src]="getUpcomingEntryCover(entry)"
                      [alt]="entry.parent_title"
                      loading="lazy"
                      decoding="async"
                      (error)="onUpcomingImageError(entry.id)"
                      class="w-full h-full object-cover transition-transform duration-300 motion-safe:group-hover:scale-105"
                    >
                  </div>
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-1.5 mb-1">
                      <span
                        class="w-1.5 h-1.5 rounded-full shrink-0"
                        [style.backgroundColor]="getTypeColor(entry.media_type)"
                      ></span>
                      <span class="text-[10px] font-semibold uppercase tracking-wider text-gold tabular-nums truncate">
                        {{ formatUpcomingDateLabel(entry.date) }}
                      </span>
                    </div>
                    <p class="font-display text-xs sm:text-sm font-semibold text-ink group-hover:text-white truncate transition-colors">
                      {{ entry.parent_title }}
                    </p>
                    <p class="text-[11px] text-muted truncate mt-0.5">
                      {{ entry.subtitle }}
                    </p>
                  </div>
                </button>
              </div>
            </section>

            <!-- Explora tu universo (6 sleek visual category tiles) -->
            <section>
              <div class="flex items-baseline justify-between mb-4">
                <h3 class="font-display text-lg sm:text-xl font-semibold tracking-tight text-ink">
                  Explora tu universo
                </h3>
                <button
                  type="button"
                  (click)="goToSearch()"
                  class="text-xs font-medium text-muted hover:text-ink transition-colors"
                >
                  Ver catálogo
                </button>
              </div>

              <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-3.5">
                <button
                  *ngFor="let cat of universeCategories"
                  type="button"
                  (click)="goToCategory(cat.id)"
                  class="group relative text-left rounded-2xl p-4 border border-white/[0.08] backdrop-blur-md overflow-hidden transition-all duration-300 ease-out motion-safe:hover:-translate-y-0.5 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  [ngClass]="cat.glowClass"
                  [style.background]="cat.bgGradient"
                >
                  <div class="flex items-center justify-between gap-2 mb-3.5">
                    <div
                      class="w-9 h-9 rounded-xl flex items-center justify-center border border-white/[0.12] bg-black/30 backdrop-blur-md transition-transform duration-300 motion-safe:group-hover:scale-105"
                      [style.color]="cat.color"
                      [style.boxShadow]="'0 0 18px -6px ' + cat.color"
                    >
                      <ng-container [ngSwitch]="cat.id">
                        <svg *ngSwitchCase="'game'" class="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <rect x="2" y="6" width="20" height="12" rx="3"/>
                          <path d="M6 12h4"/>
                          <path d="M8 10v4"/>
                          <circle cx="15" cy="11" r="0.75" fill="currentColor"/>
                          <circle cx="17.5" cy="13" r="0.75" fill="currentColor"/>
                        </svg>
                        <svg *ngSwitchCase="'show'" class="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <rect x="2" y="7" width="20" height="14" rx="2"/>
                          <polyline points="17 2 12 7 7 2"/>
                        </svg>
                        <svg *ngSwitchCase="'movie'" class="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <rect x="2" y="4" width="20" height="16" rx="2"/>
                          <path d="M2 9h20"/>
                          <path d="m7 4 3 5"/>
                          <path d="m14 4 3 5"/>
                        </svg>
                        <svg *ngSwitchCase="'anime'" class="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2L12 3z"/>
                          <path d="M19 3v3"/>
                          <path d="M17.5 4.5h3"/>
                        </svg>
                        <svg *ngSwitchCase="'book'" class="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <path d="M2 5.5A2.5 2.5 0 0 1 4.5 3H12v18H4.5A2.5 2.5 0 0 1 2 18.5v-13z"/>
                          <path d="M22 5.5A2.5 2.5 0 0 0 19.5 3H12v18h7.5a2.5 2.5 0 0 0 2.5-2.5v-13z"/>
                        </svg>
                        <svg *ngSwitchCase="'manga'" class="w-[18px] h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <rect x="3" y="3" width="8" height="10" rx="1.5"/>
                          <rect x="13" y="3" width="8" height="6" rx="1.5"/>
                          <rect x="13" y="11" width="8" height="10" rx="1.5"/>
                          <rect x="3" y="15" width="8" height="6" rx="1.5"/>
                        </svg>
                      </ng-container>
                    </div>

                    <span
                      class="px-1.5 py-0.5 rounded-md text-[10px] font-display font-semibold tabular-nums bg-black/[0.35] border border-white/[0.1]"
                      [ngClass]="getCategoryCount(cat.id) > 0 ? 'text-ink/90' : 'text-muted/70'"
                    >
                      {{ getCategoryCount(cat.id) }}
                    </span>
                  </div>

                  <p class="font-display text-sm font-semibold text-ink group-hover:text-white transition-colors">
                    {{ cat.label }}
                  </p>
                  <p class="text-[11px] text-muted mt-0.5 truncate">{{ cat.caption }}</p>
                </button>
              </div>
            </section>

            <!-- Para ti (híbrido: relaciones de tus favoritos + notas altas de amigos) -->
            <section *ngIf="forYouService.items().length > 0">
              <div class="flex items-center justify-between gap-4 mb-4">
                <div class="flex items-center gap-2.5">
                  <span class="w-7 h-7 rounded-lg bg-gold/15 border border-gold/25 text-gold flex items-center justify-center shrink-0">
                    <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                    </svg>
                  </span>
                  <h3 class="font-display text-lg sm:text-xl font-semibold tracking-tight text-ink">
                    Para ti
                  </h3>
                  <span class="px-2 py-0.5 rounded-full bg-white/[0.06] border border-white/[0.08] text-[11px] font-medium text-muted">
                    {{ forYouService.items().length }}
                  </span>
                </div>

                <div class="flex items-center gap-1.5 shrink-0">
                  <button
                    *ngIf="!isSectionExpanded('forYou')"
                    type="button"
                    (click)="scrollRow(forYouRow, -1)"
                    aria-label="Desplazar Para ti a la izquierda"
                    class="hidden sm:inline-flex w-8 h-8 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] items-center justify-center text-muted hover:text-ink transition-colors"
                  >
                    <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="m15 18-6-6 6-6" />
                    </svg>
                  </button>
                  <button
                    *ngIf="!isSectionExpanded('forYou')"
                    type="button"
                    (click)="scrollRow(forYouRow, 1)"
                    aria-label="Desplazar Para ti a la derecha"
                    class="hidden sm:inline-flex w-8 h-8 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] items-center justify-center text-muted hover:text-ink transition-colors"
                  >
                    <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="m9 18 6-6-6-6" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    (click)="toggleSectionExpanded('forYou')"
                    class="px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-xs font-medium text-muted hover:text-ink transition-colors"
                  >
                    {{ isSectionExpanded('forYou') ? 'Contraer' : 'Expandir' }}
                  </button>
                </div>
              </div>

              <div
                #forYouRow
                [ngClass]="isSectionExpanded('forYou')
                  ? 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4'
                  : 'flex gap-4 overflow-x-auto pb-2 snap-x snap-mandatory scroll-smooth scrollbar-hide'"
              >
                <div
                  *ngFor="let entry of forYouService.items(); let i = index"
                  class="space-y-1.5 group/fy"
                  [ngClass]="isSectionExpanded('forYou') ? '' : 'w-[150px] sm:w-[172px] shrink-0 snap-start'"
                >
                  <app-media-card
                    [item]="entry.item"
                    (click)="onItemClick(entry.item)"
                  ></app-media-card>
                  <p class="text-[10px] text-muted truncate px-0.5" [title]="entry.reason">
                    {{ entry.reason }}
                  </p>
                  <div class="flex items-center gap-1.5 px-0.5">
                    <button
                      type="button"
                      (click)="onQuickAddForYou(entry, $event)"
                      [disabled]="addingForYouKeys().has(forYouService.itemKey(entry.item))"
                      class="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1 rounded-lg bg-white/[0.05] hover:bg-accent/20 border border-white/[0.08] hover:border-accent/35 text-[10px] font-medium text-ink/90 hover:text-white transition-colors disabled:opacity-50"
                      title="Añadir rápido como Pendiente"
                    >
                      <svg class="w-3 h-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M5 12h14"/><path d="M12 5v14"/>
                      </svg>
                      <span>Pendiente</span>
                    </button>
                    <button
                      type="button"
                      (click)="onDismissForYou(entry, i, $event)"
                      aria-label="No me interesa"
                      title="No me interesa"
                      class="w-7 h-6 rounded-lg bg-white/[0.04] hover:bg-red-500/15 border border-white/[0.08] hover:border-red-500/30 flex items-center justify-center text-muted hover:text-red-300 transition-colors shrink-0"
                    >
                      <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M18 6 6 18"/><path d="m6 6 12 12"/>
                      </svg>
                    </button>
                  </div>
                </div>
              </div>
            </section>

            <!-- Descubre algo nuevo (real catalog posters for small libraries or on demand; stylish shuffle card for large libraries) -->
            <section *ngIf="showDiscoverySection()">
              <div class="flex items-baseline justify-between gap-4 mb-4">
                <div class="flex items-center gap-2.5">
                  <span class="w-7 h-7 rounded-lg bg-accent/15 border border-accent/25 text-[#818CF8] flex items-center justify-center shrink-0">
                    <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/>
                    </svg>
                  </span>
                  <h3 class="font-display text-lg sm:text-xl font-semibold tracking-tight text-ink">
                    Descubre algo nuevo
                  </h3>
                </div>
                <button
                  type="button"
                  (click)="goToSearch()"
                  class="text-xs font-medium text-muted hover:text-ink transition-colors shrink-0"
                >
                  Buscar más
                </button>
              </div>

              <!-- Discovery loading skeletons -->
              <div *ngIf="discoveryLoading()" class="flex gap-4 overflow-hidden pt-1 pb-2" aria-hidden="true">
                <div *ngFor="let s of [1, 2, 3, 4, 5, 6]" class="shrink-0 w-[148px] sm:w-[168px] md:w-[184px] space-y-2.5">
                  <div class="aspect-[2/3] w-full rounded-xl skeleton-block"></div>
                  <div class="h-3.5 w-4/5 rounded skeleton-block"></div>
                  <div class="h-2.5 w-1/2 rounded skeleton-block"></div>
                </div>
              </div>

              <!-- Real Discovery Poster Carousel -->
              <div
                *ngIf="!discoveryLoading() && discoveryItems().length > 0"
                class="flex overflow-x-auto gap-4 pt-2 pb-4 -mx-5 px-5 sm:mx-0 sm:px-0 scrollbar-hide snap-x"
              >
                <div *ngFor="let item of discoveryItems()" class="snap-start shrink-0 w-[148px] sm:w-[168px] md:w-[184px]">
                  <app-media-card [item]="item" (click)="onItemClick(item)"></app-media-card>
                </div>
              </div>
            </section>

            <!-- Compact Dice / Discovery Banner when library is larger and discovery row not expanded -->
            <section
              *ngIf="!showDiscoverySection()"
              class="relative overflow-hidden rounded-2xl border border-white/[0.09] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-5 backdrop-blur-md"
              style="background: radial-gradient(ellipse 55% 110% at 0% 50%, rgba(99,102,241,0.16), transparent 65%), radial-gradient(ellipse 45% 90% at 100% 50%, rgba(229,169,60,0.09), transparent 65%), rgba(18,21,28,0.72);"
            >
              <div class="flex items-start sm:items-center gap-4 min-w-0">
                <div class="w-11 h-11 rounded-xl bg-accent/15 border border-accent/30 text-[#818CF8] flex items-center justify-center shrink-0 shadow-[0_0_24px_-6px_rgba(99,102,241,0.65)]">
                  <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <rect x="3" y="3" width="18" height="18" rx="4"/>
                    <circle cx="8.5" cy="8.5" r="1" fill="currentColor"/>
                    <circle cx="15.5" cy="8.5" r="1" fill="currentColor"/>
                    <circle cx="12" cy="12" r="1" fill="currentColor"/>
                    <circle cx="8.5" cy="15.5" r="1" fill="currentColor"/>
                    <circle cx="15.5" cy="15.5" r="1" fill="currentColor"/>
                  </svg>
                </div>
                <div class="min-w-0">
                  <h3 class="font-display text-base sm:text-lg font-semibold text-ink">
                    Descubre algo nuevo o deja que el azar decida
                  </h3>
                  <p class="text-xs sm:text-sm text-muted mt-0.5">
                    Saca una recomendación de tu lista pendiente o explora sugerencias reales del catálogo.
                  </p>
                </div>
              </div>

              <div class="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  (click)="onShuffle()"
                  [disabled]="recService.loading()"
                  class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold transition-all disabled:opacity-50 shadow-[0_8px_22px_-8px_rgba(99,102,241,0.7)] active:scale-[0.98]"
                >
                  <svg
                    class="w-3.5 h-3.5"
                    [class.animate-spin]="recService.loading()"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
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
                <button
                  type="button"
                  (click)="expandDiscovery()"
                  class="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-ink text-xs font-medium transition-colors"
                >
                  <span>Ver sugerencias</span>
                </button>
              </div>
            </section>

            <!-- User Library Carousels -->
            <div *ngIf="!isLibraryEmpty()" class="space-y-10">
              <!-- En curso -->
              <section *ngIf="watching().length > 0">
                <div class="flex items-center justify-between gap-3 mb-3">
                  <h3 class="font-display text-lg sm:text-xl font-semibold tracking-tight text-ink flex items-center gap-2.5">
                    <span class="w-7 h-7 rounded-lg bg-[#38BDF8]/15 border border-[#38BDF8]/25 text-[#38BDF8] flex items-center justify-center">
                      <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <circle cx="12" cy="12" r="9"/>
                        <path d="m10 9 5 3-5 3V9z"/>
                      </svg>
                    </span>
                    <span>En curso</span>
                    <span class="px-2 py-0.5 rounded-full bg-white/[0.05] border border-white/[0.08] font-display text-xs text-muted tabular-nums">{{ watching().length }}</span>
                  </h3>
                  <div class="flex items-center gap-1.5">
                    <ng-container *ngIf="!isSectionExpanded('watching') && watching().length > 2">
                      <button type="button" (click)="scrollRow(watchingRow, -1)" aria-label="Desplazar izquierda" class="hidden sm:inline-flex items-center justify-center w-8 h-8 rounded-lg bg-surface hover:bg-elevated border border-hairline text-muted hover:text-ink transition-colors">
                        <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>
                      </button>
                      <button type="button" (click)="scrollRow(watchingRow, 1)" aria-label="Desplazar derecha" class="hidden sm:inline-flex items-center justify-center w-8 h-8 rounded-lg bg-surface hover:bg-elevated border border-hairline text-muted hover:text-ink transition-colors">
                        <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>
                      </button>
                    </ng-container>
                    <button
                      *ngIf="watching().length > 2"
                      type="button"
                      (click)="toggleSectionExpanded('watching')"
                      class="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-surface hover:bg-elevated border border-hairline text-xs font-medium text-muted hover:text-ink transition-colors whitespace-nowrap"
                    >
                      <span>{{ isSectionExpanded('watching') ? 'Contraer' : 'Expandir' }}</span>
                    </button>
                  </div>
                </div>
                <div
                  #watchingRow
                  [ngClass]="isSectionExpanded('watching')
                    ? 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4 pt-2 pb-4'
                    : 'flex overflow-x-auto gap-4 pt-2 pb-4 -mx-5 px-5 sm:mx-0 sm:px-0 scrollbar-hide snap-x scroll-smooth'"
                >
                  <div
                    *ngFor="let item of watching()"
                    [ngClass]="isSectionExpanded('watching') ? 'min-w-0' : 'snap-start shrink-0 w-[148px] sm:w-[168px] md:w-[184px]'"
                  >
                    <app-media-card
                      [item]="item"
                      [enableQuickActions]="true"
                      (click)="onItemClick(item)"
                      (quickIncrement)="onQuickIncrement($event)"
                      (quickStatusChange)="onQuickStatusChange($event)"
                    ></app-media-card>
                  </div>
                </div>
              </section>

              <!-- Pendientes -->
              <section *ngIf="pending().length > 0">
                <div class="flex items-center justify-between gap-3 mb-3">
                  <h3 class="font-display text-lg sm:text-xl font-semibold tracking-tight text-ink flex items-center gap-2.5">
                    <span class="w-7 h-7 rounded-lg bg-[#F59E0B]/15 border border-[#F59E0B]/25 text-[#F59E0B] flex items-center justify-center">
                      <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/>
                      </svg>
                    </span>
                    <span>Pendientes</span>
                    <span class="px-2 py-0.5 rounded-full bg-white/[0.05] border border-white/[0.08] font-display text-xs text-muted tabular-nums">{{ pending().length }}</span>
                  </h3>
                  <div class="flex items-center gap-1.5">
                    <ng-container *ngIf="!isSectionExpanded('pending') && pending().length > 2">
                      <button type="button" (click)="scrollRow(pendingRow, -1)" aria-label="Desplazar izquierda" class="hidden sm:inline-flex items-center justify-center w-8 h-8 rounded-lg bg-surface hover:bg-elevated border border-hairline text-muted hover:text-ink transition-colors">
                        <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>
                      </button>
                      <button type="button" (click)="scrollRow(pendingRow, 1)" aria-label="Desplazar derecha" class="hidden sm:inline-flex items-center justify-center w-8 h-8 rounded-lg bg-surface hover:bg-elevated border border-hairline text-muted hover:text-ink transition-colors">
                        <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>
                      </button>
                    </ng-container>
                    <button
                      *ngIf="pending().length > 2"
                      type="button"
                      (click)="toggleSectionExpanded('pending')"
                      class="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-surface hover:bg-elevated border border-hairline text-xs font-medium text-muted hover:text-ink transition-colors whitespace-nowrap"
                    >
                      <span>{{ isSectionExpanded('pending') ? 'Contraer' : 'Expandir' }}</span>
                    </button>
                  </div>
                </div>
                <div
                  #pendingRow
                  [ngClass]="isSectionExpanded('pending')
                    ? 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4 pt-2 pb-4'
                    : 'flex overflow-x-auto gap-4 pt-2 pb-4 -mx-5 px-5 sm:mx-0 sm:px-0 scrollbar-hide snap-x scroll-smooth'"
                >
                  <div
                    *ngFor="let item of pending()"
                    [ngClass]="isSectionExpanded('pending') ? 'min-w-0' : 'snap-start shrink-0 w-[148px] sm:w-[168px] md:w-[184px]'"
                  >
                    <app-media-card
                      [item]="item"
                      [enableQuickActions]="true"
                      (click)="onItemClick(item)"
                      (quickIncrement)="onQuickIncrement($event)"
                      (quickStatusChange)="onQuickStatusChange($event)"
                    ></app-media-card>
                  </div>
                </div>
              </section>

              <!-- Completados -->
              <section *ngIf="completed().length > 0">
                <div class="flex items-center justify-between gap-3 mb-3">
                  <h3 class="font-display text-lg sm:text-xl font-semibold tracking-tight text-ink flex items-center gap-2.5">
                    <span class="w-7 h-7 rounded-lg bg-[#34D399]/15 border border-[#34D399]/25 text-[#34D399] flex items-center justify-center">
                      <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <circle cx="12" cy="12" r="9"/>
                        <path d="m9 12 2 2 4-4"/>
                      </svg>
                    </span>
                    <span>Completados</span>
                    <span class="px-2 py-0.5 rounded-full bg-white/[0.05] border border-white/[0.08] font-display text-xs text-muted tabular-nums">{{ completed().length }}</span>
                  </h3>
                  <div class="flex items-center gap-1.5">
                    <ng-container *ngIf="!isSectionExpanded('completed') && completed().length > 2">
                      <button type="button" (click)="scrollRow(completedRow, -1)" aria-label="Desplazar izquierda" class="hidden sm:inline-flex items-center justify-center w-8 h-8 rounded-lg bg-surface hover:bg-elevated border border-hairline text-muted hover:text-ink transition-colors">
                        <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m15 18-6-6 6-6"/></svg>
                      </button>
                      <button type="button" (click)="scrollRow(completedRow, 1)" aria-label="Desplazar derecha" class="hidden sm:inline-flex items-center justify-center w-8 h-8 rounded-lg bg-surface hover:bg-elevated border border-hairline text-muted hover:text-ink transition-colors">
                        <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>
                      </button>
                    </ng-container>
                    <button
                      *ngIf="completed().length > 2"
                      type="button"
                      (click)="toggleSectionExpanded('completed')"
                      class="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-surface hover:bg-elevated border border-hairline text-xs font-medium text-muted hover:text-ink transition-colors whitespace-nowrap"
                    >
                      <span>{{ isSectionExpanded('completed') ? 'Contraer' : 'Expandir' }}</span>
                    </button>
                  </div>
                </div>
                <div
                  #completedRow
                  [ngClass]="isSectionExpanded('completed')
                    ? 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4 pt-2 pb-4'
                    : 'flex overflow-x-auto gap-4 pt-2 pb-4 -mx-5 px-5 sm:mx-0 sm:px-0 scrollbar-hide snap-x scroll-smooth'"
                >
                  <div
                    *ngFor="let item of completed()"
                    [ngClass]="isSectionExpanded('completed') ? 'min-w-0' : 'snap-start shrink-0 w-[148px] sm:w-[168px] md:w-[184px]'"
                  >
                    <app-media-card
                      [item]="item"
                      [enableQuickActions]="true"
                      (click)="onItemClick(item)"
                      (quickIncrement)="onQuickIncrement($event)"
                      (quickStatusChange)="onQuickStatusChange($event)"
                    ></app-media-card>
                  </div>
                </div>
              </section>
            </div>

          </div>
        </ng-container>

      </div>
    </div>
  `
})
export class HomeComponent implements OnInit {
  recService = inject(RecommendationService);
  forYouService = inject(ForYouService);
  mediaService = inject(MediaService);
  calendarService = inject(CalendarService);
  supabase = inject(SupabaseService);
  toast = inject(ToastService);
  router = inject(Router);

  private currentUserId = '';
  private failedBackdrops = signal<Set<string>>(new Set());
  private failedUpcomingImages = signal<Set<string>>(new Set());
  private discoveryFetched = false;

  universeCategories: UniverseCategory[] = [
    {
      id: 'game',
      label: 'Juegos',
      caption: 'RPG, indies, acción',
      color: '#818CF8',
      glowClass: 'card-glow-game',
      bgGradient: 'radial-gradient(circle at 0% 0%, rgba(129,140,248,0.18), transparent 65%), rgba(18,21,28,0.72)'
    },
    {
      id: 'show',
      label: 'Series',
      caption: 'Temporadas & eps',
      color: '#38BDF8',
      glowClass: 'card-glow-show',
      bgGradient: 'radial-gradient(circle at 0% 0%, rgba(56,189,248,0.16), transparent 65%), rgba(18,21,28,0.72)'
    },
    {
      id: 'movie',
      label: 'Películas',
      caption: 'Cine & estrenos',
      color: '#F59E0B',
      glowClass: 'card-glow-movie',
      bgGradient: 'radial-gradient(circle at 0% 0%, rgba(245,158,11,0.16), transparent 65%), rgba(18,21,28,0.72)'
    },
    {
      id: 'anime',
      label: 'Anime',
      caption: 'Shōnen, seinen...',
      color: '#F472B6',
      glowClass: 'card-glow-anime',
      bgGradient: 'radial-gradient(circle at 0% 0%, rgba(244,114,182,0.16), transparent 65%), rgba(18,21,28,0.72)'
    },
    {
      id: 'book',
      label: 'Libros',
      caption: 'Novelas & ensayo',
      color: '#34D399',
      glowClass: 'card-glow-book',
      bgGradient: 'radial-gradient(circle at 0% 0%, rgba(52,211,153,0.16), transparent 65%), rgba(18,21,28,0.72)'
    },
    {
      id: 'manga',
      label: 'Manga',
      caption: 'Capítulos & tomos',
      color: '#FB923C',
      glowClass: 'card-glow-manga',
      bgGradient: 'radial-gradient(circle at 0% 0%, rgba(251,146,60,0.16), transparent 65%), rgba(18,21,28,0.72)'
    },
  ];

  username = signal<string>('');
  watching = signal<UniversalMediaItem[]>([]);
  pending = signal<UniversalMediaItem[]>([]);
  completed = signal<UniversalMediaItem[]>([]);

  // Discovery catalog state
  discoveryItems = signal<UniversalMediaItem[]>([]);
  discoveryLoading = signal(false);
  discoveryExpanded = signal(false);

  loading = signal(true);
  loadingStatusText = signal('');
  selectedItem = signal<UniversalMediaItem | null>(null);

  // Notifications state
  notifications = signal<UserNotification[]>([]);
  notificationsOpen = signal(false);
  notificationsLoading = signal(false);
  syncingUpdates = signal(false);

  // Upcoming 7 days calendar strip
  upcomingWeek = signal<CalendarEntry[]>([]);
  upcomingWeekCards = computed(() => this.upcomingWeek().slice(0, 4));

  unreadNotifications = computed(() => this.notifications().filter(n => !n.read));
  unreadCount = computed(() => this.unreadNotifications().length);

  allLibraryItems = computed(() => [...this.watching(), ...this.pending(), ...this.completed()]);
  totalCount = computed(() => this.allLibraryItems().length);

  categoryCounts = computed<Record<string, number>>(() => {
    const counts: Record<string, number> = {};
    for (const item of this.allLibraryItems()) {
      counts[item.type] = (counts[item.type] || 0) + 1;
    }
    return counts;
  });

  isLibraryEmpty = computed(() =>
    !this.loading() && this.totalCount() === 0
  );

  showDiscoverySection = computed(() => {
    if (this.discoveryLoading()) return true;
    if (this.discoveryItems().length > 0) return true;
    return this.discoveryExpanded();
  });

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

    let loadedLibrary: UniversalMediaItem[] = [];
    const { data: { session } } = await this.supabase.client.auth.getSession();

    if (session?.user) {
      this.currentUserId = session.user.id;
      this.username.set(session.user.user_metadata?.['full_name']?.split(' ')[0] || 'Viajero');

      try {
        const [library, , upcoming] = await Promise.all([
          this.mediaService.getLibrary(session.user.id),
          this.loadNotifications(session.user.id),
          this.calendarService.getUpcomingEntries(session.user.id, 0, 7).catch(() => []),
        ]);

        loadedLibrary = library;
        this.applyLibraryBuckets(library);
        this.upcomingWeek.set(upcoming);
      } catch (e) {
        console.error('Error loading library', e);
      }
    }

    this.loading.set(false);
    this.loadingStatusText.set('');

    // Fetch up to 2 lightweight discovery queries when user has fewer than 4 library items
    if (loadedLibrary.length < 4 && !this.discoveryFetched) {
      void this.loadDiscoveryItems(loadedLibrary);
    }

    // Load personalized "Para ti" recommendations (favorites relations + friends >= 4.0)
    if (this.currentUserId && loadedLibrary.length > 0) {
      void this.forYouService.loadForYou(this.currentUserId, loadedLibrary);
    }
  }

  async expandDiscovery() {
    this.discoveryExpanded.set(true);
    if (!this.discoveryFetched) {
      await this.loadDiscoveryItems(this.allLibraryItems());
    }
  }

  private async loadDiscoveryItems(library: UniversalMediaItem[]) {
    if (this.discoveryLoading()) return;
    this.discoveryFetched = true;
    this.discoveryLoading.set(true);

    try {
      const existingKeys = new Set<string>(
        library.map(item => `${item.type}:${item.external_id || item.id}`)
      );
      const existingTitles = new Set<string>(
        library.map(item => item.title.trim().toLowerCase())
      );

      // Maximum 2 lightweight parallel calls to populate real posters across categories
      const queries = ['dune', 'elden ring'];
      const settled = await Promise.allSettled(
        queries.map(query =>
          this.supabase.client.functions.invoke('search-universal', {
            body: { query }
          })
        )
      );

      const buckets: UniversalMediaItem[][] = settled.map(res => {
        if (res.status !== 'fulfilled') return [];
        const data = (res.value as any)?.data;
        const error = (res.value as any)?.error;
        if (error || !Array.isArray(data)) return [];
        return (data as UniversalMediaItem[])
          .filter(item => !this.isExcludedDiscoveryTitle(item.title))
          .sort((a, b) => Number(Boolean(b.cover_url)) - Number(Boolean(a.cover_url)));
      });

      const seen = new Set<string>();
      const withCover: UniversalMediaItem[] = [];
      const withoutCover: UniversalMediaItem[] = [];
      const maxLen = Math.max(...buckets.map(b => b.length), 0);

      for (let i = 0; i < maxLen && withCover.length < 12; i++) {
        for (const bucket of buckets) {
          const item = bucket[i];
          if (!item) continue;
          const key = `${item.type}:${item.external_id || item.id}`;
          const titleKey = (item.title || '').trim().toLowerCase();
          if (seen.has(key) || existingKeys.has(key) || existingTitles.has(titleKey)) continue;
          seen.add(key);
          if (item.cover_url) {
            withCover.push(item);
          } else {
            withoutCover.push(item);
          }
          if (withCover.length >= 12) break;
        }
      }

      const interleaved = withCover.length >= 12
        ? withCover
        : [...withCover, ...withoutCover].slice(0, 12);

      this.discoveryItems.set(interleaved);
    } catch (e) {
      console.error('Error loading discovery items', e);
    } finally {
      this.discoveryLoading.set(false);
    }
  }

  private isExcludedDiscoveryTitle(title: string): boolean {
    const trimmed = (title || '').trim();
    if (!trimmed || trimmed.endsWith('!')) return true;
    const blockedTerms = [
      "collector's edition",
      'tarnished edition',
      'gb',
      'mobile',
      'demo',
      'soundtrack',
      'artbook',
    ];
    return blockedTerms.some(term => {
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`\\b${escaped}\\b`, 'i').test(trimmed);
    });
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
      const match = this.allLibraryItems().find(i => i.external_id === notification.external_id);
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

  async checkCatalogUpdates() {
    if (this.syncingUpdates()) return;
    this.syncingUpdates.set(true);

    try {
      const { data, error }: any = await this.supabase.client.functions.invoke('sync-catalog-updates', {
        body: { batch_size: 10 }
      });

      if (error) throw error;
      if (data?.error) throw new Error(data.error);

      if (this.currentUserId) {
        await this.loadNotifications(this.currentUserId);
      }

      const created = Number(data?.notifications_created) || 0;
      if (created > 0) {
        this.toast.success(
          created === 1
            ? 'Se encontró 1 novedad nueva.'
            : `Se encontraron ${created} novedades nuevas.`
        );
      } else {
        this.toast.info('Todo al día. No se detectaron novedades nuevas.');
      }
    } catch (e) {
      console.error('Error checking catalog updates:', e);
      this.toast.error('No se pudieron buscar novedades. Inténtalo de nuevo.');
    } finally {
      this.syncingUpdates.set(false);
    }
  }

  readonly shuffleFilterOptions: { id: ShuffleFilter; label: string }[] = [
    { id: 'all', label: 'Todo' },
    { id: 'short', label: 'Algo corto (< 2h)' },
    { id: 'pending_movies', label: 'Pelis pendientes' },
    { id: 'random_episode', label: 'Episodio al azar' },
    { id: 'in_progress', label: 'En curso' }
  ];

  async onSelectShuffleFilter(filter: ShuffleFilter) {
    this.recService.setFilter(filter);
    const { data: { session } } = await this.supabase.client.auth.getSession();
    if (session?.user) {
      this.recService.rollDice(session.user.id, filter);
    }
  }

  async onShuffle() {
    const { data: { session } } = await this.supabase.client.auth.getSession();
    if (session?.user) {
      this.recService.rollDice(session.user.id);
    }
  }

  addingForYouKeys = signal<Set<string>>(new Set());

  async onDismissRecommendation() {
    const { data: { session } } = await this.supabase.client.auth.getSession();
    if (!session?.user) return;
    await this.recService.dismissCurrent(session.user.id);
    this.toast.info('Sugerencia descartada');
  }

  onDismissForYou(entry: any, index: number, event: Event) {
    event.stopPropagation();
    this.forYouService.dismissItem(entry);
    this.toast.info(`"${entry.item.title}" ocultada de Para ti`, {
      label: 'Deshacer',
      callback: () => this.forYouService.undoDismiss(entry, index)
    });
  }

  async onQuickAddForYou(entry: any, event: Event) {
    event.stopPropagation();
    const { data: { session } } = await this.supabase.client.auth.getSession();
    if (!session?.user) return;

    const key = this.forYouService.itemKey(entry.item);
    if (this.addingForYouKeys().has(key)) return;

    const nextSet = new Set(this.addingForYouKeys());
    nextSet.add(key);
    this.addingForYouKeys.set(nextSet);

    try {
      const res = await this.mediaService.trackItem(session.user.id, entry.item, 'pending');
      if (res?.error) throw res.error;
      this.forYouService.removeItem(entry.item);
      this.toast.success(`"${entry.item.title}" añadida a Pendientes`);
      await this.refreshLibrary();
    } catch (e) {
      console.error('Error quick-adding For You item:', e);
      this.toast.error('No se pudo añadir a tu biblioteca');
    } finally {
      const doneSet = new Set(this.addingForYouKeys());
      doneSet.delete(key);
      this.addingForYouKeys.set(doneSet);
    }
  }

  onItemClick(item: UniversalMediaItem) {
    this.selectedItem.set(item);
  }

  onUpcomingEntryClick(entry: CalendarEntry) {
    if (entry.item) {
      this.onItemClick(entry.item);
      return;
    }
    this.router.navigate(['/calendar']);
  }

  getUpcomingEntryCover(entry: CalendarEntry): string {
    if (this.failedUpcomingImages().has(entry.id) || !entry.cover_url) {
      return 'assets/placeholder-portrait.svg';
    }
    return entry.cover_url;
  }

  onUpcomingImageError(entryId: string) {
    this.failedUpcomingImages.update(set => {
      const next = new Set(set);
      next.add(entryId);
      return next;
    });
  }

  formatUpcomingDateLabel(dateStr: string): string {
    const now = new Date();
    const [ey, em, ed] = dateStr.split('-').map(Number);
    const diff = Math.round(
      (Date.UTC(ey, em - 1, ed) - Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())) / 86400000
    );
    if (diff === 0) return 'Hoy';
    if (diff === 1) return 'Mañana';
    return new Date(ey, em - 1, ed).toLocaleDateString('es-ES', {
      weekday: 'short',
      day: 'numeric',
      month: 'short'
    });
  }

  async onQuickIncrement(item: UniversalMediaItem) {
    if (!item.tracking || item.type === 'movie') return;

    const prevWatching = this.watching();
    const prevPending = this.pending();
    const prevCompleted = this.completed();

    const currentProgress = Number(item.tracking.progress) || 0;
    const total = item.metadata?.total_prog;
    const rawNext = Math.round((currentProgress + 1) * 100) / 100;
    const nextProgress = total && total > 0 ? Math.min(rawNext, total) : rawNext;
    const nowIso = new Date().toISOString();

    const updatedAll = this.allLibraryItems().map(i =>
      i.id === item.id && i.tracking
        ? {
            ...i,
            tracking: {
              ...i.tracking,
              progress: nextProgress,
              updated_at: nowIso
            }
          }
        : i
    );
    this.applyLibraryBuckets(updatedAll);

    try {
      const { progress, error } = await this.mediaService.incrementProgress(item);
      if (error) throw error;

      this.toast.success(
        `Progreso actualizado (${progress}${total && total > 0 ? ' / ' + total : ''})`
      );

      await this.reloadLibrarySilently();
    } catch (e) {
      console.error('Error al incrementar progreso:', e);
      this.watching.set(prevWatching);
      this.pending.set(prevPending);
      this.completed.set(prevCompleted);
      this.toast.error('No se pudo actualizar el progreso.');
    }
  }

  async onQuickStatusChange(event: { item: UniversalMediaItem; status: MediaStatus }) {
    const { item, status } = event;
    if (!item.tracking || item.tracking.status === status) return;

    const prevWatching = this.watching();
    const prevPending = this.pending();
    const prevCompleted = this.completed();
    const nowIso = new Date().toISOString();
    const totalProg = item.metadata?.total_prog;
    const completedProgress =
      status === 'completed' && totalProg && totalProg > 0 ? totalProg : undefined;

    const updatedAll = this.allLibraryItems().map(i =>
      i.id === item.id && i.tracking
        ? {
            ...i,
            tracking: {
              ...i.tracking,
              status,
              ...(completedProgress !== undefined ? { progress: completedProgress } : {}),
              updated_at: nowIso
            }
          }
        : i
    );
    this.applyLibraryBuckets(updatedAll);

    try {
      const updates: { status: MediaStatus; progress?: number } = { status };
      if (completedProgress !== undefined) {
        updates.progress = completedProgress;
      }
      const { error } = await this.mediaService.updateTracking(item.tracking.id, updates);
      if (error) throw error;

      this.toast.success(`Estado actualizado a ${this.getStatusLabel(status)}`);
      await this.reloadLibrarySilently();
    } catch (e) {
      console.error('Error al cambiar estado:', e);
      this.watching.set(prevWatching);
      this.pending.set(prevPending);
      this.completed.set(prevCompleted);
      this.toast.error('No se pudo actualizar el estado.');
    }
  }

  private applyLibraryBuckets(library: UniversalMediaItem[]) {
    this.watching.set(library.filter(i => i.tracking?.status === 'watching'));
    this.pending.set(library.filter(i => i.tracking?.status === 'pending'));
    this.completed.set(library.filter(i => i.tracking?.status === 'completed' || i.tracking?.status === 'dropped'));
  }

  private async reloadLibrarySilently() {
    if (!this.currentUserId) return;
    try {
      const library = await this.mediaService.getLibrary(this.currentUserId);
      this.applyLibraryBuckets(library);
    } catch (e) {
      console.error('Error refreshing library carousels', e);
    }
  }

  private getStatusLabel(status: MediaStatus): string {
    switch (status) {
      case 'watching': return 'En curso';
      case 'pending': return 'Pendiente';
      case 'completed': return 'Completado';
      case 'dropped': return 'Abandonado';
    }
  }

  goToSearch() {
    this.router.navigate(['/search']);
  }

  goToCategory(type: MediaType) {
    this.router.navigate(['/search'], { queryParams: { type } });
  }

  getCategoryCount(type: MediaType): number {
    return this.categoryCounts()[type] || 0;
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

  getTypeColor(type: string): string {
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

  expandedSections = signal<Set<'watching' | 'pending' | 'completed' | 'forYou'>>(new Set());

  isSectionExpanded(section: 'watching' | 'pending' | 'completed' | 'forYou'): boolean {
    return this.expandedSections().has(section);
  }

  toggleSectionExpanded(section: 'watching' | 'pending' | 'completed' | 'forYou'): void {
    const next = new Set(this.expandedSections());
    if (next.has(section)) {
      next.delete(section);
    } else {
      next.add(section);
    }
    this.expandedSections.set(next);
  }

  scrollRow(el: HTMLElement | null | undefined, direction: -1 | 1): void {
    if (!el) return;
    const distance = Math.max(360, Math.round(el.clientWidth * 0.78));
    el.scrollBy({ left: direction * distance, behavior: 'smooth' });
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
