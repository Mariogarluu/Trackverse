import { Component, HostListener, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { SupabaseService } from '../../core/supabase.service';
import { MediaType, UniversalMediaItem } from '../../models/media';
import { MediaCardComponent } from '../../shared/components/media-card/media-card.component';
import { MediaDetailModalComponent } from '../../shared/components/media-detail-modal/media-detail-modal.component';
import { MediaService } from '../../core/media.service';
import { ToastService } from '../../core/toast.service';

type SearchFilterType = MediaType | 'all';

@Component({
  selector: 'app-search',
  standalone: true,
  imports: [CommonModule, FormsModule, MediaCardComponent, MediaDetailModalComponent],
  template: `
    <div class="min-h-screen bg-canvas text-ink px-5 sm:px-8 lg:px-10 pb-24">

      <!-- Detail Modal -->
      <app-media-detail-modal
        [item]="selectedItem()"
        (close)="selectedItem.set(null)"
        (statusUpdated)="onStatusUpdated()"
      ></app-media-detail-modal>

      <p class="sr-only" role="status">{{ loadingStatusText() }}</p>

      <!-- Sticky Search Header -->
      <div
        class="sticky top-0 z-20 -mx-5 px-5 sm:-mx-8 sm:px-8 lg:-mx-10 lg:px-10 pt-6 pb-4 bg-canvas/85 backdrop-blur-xl border-b transition-colors duration-200"
        [ngClass]="scrolled ? 'border-hairline' : 'border-transparent'"
      >
        <div class="max-w-7xl mx-auto">
          <h1 class="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-ink mb-4">Explorar</h1>

          <div class="flex flex-col gap-3.5">
            <!-- Search Input -->
            <form (submit)="search()" class="relative max-w-2xl">
              <svg
                class="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 w-[18px] h-[18px] text-muted"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.75"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="7"/>
                <path d="m20 20-3.5-3.5"/>
              </svg>

              <input
                type="text"
                enterkeyhint="search"
                [(ngModel)]="query"
                name="query"
                placeholder="Buscar juegos, series, películas, anime, libros o manga..."
                aria-label="Buscar en el catálogo"
                class="w-full pl-11 pr-24 py-3 rounded-xl bg-surface border border-hairline text-sm text-ink placeholder:text-muted/70 focus:border-accent focus:ring-1 focus:ring-accent/40 outline-none transition-colors"
              >

              <div class="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                <button
                  *ngIf="query"
                  type="button"
                  (click)="clearSearch()"
                  aria-label="Limpiar búsqueda"
                  class="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-white/[0.06] transition-colors"
                >
                  <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M18 6 6 18"/>
                    <path d="m6 6 12 12"/>
                  </svg>
                </button>
                <button
                  type="submit"
                  [disabled]="loading() || !query.trim()"
                  class="px-3 py-1.5 rounded-lg bg-accent hover:bg-accent-hover disabled:opacity-40 text-white text-xs font-medium transition-colors"
                >
                  Buscar
                </button>
              </div>
            </form>

            <!-- Quick Type Filters -->
            <div
              role="group"
              aria-label="Filtrar resultados por tipo"
              class="flex items-center gap-2 overflow-x-auto scrollbar-hide pb-0.5"
            >
              <button
                *ngFor="let filter of filters"
                type="button"
                (click)="selectFilter(filter.id)"
                [attr.aria-pressed]="activeType() === filter.id"
                class="px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors border shrink-0"
                [ngClass]="activeType() === filter.id
                  ? 'bg-accent text-white border-accent'
                  : 'bg-surface hover:bg-elevated text-muted hover:text-ink border-hairline'"
              >
                {{ filter.label }}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div class="max-w-7xl mx-auto mt-6">
        <!-- Loading Skeleton Grid -->
        <div
          *ngIf="loading()"
          aria-busy="true"
          inert
          aria-hidden="true"
          class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-x-4 gap-y-6"
        >
          <div *ngFor="let s of skeletonItems" class="space-y-2.5">
            <div class="aspect-[2/3] w-full rounded-xl skeleton-block"></div>
            <div class="h-3.5 w-4/5 rounded skeleton-block"></div>
            <div class="h-2.5 w-1/2 rounded skeleton-block"></div>
          </div>
        </div>

        <!-- Results Grid -->
        <ng-container *ngIf="!loading() && results().length > 0">
          <p class="text-xs text-muted mb-4 tabular-nums">
            {{ results().length }} {{ results().length === 1 ? 'resultado' : 'resultados' }} para
            <span class="text-ink font-medium">«{{ lastQuery }}»</span>
          </p>
          <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-x-4 gap-y-6 animate-fade-in">
            <app-media-card
              *ngFor="let item of results()"
              [item]="item"
              (click)="onItemClick(item)"
            ></app-media-card>
          </div>
        </ng-container>

        <!-- Empty Search State (after searching) -->
        <div
          *ngIf="!loading() && hasSearched && results().length === 0"
          class="rounded-2xl bg-surface border border-hairline py-16 px-6 text-center max-w-lg mx-auto mt-10 animate-fade-in"
        >
          <div class="w-11 h-11 rounded-xl bg-elevated border border-hairline flex items-center justify-center mx-auto mb-4 text-muted">
            <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7"/>
              <path d="m20 20-3.5-3.5"/>
              <path d="M8.5 11h5"/>
            </svg>
          </div>
          <h2 class="font-display text-lg font-semibold text-ink">Sin resultados</h2>
          <p class="text-sm text-muted mt-1.5">
            No encontramos coincidencias para «{{ lastQuery }}»<ng-container *ngIf="activeType() !== 'all'"> en {{ activeFilterLabel() }}</ng-container>.
          </p>
          <button
            *ngIf="activeType() !== 'all'"
            type="button"
            (click)="selectFilter('all')"
            class="mt-5 px-4 py-2 rounded-xl bg-elevated hover:bg-white/10 border border-hairline text-xs font-medium text-ink transition-colors"
          >
            Buscar en todas las categorías
          </button>
        </div>

        <!-- Initial Idle State -->
        <div
          *ngIf="!loading() && !hasSearched"
          class="py-16 px-6 text-center max-w-md mx-auto mt-8 animate-fade-in"
        >
          <div class="w-11 h-11 rounded-xl bg-surface border border-hairline flex items-center justify-center mx-auto mb-4 text-muted">
            <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="m21 21-4.3-4.3"/>
              <circle cx="11" cy="11" r="8"/>
            </svg>
          </div>
          <h2 class="font-display text-lg font-semibold text-ink">Encuentra tu próxima historia</h2>
          <p class="text-sm text-muted mt-1.5 leading-relaxed">
            Busca simultáneamente en videojuegos, series, películas, anime, libros y manga.
          </p>
        </div>
      </div>

    </div>
  `
})
export class SearchComponent {
  supabase = inject(SupabaseService);
  mediaService = inject(MediaService);
  toast = inject(ToastService);

  filters: { id: SearchFilterType; label: string }[] = [
    { id: 'all', label: 'Todo' },
    { id: 'game', label: 'Juegos' },
    { id: 'show', label: 'Series' },
    { id: 'movie', label: 'Películas' },
    { id: 'anime', label: 'Anime' },
    { id: 'book', label: 'Libros' },
    { id: 'manga', label: 'Manga' },
  ];

  skeletonItems = Array.from({ length: 12 }, (_, i) => i);

  query = '';
  lastQuery = '';

  activeType = signal<SearchFilterType>('all');
  results = signal<UniversalMediaItem[]>([]);
  loading = signal(false);
  loadingStatusText = signal('');
  hasSearched = false;
  scrolled = false;
  selectedItem = signal<UniversalMediaItem | null>(null);

  @HostListener('window:scroll', [])
  onWindowScroll() {
    this.scrolled = window.scrollY > 10;
  }

  activeFilterLabel(): string {
    return this.filters.find(f => f.id === this.activeType())?.label || 'Todo';
  }

  selectFilter(type: SearchFilterType) {
    if (this.activeType() === type) return;
    this.activeType.set(type);
    if (this.query.trim()) {
      this.search();
    }
  }

  clearSearch() {
    this.query = '';
    this.lastQuery = '';
    this.hasSearched = false;
    this.results.set([]);
  }

  async search() {
    const trimmed = this.query.trim();
    if (!trimmed) return;

    this.loading.set(true);
    this.hasSearched = true;
    this.lastQuery = trimmed;
    this.results.set([]);
    setTimeout(() => {
      if (this.loading()) this.loadingStatusText.set('Buscando resultados');
    }, 80);

    try {
      const selected = this.activeType();
      const body: { query: string; types?: string[] } = { query: trimmed };
      if (selected !== 'all') {
        body.types = [selected];
      }

      const { data, error }: any = await this.supabase.client.functions.invoke('search-universal', {
        body
      });

      if (error) throw error;
      this.results.set(Array.isArray(data) ? data : []);
    } catch (e) {
      console.error('Search failed', e);
      this.toast.error('Error al buscar en el catálogo.');
    } finally {
      this.loading.set(false);
      this.loadingStatusText.set('');
    }
  }

  onItemClick(item: UniversalMediaItem) {
    this.selectedItem.set(item);
  }

  onStatusUpdated() {
    if (this.query.trim()) {
      this.search();
    }
  }
}
