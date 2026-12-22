import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { MediaService } from '../../core/media.service';
import { UniversalMediaItem, MediaType } from '../../models/media';
import { ToastService } from '../../core/toast.service';
import { MediaCardComponent } from '../../shared/components/media-card/media-card.component';
import { MediaDetailModalComponent } from '../../shared/components/media-detail-modal/media-detail-modal.component';
import { SupabaseService } from '../../core/supabase.service';

type LibraryFilter = MediaType | 'all';

@Component({
  selector: 'app-library',
  standalone: true,
  imports: [CommonModule, MediaCardComponent, MediaDetailModalComponent],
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
              (click)="onItemClick(item)"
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
                {{ activeType() === 'all' ? 'Tu biblioteca está vacía' : 'Sin ' + activeTypeLabel().toLowerCase() + ' guardados' }}
              </h2>
              <p class="text-sm text-muted leading-relaxed mb-6">
                Explora el catálogo para añadir obras y seguir tu progreso desde un solo lugar.
              </p>
              <button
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

  skeletonItems = Array.from({ length: 12 }, (_, i) => i);

  activeType = signal<LibraryFilter>('all');
  items = signal<UniversalMediaItem[]>([]);
  loading = signal(true);
  loadingStatusText = signal('');
  selectedItem = signal<UniversalMediaItem | null>(null);

  filteredItems = computed(() => {
    const type = this.activeType();
    const all = this.items();
    return type === 'all' ? all : all.filter(i => i.type === type);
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

  goToSearch() {
    this.router.navigate(['/search']);
  }
}
