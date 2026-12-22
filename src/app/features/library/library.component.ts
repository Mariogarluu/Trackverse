import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { MediaService } from '../../core/media.service';
import { UniversalMediaItem, MediaStatus, MediaType } from '../../models/media';
import { ToastService } from '../../core/toast.service';
import { MediaCardComponent } from '../../shared/components/media-card/media-card.component';
import { MediaDetailModalComponent } from '../../shared/components/media-detail-modal/media-detail-modal.component';
import { SupabaseService } from '../../core/supabase.service';

type LibraryFilter = MediaType | 'all';

@Component({
  selector: 'app-library',
  standalone: true,
  imports: [CommonModule, FormsModule, MediaCardComponent, MediaDetailModalComponent],
  template: `
    <div class="min-h-screen bg-canvas text-ink px-5 sm:px-8 lg:px-10 py-6 pb-24">
      <div class="max-w-7xl mx-auto">

        <app-media-detail-modal
          [item]="selectedItem()"
          (close)="selectedItem.set(null)"
          (statusUpdated)="loadLibrary()"
        ></app-media-detail-modal>

        <p class="sr-only" role="status">{{ loadingStatusText() }}</p>

        <!-- Header -->
        <header class="mb-7">
          <div class="flex items-end justify-between gap-4 mb-6">
            <div>
              <h1 class="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-ink">Biblioteca</h1>
              <div *ngIf="loading()" class="h-4 w-20 rounded skeleton-block mt-1.5" aria-hidden="true"></div>
              <p *ngIf="!loading()" class="text-xs text-muted mt-1 tabular-nums">
                {{ filteredItems().length }} {{ filteredItems().length === 1 ? 'obra' : 'obras' }}
                <ng-container *ngIf="activeType() !== 'all'"> en {{ activeTypeLabel() }}</ng-container>
              </p>
            </div>
            <button
              type="button"
              (click)="goToSearch()"
              class="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-surface hover:bg-elevated border border-hairline text-xs font-medium text-ink transition-colors"
            >
              <svg class="w-3.5 h-3.5 text-accent" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M12 5v14"/>
                <path d="M5 12h14"/>
              </svg>
              <span>Añadir</span>
            </button>
          </div>

          <!-- Type Tabs (All 6 types + Todo) -->
          <div
            role="tablist"
            aria-label="Filtrar biblioteca por tipo"
            class="flex items-center gap-1 border-b border-hairline overflow-x-auto scrollbar-hide -mx-5 px-5 sm:mx-0 sm:px-0"
          >
            <button
              *ngFor="let type of types"
              type="button"
              role="tab"
              [attr.aria-selected]="activeType() === type.id"
              (click)="activeType.set(type.id)"
              class="relative px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap flex items-center gap-2 shrink-0"
              [ngClass]="activeType() === type.id ? 'text-ink' : 'text-muted hover:text-ink/80'"
            >
              <span>{{ type.label }}</span>
              <span
                *ngIf="!loading()"
                class="text-[11px] font-display tabular-nums"
                [ngClass]="activeType() === type.id ? 'text-accent' : 'text-muted/60'"
              >
                {{ countByType(type.id) }}
              </span>
              <span
                *ngIf="activeType() === type.id"
                class="absolute bottom-0 inset-x-2 h-[2px] bg-accent rounded-full"
              ></span>
            </button>
          </div>

          <!-- Editorial Filter, Search & Sort Bar -->
          <div class="mt-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <!-- Status Pills -->
            <div
              role="group"
              aria-label="Filtrar por estado"
              class="flex items-center gap-1.5 overflow-x-auto scrollbar-hide -mx-5 px-5 sm:mx-0 sm:px-0 py-0.5"
            >
              <button
                *ngFor="let st of statuses"
                type="button"
                (click)="activeStatus.set(st.id)"
                [attr.aria-pressed]="activeStatus() === st.id"
                class="px-3 py-1.5 rounded-full text-xs font-medium transition-colors whitespace-nowrap shrink-0 border"
                [ngClass]="activeStatus() === st.id
                  ? 'bg-accent/15 text-ink border-accent/45 shadow-sm'
                  : 'bg-surface/70 text-muted hover:text-ink border-hairline hover:border-white/[0.14]'"
              >
                {{ st.label }}
              </button>
            </div>

            <!-- Local Search & Sort Controls -->
            <div class="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 shrink-0">
              <div class="relative flex-1 sm:w-64">
                <svg
                  class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <circle cx="11" cy="11" r="7"/>
                  <path d="m20 20-3.5-3.5"/>
                </svg>
                <input
                  type="text"
                  [ngModel]="searchTerm()"
                  (ngModelChange)="searchTerm.set($event)"
                  placeholder="Filtrar por título o creador..."
                  aria-label="Buscar en tu biblioteca"
                  class="w-full h-9 pl-8 pr-8 rounded-xl bg-surface border border-hairline text-xs text-ink placeholder:text-muted/70 focus:outline-none focus:border-accent/60 transition-colors"
                >
                <button
                  *ngIf="searchTerm()"
                  type="button"
                  (click)="searchTerm.set('')"
                  aria-label="Limpiar búsqueda"
                  class="absolute right-2 top-1/2 -translate-y-1/2 w-5 h-5 rounded-md flex items-center justify-center text-muted hover:text-ink hover:bg-white/[0.06] transition-colors"
                >
                  <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M18 6 6 18"/>
                    <path d="m6 6 12 12"/>
                  </svg>
                </button>
              </div>

              <div class="relative shrink-0">
                <select
                  [ngModel]="sortBy()"
                  (ngModelChange)="sortBy.set($event)"
                  aria-label="Ordenar biblioteca"
                  class="w-full sm:w-auto h-9 pl-3 pr-8 rounded-xl bg-surface border border-hairline text-xs font-medium text-ink focus:outline-none focus:border-accent/60 transition-colors appearance-none cursor-pointer"
                >
                  <option value="recent" class="bg-[#12151C] text-ink">Recientes</option>
                  <option value="rating" class="bg-[#12151C] text-ink">Mejor valorados</option>
                  <option value="title" class="bg-[#12151C] text-ink">Título (A–Z)</option>
                  <option value="progress" class="bg-[#12151C] text-ink">Progreso</option>
                </select>
                <svg
                  class="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <path d="m6 9 6 6 6-6"/>
                </svg>
              </div>
            </div>
          </div>
        </header>

        <!-- Loading Skeleton Grid -->
        <div
          *ngIf="loading()"
          aria-busy="true"
          inert
          aria-hidden="true"
          class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-5"
        >
          <div *ngFor="let s of skeletonItems" class="space-y-2.5">
            <div class="aspect-[2/3] w-full rounded-xl skeleton-block"></div>
            <div class="h-3.5 w-4/5 rounded skeleton-block"></div>
            <div class="h-2.5 w-1/2 rounded skeleton-block"></div>
          </div>
        </div>

        <!-- Content Grid -->
        <ng-container *ngIf="!loading()">
          <div
            *ngIf="filteredItems().length > 0"
            class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-5 animate-fade-in"
          >
            <app-media-card
              *ngFor="let item of filteredItems()"
              [item]="item"
              [enableQuickActions]="true"
              (click)="onItemClick(item)"
              (quickIncrement)="onQuickIncrement($event)"
              (quickStatusChange)="onQuickStatusChange($event)"
            ></app-media-card>
          </div>

          <!-- Editorial Empty State -->
          <div
            *ngIf="filteredItems().length === 0"
            class="relative rounded-2xl overflow-hidden bg-surface border border-hairline min-h-[360px] flex items-center animate-fade-in"
          >
            <img
              src="assets/empty-library-art.jpg"
              alt=""
              aria-hidden="true"
              class="absolute inset-0 w-full h-full object-cover object-center opacity-65"
            >
            <div class="absolute inset-0 bg-gradient-to-r from-canvas via-canvas/85 to-canvas/35"></div>
            <div class="absolute inset-0 bg-gradient-to-t from-canvas/80 via-transparent to-transparent"></div>

            <div class="relative z-10 max-w-md p-8 sm:p-11">
              <p class="text-[11px] font-medium uppercase tracking-[0.16em] text-muted mb-2.5">Sin elementos</p>
              <h2 class="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-ink mb-2.5">
                {{ hasSecondaryFilters() ? 'Sin coincidencias' : (activeType() === 'all' ? 'Tu biblioteca está vacía' : 'Sin ' + activeTypeLabel().toLowerCase() + ' guardados') }}
              </h2>
              <p class="text-sm text-muted leading-relaxed mb-6">
                {{ hasSecondaryFilters()
                  ? 'Prueba a cambiar el estado seleccionado o el texto de búsqueda para ver más obras.'
                  : 'Explora el catálogo para añadir obras y seguir tu progreso desde un solo lugar.' }}
              </p>
              <button
                *ngIf="hasSecondaryFilters()"
                type="button"
                (click)="resetFilters()"
                class="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-elevated hover:bg-white/[0.08] border border-hairline text-ink text-sm font-semibold transition-colors mr-2.5"
              >
                <span>Limpiar filtros</span>
              </button>
              <button
                *ngIf="!hasSecondaryFilters()"
                type="button"
                (click)="goToSearch()"
                class="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-white text-sm font-semibold transition-colors shadow-[0_10px_28px_-8px_rgba(99,102,241,0.75)]"
              >
                <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <circle cx="11" cy="11" r="7"/>
                  <path d="m20 20-3.5-3.5"/>
                </svg>
                <span>Ir a buscar</span>
              </button>
            </div>
          </div>
        </ng-container>

      </div>
    </div>
  `
})
export class LibraryComponent implements OnInit {
  mediaService = inject(MediaService);
  supabase = inject(SupabaseService);
  toast = inject(ToastService);
  router = inject(Router);

  types: { id: LibraryFilter; label: string }[] = [
    { id: 'all', label: 'Todo' },
    { id: 'game', label: 'Juegos' },
    { id: 'show', label: 'Series' },
    { id: 'movie', label: 'Películas' },
    { id: 'anime', label: 'Anime' },
    { id: 'book', label: 'Libros' },
    { id: 'manga', label: 'Manga' },
  ];

  statuses: { id: MediaStatus | 'all'; label: string }[] = [
    { id: 'all', label: 'Todos' },
    { id: 'watching', label: 'En curso' },
    { id: 'pending', label: 'Pendientes' },
    { id: 'completed', label: 'Completados' },
    { id: 'dropped', label: 'Abandonados' },
  ];

  skeletonItems = Array.from({ length: 12 }, (_, i) => i);

  activeType = signal<LibraryFilter>('all');
  activeStatus = signal<MediaStatus | 'all'>('all');
  searchTerm = signal('');
  sortBy = signal<'recent' | 'rating' | 'title' | 'progress'>('recent');
  items = signal<UniversalMediaItem[]>([]);
  loading = signal(true);
  loadingStatusText = signal('');
  selectedItem = signal<UniversalMediaItem | null>(null);

  hasSecondaryFilters = computed(() =>
    this.activeStatus() !== 'all' || this.searchTerm().trim().length > 0
  );

  filteredItems = computed(() => {
    const type = this.activeType();
    const status = this.activeStatus();
    const query = this.searchTerm().trim().toLowerCase();
    const sort = this.sortBy();

    let list = this.items();

    if (type !== 'all') {
      list = list.filter(i => i.type === type);
    }

    if (status !== 'all') {
      list = list.filter(i => i.tracking?.status === status);
    }

    if (query) {
      list = list.filter(i =>
        i.title.toLowerCase().includes(query) ||
        (i.metadata?.creator?.toLowerCase().includes(query) ?? false)
      );
    }

    return [...list].sort((a, b) => {
      switch (sort) {
        case 'rating': {
          const rA = a.tracking?.rating ?? -1;
          const rB = b.tracking?.rating ?? -1;
          if (rB !== rA) return rB - rA;
          return a.title.localeCompare(b.title, 'es', { sensitivity: 'base' });
        }
        case 'title':
          return a.title.localeCompare(b.title, 'es', { sensitivity: 'base' });
        case 'progress': {
          const pA = this.mediaService.calculateProgressPercentage(a);
          const pB = this.mediaService.calculateProgressPercentage(b);
          if (pB !== pA) return pB - pA;
          return a.title.localeCompare(b.title, 'es', { sensitivity: 'base' });
        }
        case 'recent':
        default: {
          const tA = a.tracking?.updated_at ? new Date(a.tracking.updated_at).getTime() : 0;
          const tB = b.tracking?.updated_at ? new Date(b.tracking.updated_at).getTime() : 0;
          if (tB !== tA) return tB - tA;
          return a.title.localeCompare(b.title, 'es', { sensitivity: 'base' });
        }
      }
    });
  });

  activeTypeLabel = computed(() => {
    return this.types.find(t => t.id === this.activeType())?.label || 'Todo';
  });

  ngOnInit() {
    this.loadLibrary();
  }

  countByType(type: LibraryFilter): number {
    const all = this.items();
    return type === 'all' ? all.length : all.filter(i => (i.type as string) === type).length;
  }

  async loadLibrary() {
    this.loading.set(true);
    setTimeout(() => {
      if (this.loading()) this.loadingStatusText.set('Cargando biblioteca');
    }, 80);

    try {
      const { data: { session } } = await this.supabase.client.auth.getSession();
      if (session?.user) {
        const data = await this.mediaService.getLibrary(session.user.id);
        this.items.set(data);
      }
    } catch (e) {
      console.error(e);
      this.toast.error('No se pudo cargar la biblioteca.');
    } finally {
      this.loading.set(false);
      this.loadingStatusText.set('');
    }
  }

  onItemClick(item: UniversalMediaItem) {
    this.selectedItem.set(item);
  }

  resetFilters() {
    this.activeStatus.set('all');
    this.searchTerm.set('');
  }

  async onQuickIncrement(item: UniversalMediaItem) {
    if (!item.tracking || item.type === 'movie') return;

    const previousItems = this.items();
    const currentProgress = Number(item.tracking.progress) || 0;
    const total = item.metadata?.total_prog;
    const rawNext = Math.round((currentProgress + 1) * 100) / 100;
    const nextProgress = total && total > 0 ? Math.min(rawNext, total) : rawNext;
    const nowIso = new Date().toISOString();

    this.items.update(list =>
      list.map(i =>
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
      )
    );

    try {
      const { progress, error } = await this.mediaService.incrementProgress(item);
      if (error) throw error;

      this.items.update(list =>
        list.map(i =>
          i.id === item.id && i.tracking
            ? {
                ...i,
                tracking: {
                  ...i.tracking,
                  progress
                }
              }
            : i
        )
      );

      this.toast.success(
        `Progreso actualizado (${progress}${total && total > 0 ? ' / ' + total : ''})`
      );
    } catch (e) {
      console.error('Error al incrementar progreso:', e);
      this.items.set(previousItems);
      this.toast.error('No se pudo actualizar el progreso.');
    }
  }

  async onQuickStatusChange(event: { item: UniversalMediaItem; status: MediaStatus }) {
    const { item, status } = event;
    if (!item.tracking || item.tracking.status === status) return;

    const previousItems = this.items();
    const nowIso = new Date().toISOString();
    const totalProg = item.metadata?.total_prog;
    const completedProgress =
      status === 'completed' && totalProg && totalProg > 0 ? totalProg : undefined;

    this.items.update(list =>
      list.map(i =>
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
      )
    );

    try {
      const updates: { status: MediaStatus; progress?: number } = { status };
      if (completedProgress !== undefined) {
        updates.progress = completedProgress;
      }
      const { error } = await this.mediaService.updateTracking(item.tracking.id, updates);
      if (error) throw error;
      this.toast.success(`Estado actualizado a ${this.getStatusLabel(status)}`);
    } catch (e) {
      console.error('Error al cambiar estado:', e);
      this.items.set(previousItems);
      this.toast.error('No se pudo actualizar el estado.');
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
}
