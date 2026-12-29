import { Component, computed, inject, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { SupabaseService } from '../../core/supabase.service';
import { MediaService } from '../../core/media.service';
import { ListsService } from '../../core/lists.service';
import { ExportImportService } from '../../core/export-import.service';
import { ToastService } from '../../core/toast.service';
import { ForYouService } from '../home/services/for-you.service';
import { MediaType, UniversalMediaItem } from '../../models/media';
import { MediaCardComponent } from '../../shared/components/media-card/media-card.component';
import { MediaDetailModalComponent } from '../../shared/components/media-detail-modal/media-detail-modal.component';
import { EditProfileModalComponent } from './edit-profile-modal.component';

interface TypeDistributionRow {
  type: MediaType;
  label: string;
  color: string;
  count: number;
  percent: number;
  widthPercent: number;
}

interface RatingBucket {
  rating: number;
  label: string;
  count: number;
  heightPercent: number;
}

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [CommonModule, RouterModule, MediaCardComponent, MediaDetailModalComponent, EditProfileModalComponent],
  template: `
    <div class="min-h-screen text-ink px-6 py-8 md:px-10 pb-28 sm:pb-12 max-w-6xl mx-auto">

      <app-media-detail-modal
        [item]="selectedItem()"
        (close)="selectedItem.set(null)"
        (statusUpdated)="refreshProfile()"
      ></app-media-detail-modal>

      <app-edit-profile-modal *ngIf="isEditing()"
        [profile]="profile()"
        (close)="isEditing.set(false)"
        (profileUpdated)="refreshProfile()"
      ></app-edit-profile-modal>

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
            <div class="h-10 w-32 rounded-xl skeleton-block shrink-0"></div>
          </div>
        </section>

        <section class="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div *ngFor="let i of [1, 2, 3, 4]" class="rounded-2xl bg-surface/75 border border-hairline p-5 space-y-3">
            <div class="h-3 w-20 rounded skeleton-block"></div>
            <div class="h-8 w-12 rounded skeleton-block"></div>
          </div>
        </section>

        <section class="space-y-4">
          <div class="h-6 w-52 rounded skeleton-block"></div>
          <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div *ngFor="let i of [1, 2, 3, 4]" class="rounded-2xl bg-surface/75 border border-hairline p-5 space-y-3">
              <div class="h-3 w-24 rounded skeleton-block"></div>
              <div class="h-8 w-16 rounded skeleton-block"></div>
            </div>
          </div>
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div class="h-60 rounded-2xl bg-surface/75 border border-hairline skeleton-block"></div>
            <div class="h-60 rounded-2xl bg-surface/75 border border-hairline skeleton-block"></div>
          </div>
        </section>

        <section class="space-y-4">
          <div class="flex items-center justify-between">
            <div class="h-6 w-40 rounded skeleton-block"></div>
            <div class="h-4 w-24 rounded skeleton-block"></div>
          </div>
          <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5">
            <div *ngFor="let card of [1, 2, 3, 4, 5]" class="space-y-2.5">
              <div class="aspect-[2/3] w-full rounded-xl skeleton-block"></div>
              <div class="h-3.5 w-4/5 rounded skeleton-block"></div>
              <div class="h-2.5 w-1/2 rounded skeleton-block"></div>
            </div>
          </div>
        </section>
      </div>

      <ng-container *ngIf="!loading()">
      <!-- Profile Hero Banner -->
      <section class="relative overflow-hidden rounded-3xl bg-surface/80 border border-hairline p-6 md:p-8 mb-8">
        <div class="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-accent/15 blur-3xl"></div>
        <div class="pointer-events-none absolute -bottom-24 -left-16 w-64 h-64 rounded-full bg-gold/10 blur-3xl"></div>

        <div class="relative flex flex-col sm:flex-row items-center sm:items-end gap-6">
          <!-- Avatar -->
          <div class="w-24 h-24 md:w-28 md:h-28 rounded-2xl p-[2px] bg-gradient-to-br from-accent via-accent-hover to-gold shrink-0 shadow-editorial">
            <div class="w-full h-full rounded-[14px] overflow-hidden bg-elevated flex items-center justify-center">
              <img
                *ngIf="profile()?.avatar_url"
                [src]="profile()?.avatar_url"
                [alt]="profile()?.username || 'Avatar'"
                class="w-full h-full object-cover"
              >
              <span *ngIf="!profile()?.avatar_url" class="font-display text-3xl font-bold text-ink">
                {{ (profile()?.username || 'U').charAt(0).toUpperCase() }}
              </span>
            </div>
          </div>

          <!-- Info -->
          <div class="flex-1 text-center sm:text-left min-w-0">
            <p class="text-[11px] uppercase tracking-[0.18em] text-muted font-medium mb-1">Perfil de miembro</p>
            <h1 class="font-display text-3xl md:text-4xl font-semibold tracking-tight text-ink truncate">
              {{ profile()?.username || 'Usuario' }}
            </h1>
            <p class="text-sm text-muted max-w-xl mt-2 leading-relaxed">
              {{ profile()?.bio || 'Organizando juegos, series, películas, anime y lecturas en un solo lugar.' }}
            </p>
          </div>

          <!-- Actions -->
          <button
            type="button"
            (click)="isEditing.set(true)"
            class="shrink-0 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-elevated hover:bg-white/10 border border-hairline text-sm font-medium text-ink transition-colors"
          >
            <svg class="w-4 h-4 text-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 20h9"/>
              <path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4Z"/>
            </svg>
            <span>Editar perfil</span>
          </button>
        </div>
      </section>

      <!-- Stats Row -->
      <section class="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-10">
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
          <span class="font-display text-3xl font-semibold tabular-nums text-ink">{{ stats().planned }}</span>
        </div>
      </section>

      <!-- Estadísticas de tu universo -->
      <section aria-labelledby="universe-stats-heading" class="mb-10 space-y-5">
        <div class="flex items-baseline justify-between gap-4">
          <h2 id="universe-stats-heading" class="font-display text-xl font-semibold tracking-tight text-ink">
            Estadísticas de tu universo
          </h2>
          <span class="text-xs text-muted tabular-nums">
            {{ stats().total }} {{ stats().total === 1 ? 'obra registrada' : 'obras registradas' }}
          </span>
        </div>

        <!-- 4 Contadores tabular-nums -->
        <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div class="rounded-2xl bg-surface/75 backdrop-blur-md border border-hairline p-5">
            <span class="flex items-center gap-2 text-[11px] uppercase tracking-wider text-muted font-medium mb-2">
              <span class="w-1.5 h-1.5 rounded-full bg-[#818CF8]"></span>Horas jugadas
            </span>
            <span class="font-display text-3xl font-semibold tabular-nums text-ink">
              {{ universeCounters().hoursPlayed | number:'1.0-1' }}
            </span>
          </div>

          <div class="rounded-2xl bg-surface/75 backdrop-blur-md border border-hairline p-5">
            <span class="flex items-center gap-2 text-[11px] uppercase tracking-wider text-muted font-medium mb-2">
              <span class="w-1.5 h-1.5 rounded-full bg-[#38BDF8]"></span>Episodios vistos
            </span>
            <span class="font-display text-3xl font-semibold tabular-nums text-ink">
              {{ universeCounters().episodesWatched | number:'1.0-0' }}
            </span>
          </div>

          <div class="rounded-2xl bg-surface/75 backdrop-blur-md border border-hairline p-5">
            <span class="flex items-center gap-2 text-[11px] uppercase tracking-wider text-muted font-medium mb-2">
              <span class="w-1.5 h-1.5 rounded-full bg-[#34D399]"></span>Páginas leídas
            </span>
            <span class="font-display text-3xl font-semibold tabular-nums text-ink">
              {{ universeCounters().pagesRead | number:'1.0-0' }}
            </span>
          </div>

          <div class="rounded-2xl bg-surface/75 backdrop-blur-md border border-hairline p-5">
            <span class="flex items-center gap-2 text-[11px] uppercase tracking-wider text-muted font-medium mb-2">
              <span class="w-1.5 h-1.5 rounded-full bg-[#FB923C]"></span>Capítulos leídos
            </span>
            <span class="font-display text-3xl font-semibold tabular-nums text-ink">
              {{ universeCounters().chaptersRead | number:'1.0-0' }}
            </span>
          </div>
        </div>

        <!-- Distribución por tipo + Histograma de valoraciones -->
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <!-- Distribución por tipo (6 barras horizontales) -->
          <div class="rounded-2xl bg-surface/75 backdrop-blur-md border border-hairline p-5 sm:p-6">
            <div class="flex items-center justify-between gap-3 mb-5">
              <h3 class="font-display text-sm font-semibold text-ink">Distribución por tipo</h3>
              <span class="text-[11px] text-muted tabular-nums">6 categorías</span>
            </div>

            <div class="space-y-3.5">
              <div *ngFor="let row of typeDistribution()" class="space-y-1.5">
                <div class="flex items-center justify-between text-xs">
                  <span class="inline-flex items-center gap-2 font-medium text-ink">
                    <span
                      class="w-2 h-2 rounded-full shrink-0"
                      [style.backgroundColor]="row.color"
                      [style.boxShadow]="'0 0 8px ' + row.color"
                    ></span>
                    {{ row.label }}
                  </span>
                  <span class="text-muted tabular-nums">
                    <span class="text-ink font-semibold">{{ row.count }}</span>
                    <span class="ml-1.5 text-[11px]">({{ row.percent }}%)</span>
                  </span>
                </div>
                <div class="h-2 w-full rounded-full bg-white/[0.06] overflow-hidden">
                  <div
                    class="h-full rounded-full transition-all duration-500"
                    [style.width.%]="row.widthPercent"
                    [style.backgroundColor]="row.color"
                  ></div>
                </div>
              </div>
            </div>
          </div>

          <!-- Histograma de valoraciones (0.5–5.0) estilo Letterboxd -->
          <div class="rounded-2xl bg-surface/75 backdrop-blur-md border border-hairline p-5 sm:p-6 flex flex-col justify-between">
            <div class="flex items-start justify-between gap-4 mb-5">
              <div>
                <h3 class="font-display text-sm font-semibold text-ink">Valoraciones</h3>
                <p class="text-[11px] text-muted mt-0.5 tabular-nums">
                  {{ ratingHistogram().ratedCount }}
                  {{ ratingHistogram().ratedCount === 1 ? 'obra valorada' : 'obras valoradas' }}
                </p>
              </div>

              <div class="text-right">
                <div class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-gold/10 border border-gold/25">
                  <svg class="w-3.5 h-3.5 text-[#E5A93C] fill-current" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M12 2.75l2.85 5.77 6.37.93-4.61 4.49 1.09 6.34L12 17.28l-5.7 3 1.09-6.34-4.61-4.49 6.37-.93L12 2.75z"/>
                  </svg>
                  <span class="font-display text-base font-semibold tabular-nums text-[#E5A93C]">
                    {{ ratingHistogram().ratedCount > 0 ? (ratingHistogram().average | number:'1.1-2') : '—' }}
                  </span>
                </div>
                <span class="block text-[10px] uppercase tracking-wider text-muted mt-1">Nota media</span>
              </div>
            </div>

            <div>
              <div class="h-36 flex items-end gap-1.5 sm:gap-2 px-1 pt-4 border-b border-hairline">
                <div
                  *ngFor="let bucket of ratingHistogram().buckets"
                  class="group relative flex-1 h-full flex flex-col items-center justify-end"
                  [title]="bucket.label + ' ★ · ' + bucket.count + (bucket.count === 1 ? ' obra' : ' obras')"
                  [attr.aria-label]="bucket.label + ' estrellas: ' + bucket.count + (bucket.count === 1 ? ' obra' : ' obras')"
                >
                  <span
                    *ngIf="bucket.count > 0"
                    class="mb-1 text-[10px] font-medium tabular-nums text-muted group-hover:text-[#E5A93C] transition-colors"
                  >
                    {{ bucket.count }}
                  </span>
                  <div
                    class="w-full rounded-t-md transition-all duration-300"
                    [style.height.%]="bucket.heightPercent"
                    [style.backgroundColor]="bucket.count > 0 ? '#E5A93C' : 'rgba(255, 255, 255, 0.08)'"
                    [class.opacity-85]="bucket.count > 0"
                    [class.group-hover:opacity-100]="bucket.count > 0"
                  ></div>
                </div>
              </div>

              <div class="grid grid-cols-10 gap-1.5 sm:gap-2 px-1 mt-2">
                <span
                  *ngFor="let bucket of ratingHistogram().buckets"
                  class="text-center text-[10px] tabular-nums text-muted"
                >
                  {{ bucket.label }}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      <!-- Datos y respaldo -->
      <section aria-labelledby="data-backup-heading" class="mb-10 space-y-4">
        <div class="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
          <h2 id="data-backup-heading" class="font-display text-xl font-semibold tracking-tight text-ink">
            Datos y respaldo
          </h2>
          <span class="text-xs text-muted">
            Portabilidad completa en JSON, CSV y migración desde Letterboxd
          </span>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <!-- Exportar -->
          <div class="rounded-2xl bg-surface/75 backdrop-blur-md border border-hairline p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div>
              <div class="flex items-center gap-2.5 mb-2">
                <span class="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-accent/15 border border-accent/25 text-accent">
                  <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                    <polyline points="7 10 12 15 17 10"/>
                    <line x1="12" y1="15" x2="12" y2="3"/>
                  </svg>
                </span>
                <h3 class="font-display text-sm font-semibold text-ink">Exportar biblioteca</h3>
              </div>
              <p class="text-xs text-muted leading-relaxed">
                Descarga una copia completa de tus obras, notas, valoraciones y listas personalizadas en JSON o una tabla CSV compatible con Excel.
              </p>
            </div>

            <div class="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                (click)="onExportJson()"
                [disabled]="exportingJson() || importing()"
                class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-elevated hover:bg-white/10 disabled:opacity-50 disabled:pointer-events-none border border-hairline text-sm font-medium text-ink transition-colors"
              >
                <svg class="w-4 h-4 text-accent" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
                  <polyline points="14 2 14 8 20 8"/>
                  <path d="M9 13h6"/>
                  <path d="M9 17h3"/>
                </svg>
                <span>{{ exportingJson() ? 'Exportando...' : 'Exportar JSON' }}</span>
              </button>

              <button
                type="button"
                (click)="onExportCsv()"
                [disabled]="importing()"
                class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-elevated hover:bg-white/10 disabled:opacity-50 disabled:pointer-events-none border border-hairline text-sm font-medium text-ink transition-colors"
              >
                <svg class="w-4 h-4 text-[#34D399]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <rect x="3" y="3" width="18" height="18" rx="2"/>
                  <path d="M3 9h18"/>
                  <path d="M9 21V9"/>
                </svg>
                <span>Exportar CSV</span>
              </button>
            </div>
          </div>

          <!-- Importar -->
          <div class="rounded-2xl bg-surface/75 backdrop-blur-md border border-hairline p-5 sm:p-6 flex flex-col justify-between gap-4">
            <div>
              <div class="flex items-center gap-2.5 mb-2">
                <span class="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-gold/15 border border-gold/25 text-gold">
                  <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                    <polyline points="17 8 12 3 7 8"/>
                    <line x1="12" y1="3" x2="12" y2="15"/>
                  </svg>
                </span>
                <h3 class="font-display text-sm font-semibold text-ink">Importar colección</h3>
              </div>
              <p class="text-xs text-muted leading-relaxed">
                Restaura un respaldo de Trackverse sin duplicados o selecciona la <span class="text-ink/85">carpeta completa exportada de Letterboxd</span> (fusiona vistas, valoraciones, reseñas y pendientes automáticamente).
              </p>
            </div>

            <div class="flex flex-wrap items-center gap-2.5">
              <label
                class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-white text-sm font-medium transition-colors cursor-pointer focus-within:ring-2 focus-within:ring-accent/60"
                [class.opacity-50]="importing()"
                [class.pointer-events-none]="importing()"
              >
                <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M12 3v12"/>
                  <polyline points="7 8 12 3 17 8"/>
                  <path d="M5 17v2a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-2"/>
                </svg>
                <span>Importar backup JSON</span>
                <input
                  type="file"
                  accept=".json,application/json"
                  class="sr-only"
                  [disabled]="importing()"
                  (change)="onJsonFileSelected($event)"
                >
              </label>

              <label
                class="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-elevated hover:bg-white/10 border border-hairline text-sm font-medium text-ink transition-colors cursor-pointer focus-within:ring-2 focus-within:ring-accent/60"
                [class.opacity-50]="importing()"
                [class.pointer-events-none]="importing()"
              >
                <svg class="w-4 h-4 text-[#F59E0B]" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>
                </svg>
                <span>Importar carpeta Letterboxd</span>
                <input
                  type="file"
                  webkitdirectory
                  multiple
                  class="sr-only"
                  [disabled]="importing()"
                  (change)="onLetterboxdFileSelected($event)"
                >
              </label>

              <label
                class="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-transparent hover:bg-white/[0.06] border border-hairline text-xs font-medium text-muted hover:text-ink transition-colors cursor-pointer focus-within:ring-2 focus-within:ring-accent/60"
                [class.opacity-50]="importing()"
                [class.pointer-events-none]="importing()"
              >
                <span>o elegir CSV</span>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  multiple
                  class="sr-only"
                  [disabled]="importing()"
                  (change)="onLetterboxdFileSelected($event)"
                >
              </label>
            </div>
          </div>
        </div>

        <!-- Barra de progreso durante importación -->
        <div
          *ngIf="importing() && importProgress() as progress"
          class="rounded-2xl bg-surface/80 border border-hairline p-4 sm:p-5 space-y-2.5"
        >
          <div class="flex items-center justify-between gap-4 text-xs">
            <span class="font-medium text-ink">
              {{ importMode() === 'letterboxd' ? 'Buscando e importando películas desde Letterboxd...' : 'Restaurando respaldo JSON de Trackverse...' }}
            </span>
            <span class="tabular-nums text-muted">
              {{ progress.done }} / {{ progress.total }} ({{ importPercent() }}%)
            </span>
          </div>
          <div class="h-2 w-full rounded-full bg-white/[0.06] overflow-hidden">
            <div
              class="h-full rounded-full bg-accent transition-all duration-300"
              [style.width.%]="importPercent()"
            ></div>
          </div>
        </div>

        <!-- Resumen de última importación -->
        <div
          *ngIf="!importing() && importSummary() as summary"
          class="rounded-2xl bg-surface/80 border border-hairline p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
        >
          <div class="flex items-start sm:items-center gap-3">
            <span class="inline-flex items-center justify-center w-8 h-8 rounded-xl bg-[#34D399]/15 border border-[#34D399]/25 text-[#34D399] shrink-0">
              <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polyline points="20 6 9 17 4 12"/>
              </svg>
            </span>
            <div>
              <p class="text-sm font-medium text-ink">
                {{ summary.mode === 'letterboxd' ? 'Importación de Letterboxd finalizada' : 'Restauración de respaldo JSON finalizada' }}
              </p>
              <p class="text-xs text-muted tabular-nums mt-0.5">
                Importadas: <span class="text-ink font-medium">{{ summary.imported }}</span>
                · Omitidas: <span class="text-ink font-medium">{{ summary.skipped }}</span>
                · Errores: <span class="text-ink font-medium">{{ summary.errors }}</span>
                · Total en archivo: <span class="text-ink font-medium">{{ summary.total }}</span>
              </p>
            </div>
          </div>

          <button
            type="button"
            (click)="importSummary.set(null)"
            class="self-end sm:self-center text-xs font-medium text-muted hover:text-ink transition-colors"
          >
            Ocultar resumen
          </button>
        </div>

        <!-- Reset dismissed "Para ti" recommendations -->
        <div class="rounded-2xl bg-surface/75 backdrop-blur-md border border-hairline px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p class="text-sm font-medium text-ink">Recomendaciones descartadas</p>
            <p class="text-xs text-muted mt-0.5">
              Tienes {{ dismissedForYouCount() }} obra{{ dismissedForYouCount() === 1 ? '' : 's' }} oculta{{ dismissedForYouCount() === 1 ? '' : 's' }} en la sección Para ti.
            </p>
          </div>
          <button
            type="button"
            (click)="onResetDismissedRecommendations()"
            [disabled]="dismissedForYouCount() === 0"
            class="px-3.5 py-2 rounded-xl bg-elevated hover:bg-white/10 disabled:opacity-45 disabled:pointer-events-none border border-hairline text-xs font-medium text-ink transition-colors shrink-0"
          >
            Restablecer
          </button>
        </div>

        <!-- Library duplicate scanner -->
        <div class="rounded-2xl bg-surface/75 backdrop-blur-md border border-hairline px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p class="text-sm font-medium text-ink">Integridad de biblioteca</p>
            <p class="text-xs text-muted mt-0.5">
              Compara título principal, título original y alias en inglés para detectar posibles duplicados.
            </p>
          </div>
          <button
            type="button"
            (click)="onScanDuplicates()"
            class="px-3.5 py-2 rounded-xl bg-elevated hover:bg-white/10 border border-hairline text-xs font-medium text-ink transition-colors shrink-0"
          >
            Revisar duplicados
          </button>
        </div>
      </section>

      <!-- Recent Activity Grid -->
      <section>
        <div class="flex items-center justify-between mb-4">
          <h2 class="font-display text-xl font-semibold tracking-tight text-ink">Actividad reciente</h2>
          <a routerLink="/library" class="text-xs font-medium text-accent hover:text-accent-hover transition-colors">
            Ver biblioteca
          </a>
        </div>

        <div *ngIf="recentItems().length > 0" class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5">
          <app-media-card
            *ngFor="let item of recentItems()"
            [item]="item"
            (click)="selectedItem.set(item)"
          ></app-media-card>
        </div>

        <div *ngIf="recentItems().length === 0" class="rounded-2xl bg-surface/60 border border-dashed border-hairline p-10 text-center">
          <p class="text-sm text-muted mb-4">Aún no has añadido obras a tu colección.</p>
          <a routerLink="/search" class="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-white text-sm font-medium transition-colors">
            Explorar catálogo
          </a>
        </div>
      </section>
      </ng-container>

    </div>
  `
})
export class ProfileComponent implements OnInit {
  supabase = inject(SupabaseService);
  mediaService = inject(MediaService);
  listsService = inject(ListsService);
  exportImportService = inject(ExportImportService);
  forYouService = inject(ForYouService);
  toast = inject(ToastService);

  dismissedForYouCount = signal<number>(this.forYouService.getDismissedCount());

  onResetDismissedRecommendations() {
    this.forYouService.clearDismissed();
    this.dismissedForYouCount.set(0);
    this.toast.success('Recomendaciones descartadas restablecidas');
  }

  onScanDuplicates() {
    const groups = this.mediaService.findLibraryDuplicates(this.library());
    if (groups.length === 0) {
      this.toast.success('Todo limpio: no se encontraron duplicados en tu biblioteca');
      return;
    }
    const preview = groups.slice(0, 3).map(g => g[0].title).join(', ');
    this.toast.info(`Se detectaron ${groups.length} posibles duplicado(s): ${preview}`);
  }

  private readonly categoryDefinitions: { type: MediaType; label: string; color: string }[] = [
    { type: 'game', label: 'Juegos', color: '#818CF8' },
    { type: 'show', label: 'Series', color: '#38BDF8' },
    { type: 'movie', label: 'Películas', color: '#F59E0B' },
    { type: 'anime', label: 'Anime', color: '#F472B6' },
    { type: 'book', label: 'Libros', color: '#34D399' },
    { type: 'manga', label: 'Manga', color: '#FB923C' },
  ];
  private readonly ratingSteps = [0.5, 1.0, 1.5, 2.0, 2.5, 3.0, 3.5, 4.0, 4.5, 5.0];

  profile = signal<any>(null);
  library = signal<UniversalMediaItem[]>([]);
  stats = signal({ total: 0, watching: 0, completed: 0, planned: 0 });
  recentItems = signal<UniversalMediaItem[]>([]);
  selectedItem = signal<UniversalMediaItem | null>(null);
  isEditing = signal(false);
  loading = signal(true);
  exportingJson = signal(false);
  importing = signal(false);
  importMode = signal<'json' | 'letterboxd' | null>(null);
  importProgress = signal<{ done: number; total: number } | null>(null);
  importSummary = signal<{
    mode: 'json' | 'letterboxd';
    imported: number;
    skipped: number;
    errors: number;
    total: number;
  } | null>(null);

  importPercent = computed(() => {
    const progress = this.importProgress();
    if (!progress || progress.total <= 0) return 0;
    return Math.min(100, Math.round((progress.done / progress.total) * 100));
  });

  universeCounters = computed(() => {
    let hoursPlayed = 0;
    let episodesWatched = 0;
    let pagesRead = 0;
    let chaptersRead = 0;

    for (const item of this.library()) {
      const progress = this.getEffectiveProgress(item);
      if (item.type === 'game') {
        hoursPlayed += progress;
      } else if (item.type === 'show' || item.type === 'anime') {
        episodesWatched += progress;
      } else if (item.type === 'book') {
        pagesRead += progress;
      } else if (item.type === 'manga') {
        chaptersRead += progress;
      }
    }

    return {
      hoursPlayed: Math.round(hoursPlayed * 10) / 10,
      episodesWatched: Math.round(episodesWatched),
      pagesRead: Math.round(pagesRead),
      chaptersRead: Math.round(chaptersRead),
    };
  });

  typeDistribution = computed<TypeDistributionRow[]>(() => {
    const items = this.library();
    const total = items.length;
    const counts = new Map<MediaType, number>();

    for (const item of items) {
      counts.set(item.type, (counts.get(item.type) || 0) + 1);
    }

    return this.categoryDefinitions.map(cat => {
      const count = counts.get(cat.type) || 0;
      const widthPercent = total > 0 ? (count / total) * 100 : 0;
      return {
        ...cat,
        count,
        percent: total > 0 ? Math.round(widthPercent) : 0,
        widthPercent,
      };
    });
  });

  ratingHistogram = computed<{ buckets: RatingBucket[]; average: number; ratedCount: number }>(() => {
    const counts = new Map<number, number>(this.ratingSteps.map(step => [step, 0]));
    let sum = 0;
    let ratedCount = 0;

    for (const item of this.library()) {
      const rawRating = item.tracking?.rating;
      if (typeof rawRating !== 'number' || !Number.isFinite(rawRating) || rawRating <= 0) {
        continue;
      }
      const snapped = Math.min(5, Math.max(0.5, Math.round(rawRating * 2) / 2));
      counts.set(snapped, (counts.get(snapped) || 0) + 1);
      sum += rawRating;
      ratedCount++;
    }

    const maxCount = Math.max(...Array.from(counts.values()), 1);
    const buckets: RatingBucket[] = this.ratingSteps.map(step => {
      const count = counts.get(step) || 0;
      const heightPercent = count > 0
        ? Math.max(10, Math.round((count / maxCount) * 100))
        : 4;
      return {
        rating: step,
        label: step.toFixed(1),
        count,
        heightPercent,
      };
    });

    return {
      buckets,
      average: ratedCount > 0 ? sum / ratedCount : 0,
      ratedCount,
    };
  });

  ngOnInit() {
    this.refreshProfile();
  }

  private getEffectiveProgress(item: UniversalMediaItem): number {
    const raw = Number(item.tracking?.progress) || 0;
    if (raw === 0 && item.tracking?.status === 'completed') {
      return Math.max(0, Number(item.metadata?.total_prog) || 0);
    }
    return Math.max(0, raw);
  }

  async refreshProfile() {
    this.loading.set(true);
    try {
      const { data: { user } } = await this.supabase.client.auth.getUser();
      if (!user) return;

      const { data: profile } = await this.supabase.client
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .maybeSingle();

      if (profile) {
        this.profile.set(profile);
      }

      const library = await this.mediaService.getLibrary(user.id);
      this.library.set(library);
      this.stats.set({
        total: library.length,
        watching: library.filter(i => i.tracking?.status === 'watching').length,
        completed: library.filter(i => i.tracking?.status === 'completed').length,
        planned: library.filter(i => i.tracking?.status === 'pending').length
      });
      this.recentItems.set(library.slice(0, 10));
    } catch (e) {
      console.error('Error refreshing profile:', e);
    } finally {
      this.loading.set(false);
    }
  }

  async onExportJson() {
    if (this.exportingJson() || this.importing()) return;
    this.exportingJson.set(true);
    try {
      const { data: { user } } = await this.supabase.client.auth.getUser();
      const lists = user ? await this.listsService.getMyLists(user.id) : [];
      this.exportImportService.exportJson(this.library(), lists);
      this.toast.success('Respaldo JSON descargado');
    } catch (e) {
      console.error('Error exporting JSON backup:', e);
      this.toast.error('No se pudo generar el respaldo JSON');
    } finally {
      this.exportingJson.set(false);
    }
  }

  onExportCsv() {
    if (this.importing()) return;
    try {
      this.exportImportService.exportCsv(this.library());
      this.toast.success('Biblioteca CSV descargada');
    } catch (e) {
      console.error('Error exporting CSV library:', e);
      this.toast.error('No se pudo generar el archivo CSV');
    }
  }

  async onJsonFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file || this.importing()) return;

    const { data: { user } } = await this.supabase.client.auth.getUser();
    if (!user) {
      this.toast.error('Debes iniciar sesión para importar un respaldo');
      return;
    }

    this.importing.set(true);
    this.importMode.set('json');
    this.importSummary.set(null);
    this.importProgress.set({ done: 0, total: 0 });

    try {
      const result = await this.exportImportService.importTrackverseJson(
        user.id,
        file,
        (done, total) => this.importProgress.set({ done, total })
      );

      const total = result.imported + result.skipped + result.errors;
      this.importSummary.set({
        mode: 'json',
        imported: result.imported,
        skipped: result.skipped,
        errors: result.errors,
        total
      });

      if (result.imported > 0) {
        this.toast.success(`Respaldo restaurado: ${result.imported} obras procesadas`);
        await this.refreshProfile();
      } else if (result.errors > 0) {
        this.toast.error('No se pudieron importar las obras del respaldo');
      } else {
        this.toast.info('No se encontraron obras válidas en el respaldo');
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Error al importar el respaldo JSON';
      this.toast.error(message);
    } finally {
      this.importing.set(false);
      this.importMode.set(null);
      this.importProgress.set(null);
    }
  }

  async onLetterboxdFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const files = input.files ? Array.from(input.files) : [];
    input.value = '';
    if (files.length === 0 || this.importing()) return;

    const { data: { user } } = await this.supabase.client.auth.getUser();
    if (!user) {
      this.toast.error('Debes iniciar sesión para importar desde Letterboxd');
      return;
    }

    this.importing.set(true);
    this.importMode.set('letterboxd');
    this.importSummary.set(null);
    this.importProgress.set({ done: 0, total: 0 });

    try {
      const result = await this.exportImportService.importLetterboxdFiles(
        user.id,
        files,
        (done, total) => this.importProgress.set({ done, total })
      );

      this.importSummary.set({
        mode: 'letterboxd',
        imported: result.imported,
        skipped: result.skipped,
        errors: result.errors,
        total: result.total
      });

      if (result.imported > 0) {
        const suffix = result.total > 150 ? ' (límite de 150 por pasada aplicado)' : '';
        this.toast.success(`Importación completada: ${result.imported} películas importadas${suffix}`);
        await this.refreshProfile();
      } else if (result.errors > 0) {
        this.toast.error('Hubo errores al importar el CSV de Letterboxd');
      } else {
        this.toast.info('No se encontraron coincidencias nuevas en el CSV');
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Error al procesar el CSV de Letterboxd';
      this.toast.error(message);
    } finally {
      this.importing.set(false);
      this.importMode.set(null);
      this.importProgress.set(null);
    }
  }
}
