import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { CalendarEntry, CalendarService } from '../../core/calendar.service';
import { SupabaseService } from '../../core/supabase.service';
import { MediaType, UniversalMediaItem } from '../../models/media';
import { MediaDetailModalComponent } from '../../shared/components/media-detail-modal/media-detail-modal.component';

type CalendarFilterId = 'all' | 'show' | 'anime' | 'movie' | 'game' | 'manga';

interface CalendarFilterOption {
  id: CalendarFilterId;
  label: string;
  color: string | null;
}

type SectionKey = 'today' | 'tomorrow' | 'week' | 'later' | 'recent';

interface CalendarSection {
  key: SectionKey;
  title: string;
  caption: string;
  dotClass: string;
  entries: CalendarEntry[];
}

@Component({
  selector: 'app-calendar',
  standalone: true,
  imports: [CommonModule, RouterModule, MediaDetailModalComponent],
  template: `
    <div class="min-h-screen text-ink px-5 sm:px-8 lg:px-10 py-6 pb-28 sm:pb-14">
      <div class="max-w-5xl mx-auto">

        <app-media-detail-modal
          [item]="selectedItem()"
          (close)="selectedItem.set(null)"
          (statusUpdated)="loadCalendar()"
        ></app-media-detail-modal>

        <!-- Accessible status region -->
        <p class="sr-only" role="status">{{ loading() ? 'Cargando calendario de estrenos' : '' }}</p>

        <!-- Editorial Header -->
        <header class="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-7">
          <div>
            <p class="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted mb-1">
              Agenda personal
            </p>
            <h1 class="font-display text-2xl sm:text-3xl font-bold tracking-tight text-ink">
              Calendario de estrenos
            </h1>
            <p class="text-sm text-muted mt-1 max-w-xl">
              Episodios, capítulos, DLCs y películas de tus obras seguidas para los próximos 60 días.
            </p>
          </div>

          <div *ngIf="!loading() && entries().length > 0" class="flex items-center gap-2.5 shrink-0">
            <span class="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/[0.04] border border-white/[0.09] text-xs font-medium text-ink/90 tabular-nums">
              <span class="w-1.5 h-1.5 rounded-full bg-gold shadow-[0_0_8px_#E5A93C]"></span>
              {{ filteredEntries().length }}
              {{ filteredEntries().length === 1 ? 'estreno' : 'estrenos' }}
            </span>
          </div>
        </header>

        <!-- Type Filter Pills -->
        <div
          role="group"
          aria-label="Filtrar estrenos por tipo"
          class="flex items-center gap-2 overflow-x-auto scrollbar-hide pb-1 mb-7 -mx-5 px-5 sm:mx-0 sm:px-0"
        >
          <button
            *ngFor="let filter of filters"
            type="button"
            (click)="activeFilter.set(filter.id)"
            [attr.aria-pressed]="activeFilter() === filter.id"
            class="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-all duration-200 border shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            [ngClass]="activeFilter() === filter.id
              ? 'bg-accent/15 text-ink border-accent/45 shadow-sm'
              : 'bg-white/[0.035] hover:bg-white/[0.08] text-muted hover:text-ink border-white/[0.08]'"
          >
            <span
              *ngIf="filter.color"
              class="w-1.5 h-1.5 rounded-full shrink-0"
              [style.backgroundColor]="filter.color"
              [style.boxShadow]="activeFilter() === filter.id ? '0 0 8px ' + filter.color : 'none'"
            ></span>
            <span>{{ filter.label }}</span>
            <span
              *ngIf="!loading()"
              class="font-display text-[11px] tabular-nums"
              [ngClass]="activeFilter() === filter.id ? 'text-ink/90' : 'text-muted/65'"
            >
              {{ countByFilter(filter.id) }}
            </span>
          </button>
        </div>

        <!-- Skeleton Loader -->
        <div *ngIf="loading()" aria-busy="true" inert aria-hidden="true" class="space-y-8">
          <div *ngFor="let group of [1, 2]" class="space-y-3.5">
            <div class="flex items-center gap-2.5">
              <div class="w-2 h-2 rounded-full skeleton-block"></div>
              <div class="h-4 w-32 rounded skeleton-block"></div>
            </div>
            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div
                *ngFor="let card of [1, 2, 3, 4]"
                class="rounded-2xl bg-white/[0.03] border border-white/[0.07] p-3.5 flex items-center gap-3.5"
              >
                <div class="w-14 aspect-[2/3] rounded-lg skeleton-block shrink-0"></div>
                <div class="flex-1 space-y-2.5 min-w-0">
                  <div class="flex items-center gap-2">
                    <div class="h-4 w-16 rounded-md skeleton-block"></div>
                    <div class="h-3 w-20 rounded skeleton-block"></div>
                  </div>
                  <div class="h-4 w-3/4 rounded skeleton-block"></div>
                  <div class="h-3 w-1/2 rounded skeleton-block"></div>
                </div>
                <div class="w-12 h-14 rounded-xl skeleton-block shrink-0"></div>
              </div>
            </div>
          </div>
        </div>

        <!-- Editorial Empty State (no releases at all) -->
        <section
          *ngIf="!loading() && entries().length === 0"
          class="relative overflow-hidden rounded-2xl border border-white/[0.09] bg-surface/80 backdrop-blur-md p-8 sm:p-12 text-center shadow-editorial animate-fade-in"
          style="background-image: radial-gradient(ellipse 65% 80% at 50% 0%, rgba(99, 102, 241, 0.14), transparent 65%);"
        >
          <div class="w-14 h-14 rounded-2xl bg-elevated/90 border border-white/[0.1] flex items-center justify-center mx-auto mb-5 text-[#818CF8] shadow-[0_0_28px_-8px_rgba(99,102,241,0.65)]">
            <svg class="w-7 h-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect x="3" y="4" width="18" height="18" rx="2"/>
              <path d="M16 2v4"/>
              <path d="M8 2v4"/>
              <path d="M3 10h18"/>
              <path d="M8 14h.01"/>
              <path d="M12 14h.01"/>
              <path d="M16 14h.01"/>
              <path d="M8 18h.01"/>
              <path d="M12 18h.01"/>
            </svg>
          </div>
          <h2 class="font-display text-xl sm:text-2xl font-semibold text-ink tracking-tight mb-2.5">
            Sin estrenos próximos en tu agenda
          </h2>
          <p class="text-sm text-muted max-w-md mx-auto leading-relaxed mb-7">
            Añade series, anime, manga, películas o juegos a tu biblioteca para ver aquí sus próximos episodios, capítulos, DLCs y estrenos.
          </p>
          <a
            routerLink="/search"
            class="inline-flex items-center gap-2.5 px-5 py-3 rounded-xl bg-accent hover:bg-accent-hover text-white text-sm font-semibold transition-all shadow-[0_10px_28px_-8px_rgba(99,102,241,0.75)] motion-safe:hover:-translate-y-0.5 active:scale-[0.98]"
          >
            <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7"/>
              <path d="m20 20-3.5-3.5"/>
            </svg>
            <span>Explorar catálogo</span>
          </a>
        </section>

        <!-- Filtered Empty State (entries exist, none in selected category) -->
        <section
          *ngIf="!loading() && entries().length > 0 && filteredEntries().length === 0"
          class="rounded-2xl border border-white/[0.08] bg-surface/70 backdrop-blur-md p-8 sm:p-10 text-center animate-fade-in"
        >
          <div class="w-11 h-11 rounded-xl bg-elevated border border-hairline flex items-center justify-center mx-auto mb-4 text-muted">
            <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect x="3" y="4" width="18" height="18" rx="2"/>
              <path d="M16 2v4"/>
              <path d="M8 2v4"/>
              <path d="M3 10h18"/>
            </svg>
          </div>
          <h2 class="font-display text-lg font-semibold text-ink mb-1.5">
            No hay estrenos próximos en {{ activeFilterLabel() }}
          </h2>
          <p class="text-xs sm:text-sm text-muted max-w-sm mx-auto mb-5">
            Prueba otro filtro o descubre nuevas obras para seguir en el catálogo.
          </p>
          <div class="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              (click)="activeFilter.set('all')"
              class="px-4 py-2 rounded-xl bg-white/[0.07] hover:bg-white/[0.12] border border-white/[0.1] text-xs font-medium text-ink transition-colors"
            >
              Ver todo
            </button>
            <a
              routerLink="/search"
              class="px-4 py-2 rounded-xl bg-accent hover:bg-accent-hover text-xs font-semibold text-white transition-colors"
            >
              Explorar catálogo
            </a>
          </div>
        </section>

        <!-- Grouped Release Sections -->
        <div *ngIf="!loading() && sections().length > 0" class="space-y-9 animate-fade-in">
          <section *ngFor="let section of sections()">
            <div class="flex items-center justify-between gap-3 mb-3.5">
              <div class="flex items-center gap-2.5 min-w-0">
                <span class="w-2 h-2 rounded-full shrink-0" [ngClass]="section.dotClass"></span>
                <h2 class="font-display text-base sm:text-lg font-semibold tracking-tight text-ink">
                  {{ section.title }}
                </h2>
                <span class="text-xs text-muted hidden sm:inline">{{ section.caption }}</span>
              </div>
              <span class="px-2 py-0.5 rounded-full bg-white/[0.05] border border-white/[0.08] font-display text-[11px] text-muted tabular-nums shrink-0">
                {{ section.entries.length }}
              </span>
            </div>

            <div class="grid grid-cols-1 md:grid-cols-2 gap-3">
              <button
                *ngFor="let entry of section.entries; trackBy: trackByEntryId"
                type="button"
                (click)="onEntryClick(entry)"
                [disabled]="!entry.item"
                class="group w-full text-left rounded-2xl bg-white/[0.035] hover:bg-white/[0.07] backdrop-blur-md border border-white/[0.08] hover:border-white/[0.16] p-3.5 transition-all duration-200 flex items-center gap-3.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:cursor-default"
              >
                <!-- Cover Thumbnail -->
                <div class="w-14 sm:w-[60px] aspect-[2/3] rounded-xl overflow-hidden bg-elevated border border-white/[0.1] shrink-0 shadow-card">
                  <img
                    [src]="getEntryCover(entry)"
                    [alt]="entry.parent_title"
                    loading="lazy"
                    decoding="async"
                    (error)="onImageError(entry.id)"
                    class="w-full h-full object-cover transition-transform duration-300 motion-safe:group-hover:scale-105"
                  >
                </div>

                <!-- Content -->
                <div class="flex-1 min-w-0">
                  <div class="flex flex-wrap items-center gap-1.5 mb-1.5">
                    <span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-semibold tracking-wide bg-[#0B0D12]/70 border border-white/[0.1] text-ink/90">
                      <span
                        class="w-1.5 h-1.5 rounded-full shrink-0"
                        [style.backgroundColor]="getTypeColor(entry.media_type)"
                        [style.boxShadow]="'0 0 6px ' + getTypeColor(entry.media_type)"
                      ></span>
                      {{ getEntryTypeLabel(entry) }}
                    </span>
                    <span class="text-[11px] font-medium text-muted tabular-nums truncate">
                      {{ entry.subtitle }}
                    </span>
                  </div>

                  <p class="font-display text-sm sm:text-[15px] font-semibold text-ink group-hover:text-white truncate transition-colors">
                    {{ entry.parent_title }}
                  </p>
                  <p
                    *ngIf="entry.type !== 'movie'"
                    class="text-xs text-muted truncate mt-0.5"
                  >
                    {{ entry.title }}
                  </p>
                  <p
                    *ngIf="entry.type === 'movie'"
                    class="text-xs text-muted truncate mt-0.5"
                  >
                    {{ formatFullDate(entry.date) }}
                  </p>
                </div>

                <!-- Date Chip -->
                <div class="shrink-0 flex items-center gap-2">
                  <div class="w-12 py-1.5 px-1 rounded-xl bg-[#0B0D12]/75 border border-white/[0.08] text-center tabular-nums">
                    <p class="text-[10px] font-semibold uppercase tracking-wider text-muted leading-none">
                      {{ getShortMonth(entry.date) }}
                    </p>
                    <p class="font-display text-base font-bold text-ink leading-tight mt-0.5">
                      {{ getDayNumber(entry.date) }}
                    </p>
                  </div>

                  <svg
                    *ngIf="entry.item"
                    class="w-4 h-4 text-muted/60 group-hover:text-ink transition-colors hidden sm:block"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.85"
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
export class CalendarComponent implements OnInit {
  private calendarService = inject(CalendarService);
  private supabase = inject(SupabaseService);

  filters: CalendarFilterOption[] = [
    { id: 'all', label: 'Todo', color: null },
    { id: 'show', label: 'Series', color: '#38BDF8' },
    { id: 'anime', label: 'Anime', color: '#F472B6' },
    { id: 'movie', label: 'Películas', color: '#F59E0B' },
    { id: 'game', label: 'Juegos / DLCs', color: '#818CF8' },
    { id: 'manga', label: 'Manga', color: '#FB923C' }
  ];

  loading = signal(true);
  entries = signal<CalendarEntry[]>([]);
  activeFilter = signal<CalendarFilterId>('all');
  selectedItem = signal<UniversalMediaItem | null>(null);
  private failedImages = signal<Set<string>>(new Set());

  filteredEntries = computed(() => {
    const filter = this.activeFilter();
    const all = this.entries();
    if (filter === 'all') return all;
    return all.filter(entry => entry.media_type === filter);
  });

  sections = computed<CalendarSection[]>(() => {
    const list = this.filteredEntries();
    if (list.length === 0) return [];

    const todayStr = this.getTodayLocalIso();
    const buckets: Record<SectionKey, CalendarEntry[]> = {
      today: [],
      tomorrow: [],
      week: [],
      later: [],
      recent: []
    };

    for (const entry of list) {
      const diff = this.diffDaysFromToday(entry.date, todayStr);
      if (diff < 0) {
        buckets.recent.push(entry);
      } else if (diff === 0) {
        buckets.today.push(entry);
      } else if (diff === 1) {
        buckets.tomorrow.push(entry);
      } else if (diff <= 7) {
        buckets.week.push(entry);
      } else {
        buckets.later.push(entry);
      }
    }

    const definitions: Array<Omit<CalendarSection, 'entries'>> = [
      {
        key: 'today',
        title: 'Hoy',
        caption: 'Estrenos de hoy',
        dotClass: 'bg-gold shadow-[0_0_8px_#E5A93C]'
      },
      {
        key: 'tomorrow',
        title: 'Mañana',
        caption: 'Lanzamientos de mañana',
        dotClass: 'bg-[#818CF8] shadow-[0_0_8px_#818CF8]'
      },
      {
        key: 'week',
        title: 'Próximos 7 días',
        caption: 'Esta semana',
        dotClass: 'bg-[#38BDF8]'
      },
      {
        key: 'later',
        title: 'Más adelante',
        caption: 'Próximos 60 días',
        dotClass: 'bg-white/40'
      },
      {
        key: 'recent',
        title: 'Recientes',
        caption: 'Últimos 2 días',
        dotClass: 'bg-[#34D399]'
      }
    ];

    return definitions
      .map(def => ({
        ...def,
        entries: def.key === 'recent'
          ? [...buckets[def.key]].sort((a, b) => b.date.localeCompare(a.date))
          : buckets[def.key]
      }))
      .filter(section => section.entries.length > 0);
  });

  async ngOnInit() {
    await this.loadCalendar();
  }

  async loadCalendar() {
    this.loading.set(true);
    try {
      const { data: { session } } = await this.supabase.client.auth.getSession();
      if (!session?.user) {
        this.entries.set([]);
        return;
      }

      const items = await this.calendarService.getUpcomingEntries(session.user.id, 2, 60);
      this.entries.set(items);
    } catch (e) {
      console.error('Error loading calendar:', e);
      this.entries.set([]);
    } finally {
      this.loading.set(false);
    }
  }

  countByFilter(filterId: CalendarFilterId): number {
    const all = this.entries();
    if (filterId === 'all') return all.length;
    return all.filter(entry => entry.media_type === filterId).length;
  }

  activeFilterLabel(): string {
    return this.filters.find(f => f.id === this.activeFilter())?.label || 'Todo';
  }

  onEntryClick(entry: CalendarEntry) {
    if (entry.item) {
      this.selectedItem.set(entry.item);
    }
  }

  getEntryCover(entry: CalendarEntry): string {
    if (this.failedImages().has(entry.id) || !entry.cover_url) {
      return 'assets/placeholder-portrait.svg';
    }
    return entry.cover_url;
  }

  onImageError(entryId: string) {
    this.failedImages.update(prev => {
      const next = new Set(prev);
      next.add(entryId);
      return next;
    });
  }

  trackByEntryId(_index: number, entry: CalendarEntry): string {
    return entry.id;
  }

  getTypeColor(type: MediaType): string {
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

  getEntryTypeLabel(entry: CalendarEntry): string {
    if (entry.type === 'dlc') return 'Juego / DLC';
    switch (entry.media_type) {
      case 'show': return 'Serie';
      case 'anime': return 'Anime';
      case 'movie': return 'Película';
      case 'manga': return 'Manga';
      case 'book': return 'Libro';
      case 'game': return 'Juego';
      default: return 'Estreno';
    }
  }

  getDayNumber(dateStr: string): string {
    return dateStr.slice(8, 10);
  }

  getShortMonth(dateStr: string): string {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return dt
      .toLocaleDateString('es-ES', { month: 'short' })
      .replace('.', '')
      .toUpperCase();
  }

  formatFullDate(dateStr: string): string {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString('es-ES', {
      weekday: 'long',
      day: 'numeric',
      month: 'long'
    });
  }

  private getTodayLocalIso(): string {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private diffDaysFromToday(dateStr: string, todayStr: string): number {
    const [ty, tm, td] = todayStr.split('-').map(Number);
    const [ey, em, ed] = dateStr.split('-').map(Number);
    return Math.round((Date.UTC(ey, em - 1, ed) - Date.UTC(ty, tm - 1, td)) / 86400000);
  }
}
