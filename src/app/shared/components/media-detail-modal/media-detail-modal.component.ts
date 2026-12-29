import { Component, Input, Output, EventEmitter, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import {
   CustomList,
   DlcStatus,
   DlcType,
   EpisodeSuggestion,
   ListVisibility,
   MediaChapter,
   MediaDlc,
   MediaRelation,
   MediaStatus,
   MediaType,
   PlaybackMode,
   RelationType,
   UniversalMediaItem,
   WatchProviderItem,
   WatchProvidersEs
} from '../../../models/media';
import { MediaService } from '../../../core/media.service';
import { ListsService } from '../../../core/lists.service';
import { FriendItemOpinion, SocialService } from '../../../core/social.service';
import { ToastService } from '../../../core/toast.service';
import { SupabaseService } from '../../../core/supabase.service';
import { detectEpisodicSeries } from '../../../core/episodic-detector';
import { buildProviderUrl, getActionablePlatformLinks, PlatformLinkItem } from '../../../core/platform-links';
import { BookLinkItem, getBookActionLinks } from '../../../core/book-links';
import { RatingStarsComponent } from '../rating-stars/rating-stars.component';

interface MangaVolumeGroup {
   key: string;
   volumeNumber: number | null;
   label: string;
   chapters: MediaChapter[];
   readCount: number;
   totalCount: number;
   progressPercent: number;
   allRead: boolean;
}

@Component({
   selector: 'app-media-detail-modal',
   standalone: true,
   imports: [CommonModule, FormsModule, RouterModule, RatingStarsComponent],
   template: `
    <div *ngIf="item" class="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6">

      <!-- Modal Backdrop -->
      <div (click)="close.emit()" class="absolute inset-0 bg-black/75 backdrop-blur-sm transition-opacity animate-fade-in"></div>

      <!-- Editorial Dark Modal Container -->
      <div
        role="dialog"
        aria-modal="true"
        [attr.aria-label]="item.title"
        class="relative w-full max-w-4xl bg-[#12151C] text-slate-100 border border-white/10 rounded-2xl shadow-2xl overflow-hidden animate-scale-up flex flex-col max-h-[92vh]">

        <!-- Playback Mode Prompt Overlay (for episodic series added to library) -->
        <div *ngIf="showPlaybackModePrompt" class="absolute inset-0 z-50 bg-[#12151C]/95 backdrop-blur-md flex flex-col items-center justify-center p-6 animate-fade-in text-center">
          <div class="w-12 h-12 rounded-2xl bg-primary/15 border border-primary/30 flex items-center justify-center mb-4 text-primary">
            <svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="m18 14 4 4-4 4" />
              <path d="m18 2 4 4-4 4" />
              <path d="M2 18h1.973a4 4 0 0 0 3.3-1.7l5.454-8.6a4 4 0 0 1 3.3-1.7H22" />
              <path d="M2 6h1.972a4 4 0 0 1 3.6 2.2" />
              <path d="M22 18h-6.041a4 4 0 0 1-3.3-1.8l-.359-.45" />
            </svg>
          </div>
          <h3 class="text-lg font-bold text-white mb-1.5">¿Cómo quieres ver {{ item.title }}?</h3>
          <p class="text-sm text-slate-400 max-w-md mb-6">
            Parece una serie episódica / autoconclusiva. Puedes cambiar esto cuando quieras desde la ficha.
          </p>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full max-w-md">
            <button
              type="button"
              (click)="choosePromptPlaybackMode('sequential')"
              [disabled]="savingPlaybackMode"
              class="p-4 rounded-xl bg-[#181C26] hover:bg-white/[0.08] border border-white/10 text-left transition-colors">
              <p class="text-sm font-semibold text-white">En orden (correlativa)</p>
              <p class="text-xs text-slate-400 mt-1">Te sugeriré siempre el siguiente episodio.</p>
            </button>
            <button
              type="button"
              (click)="choosePromptPlaybackMode('random')"
              [disabled]="savingPlaybackMode"
              class="p-4 rounded-xl bg-primary/15 hover:bg-primary/25 border border-primary/40 text-left transition-colors">
              <p class="text-sm font-semibold text-white">Episodio aleatorio</p>
              <p class="text-xs text-slate-300 mt-1">Te sugeriré capítulos sueltos al azar (ej. T20 · E5).</p>
            </button>
          </div>
        </div>

        <!-- Delete Confirmation Overlay -->
        <div *ngIf="showDeleteConfirm" class="absolute inset-0 z-50 bg-[#12151C]/95 backdrop-blur-md flex flex-col items-center justify-center p-6 animate-fade-in text-center">
          <div class="w-12 h-12 rounded-full bg-red-500/10 border border-red-500/30 flex items-center justify-center mb-4 text-red-400">
            <svg xmlns="http://www.w3.org/2000/svg" class="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
            </svg>
          </div>
          <h3 class="text-xl font-semibold tracking-tight text-white mb-2">¿Dejar de seguir esta obra?</h3>
          <p class="text-sm text-slate-400 mb-8 max-w-sm">Se eliminará de tu biblioteca junto con tu progreso registrado.</p>
          <div class="flex gap-3">
            <button
              type="button"
              (click)="cancelDelete()"
              [disabled]="isSubmitting"
              class="px-5 py-2.5 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-sm font-medium text-slate-200 transition-colors disabled:opacity-50">
              Cancelar
            </button>
            <button
              type="button"
              (click)="confirmDelete()"
              [disabled]="isSubmitting"
              class="px-5 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-sm font-semibold shadow-lg shadow-red-600/25 transition-all disabled:opacity-50 flex items-center gap-2">
              <span *ngIf="isSubmitting" class="animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full"></span>
              <span>Confirmar</span>
            </button>
          </div>
        </div>

        <!-- Single Scrollable Content Container -->
        <div class="flex-1 overflow-y-auto custom-scrollbar relative">

          <!-- Sticky Close Button -->
          <div class="sticky top-0 z-30 h-0 overflow-visible flex justify-end items-start pointer-events-none">
            <button
              type="button"
              (click)="close.emit()"
              aria-label="Cerrar"
              class="pointer-events-auto mt-4 mr-4 p-2 rounded-full bg-black/55 hover:bg-black/80 border border-white/15 text-slate-200 hover:text-white backdrop-blur-md transition-colors shadow-lg">
              <svg xmlns="http://www.w3.org/2000/svg" class="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>

          <!-- Panoramic Backdrop Header -->
          <div class="relative h-48 sm:h-60 w-full bg-[#0B0D12] overflow-hidden">
            <img
              *ngIf="explicitBackdropUrl; else coverOrFallbackBanner"
              [src]="explicitBackdropUrl"
              [alt]="item.title"
              (error)="onBackdropError()"
              class="w-full h-full object-cover object-center transition-transform duration-500 opacity-85 brightness-110"
            >
            <ng-template #coverOrFallbackBanner>
              <img
                *ngIf="coverBackdropUrl; else fallbackBanner"
                [src]="coverBackdropUrl"
                [alt]="item.title"
                (error)="onPosterError()"
                class="w-full h-full object-cover object-center blur-2xl scale-125 opacity-70 brightness-110 transition-transform duration-500"
              >
              <ng-template #fallbackBanner>
                <div class="w-full h-full bg-gradient-to-br from-[#1B2233] via-[#12151C] to-[#0B0D12]"></div>
              </ng-template>
              <!-- Soft category tint when no explicit backdrop_url -->
              <div
                class="pointer-events-none absolute inset-0"
                [style.background]="'radial-gradient(ellipse 90% 90% at 25% 20%, ' + categoryAccentColor + '33 0%, ' + categoryAccentColor + '14 55%, transparent 100%)'">
              </div>
            </ng-template>

            <!-- Editorial Gradient Overlays -->
            <div class="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#12151C] via-[#12151C]/45 to-transparent"></div>
            <div class="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#12151C]/35 via-transparent to-transparent"></div>
          </div>

          <!-- Modal Body -->
          <div class="px-5 sm:px-8 pb-6 -mt-20 sm:-mt-24 relative z-10">

          <!-- Overlapping Poster + Headline Metadata -->
          <div class="flex flex-col sm:flex-row gap-5 sm:gap-6 items-start sm:items-end mb-6">
            <div class="w-28 sm:w-36 aspect-[2/3] rounded-xl overflow-hidden shadow-2xl ring-1 ring-white/15 bg-[#191D28] shrink-0">
              <img
                [src]="posterImageUrl"
                [alt]="item.title"
                (error)="onPosterError()"
                class="w-full h-full object-cover"
              >
            </div>

            <div class="flex-1 min-w-0 pt-1">
              <div class="flex flex-wrap items-center gap-2 mb-2">
                <span class="px-2.5 py-0.5 rounded-md text-[10px] uppercase tracking-wider font-semibold bg-primary/20 text-primary border border-primary/30">
                  {{ getTypeLabel(item.type) }}
                </span>
                <span
                  *ngIf="item.tracking?.status"
                  class="px-2.5 py-0.5 rounded-md text-[10px] uppercase tracking-wider font-semibold border"
                  [ngClass]="getTrackingStatusBadgeClass(item.tracking!.status)"
                >
                  {{ getTrackingStatusLabel(item.tracking!.status, item.type) }}
                </span>
                <span *ngIf="releaseStatusText" class="px-2.5 py-0.5 rounded-md text-[10px] uppercase tracking-wider font-medium bg-white/5 text-slate-300 border border-white/10">
                  {{ releaseStatusText }}
                </span>
                <span
                  *ngIf="isInTheaters"
                  class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] uppercase tracking-wider font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/35 whitespace-nowrap shrink-0">
                  <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z" />
                    <path d="M13 5v2" />
                    <path d="M13 17v2" />
                    <path d="M13 11v2" />
                  </svg>
                  <span>En cines</span>
                </span>
                <span *ngIf="displayRating !== null" class="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-500/10 text-amber-300 border border-amber-500/20">
                  <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5 fill-current" viewBox="0 0 20 20">
                    <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                  </svg>
                  {{ displayRating | number:'1.1-1' }}
                </span>
              </div>

              <h2 class="text-2xl sm:text-3xl font-bold tracking-tight text-white leading-tight mb-1">
                {{ item.title }}
              </h2>

              <p
                *ngIf="displayOriginalTitle"
                class="text-xs text-slate-400/90 italic mb-1.5 truncate"
                [title]="displayOriginalTitle">
                Título original: <span class="not-italic text-slate-300">{{ displayOriginalTitle }}</span>
              </p>

              <p class="text-sm text-slate-300 flex flex-wrap items-center gap-x-2 gap-y-1">
                <span *ngIf="item.metadata?.creator" class="font-medium text-slate-200">{{ item.metadata.creator }}</span>
                <span *ngIf="item.metadata?.creator && item.metadata?.extra_info" class="text-slate-500">·</span>
                <span *ngIf="item.metadata?.extra_info" class="text-slate-400">{{ item.metadata.extra_info }}</span>
              </p>
            </div>

            <!-- Compact Where to Watch in Spain (right of title) -->
            <aside
              *ngIf="!loadingDetails && showWatchProvidersSection"
              aria-label="Dónde ver en España"
              class="w-full sm:w-auto sm:max-w-[260px] shrink-0 rounded-xl bg-[#0B0D12]/70 backdrop-blur-md border border-white/10 p-3 space-y-2.5 shadow-lg">
              <div class="flex items-center justify-between gap-3">
                <span class="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-300">
                  <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5 text-primary shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <rect width="20" height="15" x="2" y="7" rx="2" ry="2" />
                    <polyline points="17 2 12 7 7 2" />
                  </svg>
                  <span>Dónde ver (ES)</span>
                </span>
                <a
                  *ngIf="watchProvidersEs?.link"
                  [href]="watchProvidersEs!.link"
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Ver disponibilidad en JustWatch"
                  aria-label="Ver disponibilidad en JustWatch"
                  class="inline-flex items-center gap-1 text-[10px] font-medium text-slate-400 hover:text-white transition-colors shrink-0">
                  <span>JustWatch</span>
                  <svg xmlns="http://www.w3.org/2000/svg" class="h-3 w-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                    <polyline points="15 3 21 3 21 9" />
                    <line x1="10" x2="21" y1="14" y2="3" />
                  </svg>
                </a>
              </div>

              <!-- Currently in theaters -->
              <div
                *ngIf="isInTheaters"
                class="flex items-center gap-2 rounded-lg bg-amber-500/12 border border-amber-500/30 px-2.5 py-1.5">
                <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 text-amber-300 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M20.2 6 3 11l-.9-2.4c-.3-1.1.3-2.2 1.3-2.5l13.5-4c1.1-.3 2.2.3 2.5 1.3Z" />
                  <path d="m6.2 5.3 3.1 3.9" />
                  <path d="m12.4 3.4 3.1 4" />
                  <path d="M3 11h18v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" />
                </svg>
                <div class="min-w-0 leading-tight">
                  <p class="text-[11px] font-semibold text-amber-300">En cines</p>
                  <p *ngIf="watchProvidersEs?.theatrical_release_date" class="text-[10px] text-slate-300 truncate">
                    Estreno {{ formatWatchReleaseDate(watchProvidersEs!.theatrical_release_date) }}
                  </p>
                </div>
              </div>

              <!-- Upcoming theatrical release -->
              <div
                *ngIf="isUpcomingInTheaters"
                class="flex items-center gap-2 rounded-lg bg-white/[0.04] border border-white/10 px-2.5 py-1.5">
                <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 text-amber-300 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z" />
                  <path d="M13 5v2" />
                  <path d="M13 17v2" />
                  <path d="M13 11v2" />
                </svg>
                <div class="min-w-0 leading-tight">
                  <p class="text-[11px] font-semibold text-white">Próximamente en cines</p>
                  <p class="text-[10px] text-slate-400 truncate">
                    {{ formatWatchReleaseDate(watchProvidersEs!.theatrical_release_date) }}
                  </p>
                </div>
              </div>

              <!-- Streaming / Free / Rent & Buy Providers -->
              <div *ngIf="hasAnyStreamingOrPurchaseProviders" class="space-y-2">
                <div *ngIf="watchProvidersEs?.flatrate?.length" class="space-y-1">
                  <span class="block text-[9px] uppercase tracking-wider font-medium text-slate-400">
                    Suscripción
                  </span>
                  <div class="flex flex-wrap items-center gap-1.5">
                    <a
                      *ngFor="let provider of watchProvidersEs!.flatrate; trackBy: trackByProviderId"
                      [href]="getProviderHref(provider)"
                      target="_blank"
                      rel="noopener noreferrer"
                      [title]="'Abrir ' + item.title + ' en ' + provider.provider_name"
                      [attr.aria-label]="'Abrir ' + item.title + ' en ' + provider.provider_name"
                      class="block rounded-md transition-transform hover:scale-110 focus:outline-none focus:ring-2 focus:ring-primary">
                      <img
                        [src]="provider.logo_url"
                        [alt]="provider.provider_name"
                        loading="lazy"
                        class="w-7 h-7 rounded-md border border-white/10 object-cover bg-[#12151C]">
                    </a>
                  </div>
                </div>

                <div *ngIf="watchProvidersEs?.free?.length" class="space-y-1">
                  <span class="block text-[9px] uppercase tracking-wider font-medium text-slate-400">
                    Gratis
                  </span>
                  <div class="flex flex-wrap items-center gap-1.5">
                    <a
                      *ngFor="let provider of watchProvidersEs!.free; trackBy: trackByProviderId"
                      [href]="getProviderHref(provider)"
                      target="_blank"
                      rel="noopener noreferrer"
                      [title]="'Abrir ' + item.title + ' en ' + provider.provider_name"
                      [attr.aria-label]="'Abrir ' + item.title + ' en ' + provider.provider_name"
                      class="block rounded-md transition-transform hover:scale-110 focus:outline-none focus:ring-2 focus:ring-primary">
                      <img
                        [src]="provider.logo_url"
                        [alt]="provider.provider_name"
                        loading="lazy"
                        class="w-7 h-7 rounded-md border border-white/10 object-cover bg-[#12151C]">
                    </a>
                  </div>
                </div>

                <div *ngIf="rentBuyProviders.length > 0" class="space-y-1">
                  <span class="block text-[9px] uppercase tracking-wider font-medium text-slate-400">
                    Alquiler / Compra
                  </span>
                  <div class="flex flex-wrap items-center gap-1.5">
                    <a
                      *ngFor="let provider of rentBuyProviders; trackBy: trackByProviderId"
                      [href]="getProviderHref(provider)"
                      target="_blank"
                      rel="noopener noreferrer"
                      [title]="'Abrir ' + item.title + ' en ' + provider.provider_name"
                      [attr.aria-label]="'Abrir ' + item.title + ' en ' + provider.provider_name"
                      class="block rounded-md transition-transform hover:scale-110 focus:outline-none focus:ring-2 focus:ring-primary">
                      <img
                        [src]="provider.logo_url"
                        [alt]="provider.provider_name"
                        loading="lazy"
                        class="w-7 h-7 rounded-md border border-white/10 object-cover bg-[#12151C]">
                    </a>
                  </div>
                </div>
              </div>
            </aside>

            <!-- Compact Where to Read / Buy in Spain (for Books) -->
            <aside
              *ngIf="item.type === 'book' && bookLinks.length > 0"
              aria-label="Dónde leer o comprar"
              class="w-full sm:w-auto sm:max-w-[270px] shrink-0 rounded-xl bg-[#0B0D12]/70 backdrop-blur-md border border-white/10 p-3 space-y-2 shadow-lg">
              <div class="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-300">
                <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5 text-emerald-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
                  <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
                </svg>
                <span>Dónde leer / comprar</span>
              </div>
              <div class="flex flex-wrap gap-1.5">
                <a
                  *ngFor="let bl of bookLinks"
                  [href]="bl.url"
                  target="_blank"
                  rel="noopener noreferrer"
                  [title]="bl.label"
                  [attr.aria-label]="bl.label"
                  class="px-2 py-1 rounded-md bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-[10px] font-medium text-slate-200 transition-colors"
                  [ngClass]="bl.accentClass">
                  {{ bl.shortLabel }}
                </a>
              </div>
            </aside>
          </div>

          <!-- Book editorial metadata strip (publisher / year / ISBN / genres) -->
          <div
            *ngIf="item.type === 'book' && (bookPublisher || bookYear || bookIsbn || bookGenres.length > 0)"
            class="mb-4 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
            <span *ngIf="bookPublisher" class="px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/10 text-slate-300">
              {{ bookPublisher }}
            </span>
            <span *ngIf="bookYear" class="px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/10 text-slate-300 tabular-nums">
              {{ bookYear }}
            </span>
            <span *ngIf="bookIsbn" class="px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/10 text-slate-400 font-mono text-[10px]">
              ISBN {{ bookIsbn }}
            </span>
            <span
              *ngFor="let g of bookGenres"
              class="px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 text-[10px]">
              {{ g }}
            </span>
          </div>

          <!-- Synopsis -->
          <div class="mb-6 text-sm leading-relaxed text-slate-300/90 border-l-2 border-white/10 pl-4">
            <ng-container *ngIf="!editingBookDescription">
              <p class="whitespace-pre-line">{{ formattedVisibleDescription || 'Sin descripción disponible.' }}</p>
              <button
                *ngIf="item.type === 'book' && item.tracking && !visibleDescription"
                type="button"
                (click)="startEditBookDescription()"
                class="mt-2 text-[11px] text-emerald-400 hover:text-emerald-300 underline underline-offset-2 font-medium">
                Añadir sinopsis manualmente
              </button>
            </ng-container>

            <div *ngIf="editingBookDescription" class="space-y-2">
              <textarea
                [(ngModel)]="bookDescriptionDraft"
                rows="3"
                placeholder="Escribe o pega la sinopsis de este libro..."
                class="w-full bg-[#12151C] border border-white/10 rounded-lg px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-primary"></textarea>
              <div class="flex items-center gap-2">
                <button
                  type="button"
                  (click)="saveManualBookDescription()"
                  [disabled]="savingBookMeta"
                  class="px-3 py-1 rounded-lg bg-primary hover:bg-primary/90 text-xs font-semibold text-white transition-colors disabled:opacity-50">
                  Guardar
                </button>
                <button
                  type="button"
                  (click)="editingBookDescription = false"
                  class="px-3 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.1] text-xs font-medium text-slate-300 transition-colors">
                  Cancelar
                </button>
              </div>
            </div>
            <div
              *ngIf="translatingDescription || canToggleTranslation"
              class="mt-2 flex items-center gap-3 text-[11px]">
              <span *ngIf="translatingDescription" class="inline-flex items-center gap-1.5 text-slate-400">
                <span class="animate-spin h-3 w-3 border-2 border-primary border-t-transparent rounded-full"></span>
                <span>Traduciendo al español...</span>
              </span>
              <button
                *ngIf="!translatingDescription && canToggleTranslation"
                type="button"
                (click)="toggleDescriptionTranslation()"
                class="text-slate-400 hover:text-primary transition-colors underline underline-offset-2 font-medium">
                {{ isShowingTranslatedDescription ? 'Ver original' : 'Traducir al español' }}
              </button>
            </div>
          </div>

          <!-- Key Metrics & User Progress -->
          <div class="grid grid-cols-2 sm:grid-cols-3 gap-3 mb-7">
            <!-- Total Length / Duration -->
            <div class="p-3.5 rounded-xl bg-[#181C26] border border-white/5">
              <div class="flex items-center justify-between gap-2 mb-1">
                <span class="block text-[11px] uppercase tracking-wider text-slate-400">
                  {{ getProgressLabel(item.type) }}
                </span>
                <button
                  *ngIf="item.type === 'book' && item.tracking && !editingBookPages"
                  type="button"
                  (click)="startEditBookPages()"
                  title="Editar total de páginas"
                  aria-label="Editar total de páginas"
                  class="text-slate-500 hover:text-white transition-colors">
                  <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" />
                  </svg>
                </button>
              </div>
              <ng-container *ngIf="!editingBookPages">
                <span class="text-base font-semibold text-white">
                  {{ displayTotalProg || '?' }}
                  <span *ngIf="displayTotalProg" class="text-xs font-normal text-slate-400">{{ getProgressUnit(item.type) }}</span>
                </span>
              </ng-container>
              <div *ngIf="editingBookPages" class="flex items-center gap-1.5 mt-0.5">
                <input
                  type="number"
                  min="1"
                  [(ngModel)]="bookPagesDraft"
                  placeholder="Págs"
                  class="w-20 bg-[#12151C] border border-white/15 rounded-lg px-2 py-1 text-xs font-semibold text-white focus:outline-none focus:ring-1 focus:ring-primary">
                <button
                  type="button"
                  (click)="saveManualBookPages()"
                  [disabled]="savingBookMeta"
                  class="px-2 py-1 rounded-md bg-primary text-[10px] font-semibold text-white hover:bg-primary/90 disabled:opacity-50">
                  OK
                </button>
                <button
                  type="button"
                  (click)="editingBookPages = false"
                  class="px-1.5 py-1 rounded-md text-[10px] text-slate-400 hover:text-white">
                  ×
                </button>
              </div>
              <span *ngIf="item.type === 'manga' && item.metadata.total_volumes" class="block text-[11px] text-slate-400 mt-0.5">
                {{ item.metadata.total_volumes }} volúmenes
              </span>
            </div>

            <!-- Tracking Status Selector (if tracked) -->
            <div *ngIf="item.tracking" class="p-3.5 rounded-xl bg-[#181C26] border border-white/5">
              <span class="block text-[11px] uppercase tracking-wider text-slate-400 mb-1.5">Estado</span>
              <select
                aria-label="Estado en biblioteca"
                [value]="item.tracking.status"
                (change)="updateStatus($event)"
                class="w-full bg-[#12151C] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-100 focus:outline-none focus:ring-1 focus:ring-primary">
                <option value="pending" [selected]="item.tracking.status === 'pending'">Pendiente</option>
                <option value="watching" [selected]="item.tracking.status === 'watching'">{{ getActiveStatusLabel(item.type) }}</option>
                <option value="completed" [selected]="item.tracking.status === 'completed'">Completado</option>
                <option value="dropped" [selected]="item.tracking.status === 'dropped'">Abandonado</option>
              </select>
            </div>

            <!-- Manual Progress Input (Games, Movies, Books, or Manga without synced chapters) -->
            <div *ngIf="item.tracking && showManualProgressInput" class="p-3.5 rounded-xl bg-[#181C26] border border-white/5 col-span-2 sm:col-span-1">
              <span class="block text-[11px] uppercase tracking-wider text-slate-400 mb-1.5">Tu Progreso</span>
              <div class="flex items-center gap-2">
                <input
                  type="number"
                  [step]="item.type === 'game' ? '0.5' : '1'"
                  [value]="item.tracking.progress"
                  (change)="updateManualProgress($event)"
                  class="w-20 bg-[#12151C] border border-white/10 rounded-lg px-2.5 py-1 text-sm font-semibold text-white focus:outline-none focus:ring-1 focus:ring-primary"
                  min="0"
                  [attr.max]="item.type === 'game' ? null : displayTotalProg"
                >
                <span class="text-xs text-slate-400">
                  <ng-container *ngIf="item.type !== 'game' && displayTotalProg">/ {{ displayTotalProg }} </ng-container>{{ getProgressUnit(item.type) }}
                </span>
              </div>
              <!-- Quick book progress shortcuts (+10 / +25 págs & % slider) -->
              <div *ngIf="item.type === 'book'" class="mt-2.5 space-y-2">
                <div class="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    (click)="incrementBookPages(10)"
                    class="px-2 py-0.5 rounded-md bg-white/[0.06] hover:bg-emerald-500/20 border border-white/10 hover:border-emerald-500/35 text-[10px] font-semibold text-slate-200 transition-colors">
                    +10 págs
                  </button>
                  <button
                    type="button"
                    (click)="incrementBookPages(25)"
                    class="px-2 py-0.5 rounded-md bg-white/[0.06] hover:bg-emerald-500/20 border border-white/10 hover:border-emerald-500/35 text-[10px] font-semibold text-slate-200 transition-colors">
                    +25 págs
                  </button>
                  <span *ngIf="(displayTotalProg ?? 0) > 0" class="ml-auto text-[10px] font-semibold text-emerald-300 tabular-nums">
                    {{ bookProgressPercent }}%
                  </span>
                </div>
                <input
                  *ngIf="(displayTotalProg ?? 0) > 0"
                  type="range"
                  min="0"
                  max="100"
                  step="1"
                  [value]="bookProgressPercent"
                  (input)="onBookPercentChange($event)"
                  aria-label="Porcentaje de lectura"
                  class="w-full h-1.5 rounded-lg appearance-none bg-white/10 accent-emerald-400 cursor-pointer">
              </div>
            </div>

            <!-- Tracked Show / Anime / Manga Progress Summary -->
            <div *ngIf="item.tracking && !showManualProgressInput" class="p-3.5 rounded-xl bg-[#181C26] border border-white/5">
              <span class="block text-[11px] uppercase tracking-wider text-slate-400 mb-1">Tu Progreso</span>
              <span class="text-base font-semibold text-white">
                {{ item.tracking.progress }}
                <span class="text-xs font-normal text-slate-400">
                  / {{ displayTotalProg || '?' }} {{ getProgressUnit(item.type) }}
                </span>
              </span>
            </div>

            <!-- User Rating Selector (if not tracked, show community note card in 3-col layout) -->
            <div *ngIf="!item.tracking" class="p-3.5 rounded-xl bg-[#181C26] border border-white/5 col-span-1 sm:col-span-2 flex flex-col justify-center">
              <span class="block text-[11px] uppercase tracking-wider text-slate-400 mb-1">Seguimiento</span>
              <span class="text-xs text-slate-400">Añade esta obra a tu biblioteca para registrar progreso y puntuación.</span>
            </div>
          </div>

          <!-- Series Playback Mode & Random Episode Picker -->
          <section
            *ngIf="(item.type === 'show' || item.type === 'anime') && (item.tracking || canPickRandomEpisode)"
            class="mb-7 p-4 rounded-xl bg-[#181C26] border border-white/5 space-y-3">
            <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div class="min-w-0">
                <h3 class="text-xs font-semibold uppercase tracking-wider text-slate-300">Modo de visionado</h3>
                <p class="text-[11px] text-slate-500 mt-0.5">
                  {{ (item.tracking?.playback_mode || 'sequential') === 'random'
                    ? 'Episódica: las sugerencias eligen capítulos sueltos al azar.'
                    : 'Correlativa: las sugerencias te indican el siguiente episodio.' }}
                </p>
              </div>

              <div class="flex flex-wrap items-center gap-2 shrink-0">
                <div
                  *ngIf="item.tracking"
                  class="inline-flex rounded-lg bg-[#12151C] border border-white/10 p-0.5"
                  role="group"
                  aria-label="Modo de visionado">
                  <button
                    type="button"
                    (click)="setPlaybackMode('sequential')"
                    [disabled]="savingPlaybackMode"
                    class="px-2.5 py-1.5 rounded-md text-[11px] font-medium transition-colors"
                    [ngClass]="(item.tracking.playback_mode || 'sequential') === 'sequential'
                      ? 'bg-primary text-white shadow-sm'
                      : 'text-slate-400 hover:text-white'">
                    En orden
                  </button>
                  <button
                    type="button"
                    (click)="setPlaybackMode('random')"
                    [disabled]="savingPlaybackMode"
                    class="px-2.5 py-1.5 rounded-md text-[11px] font-medium transition-colors"
                    [ngClass]="item.tracking.playback_mode === 'random'
                      ? 'bg-primary text-white shadow-sm'
                      : 'text-slate-400 hover:text-white'">
                    Aleatoria
                  </button>
                </div>

                <button
                  *ngIf="canPickRandomEpisode"
                  type="button"
                  (click)="pickRandomEpisode()"
                  class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[11px] font-semibold text-white transition-colors">
                  <svg xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5 text-primary" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="m18 14 4 4-4 4" />
                    <path d="m18 2 4 4-4 4" />
                    <path d="M2 18h1.973a4 4 0 0 0 3.3-1.7l5.454-8.6a4 4 0 0 1 3.3-1.7H22" />
                    <path d="M2 6h1.972a4 4 0 0 1 3.6 2.2" />
                    <path d="M22 18h-6.041a4 4 0 0 1-3.3-1.8l-.359-.45" />
                  </svg>
                  <span>Episodio aleatorio</span>
                </button>
              </div>
            </div>

            <!-- Random Episode Spotlight Card -->
            <div
              *ngIf="randomEpisode"
              class="rounded-xl bg-[#12151C] border border-primary/30 p-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 animate-fade-in">
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-2 mb-1">
                  <span class="px-2 py-0.5 rounded-md bg-primary/15 border border-primary/30 text-[11px] font-semibold text-primary">
                    T{{ randomEpisode.season_number }} · E{{ randomEpisode.episode_number }}
                  </span>
                  <span *ngIf="randomEpisode.runtime" class="text-[11px] text-slate-400">
                    {{ randomEpisode.runtime }} min
                  </span>
                </div>
                <p class="text-sm font-semibold text-white truncate">
                  {{ randomEpisode.title || ('Episodio ' + randomEpisode.episode_number) }}
                </p>
                <p *ngIf="randomEpisode.overview" class="text-xs text-slate-400 line-clamp-2 mt-0.5">
                  {{ randomEpisode.overview }}
                </p>
              </div>

              <div class="flex items-center gap-2 shrink-0">
                <a
                  *ngFor="let pl of randomEpisodePlatformLinks; trackBy: trackByPlatformLinkId"
                  [href]="pl.url"
                  target="_blank"
                  rel="noopener noreferrer"
                  [title]="pl.label"
                  [attr.aria-label]="pl.label"
                  class="block rounded-md transition-transform hover:scale-110">
                  <img
                    [src]="pl.logo_url"
                    [alt]="pl.provider_name"
                    loading="lazy"
                    class="w-7 h-7 rounded-md border border-white/10 object-cover bg-[#181C26]">
                </a>
                <button
                  type="button"
                  (click)="pickRandomEpisode()"
                  class="px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[11px] font-medium text-slate-200 transition-colors">
                  Otro
                </button>
              </div>
            </div>
          </section>

          <!-- Personal Rating & Editorial Note -->
          <section *ngIf="item.tracking" class="mb-7 p-4 sm:p-5 rounded-xl bg-[#181C26] border border-white/5">
            <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
              <div>
                <h3 class="text-xs font-semibold uppercase tracking-wider text-slate-300">Tu valoración y nota</h3>
                <p class="text-[11px] text-slate-500 mt-0.5">Puntúa de 0.5 a 5 estrellas o guarda una nota personal.</p>
              </div>
              <app-rating-stars
                [value]="item.tracking.rating"
                (valueChange)="onRatingChange($event)">
              </app-rating-stars>
            </div>

            <div class="space-y-3">
              <textarea
                [(ngModel)]="noteDraft"
                [disabled]="savingNote"
                rows="3"
                aria-label="Nota personal"
                placeholder="Escribe tus impresiones, dónde lo dejaste o algún recordatorio..."
                class="w-full bg-[#12151C] border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-primary resize-y min-h-[84px] disabled:opacity-60"></textarea>

              <div class="flex items-center justify-end gap-3">
                <button
                  type="button"
                  (click)="saveNote()"
                  [disabled]="!hasNoteChanged || savingNote"
                  class="px-4 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-2 bg-primary hover:bg-primary-dark text-white disabled:opacity-40 disabled:cursor-not-allowed">
                  <span *ngIf="savingNote" class="animate-spin h-3.5 w-3.5 border-2 border-white border-t-transparent rounded-full"></span>
                  <span>{{ savingNote ? 'Guardando...' : 'Guardar nota' }}</span>
                </button>
              </div>
            </div>
          </section>

          <!-- Friends Opinions: "Qué dicen tus amigos" -->
          <section *ngIf="friendsOpinions.length > 0" class="mb-7" aria-label="Qué dicen tus amigos">
            <div class="flex items-center justify-between mb-3">
              <div class="flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
                <h3 class="text-sm font-semibold tracking-wide text-white uppercase">Qué dicen tus amigos</h3>
              </div>
              <span class="text-xs text-slate-400 tabular-nums">
                {{ friendsOpinions.length }} {{ friendsOpinions.length === 1 ? 'amigo' : 'amigos' }}
              </span>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div
                *ngFor="let friend of friendsOpinions; trackBy: trackByFriendUsername"
                class="p-3.5 rounded-xl bg-[#181C26] border border-white/5 hover:border-white/10 transition-colors flex flex-col gap-2.5">
                <div class="flex items-center justify-between gap-2.5">
                  <a
                    [routerLink]="['/user', friend.username]"
                    (click)="close.emit()"
                    class="flex items-center gap-2.5 min-w-0 group">
                    <div class="w-8 h-8 rounded-full overflow-hidden bg-[#12151C] border border-white/10 shrink-0 flex items-center justify-center">
                      <img
                        *ngIf="friend.avatar_url"
                        [src]="friend.avatar_url"
                        [alt]="friend.username"
                        class="w-full h-full object-cover">
                      <span *ngIf="!friend.avatar_url" class="text-xs font-semibold text-slate-200">
                        {{ getFriendInitial(friend.username) }}
                      </span>
                    </div>
                    <span class="text-xs font-semibold text-slate-100 group-hover:text-primary transition-colors truncate">
                      {{ friend.username }}
                    </span>
                  </a>

                  <div class="flex items-center gap-1.5 shrink-0">
                    <span
                      class="px-2 py-0.5 rounded-md text-[10px] font-semibold border whitespace-nowrap"
                      [ngClass]="getTrackingStatusBadgeClass(friend.status)">
                      {{ getTrackingStatusLabel(friend.status, item.type) }}
                    </span>
                    <span
                      *ngIf="friend.rating !== null"
                      class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[11px] font-semibold bg-amber-500/10 text-amber-300 border border-amber-500/20 tabular-nums">
                      <svg xmlns="http://www.w3.org/2000/svg" class="h-3 w-3 fill-current" viewBox="0 0 20 20" aria-hidden="true">
                        <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                      </svg>
                      {{ friend.rating | number:'1.1-1' }}
                    </span>
                  </div>
                </div>

                <p
                  *ngIf="friend.notes?.trim()"
                  class="text-xs leading-relaxed text-slate-300/90 bg-[#12151C]/70 border border-white/5 rounded-lg px-3 py-2 whitespace-pre-line break-words">
                  {{ friend.notes }}
                </p>
              </div>
            </div>
          </section>

          <!-- Loading Details Indicator -->
          <div *ngIf="loadingDetails" class="flex items-center gap-3 py-4 text-sm text-slate-400">
            <span class="animate-spin h-4 w-4 border-2 border-primary border-t-transparent rounded-full"></span>
            <span>Cargando ficha y contenido...</span>
          </div>

          <!-- 1. SHOWS & ANIME: Seasons & Episodes -->
          <section *ngIf="(item.type === 'show' || item.type === 'anime') && details && !loadingDetails && details.seasons?.length" class="mb-7">
            <div class="flex items-center justify-between mb-3">
              <div class="flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 4v16M17 4v16M3 8h4m10 0h4M3 12h18M3 16h4m10 0h4M4 20h16a1 1 0 001-1V5a1 1 0 00-1-1H4a1 1 0 00-1 1v14a1 1 0 001 1z" />
                </svg>
                <h3 class="text-sm font-semibold tracking-wide text-white uppercase">Temporadas y episodios</h3>
              </div>
              <span class="text-xs text-slate-400">
                {{ details.number_of_seasons || details.seasons.length }} temp · {{ details.number_of_episodes || displayTotalProg || '?' }} eps
              </span>
            </div>

            <div class="max-h-72 overflow-y-auto space-y-2 pr-1 custom-scrollbar">
              <div *ngFor="let s of details.seasons" class="bg-[#181C26] border border-white/5 rounded-xl overflow-hidden">
                <div
                  (click)="toggleSeason(s)"
                  class="flex items-center justify-between text-xs px-4 py-3 font-medium cursor-pointer hover:bg-white/5 transition-colors">
                  <span class="truncate text-slate-100">
                    {{ s.name || ('Temporada ' + s.season_number) }}
                  </span>
                  <div class="flex items-center gap-2.5 shrink-0">
                    <span *ngIf="s.loading" class="animate-spin h-3.5 w-3.5 border-2 border-primary border-t-transparent rounded-full"></span>
                    <span class="text-slate-400">{{ s.episode_count || s.episodes?.length || '?' }} eps</span>
                    <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 text-slate-400 transition-transform duration-200" [class.rotate-180]="s.expanded" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
                    </svg>
                  </div>
                </div>

                <div *ngIf="s.expanded && s.episodes?.length > 0" class="flex items-center justify-between px-4 py-2 text-[11px] bg-[#12151C]/70 border-t border-white/5">
                  <span class="text-slate-400">{{ s.episodes.length }} episodios</span>
                  <button
                    *ngIf="item.tracking"
                    type="button"
                    (click)="markSeasonWatched(s, $event)"
                    class="px-2.5 py-1 rounded-lg bg-primary/15 text-primary hover:bg-primary/25 text-[11px] font-medium transition-colors">
                    Marcar temporada vista
                  </button>
                </div>

                <div *ngIf="s.expanded && s.episodes?.length > 0" class="border-t border-white/5 divide-y divide-white/5">
                  <div *ngFor="let ep of s.episodes" class="flex items-center gap-3 px-4 py-2.5 text-xs hover:bg-white/[0.03] transition-colors">
                    <img
                      *ngIf="ep.thumbnail || item.cover_url"
                      [src]="ep.thumbnail || item.cover_url || 'assets/placeholder-portrait.svg'"
                      [alt]="ep.title"
                      class="w-12 h-8 rounded object-cover shrink-0 bg-[#12151C]"
                    >
                    <input
                      *ngIf="item.tracking"
                      type="checkbox"
                      [checked]="ep.watched"
                      (change)="toggleEpisode(ep, s)"
                      class="w-4 h-4 rounded border-white/20 bg-[#12151C] text-primary focus:ring-primary cursor-pointer"
                    >
                    <span class="text-slate-500 font-mono w-6 text-right shrink-0">{{ ep.episode_number }}</span>
                    <span class="truncate flex-1 text-slate-200" [class.line-through]="ep.watched && item.tracking" [class.text-slate-500]="ep.watched && item.tracking">
                      {{ ep.title }}
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <!-- 2. GAMES: Nested DLCs / Expansions -->
          <section *ngIf="item.type === 'game' && !loadingDetails && dlcs.length > 0" class="mb-7">
            <div class="flex items-center justify-between mb-3">
              <div class="flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 text-primary" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M11 4a2 2 0 114 0v1a1 1 0 001 1h3a1 1 0 011 1v3a1 1 0 01-1 1h-1a2 2 0 100 4h1a1 1 0 011 1v3a1 1 0 01-1 1h-3a1 1 0 01-1-1v-1a2 2 0 10-4 0v1a1 1 0 01-1 1H7a1 1 0 01-1-1v-3a1 1 0 00-1-1H4a2 2 0 110-4h1a1 1 0 001-1V7a1 1 0 011-1h3a1 1 0 001-1V4z" />
                </svg>
                <h3 class="text-sm font-semibold tracking-wide text-white uppercase">DLCs y Expansiones</h3>
              </div>
              <span class="text-xs text-slate-400">{{ dlcs.length }} contenidos</span>
            </div>

            <div class="space-y-2 max-h-64 overflow-y-auto pr-1 custom-scrollbar">
              <div
                *ngFor="let dlc of dlcs"
                class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-xl bg-[#181C26] border border-white/5 hover:border-white/10 transition-colors">
                <div class="flex items-center gap-3 min-w-0">
                  <img
                    [src]="dlc.cover_url || item.cover_url || 'assets/placeholder-portrait.svg'"
                    [alt]="dlc.title"
                    class="w-10 h-13 rounded-lg object-cover shrink-0 bg-[#12151C]"
                  >
                  <div class="min-w-0">
                    <div class="flex items-center gap-2 mb-0.5">
                      <span class="px-1.5 py-0.5 rounded text-[9px] uppercase tracking-wider font-semibold bg-white/10 text-slate-300">
                        {{ getDlcTypeLabel(dlc.dlc_type) }}
                      </span>
                      <span *ngIf="dlc.release_date" class="text-[11px] text-slate-500">
                        {{ dlc.release_date.slice(0, 4) }}
                      </span>
                    </div>
                    <p class="text-xs sm:text-sm font-medium text-slate-100 truncate">{{ dlc.title }}</p>
                  </div>
                </div>

                <!-- Segmented DLC Status Toggle (only when game is tracked & DLC persisted) -->
                <div *ngIf="item.tracking && dlc.id" class="flex items-center gap-1 bg-[#12151C] p-1 rounded-lg border border-white/5 shrink-0 self-end sm:self-auto">
                  <button
                    *ngFor="let opt of dlcStatusOptions"
                    type="button"
                    (click)="setDlcStatus(dlc, opt.value)"
                    [disabled]="updatingDlcIds.has(dlc.id!)"
                    class="px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors disabled:opacity-50"
                    [ngClass]="(dlc.status || 'pending') === opt.value ? opt.activeClass : 'text-slate-400 hover:text-slate-200'">
                    {{ opt.label }}
                  </button>
                </div>
              </div>
            </div>
          </section>

          <!-- 3. MANGA: Chapters Grouped by Volume -->
          <section *ngIf="item.type === 'manga' && !loadingDetails && (chapters.length > 0 || item.tracking)" class="mb-7">
            <div class="flex items-center justify-between mb-3">
              <div class="flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 text-[#FB923C]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
                </svg>
                <h3 class="text-sm font-semibold tracking-wide text-white uppercase">Capítulos</h3>
              </div>
              <span *ngIf="chapters.length > 0" class="text-xs text-slate-400 tabular-nums">
                <ng-container *ngIf="mangaVolumeGroups.length > 1">{{ mangaVolumeGroups.length }} vols · </ng-container>{{ readChaptersCount }} / {{ chapters.length }} leídos
              </span>
            </div>

            <div *ngIf="chapters.length > 0; else noMangaChapters" class="space-y-2.5 max-h-[26rem] overflow-y-auto pr-1 custom-scrollbar">
              <div
                *ngFor="let vol of mangaVolumeGroups; trackBy: trackByVolumeKey"
                class="bg-[#181C26] border border-white/5 rounded-xl overflow-hidden">

                <!-- Volume Accordion Header -->
                <div
                  role="button"
                  tabindex="0"
                  (click)="toggleVolume(vol.key)"
                  (keydown.enter)="toggleVolume(vol.key)"
                  (keydown.space)="$event.preventDefault(); toggleVolume(vol.key)"
                  [attr.aria-expanded]="isVolumeExpanded(vol.key)"
                  class="cursor-pointer hover:bg-white/[0.03] transition-colors">
                  <div class="flex items-center justify-between gap-3 px-4 py-3 text-xs">
                    <div class="flex items-center gap-2 min-w-0">
                      <span class="font-semibold text-slate-100 truncate">{{ vol.label }}</span>
                      <span class="text-slate-400 tabular-nums shrink-0">{{ vol.readCount }} / {{ vol.totalCount }} caps</span>
                    </div>

                    <div class="flex items-center gap-2.5 shrink-0">
                      <button
                        *ngIf="item.tracking"
                        type="button"
                        (click)="markVolumeRead(vol, $event)"
                        [disabled]="bulkUpdatingChapters || vol.allRead"
                        class="px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap flex items-center gap-1"
                        [ngClass]="vol.allRead
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/25 cursor-default'
                          : 'bg-[#FB923C]/15 text-[#FB923C] hover:bg-[#FB923C]/25 border border-[#FB923C]/25 disabled:opacity-50'">
                        <svg *ngIf="vol.allRead" xmlns="http://www.w3.org/2000/svg" class="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <path d="M5 13l4 4L19 7" />
                        </svg>
                        <span>{{ vol.allRead ? 'Volumen leído' : 'Marcar volumen leído' }}</span>
                      </button>

                      <svg
                        xmlns="http://www.w3.org/2000/svg"
                        class="h-4 w-4 text-slate-400 transition-transform duration-200"
                        [class.rotate-180]="isVolumeExpanded(vol.key)"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor">
                        <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
                      </svg>
                    </div>
                  </div>

                  <!-- Thin Manga Progress Bar (#FB923C) -->
                  <div class="h-1 w-full bg-white/[0.06] overflow-hidden">
                    <div
                      class="h-full transition-all duration-300"
                      style="background-color: #FB923C"
                      [style.width.%]="vol.progressPercent">
                    </div>
                  </div>
                </div>

                <!-- Volume Chapters List -->
                <div *ngIf="isVolumeExpanded(vol.key)" class="border-t border-white/5 divide-y divide-white/5 bg-[#12151C]/40">
                  <div
                    *ngFor="let ch of getVisibleVolumeChapters(vol); trackBy: trackByChapterId"
                    class="flex items-center gap-2.5 sm:gap-3 px-4 py-2.5 text-xs hover:bg-white/[0.03] transition-colors">
                    <input
                      *ngIf="item.tracking"
                      type="checkbox"
                      [checked]="ch.read"
                      [disabled]="bulkUpdatingChapters"
                      (change)="toggleChapter(ch)"
                      [attr.aria-label]="'Capítulo ' + formatChapterNumber(ch.chapter_number)"
                      class="w-4 h-4 rounded border-white/20 bg-[#12151C] accent-[#FB923C] cursor-pointer shrink-0 disabled:opacity-50"
                    >
                    <span class="font-mono text-slate-400 min-w-[2.75rem] shrink-0 tabular-nums">
                      #{{ formatChapterNumber(ch.chapter_number) }}
                    </span>
                    <div class="flex-1 min-w-0">
                      <span
                        class="block truncate text-slate-200"
                        [class.line-through]="ch.read && item.tracking"
                        [class.text-slate-500]="ch.read && item.tracking"
                        [title]="ch.title || ('Capítulo ' + formatChapterNumber(ch.chapter_number))">
                        {{ ch.title || ('Capítulo ' + formatChapterNumber(ch.chapter_number)) }}
                      </span>
                      <span *ngIf="ch.release_date" class="block sm:hidden text-[10px] text-slate-500 mt-0.5 tabular-nums">
                        {{ formatChapterDate(ch.release_date) }}
                      </span>
                    </div>
                    <span *ngIf="ch.release_date" class="hidden sm:inline text-[11px] text-slate-500 shrink-0 tabular-nums">
                      {{ formatChapterDate(ch.release_date) }}
                    </span>
                    <button
                      *ngIf="item.tracking"
                      type="button"
                      (click)="markChaptersUntil(ch, $event)"
                      [disabled]="bulkUpdatingChapters"
                      title="Marcar desde el capítulo 1 hasta este como leídos"
                      class="px-2 py-1 rounded-md text-[11px] font-medium text-slate-400 hover:text-[#FB923C] hover:bg-[#FB923C]/10 border border-transparent hover:border-[#FB923C]/25 transition-colors shrink-0 disabled:opacity-40 whitespace-nowrap">
                      Hasta aquí
                    </button>
                  </div>

                  <div *ngIf="hasMoreVolumeChapters(vol)" class="px-4 py-2.5 bg-[#12151C]/70 flex justify-center">
                    <button
                      type="button"
                      (click)="showMoreVolumeChapters(vol.key)"
                      class="text-xs font-medium text-[#FB923C] hover:underline">
                      Mostrar más capítulos ({{ remainingVolumeChaptersCount(vol) }} restantes)
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <ng-template #noMangaChapters>
              <p class="text-xs text-slate-400 bg-[#181C26] border border-white/5 rounded-xl p-3.5">
                Este manga aún no tiene capítulos listados en el catálogo. Puedes actualizar tu progreso manualmente arriba.
              </p>
            </ng-template>
          </section>

          <!-- 3B. BOOKS: Table of Contents / Chapters Checklist (only when available) -->
          <section *ngIf="item.type === 'book' && !loadingDetails && chapters.length > 0" class="mb-7">
            <div class="flex items-center justify-between mb-3">
              <div class="flex items-center gap-2">
                <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 text-[#34D399]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 10h16M4 14h10M4 18h7" />
                </svg>
                <h3 class="text-sm font-semibold tracking-wide text-white uppercase">Capítulos / Índice</h3>
              </div>
              <span class="text-xs text-slate-400 tabular-nums">
                {{ readChaptersCount }} / {{ chapters.length }} leídos
              </span>
            </div>

            <div class="bg-[#181C26] border border-white/5 rounded-xl overflow-hidden">
              <!-- Thin Book Progress Bar (#34D399) -->
              <div class="h-1 w-full bg-white/[0.06] overflow-hidden">
                <div
                  class="h-full transition-all duration-300"
                  style="background-color: #34D399"
                  [style.width.%]="bookChaptersProgressPercent">
                </div>
              </div>

              <div class="max-h-72 overflow-y-auto divide-y divide-white/5 custom-scrollbar">
                <div
                  *ngFor="let ch of visibleChapters; trackBy: trackByChapterId"
                  class="flex items-center gap-2.5 sm:gap-3 px-4 py-2.5 text-xs hover:bg-white/[0.03] transition-colors">
                  <input
                    *ngIf="item.tracking"
                    type="checkbox"
                    [checked]="ch.read"
                    [disabled]="bulkUpdatingChapters"
                    (change)="toggleChapter(ch)"
                    [attr.aria-label]="'Capítulo ' + formatChapterNumber(ch.chapter_number)"
                    class="w-4 h-4 rounded border-white/20 bg-[#12151C] accent-[#34D399] cursor-pointer shrink-0 disabled:opacity-50"
                  >
                  <span class="font-mono text-slate-400 min-w-[2.25rem] shrink-0 tabular-nums">
                    #{{ formatChapterNumber(ch.chapter_number) }}
                  </span>
                  <span
                    class="truncate flex-1 text-slate-200"
                    [class.line-through]="ch.read && item.tracking"
                    [class.text-slate-500]="ch.read && item.tracking"
                    [title]="ch.title || ('Capítulo ' + formatChapterNumber(ch.chapter_number))">
                    {{ ch.title || ('Capítulo ' + formatChapterNumber(ch.chapter_number)) }}
                  </span>
                  <span *ngIf="ch.release_date" class="hidden sm:inline text-[11px] text-slate-500 shrink-0 tabular-nums">
                    {{ formatChapterDate(ch.release_date) }}
                  </span>
                  <button
                    *ngIf="item.tracking"
                    type="button"
                    (click)="markChaptersUntil(ch, $event)"
                    [disabled]="bulkUpdatingChapters"
                    title="Marcar desde el capítulo 1 hasta este como leídos"
                    class="px-2 py-1 rounded-md text-[11px] font-medium text-slate-400 hover:text-[#34D399] hover:bg-[#34D399]/10 border border-transparent hover:border-[#34D399]/25 transition-colors shrink-0 disabled:opacity-40 whitespace-nowrap">
                    Hasta aquí
                  </button>
                </div>
              </div>

              <div *ngIf="chapters.length > visibleChaptersLimit" class="px-4 py-2.5 border-t border-white/5 bg-[#12151C]/60 flex justify-center">
                <button
                  type="button"
                  (click)="showMoreChapters()"
                  class="text-xs font-medium text-[#34D399] hover:underline">
                  Mostrar más capítulos ({{ chapters.length - visibleChaptersLimit }} restantes)
                </button>
              </div>
            </div>
          </section>

          <!-- 4. RELATED WORKS: Sequels, Prequels, Spin-offs & Franchise -->
          <section *ngIf="!loadingDetails && displayedRelations.length > 0" class="mb-2">
            <div class="flex items-center justify-between gap-3 mb-3">
              <div class="flex items-center gap-2 min-w-0">
                <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 text-primary shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                </svg>
                <h3 class="text-sm font-semibold tracking-wide text-white uppercase truncate">
                  {{ item.type === 'book' ? 'Saga y libros del autor (por orden de salida)' : 'Secuelas, precuelas y spin-offs' }}
                </h3>
              </div>
              <div class="flex items-center gap-2 shrink-0">
                <button
                  *ngIf="hasSession && untrackedDisplayedRelations.length > 1"
                  type="button"
                  (click)="followAllSagaRelations()"
                  [disabled]="followingSaga"
                  class="px-2.5 py-1 rounded-lg bg-primary/15 hover:bg-primary border border-primary/35 text-[11px] font-semibold text-primary hover:text-white transition-colors disabled:opacity-50 whitespace-nowrap">
                  {{ followingSaga ? 'Añadiendo...' : '+ Seguir saga (' + untrackedDisplayedRelations.length + ')' }}
                </button>
                <span class="text-xs text-slate-400">{{ displayedRelations.length }} obras</span>
              </div>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div
                *ngFor="let rel of displayedRelations; let i = index"
                class="flex items-center gap-3 p-2.5 rounded-xl bg-[#181C26] border border-white/5 hover:border-white/20 transition-colors">
                <button
                  type="button"
                  (click)="openRelatedItem(rel)"
                  class="flex items-center gap-3 flex-1 min-w-0 text-left focus:outline-none group">
                  <img
                    [src]="rel.cover_url || 'assets/placeholder-portrait.svg'"
                    [alt]="rel.title"
                    class="w-12 h-16 rounded-lg object-cover shrink-0 bg-[#12151C] group-hover:scale-105 transition-transform"
                  >
                  <div class="flex-1 min-w-0">
                    <div class="flex items-center gap-1.5 mb-1">
                      <span
                        *ngIf="item.type === 'book'"
                        class="px-1.5 py-0.5 rounded text-[9px] font-bold bg-white/10 text-slate-200 tabular-nums">
                        #{{ i + 1 }}
                      </span>
                      <span class="px-1.5 py-0.5 rounded text-[9px] uppercase tracking-wider font-semibold bg-primary/15 text-primary">
                        {{ getRelationLabel(rel.relation_type) }}
                      </span>
                      <span class="text-[10px] text-slate-500 uppercase">{{ getTypeLabel(rel.type) }}</span>
                    </div>
                    <p class="text-xs font-medium text-slate-100 group-hover:text-white truncate" [title]="rel.title">{{ rel.title }}</p>
                    <p *ngIf="rel.release_date" class="text-[11px] text-slate-500 mt-0.5">{{ rel.release_date.slice(0, 4) }}</p>
                  </div>
                </button>

                <ng-container *ngIf="getRelationStatus(rel) as relStatus; else addRelationBtn">
                  <span
                    class="px-2.5 py-1 rounded-lg text-[11px] font-semibold border shrink-0 whitespace-nowrap"
                    [ngClass]="getTrackingStatusBadgeClass(relStatus)">
                    {{ getTrackingStatusLabel(relStatus, rel.type) }}
                  </span>
                </ng-container>
                <ng-template #addRelationBtn>
                  <button
                    type="button"
                    (click)="trackRelatedItem(rel)"
                    [disabled]="addingRelationIds.has(rel.external_id)"
                    class="px-3 py-1.5 rounded-lg text-xs font-semibold transition-all shrink-0 flex items-center gap-1.5 disabled:opacity-60 bg-white/10 hover:bg-primary text-white border border-white/10 hover:border-primary">
                    <span *ngIf="addingRelationIds.has(rel.external_id)" class="animate-spin h-3 w-3 border-2 border-current border-t-transparent rounded-full"></span>
                    <svg *ngIf="!addingRelationIds.has(rel.external_id)" xmlns="http://www.w3.org/2000/svg" class="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M12 4v16m8-8H4" />
                    </svg>
                    <span>Añadir</span>
                  </button>
                </ng-template>
              </div>
            </div>
          </section>

          </div>
        </div>

        <!-- Sticky Footer Action Bar -->
        <div class="relative px-5 sm:px-8 py-4 border-t border-white/10 bg-[#12151C] shrink-0 flex items-center gap-2.5 sm:gap-3">
          <button
            type="button"
            (click)="toggleTrack()"
            [disabled]="isSubmitting"
            class="flex-1 py-3 px-4 sm:px-6 rounded-xl text-sm font-semibold transition-all active:scale-[0.99] flex justify-center items-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
            [ngClass]="item.tracking
              ? 'bg-white/10 hover:bg-red-500/20 text-slate-200 hover:text-red-300 border border-white/10 hover:border-red-500/30'
              : 'bg-primary hover:bg-primary-dark text-white shadow-lg shadow-primary/25'">
            <span *ngIf="isSubmitting" class="animate-spin h-4 w-4 border-2 border-current border-t-transparent rounded-full"></span>
            <span>{{ isSubmitting ? 'Guardando...' : (item.tracking ? 'Dejar de seguir' : 'Añadir a Biblioteca') }}</span>
          </button>

          <!-- Add to Custom List Button + Editorial Popover -->
          <ng-container *ngIf="hasSession">
            <div
              *ngIf="showListPanel"
              (click)="showListPanel = false"
              class="fixed inset-0 z-30"
              aria-hidden="true"></div>

            <div class="relative z-40 shrink-0">
              <button
                type="button"
                (click)="toggleListPanel()"
                [attr.aria-expanded]="showListPanel"
                aria-haspopup="dialog"
                aria-label="Añadir a lista"
                class="py-3 px-3.5 sm:px-4 rounded-xl border text-sm font-medium transition-colors flex items-center gap-2"
                [ngClass]="showListPanel || itemListIds.size > 0
                  ? 'border-accent/45 bg-accent/15 text-ink hover:bg-accent/25'
                  : 'border-white/10 bg-white/5 hover:bg-white/10 text-slate-200'">
                <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4 text-accent shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M11 12H3"/>
                  <path d="M16 6H3"/>
                  <path d="M16 18H3"/>
                  <path d="M18 9v6"/>
                  <path d="M21 12h-6"/>
                </svg>
                <span class="hidden sm:inline">Añadir a lista</span>
                <span class="sm:hidden">Listas</span>
                <span
                  *ngIf="itemListIds.size > 0"
                  class="px-1.5 py-0.5 rounded-md bg-accent/25 text-[10px] font-semibold text-indigo-200 tabular-nums">
                  {{ itemListIds.size }}
                </span>
              </button>

              <!-- Editorial Popover -->
              <div
                *ngIf="showListPanel"
                role="dialog"
                aria-label="Añadir obra a una lista"
                (click)="$event.stopPropagation()"
                (keydown.escape)="showListPanel = false"
                class="fixed sm:absolute bottom-20 left-3 right-3 sm:left-auto sm:right-0 sm:bottom-full sm:mb-2.5 sm:w-[340px] w-auto rounded-2xl bg-[#151923] border border-white/15 shadow-editorial overflow-hidden animate-scale-up z-50">
                <div class="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2 bg-[#12151C]/90">
                  <div class="min-w-0">
                    <h3 class="text-xs font-semibold uppercase tracking-wider text-slate-200">Guardar en lista</h3>
                    <p class="text-[11px] text-slate-400 truncate">{{ item.title }}</p>
                  </div>
                  <button
                    type="button"
                    (click)="showListPanel = false"
                    aria-label="Cerrar panel de listas"
                    class="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors">
                    <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <path d="M18 6 6 18"/>
                      <path d="m6 6 12 12"/>
                    </svg>
                  </button>
                </div>

                <!-- Loading state -->
                <div *ngIf="loadingLists" class="px-4 py-6 flex items-center justify-center gap-2.5 text-xs text-slate-400">
                  <span class="animate-spin h-4 w-4 border-2 border-accent border-t-transparent rounded-full"></span>
                  <span>Cargando tus listas...</span>
                </div>

                <!-- Lists Checkboxes -->
                <div *ngIf="!loadingLists" class="max-h-56 overflow-y-auto custom-scrollbar divide-y divide-white/[0.06]">
                  <div *ngIf="userLists.length === 0" class="px-4 py-5 text-center">
                    <p class="text-xs text-slate-300 font-medium">Aún no tienes listas</p>
                    <p class="text-[11px] text-slate-500 mt-1">Crea una abajo para guardar esta obra.</p>
                  </div>

                  <button
                    *ngFor="let list of userLists"
                    type="button"
                    (click)="toggleItemInList(list)"
                    [disabled]="togglingListIds.has(list.id)"
                    class="w-full px-4 py-2.5 text-left flex items-center gap-3 hover:bg-white/[0.04] transition-colors disabled:opacity-60">
                    <span
                      class="w-4 h-4 rounded border flex items-center justify-center shrink-0 transition-colors"
                      [ngClass]="itemListIds.has(list.id)
                        ? 'bg-accent border-accent text-white'
                        : 'bg-[#0B0D12] border-white/20 text-transparent'">
                      <svg *ngIf="!togglingListIds.has(list.id)" class="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M5 13l4 4L19 7"/>
                      </svg>
                      <span *ngIf="togglingListIds.has(list.id)" class="animate-spin h-2.5 w-2.5 border-2 border-current border-t-transparent rounded-full"></span>
                    </span>

                    <div class="flex-1 min-w-0">
                      <p class="text-xs font-medium text-slate-100 truncate">{{ list.title }}</p>
                      <p class="text-[10px] text-slate-400 flex items-center gap-1.5 mt-0.5">
                        <span>{{ getListVisibilityLabel(list.visibility) }}</span>
                        <span>·</span>
                        <span class="tabular-nums">{{ list.items?.length || 0 }} {{ (list.items?.length || 0) === 1 ? 'obra' : 'obras' }}</span>
                      </p>
                    </div>
                  </button>
                </div>

                <!-- Quick Create List Form -->
                <form
                  (ngSubmit)="quickCreateAndAdd()"
                  class="p-3 border-t border-white/10 bg-[#12151C] flex items-center gap-2">
                  <input
                    type="text"
                    [(ngModel)]="newListTitle"
                    name="newListTitle"
                    [disabled]="creatingQuickList"
                    maxlength="80"
                    placeholder="Nueva lista..."
                    aria-label="Nombre de la nueva lista"
                    class="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-[#0B0D12] border border-white/10 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-accent/60 transition-colors">
                  <button
                    type="submit"
                    [disabled]="!newListTitle.trim() || creatingQuickList"
                    class="h-8 px-2.5 rounded-lg bg-accent hover:bg-accent-hover text-white text-xs font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 shrink-0 whitespace-nowrap">
                    <span *ngIf="creatingQuickList" class="animate-spin h-3 w-3 border-2 border-white border-t-transparent rounded-full"></span>
                    <span>+ Crear lista</span>
                  </button>
                </form>
              </div>
            </div>
          </ng-container>

          <button
            type="button"
            (click)="shareItem()"
            class="py-3 px-4 rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 text-sm font-medium text-slate-200 transition-colors flex items-center gap-2 shrink-0">
            <svg xmlns="http://www.w3.org/2000/svg" class="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z" />
            </svg>
            <span class="hidden sm:inline">Compartir</span>
          </button>
        </div>

      </div>
    </div>
  `,
   styles: [`
    .animate-fade-in { animation: fadeIn 0.2s ease-out; }
    .animate-scale-up { animation: scaleUp 0.28s cubic-bezier(0.16, 1, 0.3, 1); }

    @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
    @keyframes scaleUp { from { opacity: 0; transform: scale(0.96) translateY(8px); } to { opacity: 1; transform: scale(1) translateY(0); } }

    .custom-scrollbar::-webkit-scrollbar { width: 6px; }
    .custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
    .custom-scrollbar::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, 0.14); border-radius: 9999px; }
    .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: rgba(255, 255, 255, 0.25); }
  `]
})
export class MediaDetailModalComponent {
   private static attemptedBookSyncIds = new Set<string>();
   private static translationCache = new Map<string, string>();
   private _item: UniversalMediaItem | null = null;

   @Input()
   set item(value: UniversalMediaItem | null) {
      this._item = value;
      this.resetState();

      if (value) {
         this.noteDraft = value.tracking?.notes ?? '';
         void this.maybeAutoTranslateDescription(value);
         this.loadDetails(value);
      }
   }

   get item(): UniversalMediaItem | null {
      return this._item;
   }

   @Output() close = new EventEmitter<void>();
   @Output() statusUpdated = new EventEmitter<void>();
   @Output() listsUpdated = new EventEmitter<void>();

   mediaService = inject(MediaService);
   listsService = inject(ListsService);
   socialService = inject(SocialService);
   supabase = inject(SupabaseService);
   toast = inject(ToastService);

   details: any = null;
   dlcs: MediaDlc[] = [];
   chapters: MediaChapter[] = [];
   mangaVolumeGroups: MangaVolumeGroup[] = [];
   relations: MediaRelation[] = [];
   friendsOpinions: FriendItemOpinion[] = [];

   loadingDetails = false;
   loadingFriendsOpinions = false;
   isSubmitting = false;
   savingNote = false;
   noteDraft = '';
   showDeleteConfirm = false;
   showPlaybackModePrompt = false;
   savingPlaybackMode = false;
   randomEpisode: EpisodeSuggestion | null = null;
   editingBookPages = false;
   bookPagesDraft: number | null = null;
   editingBookDescription = false;
   bookDescriptionDraft = '';
   savingBookMeta = false;
   backdropFailed = false;
   posterFailed = false;

   translatedDescription: string | null = null;
   showOriginalDescription = false;
   translatingDescription = false;
   private lastAttemptedTranslationKey: string | null = null;

   hasSession = false;
   currentUserId: string | null = null;
   showListPanel = false;
   loadingLists = false;
   userLists: CustomList[] = [];
   itemListIds = new Set<string>();
   togglingListIds = new Set<string>();
   newListTitle = '';
   creatingQuickList = false;

   visibleChaptersLimit = 100;
   private readonly defaultVolumeChaptersLimit = 100;
   expandedVolumeKeys = new Set<string>();
   volumeVisibleLimits = new Map<string, number>();
   bulkUpdatingChapters = false;
   addingRelationIds = new Set<string>();
   addedRelationIds = new Set<string>();
   followingSaga = false;
   updatingDlcIds = new Set<string>();
   libraryStatusByExternalId = new Map<string, MediaStatus>();
   libraryStatusByTypeTitle = new Map<string, MediaStatus>();

   readonly dlcStatusOptions: { value: DlcStatus; label: string; activeClass: string }[] = [
      { value: 'pending', label: 'Pendiente', activeClass: 'bg-white/15 text-white' },
      { value: 'playing', label: 'Jugando', activeClass: 'bg-primary text-white' },
      { value: 'completed', label: 'Completado', activeClass: 'bg-emerald-500/25 text-emerald-300' }
   ];

   private resetState() {
      this.details = null;
      this.dlcs = [];
      this.chapters = [];
      this.mangaVolumeGroups = [];
      this.relations = [];
      this.friendsOpinions = [];
      this.loadingDetails = false;
      this.loadingFriendsOpinions = false;
      this.isSubmitting = false;
      this.savingNote = false;
      this.noteDraft = '';
      this.showDeleteConfirm = false;
      this.showPlaybackModePrompt = false;
      this.savingPlaybackMode = false;
      this.randomEpisode = null;
      this.editingBookPages = false;
      this.bookPagesDraft = null;
      this.editingBookDescription = false;
      this.bookDescriptionDraft = '';
      this.savingBookMeta = false;
      this.backdropFailed = false;
      this.posterFailed = false;
      this.translatedDescription = null;
      this.showOriginalDescription = false;
      this.translatingDescription = false;
      this.lastAttemptedTranslationKey = null;
      this.visibleChaptersLimit = 100;
      this.expandedVolumeKeys.clear();
      this.volumeVisibleLimits.clear();
      this.bulkUpdatingChapters = false;
      this.addingRelationIds.clear();
      this.addedRelationIds.clear();
      this.updatingDlcIds.clear();
      this.libraryStatusByExternalId.clear();
      this.libraryStatusByTypeTitle.clear();
      this.showListPanel = false;
      this.loadingLists = false;
      this.userLists = [];
      this.itemListIds.clear();
      this.togglingListIds.clear();
      this.newListTitle = '';
      this.creatingQuickList = false;
   }

   get categoryAccentColor(): string {
      const colors: Record<MediaType, string> = {
         game: '#818CF8',
         show: '#38BDF8',
         movie: '#F59E0B',
         anime: '#F472B6',
         book: '#34D399',
         manga: '#FB923C'
      };
      return this.item ? colors[this.item.type] || '#818CF8' : '#818CF8';
   }

   get hasExplicitBackdrop(): boolean {
      if (this.backdropFailed) return false;
      return Boolean(this.details?.backdrop_url || this.item?.backdrop_url);
   }

   get explicitBackdropUrl(): string | null {
      if (this.backdropFailed) return null;
      return this.details?.backdrop_url || this.item?.backdrop_url || null;
   }

   get coverBackdropUrl(): string | null {
      if (this.posterFailed) return null;
      return this.details?.cover_url || this.item?.cover_url || null;
   }

   get backdropImageUrl(): string | null {
      return this.explicitBackdropUrl || this.coverBackdropUrl;
   }

   get displayTotalProg(): number | null {
      const raw = this.item?.metadata?.total_prog || this.details?.metadata?.total_prog;
      const num = Number(raw);
      return Number.isFinite(num) && num > 0 ? num : null;
   }

   get posterImageUrl(): string {
      if (this.posterFailed) return 'assets/placeholder-portrait.svg';
      return this.details?.cover_url || this.item?.cover_url || 'assets/placeholder-portrait.svg';
   }

   get displayDescription(): string | null {
      return this.details?.description || this.item?.description || null;
   }

   get formattedVisibleDescription(): string {
      const raw = this.visibleDescription || '';
      if (!raw) return '';
      return raw
         .replace(/\*\*([^*]+)\*\*/g, '$1')
         .replace(/\*([^*]+)\*/g, '$1')
         .replace(/__([^_]+)__/g, '$1')
         .trim();
   }

   get visibleDescription(): string | null {
      const original = this.displayDescription;
      if (!original) return null;
      if (this.translatedDescription && !this.showOriginalDescription) {
         return this.translatedDescription;
      }
      return original;
   }

   get isShowingTranslatedDescription(): boolean {
      return Boolean(this.translatedDescription && !this.showOriginalDescription);
   }

   get canToggleTranslation(): boolean {
      const original = this.displayDescription;
      if (!original) return false;
      return Boolean(this.translatedDescription) || this.looksEnglish(original);
   }

   looksEnglish(text: string): boolean {
      const clean = text.replace(/<[^>]+>/g, ' ').trim();
      if (clean.length <= 40) return false;

      const spanishChars = clean.match(/[áéíóúüñÁÉÍÓÚÜÑ¿¡]/g) ?? [];
      if (spanishChars.length >= 2) return false;

      const lower = clean.toLowerCase();
      const spanishWords =
         lower.match(
            /\b(el|la|los|las|un|una|unos|unas|del|al|con|por|para|que|como|pero|sus|sin|sobre|entre|cuando|donde|mientras|después|antes|también|aunque|porque|desde|hasta|hacia|según|es|son|está|están|fue|fueron|tiene|tienen|esta|este|estos|estas|y|o)\b/g
         ) ?? [];

      const englishWords =
         lower.match(
            /\b(the|and|with|from|when|their|his|her|who|after|that|this|into|which|they|them|where|for|are|was|were|have|has|while|about|must|of|to|is|in|it|its|an|by|but)\b/g
         ) ?? [];

      if (spanishWords.length >= 3) return false;

      return englishWords.length >= 3 && englishWords.length > spanishWords.length * 2;
   }

   toggleDescriptionTranslation() {
      if (this.translatingDescription) return;
      if (this.translatedDescription) {
         this.showOriginalDescription = !this.showOriginalDescription;
         return;
      }
      if (this._item && this.displayDescription) {
         void this.translateDescription(this._item, this.displayDescription, true);
      }
   }

   private async maybeAutoTranslateDescription(item: UniversalMediaItem) {
      const raw = this.displayDescription;
      const cacheKey = raw?.trim();
      if (!cacheKey || this.lastAttemptedTranslationKey === cacheKey) return;

      const cached = MediaDetailModalComponent.translationCache.get(cacheKey);
      if (cached) {
         this.lastAttemptedTranslationKey = cacheKey;
         this.translatedDescription = cached;
         this.showOriginalDescription = false;
         this.translatingDescription = false;
         return;
      }

      if (!this.looksEnglish(cacheKey)) {
         this.lastAttemptedTranslationKey = cacheKey;
         this.translatedDescription = null;
         this.showOriginalDescription = false;
         return;
      }

      await this.translateDescription(item, raw!, false);
   }

   private async translateDescription(item: UniversalMediaItem, sourceText: string, force: boolean) {
      const cacheKey = sourceText.trim();
      if (!cacheKey) return;
      if (!force && this.lastAttemptedTranslationKey === cacheKey) return;

      const cached = MediaDetailModalComponent.translationCache.get(cacheKey);
      if (cached) {
         this.lastAttemptedTranslationKey = cacheKey;
         this.translatedDescription = cached;
         this.showOriginalDescription = false;
         this.translatingDescription = false;
         return;
      }

      this.lastAttemptedTranslationKey = cacheKey;
      this.translatedDescription = null;
      this.showOriginalDescription = false;
      this.translatingDescription = true;

      try {
         const { data: res, error }: any = await this.supabase.client.functions.invoke('translate-text', {
            body: { text: sourceText, target_lang: 'es' }
         });

         if (error) {
            console.error('Error al traducir descripción:', error);
            return;
         }

         const translatedRaw =
            res?.translatedText ??
            res?.translated_text ??
            res?.translation ??
            res?.text ??
            res?.data?.translatedText ??
            res?.data?.translated_text ??
            res?.data?.translation ??
            (typeof res?.data === 'string' ? res.data : null) ??
            (typeof res === 'string' ? res : null);

         const translated = typeof translatedRaw === 'string' ? translatedRaw.trim() : '';
         if (!translated) return;

         MediaDetailModalComponent.translationCache.set(cacheKey, translated);

         if (this._item !== item || (this.displayDescription ?? '').trim() !== cacheKey) {
            return;
         }

         this.translatedDescription = translated;
         this.showOriginalDescription = false;
      } catch (e) {
         console.error('Error invocando translate-text:', e);
      } finally {
         if (this._item === item && (this.displayDescription ?? '').trim() === cacheKey) {
            this.translatingDescription = false;
         }
      }
   }

   trackByFriendUsername(_: number, friend: FriendItemOpinion): string {
      return friend.username;
   }

   getFriendInitial(username: string): string {
      const clean = username?.trim();
      return clean ? clean.charAt(0).toUpperCase() : '?';
   }

   get displayOriginalTitle(): string | null {
      const orig = (this.details?.metadata?.original_title ?? this.item?.metadata?.original_title ?? '').trim();
      if (!orig) return null;
      const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
      return norm(orig) !== norm(this.item?.title || '') ? orig : null;
   }

   get displayRating(): number | null {
      const val = this.item?.tracking?.rating ?? this.details?.metadata?.rating ?? this.item?.metadata?.rating;
      return typeof val === 'number' && val > 0 ? val : null;
   }

   get releaseStatusText(): string | null {
      return this.details?.metadata?.release_status || this.item?.metadata?.release_status || null;
   }

   get watchProvidersEs(): WatchProvidersEs | null {
      if (!this.item || !['movie', 'show', 'anime'].includes(this.item.type)) {
         return null;
      }
      return (this.details?.watch_providers_es as WatchProvidersEs | null | undefined) ?? null;
   }

   get isInTheaters(): boolean {
      return this.watchProvidersEs?.in_theaters === true;
   }

   get isUpcomingInTheaters(): boolean {
      const wp = this.watchProvidersEs;
      if (!wp || wp.in_theaters || !wp.theatrical_release_date) return false;
      const parsed = this.parseDateValue(wp.theatrical_release_date);
      if (!parsed) return false;
      const now = new Date();
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      return parsed.getTime() > today.getTime();
   }

   get rentBuyProviders(): WatchProviderItem[] {
      const wp = this.watchProvidersEs;
      if (!wp) return [];
      const seen = new Set<number>();
      const combined: WatchProviderItem[] = [];
      for (const provider of [...(wp.rent ?? []), ...(wp.buy ?? [])]) {
         if (!provider || typeof provider.provider_id !== 'number' || seen.has(provider.provider_id)) {
            continue;
         }
         seen.add(provider.provider_id);
         combined.push(provider);
      }
      return combined;
   }

   get hasAnyStreamingOrPurchaseProviders(): boolean {
      const wp = this.watchProvidersEs;
      if (!wp) return false;
      return (
         (wp.flatrate?.length ?? 0) > 0 ||
         (wp.free?.length ?? 0) > 0 ||
         this.rentBuyProviders.length > 0
      );
   }

   get showWatchProvidersSection(): boolean {
      if (!this.watchProvidersEs) return false;
      return (
         this.isInTheaters ||
         this.isUpcomingInTheaters ||
         this.hasAnyStreamingOrPurchaseProviders
      );
   }

   trackByProviderId(_: number, provider: WatchProviderItem): number {
      return provider.provider_id;
   }

   trackByPlatformLinkId(_: number, link: PlatformLinkItem): number {
      return link.provider_id;
   }

   getProviderHref(provider: WatchProviderItem): string {
      return buildProviderUrl(provider, this.item?.title || '', this.watchProvidersEs?.link);
   }

   get randomEpisodePlatformLinks(): PlatformLinkItem[] {
      if (!this.item || !this.randomEpisode) return [];
      return getActionablePlatformLinks(this.watchProvidersEs, this.item.title, this.randomEpisode, 4);
   }

   get bookLinks(): BookLinkItem[] {
      if (!this.item || this.item.type !== 'book') return [];
      return getBookActionLinks(this.item.title, this.item.metadata?.creator, this.bookIsbn);
   }

   get bookPublisher(): string | null {
      return this.details?.metadata?.publisher ?? this.item?.metadata?.publisher ?? null;
   }

   get bookIsbn(): string | null {
      return this.details?.metadata?.isbn ?? this.item?.metadata?.isbn ?? null;
   }

   get bookYear(): number | string | null {
      const rel = this.details?.metadata?.release_date;
      if (rel) {
         const match = String(rel).match(/\d{4}/);
         if (match) return match[0];
      }
      return this.item?.metadata?.year ?? null;
   }

   get bookGenres(): string[] {
      const list = this.details?.metadata?.genres ?? this.item?.metadata?.genres ?? [];
      if (!Array.isArray(list)) return [];
      return list
         .map((g: string) =>
            String(g || '')
               .replace(/^(?:series|genre|subject|type|collection):/i, '')
               .trim()
         )
         .filter(Boolean)
         .slice(0, 4);
   }

   get bookProgressPercent(): number {
      const total = Number(this.displayTotalProg) || 0;
      const cur = Number(this.item?.tracking?.progress) || 0;
      if (total <= 0) return 0;
      return Math.min(100, Math.max(0, Math.round((cur / total) * 100)));
   }

   startEditBookPages() {
      this.bookPagesDraft = Number(this.displayTotalProg) > 0 ? Number(this.displayTotalProg) : null;
      this.editingBookPages = true;
   }

   async saveManualBookPages() {
      if (!this.item || this.item.type !== 'book') return;
      const pages = Number(this.bookPagesDraft);
      if (!Number.isFinite(pages) || pages <= 0) {
         this.toast.error('Introduce un número de páginas válido');
         return;
      }

      const externalId = this.item.external_id || this.item.id;
      this.savingBookMeta = true;
      try {
         const { error } = await this.mediaService.updateCatalogBookMetaByExternalId(externalId, {
            total_pages: Math.round(pages)
         });
         if (error) throw error;
         this.item.metadata.total_prog = Math.round(pages);
         if (this.details?.metadata) {
            this.details.metadata.total_prog = Math.round(pages);
            this.details.metadata.pages = Math.round(pages);
         }
         this.editingBookPages = false;
         this.toast.success(`Total de páginas actualizado a ${Math.round(pages)}`);
         this.statusUpdated.emit();
      } catch (e) {
         console.error('Error saving book pages:', e);
         this.toast.error('No se pudo actualizar el total de páginas');
      } finally {
         this.savingBookMeta = false;
      }
   }

   startEditBookDescription() {
      this.bookDescriptionDraft = this.visibleDescription || '';
      this.editingBookDescription = true;
   }

   async saveManualBookDescription() {
      if (!this.item || this.item.type !== 'book') return;
      const desc = this.bookDescriptionDraft.trim();
      if (!desc) {
         this.editingBookDescription = false;
         return;
      }
      const externalId = this.item.external_id || this.item.id;
      this.savingBookMeta = true;
      try {
         const { error } = await this.mediaService.updateCatalogBookMetaByExternalId(externalId, {
            description: desc
         });
         if (error) throw error;
         this.item.description = desc;
         if (this.details) this.details.description = desc;
         this.translatedDescription = null;
         this.editingBookDescription = false;
         this.toast.success('Sinopsis guardada');
         this.statusUpdated.emit();
      } catch (e) {
         console.error('Error saving book description:', e);
         this.toast.error('No se pudo guardar la sinopsis');
      } finally {
         this.savingBookMeta = false;
      }
   }

   async incrementBookPages(delta: number) {
      if (!this.item?.tracking?.id) return;
      const current = Number(this.item.tracking.progress) || 0;
      const total = Number(this.displayTotalProg) || 0;
      const next = total > 0 ? Math.min(current + delta, total) : current + delta;
      const updates: any = { progress: next };
      if (this.item.tracking.status === 'pending' && next > 0) {
         updates.status = total > 0 && next >= total ? 'completed' : 'watching';
      } else if (total > 0 && next >= total) {
         updates.status = 'completed';
      }
      const { error } = await this.mediaService.updateTracking(this.item.tracking.id, updates);
      if (!error) {
         this.item.tracking.progress = next;
         if (updates.status) this.item.tracking.status = updates.status;
         this.statusUpdated.emit();
      }
   }

   async onBookPercentChange(event: Event) {
      if (!this.item?.tracking?.id) return;
      const total = Number(this.displayTotalProg) || 0;
      if (total <= 0) return;
      const pct = Number((event.target as HTMLInputElement).value);
      const nextPages = Math.round((pct / 100) * total);
      const updates: any = { progress: nextPages };
      if (pct >= 100) updates.status = 'completed';
      else if (pct > 0 && this.item.tracking.status === 'pending') updates.status = 'watching';

      const { error } = await this.mediaService.updateTracking(this.item.tracking.id, updates);
      if (!error) {
         this.item.tracking.progress = nextPages;
         if (updates.status) this.item.tracking.status = updates.status;
         this.statusUpdated.emit();
      }
   }

   get canPickRandomEpisode(): boolean {
      if (!this.item || (this.item.type !== 'show' && this.item.type !== 'anime')) return false;
      const seasons = Array.isArray(this.details?.seasons) ? this.details.seasons : [];
      if (seasons.some((s: any) => (s.season_number ?? 0) > 0 && ((s.episode_count ?? 0) > 0 || (s.episodes?.length ?? 0) > 0))) {
         return true;
      }
      return (this.displayTotalProg ?? 0) > 1;
   }

   async setPlaybackMode(mode: PlaybackMode) {
      if (!this.item?.tracking?.id || this.savingPlaybackMode) return;
      if ((this.item.tracking.playback_mode || 'sequential') === mode) return;

      this.savingPlaybackMode = true;
      try {
         const { error } = await this.mediaService.updateTracking(this.item.tracking.id, { playback_mode: mode });
         if (error) throw error;
         this.item.tracking.playback_mode = mode;
         this.toast.success(
            mode === 'random'
               ? 'Modo episódico activado (episodios aleatorios)'
               : 'Modo correlativo activado (en orden)'
         );
         this.statusUpdated.emit();
      } catch (e) {
         console.error('Error updating playback mode:', e);
         this.toast.error('No se pudo cambiar el modo de visionado.');
      } finally {
         this.savingPlaybackMode = false;
      }
   }

   async choosePromptPlaybackMode(mode: PlaybackMode) {
      this.showPlaybackModePrompt = false;
      if (mode === 'random') {
         await this.setPlaybackMode('random');
      }
   }

   pickRandomEpisode() {
      if (!this.item) return;

      const rawSeasons = Array.isArray(this.details?.seasons) ? this.details.seasons : [];
      const validSeasons = rawSeasons.filter(
         (s: any) => (s.season_number ?? 0) > 0 && ((s.episode_count ?? 0) > 0 || (s.episodes?.length ?? 0) > 0)
      );

      const candidates: EpisodeSuggestion[] = [];
      for (const s of validSeasons) {
         const seasonNum = Number(s.season_number);
         if (Array.isArray(s.episodes) && s.episodes.length > 0) {
            for (const ep of s.episodes) {
               candidates.push({
                  season_number: seasonNum,
                  episode_number: Number(ep.episode_number),
                  title: ep.name || ep.title || null,
                  overview: ep.overview || null,
                  runtime: ep.runtime || null,
                  is_random: true
               });
            }
         } else {
            const count = Number(s.episode_count) || 0;
            for (let epNum = 1; epNum <= count; epNum++) {
               candidates.push({
                  season_number: seasonNum,
                  episode_number: epNum,
                  title: null,
                  overview: null,
                  runtime: null,
                  is_random: true
               });
            }
         }
      }

      if (candidates.length === 0) {
         const total = Number(this.displayTotalProg) || 0;
         if (total <= 0) return;
         for (let epNum = 1; epNum <= total; epNum++) {
            candidates.push({
               season_number: 1,
               episode_number: epNum,
               title: null,
               overview: null,
               runtime: null,
               is_random: true
            });
         }
      }

      const prevKey = this.randomEpisode
         ? `${this.randomEpisode.season_number}-${this.randomEpisode.episode_number}`
         : null;
      const pool = candidates.length > 1 && prevKey
         ? candidates.filter(c => `${c.season_number}-${c.episode_number}` !== prevKey)
         : candidates;
      this.randomEpisode = pool[Math.floor(Math.random() * pool.length)];
   }

   private parseDateValue(dateStr: string): Date | null {
      const isoDateMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr.trim());
      const parsed = isoDateMatch
         ? new Date(Number(isoDateMatch[1]), Number(isoDateMatch[2]) - 1, Number(isoDateMatch[3]))
         : new Date(dateStr);
      return Number.isNaN(parsed.getTime()) ? null : parsed;
   }

   formatWatchReleaseDate(dateStr: string | null | undefined): string {
      if (!dateStr) return '';
      const parsed = this.parseDateValue(dateStr);
      if (!parsed) return dateStr.slice(0, 10);
      return parsed.toLocaleDateString('es-ES', {
         day: 'numeric',
         month: 'long',
         year: 'numeric'
      });
   }

   get showManualProgressInput(): boolean {
      if (!this.item?.tracking) return false;
      if (this.item.type === 'show' || this.item.type === 'anime') return false;
      if (this.item.type === 'manga' && this.chapters.length > 0) return false;
      return true;
   }

   get hasNoteChanged(): boolean {
      const saved = (this.item?.tracking?.notes ?? '').trim();
      return this.noteDraft.trim() !== saved;
   }

   get visibleChapters(): MediaChapter[] {
      return this.chapters.slice(0, this.visibleChaptersLimit);
   }

   get readChaptersCount(): number {
      return this.chapters.filter((ch) => ch.read).length;
   }

   get bookChaptersProgressPercent(): number {
      if (this.chapters.length === 0) return 0;
      return Math.round((this.readChaptersCount / this.chapters.length) * 100);
   }

   onBackdropError() {
      this.backdropFailed = true;
   }

   onPosterError() {
      this.posterFailed = true;
   }

   showMoreChapters() {
      this.visibleChaptersLimit += 100;
   }

   trackByChapterId(_: number, ch: MediaChapter): string {
      return ch.id;
   }

   trackByVolumeKey(_: number, vol: MangaVolumeGroup): string {
      return vol.key;
   }

   isVolumeExpanded(key: string): boolean {
      return this.expandedVolumeKeys.has(key);
   }

   toggleVolume(key: string) {
      if (this.expandedVolumeKeys.has(key)) {
         this.expandedVolumeKeys.delete(key);
      } else {
         this.expandedVolumeKeys.add(key);
      }
   }

   getVisibleVolumeChapters(vol: MangaVolumeGroup): MediaChapter[] {
      const limit = this.volumeVisibleLimits.get(vol.key) ?? this.defaultVolumeChaptersLimit;
      return vol.chapters.slice(0, limit);
   }

   hasMoreVolumeChapters(vol: MangaVolumeGroup): boolean {
      const limit = this.volumeVisibleLimits.get(vol.key) ?? this.defaultVolumeChaptersLimit;
      return vol.chapters.length > limit;
   }

   remainingVolumeChaptersCount(vol: MangaVolumeGroup): number {
      const limit = this.volumeVisibleLimits.get(vol.key) ?? this.defaultVolumeChaptersLimit;
      return Math.max(0, vol.chapters.length - limit);
   }

   showMoreVolumeChapters(volKey: string) {
      const current = this.volumeVisibleLimits.get(volKey) ?? this.defaultVolumeChaptersLimit;
      this.volumeVisibleLimits.set(volKey, current + 100);
   }

   formatChapterNumber(num: number): string {
      if (!Number.isFinite(num)) return String(num);
      return Number.isInteger(num) ? String(num) : String(num);
   }

   formatChapterDate(dateStr: string | null | undefined): string {
      if (!dateStr) return '';
      const isoDateMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr);
      const parsed = isoDateMatch
         ? new Date(Number(isoDateMatch[1]), Number(isoDateMatch[2]) - 1, Number(isoDateMatch[3]))
         : new Date(dateStr);

      if (Number.isNaN(parsed.getTime())) return dateStr.slice(0, 10);
      return parsed.toLocaleDateString('es-ES', {
         day: '2-digit',
         month: 'short',
         year: 'numeric'
      });
   }

   private buildMangaVolumeGroups(autoExpandInitial = false) {
      const grouped = new Map<number | null, MediaChapter[]>();

      for (const ch of this.chapters) {
         const vol =
            ch.volume_number !== null &&
            ch.volume_number !== undefined &&
            Number.isFinite(Number(ch.volume_number))
               ? Number(ch.volume_number)
               : null;
         const bucket = grouped.get(vol);
         if (bucket) {
            bucket.push(ch);
         } else {
            grouped.set(vol, [ch]);
         }
      }

      const sortedKeys = Array.from(grouped.keys()).sort((a, b) => {
         if (a === null && b === null) return 0;
         if (a === null) return 1;
         if (b === null) return -1;
         return a - b;
      });

      this.mangaVolumeGroups = sortedKeys.map((volNum) => {
         const groupChapters = grouped.get(volNum) || [];
         const readCount = groupChapters.filter((c) => c.read).length;
         const totalCount = groupChapters.length;
         return {
            key: volNum === null ? 'vol-none' : `vol-${volNum}`,
            volumeNumber: volNum,
            label: volNum === null ? 'Sin volumen' : `Volumen ${volNum}`,
            chapters: groupChapters,
            readCount,
            totalCount,
            progressPercent: totalCount > 0 ? Math.round((readCount / totalCount) * 100) : 0,
            allRead: totalCount > 0 && readCount === totalCount
         };
      });

      if (autoExpandInitial) {
         this.expandedVolumeKeys.clear();
         this.volumeVisibleLimits.clear();
         if (this.mangaVolumeGroups.length === 1) {
            this.expandedVolumeKeys.add(this.mangaVolumeGroups[0].key);
         } else {
            const firstUnread = this.mangaVolumeGroups.find((g) => !g.allRead);
            if (firstUnread) {
               this.expandedVolumeKeys.add(firstUnread.key);
            }
         }
      }
   }

   private refreshMangaVolumeGroups() {
      if (this.item?.type !== 'manga' || this.mangaVolumeGroups.length === 0) return;
      for (const vol of this.mangaVolumeGroups) {
         const readCount = vol.chapters.filter((c) => c.read).length;
         const totalCount = vol.chapters.length;
         vol.readCount = readCount;
         vol.totalCount = totalCount;
         vol.progressPercent = totalCount > 0 ? Math.round((readCount / totalCount) * 100) : 0;
         vol.allRead = totalCount > 0 && readCount === totalCount;
      }
   }

   getTypeLabel(type: MediaType): string {
      const labels: Record<MediaType, string> = {
         game: 'Videojuego',
         show: 'Serie',
         movie: 'Película',
         anime: 'Anime',
         book: 'Libro',
         manga: 'Manga'
      };
      return labels[type] || type;
   }

   getProgressLabel(type: MediaType): string {
      const labels: Record<MediaType, string> = {
         game: 'Tiempo Estimado',
         show: 'Episodios',
         anime: 'Episodios',
         movie: 'Duración',
         book: 'Páginas',
         manga: 'Capítulos'
      };
      return labels[type] || 'Total';
   }

   getProgressUnit(type: MediaType): string {
      const units: Record<MediaType, string> = {
         game: 'h',
         show: 'eps',
         anime: 'eps',
         movie: 'min',
         book: 'págs',
         manga: 'caps'
      };
      return units[type] || '';
   }

   getActiveStatusLabel(_type?: MediaType): string {
      return 'En curso';
   }

   getTrackingStatusLabel(status: MediaStatus, _type?: MediaType): string {
      switch (status) {
         case 'watching': return 'En curso';
         case 'completed': return 'Completado';
         case 'dropped': return 'Abandonado';
         default: return 'Pendiente';
      }
   }

   getTrackingStatusBadgeClass(status: MediaStatus): string {
      switch (status) {
         case 'watching': return 'bg-sky-500/15 text-sky-300 border-sky-500/30';
         case 'completed': return 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30';
         case 'dropped': return 'bg-rose-500/15 text-rose-300 border-rose-500/30';
         default: return 'bg-amber-500/15 text-amber-300 border-amber-500/30';
      }
   }

   getDlcTypeLabel(dlcType: DlcType): string {
      if (dlcType === 'expansion') return 'Expansión';
      if (dlcType === 'season_pass') return 'Season Pass';
      return 'DLC';
   }

   getRelationLabel(relType: RelationType): string {
      const labels: Record<RelationType, string> = {
         sequel: 'Secuela',
         prequel: 'Precuela',
         spinoff: 'Spin-off',
         adaptation: 'Adaptación',
         remake: 'Remake',
         same_franchise: 'Franquicia',
         recommendation: 'Relacionado'
      };
      return labels[relType] || 'Relacionado';
   }

   async toggleTrack() {
      if (!this.item || this.isSubmitting) return;

      const { data: { session } } = await this.supabase.client.auth.getSession();
      if (!session?.user) {
         this.toast.info('Por favor inicia sesión para guardar.');
         return;
      }

      if (this.item.tracking) {
         this.showDeleteConfirm = true;
         return;
      }

      this.isSubmitting = true;
      try {
         const itemToTrack: UniversalMediaItem = {
            ...this.item,
            backdrop_url: this.details?.backdrop_url ?? this.item.backdrop_url ?? null,
            description: this.details?.description ?? this.item.description ?? null,
            metadata: {
               ...this.item.metadata,
               total_prog: this.details?.metadata?.total_prog ?? this.item.metadata?.total_prog ?? 0,
               total_volumes: this.details?.metadata?.volumes ?? this.item.metadata?.total_volumes ?? null
            }
         };

         const res = await this.mediaService.trackItem(session.user.id, itemToTrack);
         const trackingId = res?.data?.tracking_id;
         const catalogId = res?.data?.catalog_id;

         if (res?.error || !trackingId) {
            throw res?.error || new Error('No se recibió tracking_id');
         }

         this.item.tracking = {
            id: trackingId,
            status: 'pending',
            progress: 0,
            rating: null,
            notes: null,
            playback_mode: 'sequential'
         };
         this.noteDraft = '';

         this.toast.success(`${this.item.title} añadido a tu biblioteca`);
         this.statusUpdated.emit();

         // Detectar si la serie es candidata a verse de forma episódica / aleatoria
         const detection = detectEpisodicSeries(
            this.item.type,
            this.item.title,
            this.details?.metadata?.original_title ?? this.item.metadata?.original_title ?? null,
            this.details?.metadata?.genres ?? null
         );
         if (detection.classification === 'episodic') {
            this.showPlaybackModePrompt = true;
         }

         // Sincronizar detalle en catálogo si es show/anime/manga/book/game para activar checklist/DLCs
         if (catalogId && ['show', 'anime', 'manga', 'book', 'game'].includes(this.item.type)) {
            if (this.item.type === 'book') {
               MediaDetailModalComponent.attemptedBookSyncIds.add(catalogId);
            }
            await this.invokeCatalogSync(this.item.type, catalogId, this.item.external_id || this.item.id);
            await this.loadDetails(this.item);
         }
      } catch (e) {
         console.error('Error al añadir a biblioteca:', e);
         this.toast.error('Error al añadir a la biblioteca.');
      } finally {
         this.isSubmitting = false;
      }
   }

   async confirmDelete() {
      if (!this.item?.tracking || this.isSubmitting) return;

      this.isSubmitting = true;
      try {
         const { error } = await this.mediaService.deleteTracking(this.item.tracking.id);
         if (error) throw error;

         this.toast.success('Eliminado de la biblioteca');
         if (this.item) this.item.tracking = null;
         this.showDeleteConfirm = false;
         this.statusUpdated.emit();
         this.close.emit();
      } catch (e) {
         console.error('Error al eliminar:', e);
         this.toast.error('Error al eliminar');
         this.showDeleteConfirm = false;
      } finally {
         this.isSubmitting = false;
      }
   }

   cancelDelete() {
      this.showDeleteConfirm = false;
   }

   private async enrichTrackedBookFromRemote(item: UniversalMediaItem) {
      const externalId = item.external_id || item.id;
      try {
         const remoteData = await this.fetchMediaDetails('book', externalId);
         if (!remoteData || this._item !== item) return;

         this.details = this.details
            ? {
                 ...this.details,
                 description: this.details.description || remoteData.description,
                 cover_url: this.details.cover_url || remoteData.cover_url,
                 metadata: {
                    ...remoteData.metadata,
                    ...this.details.metadata,
                    publisher: this.details.metadata?.publisher || remoteData.metadata?.publisher || null,
                    isbn: this.details.metadata?.isbn || remoteData.metadata?.isbn || null,
                    release_date: this.details.metadata?.release_date || remoteData.metadata?.release_date || null,
                    genres: (this.details.metadata?.genres?.length ? this.details.metadata.genres : remoteData.metadata?.genres) || [],
                    total_prog: Number(this.details.metadata?.total_prog) > 0
                       ? this.details.metadata.total_prog
                       : (remoteData.metadata?.total_prog ?? 0),
                    pages: Number(this.details.metadata?.pages) > 0
                       ? this.details.metadata.pages
                       : (remoteData.metadata?.pages ?? null),
                 }
              }
            : remoteData;

         const dbUpdates: {
            description?: string | null;
            total_pages?: number | null;
            isbn?: string | null;
            publisher?: string | null;
            publish_year?: number | null;
            genres?: string[] | null;
         } = {};

         if (!item.description && remoteData.description) {
            item.description = remoteData.description;
            dbUpdates.description = remoteData.description;
            void this.maybeAutoTranslateDescription(item);
         }
         if (!(Number(item.metadata?.total_prog) > 0) && Number(remoteData.metadata?.total_prog) > 0) {
            const p = Math.round(Number(remoteData.metadata.total_prog));
            item.metadata.total_prog = p;
            dbUpdates.total_pages = p;
         }
         if (remoteData.metadata?.isbn && !item.metadata?.isbn) {
            item.metadata.isbn = remoteData.metadata.isbn;
            dbUpdates.isbn = remoteData.metadata.isbn;
         }
         if (remoteData.metadata?.publisher && !item.metadata?.publisher) {
            item.metadata.publisher = remoteData.metadata.publisher;
            dbUpdates.publisher = remoteData.metadata.publisher;
         }
         if (remoteData.metadata?.release_date && !item.metadata?.year) {
            const yMatch = String(remoteData.metadata.release_date).match(/\d{4}/);
            if (yMatch) {
               const y = Number(yMatch[0]);
               item.metadata.year = y;
               dbUpdates.publish_year = y;
            }
         }
         if (Array.isArray(remoteData.metadata?.genres) && remoteData.metadata.genres.length > 0 && !item.metadata?.genres?.length) {
            item.metadata.genres = remoteData.metadata.genres;
            dbUpdates.genres = remoteData.metadata.genres;
         }

         if (this.relations.length === 0 && Array.isArray(remoteData.relations) && remoteData.relations.length > 0) {
            this.relations = remoteData.relations;
         }

         if (Object.keys(dbUpdates).length > 0) {
            await this.mediaService.updateCatalogBookMetaByExternalId(externalId, dbUpdates);
         }
      } catch (e) {
         console.warn('Could not enrich tracked book from remote:', e);
      }
   }

   async loadDetails(item: UniversalMediaItem) {
      this.loadingDetails = true;
      this.details = null;
      this.dlcs = [];
      this.chapters = [];
      this.mangaVolumeGroups = [];
      this.expandedVolumeKeys.clear();
      this.volumeVisibleLimits.clear();
      this.relations = [];

      try {
         const libraryPromise = this.loadUserLibraryMap(item);
         if (item.tracking) {
            const dbData = await this.loadDetailsFromDB(item);
            if (dbData) {
               await libraryPromise;
               if (this._item !== item) return;
               this.details = dbData;
               void this.maybeAutoTranslateDescription(item);
               this.loadingDetails = false;

               // Enrich tracked books that are missing editorial metadata or saga relations
               if (item.type === 'book') {
                  const needsBookEnrich =
                     !this.bookPublisher ||
                     !this.bookIsbn ||
                     !(Number(this.displayTotalProg) > 0) ||
                     !this.visibleDescription ||
                     this.relations.length === 0;
                  if (needsBookEnrich) {
                     void this.enrichTrackedBookFromRemote(item);
                  }
               }
               return;
            }
         }

         const [remoteData] = await Promise.all([
            this.fetchMediaDetails(item.type, item.external_id || item.id),
            libraryPromise
         ]);
         if (this._item !== item) return;
         if (remoteData) {
            this.applyRemoteMetadata(item, remoteData);
            this.details = remoteData;
            void this.maybeAutoTranslateDescription(item);
         }
      } catch (e) {
         console.error('Error al cargar detalles:', e);
      } finally {
         if (this._item === item) {
            this.loadingDetails = false;
         }
      }
   }

   private async loadUserLibraryMap(targetItem: UniversalMediaItem) {
      this.libraryStatusByExternalId.clear();
      this.libraryStatusByTypeTitle.clear();

      try {
         const { data: { session } } = await this.supabase.client.auth.getSession();
         const userId = session?.user?.id ?? null;
         this.currentUserId = userId;
         this.hasSession = Boolean(userId);
         if (!userId) return;

         const extId = String(targetItem.external_id || targetItem.id || '');
         if (extId) {
            void this.loadFriendsOpinions(targetItem, userId, extId);
         }

         const [library, listIds] = await Promise.all([
            this.mediaService.getLibrary(userId),
            extId ? this.listsService.getListIdsForItem(userId, extId) : Promise.resolve(new Set<string>())
         ]);

         this.itemListIds = listIds;

         for (const libItem of library) {
            const status = libItem.tracking?.status;
            if (!status) continue;

            if (libItem.external_id) {
               this.libraryStatusByExternalId.set(String(libItem.external_id).trim(), status);
            }
            const typeTitleKey = this.buildTypeTitleKey(libItem.type, libItem.title);
            if (typeTitleKey) {
               this.libraryStatusByTypeTitle.set(typeTitleKey, status);
            }
         }
      } catch (e) {
         console.error('Error al cargar biblioteca para relaciones:', e);
      }
   }

   private async loadFriendsOpinions(targetItem: UniversalMediaItem, userId: string, externalId: string) {
      if (!userId || !externalId) return;

      this.loadingFriendsOpinions = true;
      try {
         const opinions = await this.socialService.getFriendsOpinionsForItem(
            userId,
            targetItem.type,
            externalId
         );
         if (this._item !== targetItem) return;
         this.friendsOpinions = opinions;
      } catch (e) {
         console.error('Error al cargar opiniones de amigos:', e);
      } finally {
         if (this._item === targetItem) {
            this.loadingFriendsOpinions = false;
         }
      }
   }

   private get itemExternalId(): string {
      if (!this.item) return '';
      return String(this.item.external_id || this.item.id);
   }

   getListVisibilityLabel(visibility: ListVisibility): string {
      switch (visibility) {
         case 'public': return 'Pública';
         case 'friends': return 'Solo amigos';
         case 'private': return 'Privada';
      }
   }

   toggleListPanel() {
      if (!this.hasSession || !this.currentUserId) return;
      this.showListPanel = !this.showListPanel;
      if (this.showListPanel) {
         void this.loadListsForPanel();
      }
   }

   private async loadListsForPanel() {
      if (!this.currentUserId || !this.item) return;

      this.loadingLists = true;
      try {
         const extId = this.itemExternalId;
         const [lists, activeIds] = await Promise.all([
            this.listsService.getMyLists(this.currentUserId),
            this.listsService.getListIdsForItem(this.currentUserId, extId)
         ]);
         this.userLists = lists;
         this.itemListIds = activeIds;
      } catch (e) {
         console.error('Error al cargar listas en modal:', e);
         this.toast.error('No se pudieron cargar tus listas');
      } finally {
         this.loadingLists = false;
      }
   }

   async toggleItemInList(list: CustomList) {
      if (!this.item || this.togglingListIds.has(list.id)) return;

      const extId = this.itemExternalId;
      const wasInList = this.itemListIds.has(list.id);

      this.togglingListIds.add(list.id);

      if (wasInList) {
         this.itemListIds.delete(list.id);
         try {
            const { error } = await this.listsService.removeItemFromList(list.id, extId);
            if (error) throw error;

            list.items = (list.items ?? []).filter(i => i.external_id !== extId);
            this.listsUpdated.emit();
            this.toast.success(`Quitado de "${list.title}"`);
         } catch (e) {
            console.error('Error al quitar de la lista:', e);
            this.itemListIds.add(list.id);
            this.toast.error('No se pudo quitar de la lista');
         } finally {
            this.togglingListIds.delete(list.id);
         }
         return;
      }

      this.itemListIds.add(list.id);
      try {
         const { data: added, error } = await this.listsService.addItemToList(list.id, {
            media_type: this.item.type,
            external_id: extId,
            title: this.item.title,
            cover_url: this.item.cover_url ?? null
         });
         if (error) throw error;

         if (added) {
            const currentItems = list.items ?? [];
            if (!currentItems.some(i => i.external_id === extId)) {
               list.items = [...currentItems, added];
            }
         }
         this.listsUpdated.emit();
         this.toast.success(`Añadido a "${list.title}"`);
      } catch (e) {
         console.error('Error al añadir a la lista:', e);
         this.itemListIds.delete(list.id);
         this.toast.error('No se pudo añadir a la lista');
      } finally {
         this.togglingListIds.delete(list.id);
      }
   }

   async quickCreateAndAdd() {
      const title = this.newListTitle.trim();
      if (!title || !this.item || !this.currentUserId || this.creatingQuickList) return;

      this.creatingQuickList = true;
      try {
         const created = await this.listsService.createList(this.currentUserId, {
            title,
            visibility: 'public'
         });
         if (!created) {
            this.toast.error('No se pudo crear la lista');
            return;
         }

         const extId = this.itemExternalId;
         const { data: added, error } = await this.listsService.addItemToList(created.id, {
            media_type: this.item.type,
            external_id: extId,
            title: this.item.title,
            cover_url: this.item.cover_url ?? null
         });

         if (error) {
            this.userLists = [created, ...this.userLists];
            this.newListTitle = '';
            this.listsUpdated.emit();
            this.toast.error('Lista creada, pero no se pudo añadir la obra');
            return;
         }

         created.items = added ? [added] : [];
         this.userLists = [created, ...this.userLists];
         this.itemListIds.add(created.id);
         this.newListTitle = '';
         this.listsUpdated.emit();
         this.toast.success(`Lista "${created.title}" creada y obra añadida`);
      } catch (e) {
         console.error('Error al crear lista rápida:', e);
         this.toast.error('No se pudo crear la lista');
      } finally {
         this.creatingQuickList = false;
      }
   }

   private buildTypeTitleKey(type: MediaType | undefined, title: string | undefined | null): string {
      if (!type || !title) return '';
      return `${type}:${title.trim().toLowerCase()}`;
   }

   getRelationStatus(rel: MediaRelation): MediaStatus | null {
      const extId = rel.external_id ? String(rel.external_id).trim() : '';
      if (extId && this.libraryStatusByExternalId.has(extId)) {
         return this.libraryStatusByExternalId.get(extId)!;
      }
      const typeTitleKey = this.buildTypeTitleKey(rel.type, rel.title);
      if (typeTitleKey && this.libraryStatusByTypeTitle.has(typeTitleKey)) {
         return this.libraryStatusByTypeTitle.get(typeTitleKey)!;
      }
      if (extId && this.addedRelationIds.has(extId)) {
         return 'pending';
      }
      return null;
   }

   private async fetchMediaDetails(type: MediaType, externalId: string, seasonNumber?: number): Promise<any> {
      const body: Record<string, unknown> = { type, external_id: externalId };
      if (seasonNumber !== undefined) {
         body['season_number'] = seasonNumber;
      }

      try {
         const { data: res, error }: any = await this.supabase.client.functions.invoke('media-details', {
            body
         });

         if (error) {
            console.error('Error al invocar media-details:', error);
            return null;
         }

         // La Edge Function media-details devuelve { data: { ... } }
         return res?.data ?? null;
      } catch (e) {
         console.error('Error al invocar media-details:', e);
         return null;
      }
   }

   private applyRemoteMetadata(item: UniversalMediaItem, remoteData: any) {
      if (remoteData.backdrop_url && !item.backdrop_url) {
         item.backdrop_url = remoteData.backdrop_url;
      }
      if (remoteData.description && !item.description) {
         item.description = remoteData.description;
      }
      if (item.metadata) {
         if (remoteData.metadata?.total_prog) {
            item.metadata.total_prog = remoteData.metadata.total_prog;
         }
         if (remoteData.metadata?.extra_info) {
            item.metadata.extra_info = remoteData.metadata.extra_info;
         }
         if (remoteData.metadata?.volumes && !item.metadata.total_volumes) {
            item.metadata.total_volumes = remoteData.metadata.volumes;
         }
         if (remoteData.metadata?.release_status && !item.metadata.release_status) {
            item.metadata.release_status = remoteData.metadata.release_status;
         }
      }

      if ((item.type === 'show' || item.type === 'anime') && Array.isArray(remoteData.seasons)) {
         remoteData.seasons.forEach((s: any) => (s.expanded = false));
      }

      if (Array.isArray(remoteData.dlcs)) {
         this.dlcs = remoteData.dlcs;
      }

      if (Array.isArray(remoteData.relations)) {
         this.relations = remoteData.relations;
      }
   }

   private async invokeCatalogSync(type: MediaType, catalogId: string, externalId: string) {
      const payload: Record<string, string> = {
         external_id: externalId,
         type
      };

      if (type === 'show' || type === 'anime') {
         payload['show_id'] = catalogId;
         payload['provider'] = type === 'anime' ? 'anilist' : 'tmdb';
      } else if (type === 'manga') {
         payload['book_id'] = catalogId;
         payload['provider'] = 'anilist';
      } else if (type === 'book') {
         payload['book_id'] = catalogId;
      } else if (type === 'game') {
         payload['game_id'] = catalogId;
         payload['provider'] = 'igdb';
      }

      try {
         await this.supabase.client.functions.invoke('sync-show-details', { body: payload });
      } catch (e) {
         console.error('Error sincronizando catálogo:', e);
      }
   }

   private async loadDetailsFromDB(item: UniversalMediaItem): Promise<any> {
      const trackingId = item.tracking?.id;
      if (!trackingId) return null;

      const userId = (await this.supabase.client.auth.getSession()).data.session?.user?.id;
      if (!userId) return null;

      const extId = item.external_id || item.id;

      // 1. Shows & Anime
      if (item.type === 'show' || item.type === 'anime') {
         const remotePromise = this.fetchMediaDetails(item.type, extId);
         const { data: trackData } = await this.supabase.client
            .from('user_media_items')
            .select('show_id, show:catalog_shows(total_seasons, total_episodes, backdrop_url, description, release_status)')
            .eq('id', trackingId)
            .single();

         const showId = trackData?.show_id;
         if (!showId) return null;
         const showMeta = trackData.show as any;

         let seasons = await this.fetchSeasonsFromDB(showId);
         if (!seasons || seasons.length === 0) {
            await this.invokeCatalogSync(item.type, showId, extId);
            seasons = await this.fetchSeasonsFromDB(showId);
         }

         const [dbRelations, remote] = await Promise.all([
            this.mediaService.getMediaRelations(extId),
            remotePromise
         ]);
         this.relations = dbRelations;
         if (this.relations.length === 0 && remote?.relations) {
            this.relations = remote.relations;
         }
         if (remote?.backdrop_url && !showMeta?.backdrop_url) {
            item.backdrop_url = remote.backdrop_url;
         }

         if (!seasons || seasons.length === 0) {
            return {
               show_id: showId,
               backdrop_url: showMeta?.backdrop_url ?? item.backdrop_url ?? null,
               description: showMeta?.description ?? item.description ?? null,
               metadata: { release_status: showMeta?.release_status ?? null },
               watch_providers_es: remote?.watch_providers_es ?? null,
               seasons: []
            };
         }

         return {
            show_id: showId,
            backdrop_url: showMeta?.backdrop_url ?? item.backdrop_url ?? null,
            description: showMeta?.description ?? item.description ?? null,
            metadata: { release_status: showMeta?.release_status ?? null },
            watch_providers_es: remote?.watch_providers_es ?? null,
            number_of_seasons: showMeta?.total_seasons ?? seasons.length,
            number_of_episodes: showMeta?.total_episodes ?? item.metadata.total_prog,
            seasons: seasons.map((s: any) => ({
               id: s.id,
               show_id: showId,
               name: s.title,
               season_number: s.season_number,
               episode_count: s.episode_count,
               expanded: false,
               episodes: (s.episodes || [])
                  .map((e: any) => {
                     const userEp = e.user_episodes?.[0];
                     const thumbnail = e.still_path
                        ? `https://image.tmdb.org/t/p/w185${e.still_path}`
                        : (item.cover_url || null);
                     return {
                        id: e.id,
                        show_id: e.show_id || showId,
                        episode_number: e.episode_number,
                        title: e.title,
                        watched: !!userEp?.watched,
                        user_episode_id: userEp?.id,
                        thumbnail
                     };
                  })
                  .sort((a: any, b: any) => a.episode_number - b.episode_number)
            }))
         };
      }

      // 2. Games (DLCs + Relations)
      if (item.type === 'game') {
         const { data: trackData } = await this.supabase.client
            .from('user_media_items')
            .select('game_id, game:catalog_games(id, external_id, backdrop_url, description, time_to_beat, release_status)')
            .eq('id', trackingId)
            .single();

         const gameId = trackData?.game_id;
         if (!gameId) return null;
         const gameMeta = trackData.game as any;

         let gameDlcs = await this.mediaService.getGameDlcs(gameId, userId);
         let dbRelations = await this.mediaService.getMediaRelations(extId);

         if (gameDlcs.length === 0 && dbRelations.length === 0) {
            await this.invokeCatalogSync('game', gameId, extId);
            [gameDlcs, dbRelations] = await Promise.all([
               this.mediaService.getGameDlcs(gameId, userId),
               this.mediaService.getMediaRelations(extId)
            ]);
         }

         this.dlcs = gameDlcs;
         this.relations = dbRelations;

         return {
            game_id: gameId,
            backdrop_url: gameMeta?.backdrop_url ?? item.backdrop_url ?? null,
            description: gameMeta?.description ?? item.description ?? null,
            metadata: {
               total_prog: gameMeta?.time_to_beat ?? item.metadata.total_prog,
               release_status: gameMeta?.release_status ?? null
            }
         };
      }

      // 3. Manga (Chapters + Relations)
      if (item.type === 'manga') {
         const { data: trackData } = await this.supabase.client
            .from('user_media_items')
            .select('book_id, book:catalog_books(id, external_id, backdrop_url, description, total_chapters, total_volumes, release_status)')
            .eq('id', trackingId)
            .single();

         const bookId = trackData?.book_id;
         if (!bookId) return null;
         const bookMeta = trackData.book as any;

         let mangaChapters = await this.mediaService.getMangaChapters(bookId, userId);
         let dbRelations = await this.mediaService.getMediaRelations(extId);

         if (mangaChapters.length === 0) {
            await this.invokeCatalogSync('manga', bookId, extId);
            [mangaChapters, dbRelations] = await Promise.all([
               this.mediaService.getMangaChapters(bookId, userId),
               this.mediaService.getMediaRelations(extId)
            ]);
         }

         this.chapters = mangaChapters;
         this.buildMangaVolumeGroups(true);
         this.relations = dbRelations;

         return {
            book_id: bookId,
            backdrop_url: bookMeta?.backdrop_url ?? item.backdrop_url ?? null,
            description: bookMeta?.description ?? item.description ?? null,
            metadata: {
               total_prog: bookMeta?.total_chapters ?? item.metadata.total_prog,
               volumes: bookMeta?.total_volumes ?? item.metadata.total_volumes,
               release_status: bookMeta?.release_status ?? null
            }
         };
      }

      // 4. Books (Open Library TOC chapters if available + Relations)
      if (item.type === 'book') {
         const { data: trackData } = await this.supabase.client
            .from('user_media_items')
            .select('book_id, book:catalog_books(id, external_id, provider, backdrop_url, description, total_pages, isbn, publisher, publish_year, genres, rating, release_status, last_synced_at)')
            .eq('id', trackingId)
            .single();

         const bookId = trackData?.book_id;
         const bookMeta = trackData?.book as any;

         let bookChapters: MediaChapter[] = [];
         const dbRelations = await this.mediaService.getMediaRelations(extId);

         if (bookId) {
            bookChapters = await this.mediaService.getMangaChapters(bookId, userId);
            const syncExtId = bookMeta?.external_id || extId;
            const hasCoreMeta = Boolean(bookMeta?.description) && Number(bookMeta?.total_pages) > 0;
            const needsSync =
               !MediaDetailModalComponent.attemptedBookSyncIds.has(bookId) &&
               !bookMeta?.last_synced_at &&
               !hasCoreMeta;

            if (needsSync && syncExtId) {
               MediaDetailModalComponent.attemptedBookSyncIds.add(bookId);
               void this.invokeCatalogSync('book', bookId, syncExtId).then(async () => {
                  if (this._item !== item) return;
                  const refreshed = await this.mediaService.getMangaChapters(bookId, userId);
                  if (refreshed.length > 0 && this._item === item) {
                     this.chapters = refreshed;
                  }
               });
            }
         }

         this.chapters = bookChapters;
         this.relations = dbRelations;

         // Keep item metadata hydrated directly from DB so cache clears never lose pages/description
         if (bookMeta) {
            if (bookMeta.description) item.description = bookMeta.description;
            if (Number(bookMeta.total_pages) > 0) item.metadata.total_prog = Number(bookMeta.total_pages);
            if (bookMeta.isbn) item.metadata.isbn = bookMeta.isbn;
            if (bookMeta.publisher) item.metadata.publisher = bookMeta.publisher;
            if (bookMeta.publish_year) item.metadata.year = Number(bookMeta.publish_year);
            if (Array.isArray(bookMeta.genres) && bookMeta.genres.length > 0) item.metadata.genres = bookMeta.genres;
            if (bookMeta.rating !== null && bookMeta.rating !== undefined) item.metadata.rating = Number(bookMeta.rating);
         }

         return {
            book_id: bookId ?? null,
            backdrop_url: bookMeta?.backdrop_url ?? item.backdrop_url ?? null,
            description: bookMeta?.description ?? item.description ?? null,
            metadata: {
               total_prog: bookMeta?.total_pages ?? item.metadata.total_prog ?? 0,
               pages: bookMeta?.total_pages ?? item.metadata.total_prog ?? null,
               isbn: bookMeta?.isbn ?? item.metadata.isbn ?? null,
               publisher: bookMeta?.publisher ?? item.metadata.publisher ?? null,
               release_date: bookMeta?.publish_year ? String(bookMeta.publish_year) : (item.metadata.year ? String(item.metadata.year) : null),
               genres: (Array.isArray(bookMeta?.genres) && bookMeta.genres.length > 0) ? bookMeta.genres : (item.metadata.genres ?? []),
               rating: bookMeta?.rating ?? item.metadata.rating ?? null,
               release_status: bookMeta?.release_status ?? null
            }
         };
      }

      // 5. Movies (Relations + Watch Providers + cached metadata)
      const [dbRelations, remote] = await Promise.all([
         this.mediaService.getMediaRelations(extId),
         item.type === 'movie' ? this.fetchMediaDetails('movie', extId) : Promise.resolve(null)
      ]);
      this.relations = dbRelations;
      if (item.type === 'movie' && remote) {
         const resolvedRelations = this.relations.length > 0 ? this.relations : (remote.relations ?? []);
         this.applyRemoteMetadata(item, { ...remote, relations: resolvedRelations });
         return {
            ...remote,
            backdrop_url: item.backdrop_url ?? remote.backdrop_url ?? null,
            description: item.description ?? remote.description ?? null,
            watch_providers_es: remote.watch_providers_es ?? null
         };
      }

      return {
         backdrop_url: item.backdrop_url ?? null,
         description: item.description ?? null,
         metadata: item.metadata
      };
   }

   private async fetchSeasonsFromDB(showId: string) {
      const { data } = await this.supabase.client
         .from('catalog_seasons')
         .select(`
            *,
            episodes:catalog_episodes(
               *,
               user_episodes(watched, id)
            )
         `)
         .eq('show_id', showId)
         .order('season_number');

      return data;
   }

   async toggleSeason(season: any) {
      season.expanded = !season.expanded;

      if (season.expanded && !this.item?.tracking && (!season.episodes || season.episodes.length === 0)) {
         // Para anime sin seguir, generamos stubs locales en base al episode_count sin llamar a TMDB
         if (this.item?.type === 'anime' && season.episode_count > 0) {
            season.episodes = Array.from({ length: season.episode_count }, (_, idx) => ({
               id: `preview-ep-${idx + 1}`,
               episode_number: idx + 1,
               title: `Episodio ${idx + 1}`,
               watched: false
            }));
            return;
         }

         if (this.item?.type !== 'show') return;

         season.loading = true;
         try {
            const idToUse = this.item.external_id || this.item.id;
            const payload = await this.fetchMediaDetails('show', idToUse, season.season_number);

            if (payload?.episodes) {
               season.episodes = payload.episodes.map((e: any) => ({
                  id: e.id,
                  episode_number: e.episode_number,
                  title: e.title,
                  watched: false,
                  thumbnail: e.still_path ? `https://image.tmdb.org/t/p/w185${e.still_path}` : null
               }));
            }
         } catch (e) {
            console.error('Error in toggleSeason:', e);
         } finally {
            season.loading = false;
         }
      }
   }

   async toggleEpisode(ep: any, season: any) {
      if (!this.item?.tracking) return;

      const newStatus = !ep.watched;
      ep.watched = newStatus;

      const { data: { session } } = await this.supabase.client.auth.getSession();
      if (!session?.user) return;

      const showId = ep.show_id || season.show_id || this.details?.show_id || (await this.getShowId());
      if (!showId) {
         ep.watched = !newStatus;
         return;
      }

      if (newStatus) {
         const { data, error } = await this.supabase.client
            .from('user_episodes')
            .upsert(
               {
                  user_id: session.user.id,
                  show_id: showId,
                  season_id: season.id,
                  episode_id: ep.id,
                  watched: true,
                  watched_at: new Date().toISOString()
               },
               { onConflict: 'user_id,episode_id' }
            )
            .select('id')
            .single();

         if (error) {
            ep.watched = !newStatus;
            this.toast.error('Error al guardar episodio');
            return;
         }
         if (data?.id) ep.user_episode_id = data.id;
      } else if (ep.user_episode_id) {
         const { error } = await this.supabase.client
            .from('user_episodes')
            .update({ watched: false, watched_at: null })
            .eq('id', ep.user_episode_id);

         if (error) {
            ep.watched = !newStatus;
            return;
         }
      }

      await this.updateShowProgress(showId);
   }

   async markSeasonWatched(season: any, event?: MouseEvent) {
      if (event) event.stopPropagation();
      if (!this.item?.tracking || !season?.episodes?.length) return;

      const { data: { session } } = await this.supabase.client.auth.getSession();
      if (!session?.user) {
         this.toast.info('Por favor inicia sesión para guardar.');
         return;
      }

      const showId = season.show_id || this.details?.show_id || (await this.getShowId());
      if (!showId) return;

      const nowIso = new Date().toISOString();
      const rows = season.episodes.map((ep: any) => ({
         user_id: session.user.id,
         show_id: showId,
         season_id: season.id,
         episode_id: ep.id,
         watched: true,
         watched_at: nowIso
      }));

      const { data, error } = await this.supabase.client
         .from('user_episodes')
         .upsert(rows, { onConflict: 'user_id,episode_id' })
         .select('id, episode_id');

      if (error) {
         console.error('Error al marcar temporada:', error);
         this.toast.error('Error al marcar temporada como vista');
         return;
      }

      const map = new Map<string, string>();
      (data || []).forEach((row: any) => map.set(row.episode_id, row.id));

      season.episodes.forEach((ep: any) => {
         ep.watched = true;
         const ueId = map.get(ep.id);
         if (ueId) ep.user_episode_id = ueId;
      });

      await this.updateShowProgress(showId);
   }

   private async getShowId(): Promise<string | null> {
      if (!this.item?.tracking) return null;
      const { data } = await this.supabase.client
         .from('user_media_items')
         .select('show_id')
         .eq('id', this.item.tracking.id)
         .single();
      return data?.show_id ?? null;
   }

   private async updateShowProgress(showId: string) {
      if (!this.item?.tracking) return;

      const { data: { session } } = await this.supabase.client.auth.getSession();
      if (!session?.user) return;

      const { count, error } = await this.supabase.client
         .from('user_episodes')
         .select('*', { count: 'exact', head: true })
         .eq('user_id', session.user.id)
         .eq('show_id', showId)
         .eq('watched', true);

      if (!error && count !== null) {
         await this.mediaService.updateTracking(this.item.tracking.id, { progress: count });
         this.item.tracking.progress = count;
         this.statusUpdated.emit();
      }
   }

   async setDlcStatus(dlc: MediaDlc, status: DlcStatus) {
      if (!this.item?.tracking || !dlc.id || this.updatingDlcIds.has(dlc.id)) return;

      const { data: { session } } = await this.supabase.client.auth.getSession();
      if (!session?.user) {
         this.toast.info('Por favor inicia sesión para guardar.');
         return;
      }

      const gameId = dlc.parent_game_id || this.details?.game_id;
      if (!gameId) return;

      const prevStatus = dlc.status ?? 'pending';
      if (prevStatus === status) return;

      dlc.status = status;
      this.updatingDlcIds.add(dlc.id);

      try {
         const { data, error } = await this.mediaService.updateDlcStatus(
            session.user.id,
            gameId,
            dlc.id,
            status
         );

         if (error) {
            dlc.status = prevStatus;
            this.toast.error('Error al actualizar el estado del DLC');
            return;
         }

         if (data?.id) dlc.user_dlc_id = data.id;
         this.toast.success(`DLC "${dlc.title}" marcado como ${this.dlcStatusOptions.find(o => o.value === status)?.label}`);
      } finally {
         this.updatingDlcIds.delete(dlc.id);
      }
   }

   async toggleChapter(ch: MediaChapter) {
      if (!this.item?.tracking || this.bulkUpdatingChapters) return;

      const { data: { session } } = await this.supabase.client.auth.getSession();
      if (!session?.user) return;

      const newRead = !ch.read;
      ch.read = newRead;
      this.refreshMangaVolumeGroups();

      const { data, error } = await this.mediaService.toggleChapterRead(
         session.user.id,
         ch.book_id,
         ch.id,
         newRead
      );

      if (error) {
         ch.read = !newRead;
         this.refreshMangaVolumeGroups();
         this.toast.error('Error al actualizar capítulo');
         return;
      }

      if (data?.id) ch.user_chapter_id = data.id;

      await this.syncChaptersProgress();
   }

   async markVolumeRead(vol: MangaVolumeGroup, event?: MouseEvent) {
      if (event) event.stopPropagation();
      if (!this.item?.tracking || this.bulkUpdatingChapters || vol.allRead) return;

      const toMark = vol.chapters.filter((c) => !c.read);
      if (toMark.length === 0) return;

      const { data: { session } } = await this.supabase.client.auth.getSession();
      if (!session?.user) {
         this.toast.info('Por favor inicia sesión para guardar.');
         return;
      }

      await this.bulkMarkChapters(
         session.user.id,
         toMark,
         `${vol.label} marcado como leído`,
         'Error al marcar el volumen'
      );
   }

   async markChaptersUntil(ch: MediaChapter, event?: MouseEvent) {
      if (event) {
         event.preventDefault();
         event.stopPropagation();
      }
      if (!this.item?.tracking || this.bulkUpdatingChapters) return;

      const toMark = this.chapters.filter((c) => c.chapter_number <= ch.chapter_number && !c.read);
      if (toMark.length === 0) return;

      const { data: { session } } = await this.supabase.client.auth.getSession();
      if (!session?.user) {
         this.toast.info('Por favor inicia sesión para guardar.');
         return;
      }

      await this.bulkMarkChapters(
         session.user.id,
         toMark,
         `Marcados hasta el capítulo ${this.formatChapterNumber(ch.chapter_number)}`,
         'Error al marcar capítulos'
      );
   }

   private async bulkMarkChapters(
      userId: string,
      targets: MediaChapter[],
      successMessage: string,
      errorMessage: string
   ) {
      const bookId = targets[0]?.book_id;
      if (!bookId) return;

      const prevStates = targets.map((c) => ({ chapter: c, read: c.read }));
      this.bulkUpdatingChapters = true;
      for (const c of targets) c.read = true;
      this.refreshMangaVolumeGroups();

      try {
         const { data, error } = await this.mediaService.markChaptersRead(
            userId,
            bookId,
            targets.map((c) => c.id),
            true
         );

         if (error) {
            for (const prev of prevStates) prev.chapter.read = prev.read;
            this.refreshMangaVolumeGroups();
            this.toast.error(errorMessage);
            return;
         }

         const rowMap = new Map<string, string>();
         for (const row of data || []) {
            rowMap.set(row.chapter_id, row.id);
         }
         for (const c of targets) {
            const ucId = rowMap.get(c.id);
            if (ucId) c.user_chapter_id = ucId;
         }

         await this.syncChaptersProgress();
         this.toast.success(successMessage);
      } finally {
         this.bulkUpdatingChapters = false;
      }
   }

   private computeChapterBasedProgress(): number {
      if (this.item?.type === 'book') {
         const totalPages = this.displayTotalProg;
         if (totalPages && totalPages > 0 && this.chapters.length > 0) {
            return Math.min(Math.round((this.readChaptersCount / this.chapters.length) * totalPages), totalPages);
         }
      }
      return this.readChaptersCount;
   }

   private async syncChaptersProgress() {
      if (!this.item?.tracking) return;

      const nextProgress = this.computeChapterBasedProgress();
      const { error } = await this.mediaService.updateTracking(this.item.tracking.id, { progress: nextProgress });
      if (!error) {
         this.item.tracking.progress = nextProgress;
         this.statusUpdated.emit();
      }
   }

   get displayedRelations(): MediaRelation[] {
      if (!this.relations?.length) return [];
      let list = [...this.relations];
      if (this.item?.type === 'book') {
         const norm = (v: string) =>
            v.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
         const rawGenres = this.details?.metadata?.genres ?? this.item?.metadata?.genres ?? [];
         const seriesNames = new Set<string>(
            (Array.isArray(rawGenres) ? rawGenres : [])
               .map((g: string) => norm(String(g).replace(/^(?:series|genre|subject):/i, '')))
               .filter(Boolean)
         );
         const selfTitle = norm(this.item.title || '');
         list = list.filter(rel => {
            const rt = norm(rel.title || '');
            if (!rt || rt === selfTitle) return false;
            if (seriesNames.has(rt)) return false;
            return true;
         });
         list.sort((a, b) => {
            const ya = a.release_date ? parseInt(String(a.release_date).slice(0, 4), 10) : 9999;
            const yb = b.release_date ? parseInt(String(b.release_date).slice(0, 4), 10) : 9999;
            return ya - yb;
         });
      }
      return list;
   }

   get untrackedDisplayedRelations(): MediaRelation[] {
      return this.displayedRelations.filter(rel => !this.getRelationStatus(rel));
   }

   async followAllSagaRelations() {
      if (!this.hasSession || !this.currentUserId || this.followingSaga) return;
      const toAdd = this.untrackedDisplayedRelations;
      if (toAdd.length === 0) return;

      this.followingSaga = true;
      let added = 0;
      try {
         for (const rel of toAdd) {
            try {
               const targetExt = rel.target_external_id || rel.external_id;
               const targetType = (rel.target_type || rel.type) as MediaType;
               const relatedItem: UniversalMediaItem = {
                  id: targetExt,
                  external_id: targetExt,
                  type: targetType,
                  title: rel.target_title || rel.title,
                  cover_url: rel.target_cover_url ?? rel.cover_url ?? null,
                  metadata: {
                     creator: this.item?.metadata?.creator ?? null,
                     year: rel.release_date ? parseInt(String(rel.release_date).slice(0, 4), 10) || null : null
                  },
                  tracking: null
               };
               const res = await this.mediaService.trackItem(this.currentUserId, relatedItem, 'pending');
               if (!res?.error) {
                  this.addedRelationIds.add(rel.external_id);
                  this.libraryStatusByExternalId.set(targetExt, 'pending');
                  added++;
               }
            } catch {
               // continue adding remaining books in saga
            }
         }
         if (added > 0) {
            this.toast.success(`${added} obra${added === 1 ? '' : 's'} de la saga añadida${added === 1 ? '' : 's'} a Pendientes`);
            this.statusUpdated.emit();
         }
      } finally {
         this.followingSaga = false;
      }
   }

   async openRelatedItem(rel: MediaRelation) {
      const targetExt = rel.target_external_id || rel.external_id;
      const targetType = (rel.target_type || rel.type) as MediaType;
      const targetTitle = rel.target_title || rel.title;
      const targetCover = rel.target_cover_url ?? rel.cover_url ?? null;

      let existingTracking: UniversalMediaItem['tracking'] = null;
      if (this.currentUserId && targetExt) {
         try {
            const lib = await this.mediaService.getLibrary(this.currentUserId);
            const match = lib.find(
               x =>
                  (x.type === targetType && (x.external_id === targetExt || x.id === targetExt)) ||
                  (x.type === targetType && x.title.trim().toLowerCase() === targetTitle.trim().toLowerCase())
            );
            if (match) {
               this.item = match;
               return;
            }
         } catch {
            // Fall through to untracked preview
         }
      }

      this.item = {
         id: targetExt,
         external_id: targetExt,
         type: targetType,
         title: targetTitle,
         cover_url: targetCover,
         metadata: {
            creator: null,
            year: rel.release_date ? Number(String(rel.release_date).slice(0, 4)) || null : null
         },
         tracking: existingTracking
      };
   }

   async trackRelatedItem(rel: MediaRelation) {
      if (this.addingRelationIds.has(rel.external_id) || this.addedRelationIds.has(rel.external_id)) {
         return;
      }

      const { data: { session } } = await this.supabase.client.auth.getSession();
      if (!session?.user) {
         this.toast.info('Por favor inicia sesión para guardar.');
         return;
      }

      this.addingRelationIds.add(rel.external_id);
      try {
         const relatedItem: UniversalMediaItem = {
            id: rel.external_id,
            external_id: rel.external_id,
            provider: rel.provider,
            type: rel.type,
            title: rel.title,
            cover_url: rel.cover_url,
            metadata: {
               extra_info: rel.release_date ? rel.release_date.slice(0, 4) : this.getTypeLabel(rel.type),
               year: rel.release_date ? Number(rel.release_date.slice(0, 4)) : null
            }
         };

         const res = await this.mediaService.trackItem(session.user.id, relatedItem);
         if (res?.error || !res?.data?.tracking_id) {
            throw res?.error || new Error('Error al añadir obra relacionada');
         }

         this.addedRelationIds.add(rel.external_id);
         if (rel.external_id) {
            this.libraryStatusByExternalId.set(String(rel.external_id).trim(), 'pending');
         }
         const typeTitleKey = this.buildTypeTitleKey(rel.type, rel.title);
         if (typeTitleKey) {
            this.libraryStatusByTypeTitle.set(typeTitleKey, 'pending');
         }
         this.toast.success(`"${rel.title}" añadido a tu biblioteca`);
         this.statusUpdated.emit();
      } catch (e) {
         console.error('Error al añadir obra relacionada:', e);
         this.toast.error('No se pudo añadir la obra relacionada');
      } finally {
         this.addingRelationIds.delete(rel.external_id);
      }
   }

   async onRatingChange(rating: number | null) {
      if (!this.item?.tracking) return;

      const tracking = this.item.tracking;
      const prevRating = tracking.rating ?? null;
      tracking.rating = rating;

      const { error } = await this.mediaService.updateTracking(tracking.id, { rating });
      if (error) {
         tracking.rating = prevRating;
         this.toast.error('Error al guardar la valoración');
         return;
      }

      this.statusUpdated.emit();
      this.toast.success(rating ? `Valoración guardada (${rating} / 5)` : 'Valoración eliminada');
   }

   async saveNote() {
      if (!this.item?.tracking || this.savingNote || !this.hasNoteChanged) return;

      const tracking = this.item.tracking;
      const nextNote = this.noteDraft.trim() || null;
      this.savingNote = true;

      try {
         const { error } = await this.mediaService.updateTracking(tracking.id, { notes: nextNote });
         if (error) throw error;

         tracking.notes = nextNote;
         this.noteDraft = nextNote ?? '';
         this.statusUpdated.emit();
         this.toast.success(nextNote ? 'Nota guardada' : 'Nota eliminada');
      } catch (e) {
         console.error('Error al guardar la nota:', e);
         this.toast.error('Error al guardar la nota');
      } finally {
         this.savingNote = false;
      }
   }

   async updateStatus(event: Event) {
      if (!this.item?.tracking) return;

      const selectEl = event.target as HTMLSelectElement;
      const newStatus = selectEl.value as MediaStatus;
      const prevStatus = this.item.tracking.status;
      const prevProgress = this.item.tracking.progress;
      const totalProg = this.displayTotalProg;

      const updates: { status: MediaStatus; progress?: number } = { status: newStatus };
      this.item.tracking.status = newStatus;

      if (newStatus === 'completed' && totalProg && totalProg > 0) {
         updates.progress = totalProg;
         this.item.tracking.progress = totalProg;
      }

      const { error } = await this.mediaService.updateTracking(this.item.tracking.id, updates);

      if (error) {
         this.item.tracking.status = prevStatus;
         this.item.tracking.progress = prevProgress;
         selectEl.value = prevStatus;
         this.toast.error('Error al actualizar estado');
      } else {
         this.statusUpdated.emit();
         this.toast.success('Estado actualizado');
      }
   }

   async updateManualProgress(event: Event) {
      if (!this.item?.tracking) return;

      const inputEl = event.target as HTMLInputElement;
      let val = this.item.type === 'game' ? parseFloat(inputEl.value) : parseInt(inputEl.value, 10);
      if (isNaN(val) || val < 0) val = 0;

      const totalProg = this.displayTotalProg;
      if (this.item.type === 'game') {
         val = Math.round(val * 100) / 100;
      } else if (totalProg && val > totalProg) {
         val = totalProg;
         inputEl.value = String(val);
      }

      const { error } = await this.mediaService.updateTracking(this.item.tracking.id, { progress: val });

      if (error) {
         this.toast.error('Error al actualizar progreso');
      } else {
         this.item.tracking.progress = val;
         this.statusUpdated.emit();
         this.toast.success('Progreso actualizado');
      }
   }

   async shareItem() {
      if (!this.item) return;

      const shareText = `${this.item.title} (${this.getTypeLabel(this.item.type)}) en Trackverse`;
      try {
         if (typeof navigator !== 'undefined' && navigator.share) {
            await navigator.share({ title: this.item.title, text: shareText });
         } else if (typeof navigator !== 'undefined' && navigator.clipboard) {
            await navigator.clipboard.writeText(shareText);
            this.toast.info('Título copiado al portapapeles');
         }
      } catch {
         // Usuario canceló compartir o clipboard no disponible
      }
   }
}
