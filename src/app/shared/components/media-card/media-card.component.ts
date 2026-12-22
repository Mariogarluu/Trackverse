import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MediaStatus, UniversalMediaItem } from '../../../models/media';

@Component({
  selector: 'app-media-card',
  standalone: true,
  imports: [CommonModule],
  template: `
    <article
      class="group relative flex flex-col w-full cursor-pointer select-none"
      (mouseleave)="closeStatusMenu()"
    >
      <!-- Poster Container (2:3) -->
      <div
        class="relative aspect-[2/3] w-full rounded-xl overflow-hidden bg-elevated border border-white/[0.08] ring-1 ring-inset ring-white/[0.04] transition-all duration-300 ease-out motion-safe:group-hover:-translate-y-1"
        [ngClass]="cardGlowClass"
      >
        <img
          [src]="displayCover"
          [alt]="item.title"
          loading="lazy"
          decoding="async"
          (error)="onImageError()"
          class="w-full h-full object-cover transition-transform duration-500 ease-out motion-safe:group-hover:scale-[1.05]"
        >

        <!-- Subtle crisp edge over dark covers -->
        <div class="pointer-events-none absolute inset-0 rounded-xl ring-1 ring-inset ring-white/10"></div>

        <!-- Subtle top vignette for crisp badge legibility -->
        <div class="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-black/[0.68] via-black/25 to-transparent"></div>

        <!-- Subtle inner sheen on hover -->
        <div class="pointer-events-none absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity duration-300 bg-gradient-to-tr from-transparent via-white/[0.03] to-white/[0.07]"></div>

        <!-- Top Badges (wrap cleanly on compact cards so neither badge clips or truncates) -->
        <div class="pointer-events-none absolute inset-x-2 top-2 flex flex-wrap items-start justify-between gap-1.5">
          <!-- Type Label with identity dot -->
          <span class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-semibold tracking-wide text-ink bg-[#0B0D12]/75 backdrop-blur-md border border-white/[0.12] shadow-sm whitespace-nowrap shrink-0">
            <span
              class="w-1.5 h-1.5 rounded-full shrink-0"
              [style.backgroundColor]="typeAccentColor"
              [style.boxShadow]="'0 0 8px ' + typeAccentColor"
            ></span>
            {{ typeLabel }}
          </span>

          <!-- Status & Personal Rating Badges (only when tracked) -->
          <div class="flex flex-col items-end gap-1 shrink-0 max-w-full">
            <span
              *ngIf="item.tracking?.status"
              class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-medium tracking-wide text-ink/95 bg-[#0B0D12]/75 backdrop-blur-md border border-white/[0.12] shadow-sm whitespace-nowrap shrink-0"
            >
              <span class="w-1.5 h-1.5 rounded-full shrink-0" [ngClass]="statusDotClass"></span>
              {{ statusLabel }}
            </span>

            <span
              *ngIf="userRating !== null"
              class="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-display font-semibold tabular-nums text-[#E5A93C] bg-[#0B0D12]/80 backdrop-blur-md border border-[#E5A93C]/35 shadow-sm whitespace-nowrap shrink-0"
              [attr.aria-label]="'Tu valoración: ' + (userRating | number:'1.1-1')"
            >
              <svg class="w-2.5 h-2.5 fill-current shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 2.75l2.85 5.77 6.37.93-4.61 4.49 1.09 6.34L12 17.28l-5.7 3 1.09-6.34-4.61-4.49 6.37-.93L12 2.75z"/>
              </svg>
              {{ userRating | number:'1.1-1' }}
            </span>
          </div>
        </div>

        <!-- Hover Overlay (when quick actions are disabled or item is untracked) -->
        <div
          *ngIf="!enableQuickActions || !item.tracking"
          class="pointer-events-none absolute inset-x-0 bottom-0 p-3 pt-12 bg-gradient-to-t from-black/[0.92] via-black/60 to-transparent opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-95 transition-opacity duration-300 flex items-end justify-between gap-2"
        >
          <span *ngIf="displayRating !== null" class="inline-flex items-center gap-1 text-xs font-display font-semibold text-gold tabular-nums">
            <svg class="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 2.75l2.85 5.77 6.37.93-4.61 4.49 1.09 6.34L12 17.28l-5.7 3 1.09-6.34-4.61-4.49 6.37-.93L12 2.75z"/>
            </svg>
            {{ displayRating | number:'1.1-1' }}
          </span>
          <span *ngIf="displayRating === null" class="inline-flex items-center gap-1 text-[11px] font-medium text-ink/90">
            Ver ficha
            <svg class="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="m9 18 6-6-6-6"/>
            </svg>
          </span>

          <span *ngIf="item.tracking" class="text-[11px] font-medium text-ink/90 tabular-nums">
            {{ progressText }}
          </span>
        </div>

        <!-- Quick Actions Overlay (on hover / focus-within when enabled) -->
        <div
          *ngIf="enableQuickActions && item.tracking"
          class="pointer-events-none absolute inset-x-0 bottom-0 px-2 pb-2.5 pt-10 bg-gradient-to-t from-black/[0.94] via-black/65 to-transparent opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity duration-200 flex flex-col justify-end gap-1.5"
          [class.!opacity-100]="statusMenuOpen"
        >
          <div
            class="flex items-center justify-between gap-1.5 px-0.5 text-[10px] font-medium text-ink/85 tabular-nums transition-opacity duration-150"
            [class.opacity-0]="statusMenuOpen"
          >
            <span class="truncate">{{ progressText }}</span>
          </div>

          <div
            class="pointer-events-auto relative flex items-center gap-1.5"
            (click)="$event.stopPropagation()"
            (keydown.escape)="closeStatusMenu(); $event.stopPropagation()"
          >
            <button
              *ngIf="item.type !== 'movie'"
              type="button"
              (click)="onQuickIncrementClick($event)"
              aria-label="Sumar 1 al progreso"
              title="Sumar 1"
              class="h-7 px-2 rounded-lg bg-accent hover:bg-accent-hover text-white text-[11px] font-display font-bold tabular-nums shadow-sm transition-colors active:scale-95 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
            >
              +1
            </button>

            <div class="relative flex-1 min-w-0">
              <button
                type="button"
                (click)="toggleStatusMenu($event)"
                [attr.aria-expanded]="statusMenuOpen"
                aria-haspopup="menu"
                aria-label="Cambiar estado"
                class="w-full h-7 px-2 rounded-lg bg-[#0B0D12]/85 hover:bg-[#181C26] backdrop-blur-md border border-white/[0.14] hover:border-white/[0.24] text-[11px] font-medium text-ink flex items-center justify-between gap-1 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              >
                <span class="inline-flex items-center gap-1.5 min-w-0">
                  <span class="w-1.5 h-1.5 rounded-full shrink-0" [ngClass]="statusDotClass"></span>
                  <span class="truncate">{{ quickStatusLabel }}</span>
                </span>
                <svg
                  class="w-3 h-3 text-muted shrink-0 transition-transform duration-150"
                  [class.rotate-180]="statusMenuOpen"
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
              </button>

              <div
                *ngIf="statusMenuOpen"
                role="menu"
                class="absolute bottom-full mb-1.5 right-0 left-0 min-w-[126px] rounded-xl bg-[#12151C] border border-white/[0.14] shadow-editorial p-1 z-30 animate-scale-up"
              >
                <button
                  *ngFor="let opt of quickStatusOptions"
                  type="button"
                  role="menuitem"
                  (click)="selectQuickStatus(opt.value, $event)"
                  class="w-full px-2 py-1.5 rounded-lg text-left text-[11px] font-medium flex items-center justify-between gap-2 transition-colors"
                  [ngClass]="item.tracking.status === opt.value ? 'bg-white/[0.1] text-white' : 'text-ink/80 hover:bg-white/[0.06] hover:text-white'"
                >
                  <span class="inline-flex items-center gap-1.5 truncate">
                    <span class="w-1.5 h-1.5 rounded-full shrink-0" [ngClass]="opt.dotClass"></span>
                    <span class="truncate">{{ opt.label }}</span>
                  </span>
                  <svg
                    *ngIf="item.tracking.status === opt.value"
                    class="w-3 h-3 text-accent shrink-0"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2.5"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M5 13l4 4L19 7"/>
                  </svg>
                </button>
              </div>
            </div>
          </div>
        </div>

        <!-- Type-colored Progress Bar (bottom edge of poster) -->
        <div
          *ngIf="item.tracking"
          class="absolute inset-x-0 bottom-0 h-[3.5px] bg-black/[0.55] backdrop-blur-sm"
          role="progressbar"
          [attr.aria-valuenow]="completedPercentage"
          aria-valuemin="0"
          aria-valuemax="100"
        >
          <div
            class="h-full transition-all duration-500 ease-out"
            [style.width.%]="completedPercentage"
            [style.backgroundColor]="typeAccentColor"
            [style.boxShadow]="completedPercentage > 0 ? '0 0 10px ' + typeAccentColor : 'none'"
          ></div>
        </div>
      </div>

      <!-- Clean Editorial Metadata -->
      <div class="pt-2.5 px-0.5 min-w-0">
        <h3 class="text-[13px] font-semibold text-ink/95 truncate leading-snug group-hover:text-white transition-colors">
          {{ item.title }}
        </h3>
        <div class="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-muted">
          <span class="truncate">{{ subtitleText }}</span>
          <span *ngIf="item.tracking && hasProgressValue" class="shrink-0 tabular-nums font-medium" [style.color]="typeAccentColor">
            {{ compactProgressText }}
          </span>
        </div>
      </div>
    </article>
  `
})
export class MediaCardComponent {
  private _item!: UniversalMediaItem;
  private imageFailed = false;

  statusMenuOpen = false;

  readonly quickStatusOptions: { value: MediaStatus; label: string; dotClass: string }[] = [
    { value: 'watching', label: 'En curso', dotClass: 'bg-sky-400' },
    { value: 'pending', label: 'Pendiente', dotClass: 'bg-amber-400' },
    { value: 'completed', label: 'Completado', dotClass: 'bg-emerald-400' },
    { value: 'dropped', label: 'Abandonado', dotClass: 'bg-rose-400' },
  ];

  @Input() enableQuickActions = false;
  @Output() quickIncrement = new EventEmitter<UniversalMediaItem>();
  @Output() quickStatusChange = new EventEmitter<{ item: UniversalMediaItem; status: MediaStatus }>();

  @Input({ required: true })
  set item(value: UniversalMediaItem) {
    this._item = value;
    this.imageFailed = false;
    this.statusMenuOpen = false;
  }

  get item(): UniversalMediaItem {
    return this._item;
  }

  get displayCover(): string {
    if (this.imageFailed || !this._item?.cover_url?.trim()) {
      return 'assets/placeholder-portrait.svg';
    }
    return this._item.cover_url;
  }

  onImageError() {
    if (!this.imageFailed) {
      this.imageFailed = true;
    }
  }

  get completedPercentage(): number {
    const tracking = this._item?.tracking;
    const total = this._item?.metadata?.total_prog;
    if (!tracking) return 0;
    if (tracking.status === 'completed') return 100;
    if (!total || total <= 0) return 0;
    return Math.min(Math.round((tracking.progress / total) * 100), 100);
  }

  private get isCompletedWithoutProgress(): boolean {
    const tracking = this._item?.tracking;
    if (tracking?.status !== 'completed') return false;
    const current = tracking.progress || 0;
    const total = this._item?.metadata?.total_prog;
    return current === 0 || !total || total <= 0;
  }

  get hasProgressValue(): boolean {
    if (this.isCompletedWithoutProgress) return false;
    const current = this._item?.tracking?.progress ?? 0;
    const total = this._item?.metadata?.total_prog;
    return current > 0 || (typeof total === 'number' && total > 0);
  }

  get unitLabel(): string {
    switch (this._item?.type) {
      case 'game': return 'h';
      case 'show':
      case 'anime': return 'eps';
      case 'movie': return 'min';
      case 'book': return 'pgs';
      case 'manga': return 'caps';
      default: return '';
    }
  }

  get progressText(): string {
    if (this.isCompletedWithoutProgress) return 'Completado';
    const current = this._item?.tracking?.progress || 0;
    const total = this._item?.metadata?.total_prog;
    const unit = this.unitLabel;

    if (total && total > 0) {
      return `${current} / ${total}${unit ? ' ' + unit : ''}`;
    }
    return `${current}${unit ? ' ' + unit : ''}`;
  }

  get compactProgressText(): string {
    if (this.isCompletedWithoutProgress) return 'Completado';
    const current = this._item?.tracking?.progress || 0;
    const total = this._item?.metadata?.total_prog;
    const unit = this.unitLabel;

    if (total && total > 0) {
      return `${current}/${total} ${unit}`.trim();
    }
    return `${current} ${unit}`.trim();
  }

  get typeLabel(): string {
    switch (this._item?.type) {
      case 'game': return 'Juego';
      case 'show': return 'Serie';
      case 'movie': return 'Película';
      case 'anime': return 'Anime';
      case 'book': return 'Libro';
      case 'manga': return 'Manga';
      default: return 'Obra';
    }
  }

  get typeAccentColor(): string {
    switch (this._item?.type) {
      case 'game': return '#818CF8';
      case 'show': return '#38BDF8';
      case 'movie': return '#F59E0B';
      case 'anime': return '#F472B6';
      case 'book': return '#34D399';
      case 'manga': return '#FB923C';
      default: return '#818CF8';
    }
  }

  get cardGlowClass(): string {
    switch (this._item?.type) {
      case 'game': return 'card-glow-game';
      case 'show': return 'card-glow-show';
      case 'movie': return 'card-glow-movie';
      case 'anime': return 'card-glow-anime';
      case 'book': return 'card-glow-book';
      case 'manga': return 'card-glow-manga';
      default: return 'card-glow-game';
    }
  }

  get statusLabel(): string {
    switch (this._item?.tracking?.status) {
      case 'watching': return 'En curso';
      case 'pending': return 'Pendiente';
      case 'completed': return 'Completado';
      case 'dropped': return 'Abandonado';
      default: return '';
    }
  }

  get statusDotClass(): string {
    switch (this._item?.tracking?.status) {
      case 'watching': return 'bg-sky-400';
      case 'pending': return 'bg-amber-400';
      case 'completed': return 'bg-emerald-400';
      case 'dropped': return 'bg-rose-400';
      default: return 'bg-muted';
    }
  }

  get userRating(): number | null {
    const raw = this._item?.tracking?.rating;
    return typeof raw === 'number' && raw > 0 ? raw : null;
  }

  get displayRating(): number | null {
    const raw = this._item?.tracking?.rating ?? this._item?.metadata?.rating;
    return typeof raw === 'number' && raw > 0 ? raw : null;
  }

  get quickStatusLabel(): string {
    switch (this._item?.tracking?.status) {
      case 'watching': return 'En curso';
      case 'pending': return 'Pendiente';
      case 'completed': return 'Completado';
      case 'dropped': return 'Abandonado';
      default: return 'Estado';
    }
  }

  onQuickIncrementClick(event: MouseEvent) {
    event.stopPropagation();
    if (!this._item?.tracking || this._item.type === 'movie') return;
    this.quickIncrement.emit(this._item);
  }

  toggleStatusMenu(event: MouseEvent) {
    event.stopPropagation();
    this.statusMenuOpen = !this.statusMenuOpen;
  }

  selectQuickStatus(status: MediaStatus, event: MouseEvent) {
    event.stopPropagation();
    this.statusMenuOpen = false;
    if (!this._item?.tracking || this._item.tracking.status === status) return;
    this.quickStatusChange.emit({ item: this._item, status });
  }

  closeStatusMenu() {
    this.statusMenuOpen = false;
  }

  get subtitleText(): string {
    const creator = this._item?.metadata?.creator;
    const extra = this._item?.metadata?.extra_info;
    return creator || extra || this.typeLabel;
  }
}
