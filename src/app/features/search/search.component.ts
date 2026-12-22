import { Component, DestroyRef, ElementRef, HostListener, OnInit, ViewChild, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Subject, debounceTime, distinctUntilChanged, map } from 'rxjs';
import { SupabaseService } from '../../core/supabase.service';
import { MediaType, UniversalMediaItem } from '../../models/media';
import { MediaCardComponent } from '../../shared/components/media-card/media-card.component';
import { MediaDetailModalComponent } from '../../shared/components/media-detail-modal/media-detail-modal.component';
import { MediaService } from '../../core/media.service';
import { ToastService } from '../../core/toast.service';

type SearchFilterType = MediaType | 'all';

interface SearchCategoryCard {
  id: MediaType;
  label: string;
  subtitle: string;
  color: string;
  glowClass: string;
  bgGradient: string;
}

interface PopularSearchChip {
  term: string;
  color: string;
}

@Component({
  selector: 'app-search',
  standalone: true,
  imports: [CommonModule, FormsModule, MediaCardComponent, MediaDetailModalComponent],
  template: `
    <div class="min-h-screen text-ink px-5 sm:px-8 lg:px-10 pb-24">

      <!-- Detail Modal -->
      <app-media-detail-modal
        [item]="selectedItem()"
        (close)="selectedItem.set(null)"
        (statusUpdated)="onStatusUpdated()"
      ></app-media-detail-modal>

      <p class="sr-only" role="status">{{ loadingStatusText() }}</p>

      <!-- Sticky Search Header -->
      <div
        class="sticky top-0 z-20 -mx-5 px-5 sm:-mx-8 sm:px-8 lg:-mx-10 lg:px-10 pt-6 pb-4 bg-[#0B0D12]/75 backdrop-blur-xl border-b transition-colors duration-200"
        [ngClass]="scrolled ? 'border-white/[0.09]' : 'border-transparent'"
      >
        <div class="max-w-7xl mx-auto">
          <div class="flex items-baseline justify-between gap-4 mb-4">
            <h1 class="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-ink">Explorar</h1>
            <span *ngIf="activeType() !== 'all'" class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-medium bg-white/[0.05] border border-white/[0.1] text-ink/90">
              <span
                class="w-1.5 h-1.5 rounded-full"
                [style.backgroundColor]="getTypeColor(activeType())"
                [style.boxShadow]="'0 0 8px ' + getTypeColor(activeType())"
              ></span>
              {{ activeFilterLabel() }}
            </span>
          </div>

          <div class="flex flex-col gap-3.5">
            <!-- Search Input with contrast & focus halo -->
            <form
              (submit)="search()"
              class="relative max-w-2xl rounded-xl border border-white/[0.12] bg-surface/90 backdrop-blur-md shadow-[0_8px_28px_-14px_rgba(0,0,0,0.8)] transition-all duration-200 focus-within:border-accent/70 focus-within:bg-elevated/90 focus-within:shadow-[0_0_0_4px_rgba(99,102,241,0.16),0_14px_34px_-12px_rgba(99,102,241,0.35)]"
            >
              <svg
                class="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 w-[18px] h-[18px] text-muted"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.85"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="7"/>
                <path d="m20 20-3.5-3.5"/>
              </svg>

              <input
                #searchInput
                type="text"
                enterkeyhint="search"
                [(ngModel)]="query"
                (ngModelChange)="onQueryChange($event)"
                name="query"
                placeholder="Buscar juegos, series, películas, anime, libros o manga..."
                aria-label="Buscar en el catálogo"
                class="w-full pl-11 pr-28 py-3.5 rounded-xl bg-transparent text-sm text-ink placeholder:text-muted/80 outline-none"
              >

              <div class="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                <button
                  *ngIf="query"
                  type="button"
                  (click)="clearSearch()"
                  aria-label="Limpiar búsqueda"
                  class="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-white/[0.08] transition-colors"
                >
                  <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M18 6 6 18"/>
                    <path d="m6 6 12 12"/>
                  </svg>
                </button>
                <button
                  type="submit"
                  [disabled]="loading() || !query.trim()"
                  class="px-3.5 py-2 rounded-lg bg-accent hover:bg-accent-hover disabled:opacity-40 text-white text-xs font-semibold transition-all shadow-[0_4px_14px_-4px_rgba(99,102,241,0.65)] active:scale-[0.97]"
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
                class="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-all duration-200 border shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                [ngClass]="activeType() === filter.id
                  ? 'text-white shadow-sm'
                  : 'bg-white/[0.035] hover:bg-white/[0.08] text-muted hover:text-ink border-white/[0.09]'"
                [style.backgroundColor]="activeType() === filter.id ? getFilterActiveBg(filter.id) : null"
                [style.borderColor]="activeType() === filter.id ? getFilterActiveBorder(filter.id) : null"
              >
                <span
                  *ngIf="filter.id !== 'all'"
                  class="w-1.5 h-1.5 rounded-full shrink-0"
                  [style.backgroundColor]="getTypeColor(filter.id)"
                ></span>
                {{ filter.label }}
              </button>
            </div>
          </div>
        </div>
      </div>

      <div class="max-w-7xl mx-auto mt-7">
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
          <div class="flex items-center justify-between gap-4 mb-5">
            <p class="text-xs text-muted tabular-nums">
              {{ results().length }} {{ results().length === 1 ? 'resultado' : 'resultados' }} para
              <span class="text-ink font-semibold">«{{ lastQuery }}»</span>
              <ng-container *ngIf="activeType() !== 'all'"> en {{ activeFilterLabel() }}</ng-container>
            </p>
            <button
              type="button"
              (click)="clearSearch()"
              class="text-xs font-medium text-muted hover:text-ink transition-colors"
            >
              Nueva búsqueda
            </button>
          </div>
          <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-x-4 gap-y-7 pt-1 pb-2 animate-fade-in">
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
          class="rounded-2xl bg-white/[0.03] backdrop-blur-md border border-white/[0.08] py-16 px-6 text-center max-w-lg mx-auto mt-10 animate-fade-in"
        >
          <div class="w-12 h-12 rounded-xl bg-elevated border border-white/[0.1] flex items-center justify-center mx-auto mb-4 text-muted">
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
            class="mt-5 px-4 py-2 rounded-xl bg-elevated hover:bg-white/10 border border-white/[0.1] text-xs font-medium text-ink transition-colors"
          >
            Buscar en todas las categorías
          </button>
        </div>

        <!-- Rich Initial Idle State -->
        <div
          *ngIf="!loading() && !hasSearched"
          class="space-y-10 animate-fade-in"
        >
          <!-- Popular Searches -->
          <section>
            <div class="flex items-center justify-between gap-4 mb-3.5">
              <div>
                <h2 class="font-display text-lg sm:text-xl font-semibold tracking-tight text-ink">
                  Encuentra tu próxima historia
                </h2>
                <p class="text-sm text-muted mt-1">
                  Prueba una búsqueda popular o elige una categoría para filtrar el catálogo.
                </p>
              </div>
            </div>

            <div class="mt-5">
              <p class="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted mb-3">
                Búsquedas populares
              </p>
              <div class="flex flex-wrap gap-2.5">
                <button
                  *ngFor="let chip of popularSearches"
                  type="button"
                  (click)="searchPopular(chip.term)"
                  class="group inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium text-ink/90 hover:text-white bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.09] hover:border-white/[0.2] backdrop-blur-md transition-all duration-200 motion-safe:hover:-translate-y-0.5 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <span
                    class="w-1.5 h-1.5 rounded-full shrink-0 transition-transform duration-200 group-hover:scale-125"
                    [style.backgroundColor]="chip.color"
                    [style.boxShadow]="'0 0 8px ' + chip.color"
                  ></span>
                  <span>{{ chip.term }}</span>
                </button>
              </div>
            </div>
          </section>

          <!-- Visual Category Cards -->
          <section>
            <div class="flex items-baseline justify-between mb-4">
              <h3 class="font-display text-base sm:text-lg font-semibold tracking-tight text-ink">
                Explora por categoría
              </h3>
              <button
                *ngIf="activeType() !== 'all'"
                type="button"
                (click)="selectFilter('all')"
                class="text-xs font-medium text-muted hover:text-ink transition-colors"
              >
                Ver todo
              </button>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <button
                *ngFor="let cat of categories"
                type="button"
                (click)="focusCategory(cat.id)"
                class="group relative text-left rounded-2xl p-5 border backdrop-blur-md overflow-hidden transition-all duration-300 ease-out motion-safe:hover:-translate-y-0.5 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
                [ngClass]="[cat.glowClass, activeType() === cat.id ? 'border-white/25' : 'border-white/[0.08]']"
                [style.background]="cat.bgGradient"
              >
                <div class="relative z-10 flex items-start justify-between gap-4">
                  <div class="flex items-start gap-3.5 min-w-0">
                    <div
                      class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border border-white/[0.12] bg-black/30 backdrop-blur-md transition-transform duration-300 motion-safe:group-hover:scale-105"
                      [style.color]="cat.color"
                      [style.boxShadow]="'0 0 20px -6px ' + cat.color"
                    >
                      <ng-container [ngSwitch]="cat.id">
                        <svg *ngSwitchCase="'game'" class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <rect x="2" y="6" width="20" height="12" rx="3"/>
                          <path d="M6 12h4"/>
                          <path d="M8 10v4"/>
                          <circle cx="15" cy="11" r="0.75" fill="currentColor"/>
                          <circle cx="17.5" cy="13" r="0.75" fill="currentColor"/>
                        </svg>
                        <svg *ngSwitchCase="'show'" class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <rect x="2" y="7" width="20" height="14" rx="2"/>
                          <polyline points="17 2 12 7 7 2"/>
                        </svg>
                        <svg *ngSwitchCase="'movie'" class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <rect x="2" y="4" width="20" height="16" rx="2"/>
                          <path d="M2 9h20"/>
                          <path d="m7 4 3 5"/>
                          <path d="m14 4 3 5"/>
                        </svg>
                        <svg *ngSwitchCase="'anime'" class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <path d="M12 3l2.2 5.8L20 11l-5.8 2.2L12 19l-2.2-5.8L4 11l5.8-2.2L12 3z"/>
                          <path d="M19 3v3"/>
                          <path d="M17.5 4.5h3"/>
                        </svg>
                        <svg *ngSwitchCase="'book'" class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <path d="M2 5.5A2.5 2.5 0 0 1 4.5 3H12v18H4.5A2.5 2.5 0 0 1 2 18.5v-13z"/>
                          <path d="M22 5.5A2.5 2.5 0 0 0 19.5 3H12v18h7.5a2.5 2.5 0 0 0 2.5-2.5v-13z"/>
                        </svg>
                        <svg *ngSwitchCase="'manga'" class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <rect x="3" y="3" width="8" height="10" rx="1.5"/>
                          <rect x="13" y="3" width="8" height="6" rx="1.5"/>
                          <rect x="13" y="11" width="8" height="10" rx="1.5"/>
                          <rect x="3" y="15" width="8" height="6" rx="1.5"/>
                        </svg>
                      </ng-container>
                    </div>

                    <div class="min-w-0">
                      <div class="flex items-center gap-2">
                        <span class="font-display text-base font-semibold text-ink group-hover:text-white transition-colors">
                          {{ cat.label }}
                        </span>
                        <span
                          *ngIf="activeType() === cat.id"
                          class="px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider bg-black/40 border border-white/15"
                          [style.color]="cat.color"
                        >
                          Activo
                        </span>
                      </div>
                      <p class="text-xs text-muted mt-1 leading-relaxed">
                        {{ cat.subtitle }}
                      </p>
                    </div>
                  </div>

                  <svg
                    class="w-4 h-4 text-muted group-hover:text-ink transition-all duration-200 shrink-0 mt-1 motion-safe:group-hover:translate-x-0.5"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.75"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    aria-hidden="true"
                  >
                    <path d="m9 18 6-6-6-6"/>
                  </svg>
                </div>
              </button>
            </div>
          </section>
        </div>
      </div>

    </div>
  `
})
export class SearchComponent implements OnInit {
  private route = inject(ActivatedRoute);
  private destroyRef = inject(DestroyRef);
  supabase = inject(SupabaseService);
  mediaService = inject(MediaService);
  toast = inject(ToastService);

  @ViewChild('searchInput') searchInput?: ElementRef<HTMLInputElement>;

  filters: { id: SearchFilterType; label: string }[] = [
    { id: 'all', label: 'Todo' },
    { id: 'game', label: 'Juegos' },
    { id: 'show', label: 'Series' },
    { id: 'movie', label: 'Películas' },
    { id: 'anime', label: 'Anime' },
    { id: 'book', label: 'Libros' },
    { id: 'manga', label: 'Manga' },
  ];

  popularSearches: PopularSearchChip[] = [
    { term: 'Elden Ring', color: '#818CF8' },
    { term: 'Attack on Titan', color: '#F472B6' },
    { term: 'Dune', color: '#F59E0B' },
    { term: 'Breaking Bad', color: '#38BDF8' },
    { term: 'Berserk', color: '#FB923C' },
    { term: 'The Last of Us', color: '#818CF8' },
    { term: 'One Piece', color: '#F472B6' },
    { term: 'Harry Potter', color: '#34D399' },
  ];

  categories: SearchCategoryCard[] = [
    {
      id: 'game',
      label: 'Juegos',
      subtitle: 'RPG, indies, acción y horas jugadas',
      color: '#818CF8',
      glowClass: 'card-glow-game',
      bgGradient: 'radial-gradient(circle at 0% 0%, rgba(129,140,248,0.18), transparent 62%), rgba(18,21,28,0.72)'
    },
    {
      id: 'show',
      label: 'Series',
      subtitle: 'Temporadas, episodios y estrenos semanales',
      color: '#38BDF8',
      glowClass: 'card-glow-show',
      bgGradient: 'radial-gradient(circle at 0% 0%, rgba(56,189,248,0.16), transparent 62%), rgba(18,21,28,0.72)'
    },
    {
      id: 'movie',
      label: 'Películas',
      subtitle: 'Cine clásico, sagas y novedades',
      color: '#F59E0B',
      glowClass: 'card-glow-movie',
      bgGradient: 'radial-gradient(circle at 0% 0%, rgba(245,158,11,0.16), transparent 62%), rgba(18,21,28,0.72)'
    },
    {
      id: 'anime',
      label: 'Anime',
      subtitle: 'Shōnen, seinen, OVAs y películas animadas',
      color: '#F472B6',
      glowClass: 'card-glow-anime',
      bgGradient: 'radial-gradient(circle at 0% 0%, rgba(244,114,182,0.16), transparent 62%), rgba(18,21,28,0.72)'
    },
    {
      id: 'book',
      label: 'Libros',
      subtitle: 'Novelas, fantasía, ciencia ficción y ensayo',
      color: '#34D399',
      glowClass: 'card-glow-book',
      bgGradient: 'radial-gradient(circle at 0% 0%, rgba(52,211,153,0.16), transparent 62%), rgba(18,21,28,0.72)'
    },
    {
      id: 'manga',
      label: 'Manga',
      subtitle: 'Capítulos al día, tomos y obras maestras',
      color: '#FB923C',
      glowClass: 'card-glow-manga',
      bgGradient: 'radial-gradient(circle at 0% 0%, rgba(251,146,60,0.16), transparent 62%), rgba(18,21,28,0.72)'
    },
  ];

  skeletonItems = Array.from({ length: 12 }, (_, i) => i);

  private searchQuery$ = new Subject<string>();
  private searchRequestId = 0;

  query = '';
  lastQuery = '';

  activeType = signal<SearchFilterType>('all');
  results = signal<UniversalMediaItem[]>([]);
  loading = signal(false);
  loadingStatusText = signal('');
  hasSearched = false;
  scrolled = false;
  selectedItem = signal<UniversalMediaItem | null>(null);

  ngOnInit() {
    const validTypes: SearchFilterType[] = ['all', 'game', 'show', 'movie', 'anime', 'book', 'manga'];
    this.route.queryParams
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(params => {
        const rawType = params['type'] as SearchFilterType | undefined;
        if (rawType && validTypes.includes(rawType)) {
          this.activeType.set(rawType);
        }
      });

    this.searchQuery$
      .pipe(
        map(value => value.trim()),
        debounceTime(400),
        distinctUntilChanged(),
        takeUntilDestroyed(this.destroyRef)
      )
      .subscribe(trimmed => {
        if (trimmed.length >= 2 && trimmed !== this.lastQuery) {
          this.search();
        }
      });
  }

  @HostListener('window:scroll', [])
  onWindowScroll() {
    this.scrolled = window.scrollY > 10;
  }

  getTypeColor(type: SearchFilterType): string {
    switch (type) {
      case 'game': return '#818CF8';
      case 'show': return '#38BDF8';
      case 'movie': return '#F59E0B';
      case 'anime': return '#F472B6';
      case 'book': return '#34D399';
      case 'manga': return '#FB923C';
      default: return '#6366F1';
    }
  }

  getFilterActiveBg(type: SearchFilterType): string {
    switch (type) {
      case 'game': return 'rgba(129, 140, 248, 0.20)';
      case 'show': return 'rgba(56, 189, 248, 0.18)';
      case 'movie': return 'rgba(245, 158, 11, 0.18)';
      case 'anime': return 'rgba(244, 114, 182, 0.18)';
      case 'book': return 'rgba(52, 211, 153, 0.18)';
      case 'manga': return 'rgba(251, 146, 60, 0.18)';
      default: return '#6366F1';
    }
  }

  getFilterActiveBorder(type: SearchFilterType): string {
    switch (type) {
      case 'game': return 'rgba(129, 140, 248, 0.55)';
      case 'show': return 'rgba(56, 189, 248, 0.55)';
      case 'movie': return 'rgba(245, 158, 11, 0.55)';
      case 'anime': return 'rgba(244, 114, 182, 0.55)';
      case 'book': return 'rgba(52, 211, 153, 0.55)';
      case 'manga': return 'rgba(251, 146, 60, 0.55)';
      default: return '#6366F1';
    }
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

  focusCategory(type: MediaType) {
    this.activeType.set(type);
    if (this.query.trim()) {
      this.search();
      return;
    }
    this.searchInput?.nativeElement.focus();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  onQueryChange(value: string) {
    const trimmed = value.trim();
    if (!trimmed) {
      this.searchRequestId++;
      this.lastQuery = '';
      this.hasSearched = false;
      this.loading.set(false);
      this.loadingStatusText.set('');
      this.results.set([]);
      this.searchQuery$.next('');
      return;
    }

    this.searchQuery$.next(value);
  }

  searchPopular(term: string) {
    this.query = term;
    this.searchQuery$.next(term);
    this.activeType.set('all');
    this.search();
  }

  clearSearch() {
    this.searchRequestId++;
    this.query = '';
    this.lastQuery = '';
    this.hasSearched = false;
    this.loading.set(false);
    this.loadingStatusText.set('');
    this.results.set([]);
    this.searchQuery$.next('');
  }

  async search() {
    const trimmed = this.query.trim();
    if (!trimmed) return;

    const reqId = ++this.searchRequestId;
    this.loading.set(true);
    this.hasSearched = true;
    this.lastQuery = trimmed;
    this.results.set([]);
    setTimeout(() => {
      if (reqId === this.searchRequestId && this.loading()) {
        this.loadingStatusText.set('Buscando resultados');
      }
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
      if (reqId !== this.searchRequestId) return;

      const rawResults: UniversalMediaItem[] = Array.isArray(data) ? data : [];
      const enriched = await this.enrichResultsWithLibrary(rawResults);
      if (reqId !== this.searchRequestId) return;

      this.results.set(enriched);
    } catch (e) {
      if (reqId !== this.searchRequestId) return;
      console.error('Search failed', e);
      this.toast.error('Error al buscar en el catálogo.');
    } finally {
      if (reqId === this.searchRequestId) {
        this.loading.set(false);
        this.loadingStatusText.set('');
      }
    }
  }

  onItemClick(item: UniversalMediaItem) {
    this.selectedItem.set({
      ...item,
      external_id: item.external_id || item.id
    });
  }

  async onStatusUpdated() {
    const currentResults = this.results();
    if (currentResults.length > 0) {
      const enriched = await this.enrichResultsWithLibrary(currentResults);
      this.results.set(enriched);

      const currentSelected = this.selectedItem();
      if (currentSelected) {
        const selectedExtId = currentSelected.external_id || currentSelected.id;
        currentSelected.external_id = selectedExtId;
      }
      return;
    }

    if (this.query.trim()) {
      await this.search();
    }
  }

  /**
   * Cruza los resultados de búsqueda con la biblioteca real del usuario para
   * adjuntar el estado de tracking y preservar `external_id` para `media-details`.
   */
  private async enrichResultsWithLibrary(items: UniversalMediaItem[]): Promise<UniversalMediaItem[]> {
    if (items.length === 0) return items;

    try {
      const { data: { session } } = await this.supabase.client.auth.getSession();
      if (!session?.user) {
        return items.map(item => ({
          ...item,
          external_id: item.external_id || item.id
        }));
      }

      const library = await this.mediaService.getLibrary(session.user.id);
      const byTypeAndExtId = new Map<string, UniversalMediaItem>();
      const byTypeAndTitle = new Map<string, UniversalMediaItem>();

      for (const tracked of library) {
        const trackedExtId = tracked.external_id != null ? String(tracked.external_id).trim() : '';
        if (trackedExtId) {
          byTypeAndExtId.set(`${tracked.type}:${trackedExtId}`, tracked);
        }
        const normalizedTitle = tracked.title?.trim().toLowerCase();
        if (normalizedTitle) {
          byTypeAndTitle.set(`${tracked.type}:${normalizedTitle}`, tracked);
        }
      }

      return items.map(item => {
        const externalId = String(item.external_id || item.id || '').trim();
        const normalizedTitle = (item.title || '').trim().toLowerCase();
        const matched =
          (externalId ? byTypeAndExtId.get(`${item.type}:${externalId}`) : undefined) ||
          (normalizedTitle ? byTypeAndTitle.get(`${item.type}:${normalizedTitle}`) : undefined);

        if (matched?.tracking) {
          return {
            ...item,
            id: matched.tracking.id || matched.id || item.id,
            external_id: externalId || matched.external_id || item.id,
            tracking: { ...matched.tracking }
          };
        }

        return {
          ...item,
          id: externalId || item.id,
          external_id: externalId || item.id,
          tracking: null
        };
      });
    } catch (e) {
      console.error('Failed to enrich search results with user library', e);
      return items.map(item => ({
        ...item,
        external_id: item.external_id || item.id
      }));
    }
  }
}
