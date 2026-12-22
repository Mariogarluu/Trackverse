import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { UniversalMediaItem } from '../../../models/media';

@Component({
  selector: 'app-media-card',
  standalone: true,
  imports: [CommonModule],
  template: `
    <article class="group relative flex flex-col w-full cursor-pointer select-none">
      <!-- Poster Container (2:3) -->
      <div class="relative aspect-[2/3] w-full rounded-xl overflow-hidden bg-elevated border border-hairline transition-all duration-300 group-hover:border-white/20 group-hover:shadow-card">
        <img
          [src]="displayCover"
          [alt]="item.title"
          loading="lazy"
          decoding="async"
          (error)="onImageError()"
          class="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.035]"
        >

        <!-- Subtle top vignette for legibility of minimal badges -->
        <div class="pointer-events-none absolute inset-x-0 top-0 h-16 bg-gradient-to-b from-black/60 via-black/20 to-transparent"></div>

        <!-- Type Label (Top Left) -->
        <span class="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md text-[10px] font-medium tracking-wide text-ink/95 bg-black/55 backdrop-blur-md border border-white/10">
          {{ typeLabel }}
        </span>

        <!-- Status Label (Top Right, only when tracked) -->
        <span
          *ngIf="item.tracking?.status"
          class="absolute top-2.5 right-2.5 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-medium tracking-wide text-ink/95 bg-black/60 backdrop-blur-md border border-white/10"
        >
          <span class="w-1.5 h-1.5 rounded-full" [ngClass]="statusDotClass"></span>
          {{ statusLabel }}
        </span>

        <!-- Minimal Hover Overlay (rating + quick meta) -->
        <div class="pointer-events-none absolute inset-x-0 bottom-0 p-3 pt-10 bg-gradient-to-t from-black/90 via-black/55 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex items-end justify-between gap-2">
          <span *ngIf="displayRating !== null" class="inline-flex items-center gap-1 text-xs font-display font-semibold text-gold tabular-nums">
            <svg class="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 2.75l2.85 5.77 6.37.93-4.61 4.49 1.09 6.34L12 17.28l-5.7 3 1.09-6.34-4.61-4.49 6.37-.93L12 2.75z"/>
            </svg>
            {{ displayRating | number:'1.1-1' }}
          </span>
          <span *ngIf="displayRating === null" class="text-[11px] font-medium text-ink/80">Ver ficha</span>

          <span *ngIf="item.tracking" class="text-[11px] font-medium text-ink/90 tabular-nums">
            {{ progressText }}
          </span>
        </div>

        <!-- Ultra-thin Progress Bar (bottom edge of poster) -->
        <div
          *ngIf="item.tracking"
          class="absolute inset-x-0 bottom-0 h-[3px] bg-white/15"
          role="progressbar"
          [attr.aria-valuenow]="completedPercentage"
          aria-valuemin="0"
          aria-valuemax="100"
        >
          <div
            class="h-full transition-all duration-500 ease-out"
            [ngClass]="item.tracking.status === 'completed' ? 'bg-emerald-400' : 'bg-accent'"
            [style.width.%]="completedPercentage"
          ></div>
        </div>
      </div>

      <!-- Clean Editorial Metadata -->
      <div class="pt-2.5 px-0.5 min-w-0">
        <h3 class="text-[13px] font-medium text-ink truncate leading-snug group-hover:text-white transition-colors">
          {{ item.title }}
        </h3>
        <div class="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-muted">
          <span class="truncate">{{ subtitleText }}</span>
          <span *ngIf="item.tracking && hasProgressValue" class="shrink-0 tabular-nums text-muted/90">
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

  @Input({ required: true })
  set item(value: UniversalMediaItem) {
    this._item = value;
    this.imageFailed = false;
  }

  get item(): UniversalMediaItem {
    return this._item;
  }

  get displayCover(): string {
    if (this.imageFailed || !this._item?.cover_url) {
      return 'assets/placeholder-portrait.svg';
    }
    return this._item.cover_url;
  }

  onImageError() {
    this.imageFailed = true;
  }

  get completedPercentage(): number {
    const tracking = this._item?.tracking;
    const total = this._item?.metadata?.total_prog;
    if (!tracking) return 0;
    if (tracking.status === 'completed') return 100;
    if (!total || total <= 0) return 0;
    return Math.min(Math.round((tracking.progress / total) * 100), 100);
  }

  get hasProgressValue(): boolean {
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
    const current = this._item?.tracking?.progress || 0;
    const total = this._item?.metadata?.total_prog;
    const unit = this.unitLabel;

    if (total && total > 0) {
      return `${current} / ${total}${unit ? ' ' + unit : ''}`;
    }
    return `${current}${unit ? ' ' + unit : ''}`;
  }

  get compactProgressText(): string {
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

  get statusLabel(): string {
    switch (this._item?.tracking?.status) {
      case 'watching': return 'Viendo';
      case 'pending': return 'Pendiente';
      case 'completed': return 'Completado';
      case 'dropped': return 'Abandonado';
      default: return '';
    }
  }

  get statusDotClass(): string {
    switch (this._item?.tracking?.status) {
      case 'watching': return 'bg-accent';
      case 'pending': return 'bg-muted';
      case 'completed': return 'bg-emerald-400';
      case 'dropped': return 'bg-rose-400';
      default: return 'bg-muted';
    }
  }

  get displayRating(): number | null {
    const raw = this._item?.tracking?.rating ?? this._item?.metadata?.rating;
    return typeof raw === 'number' && raw > 0 ? raw : null;
  }

  get subtitleText(): string {
    const creator = this._item?.metadata?.creator;
    const extra = this._item?.metadata?.extra_info;
    return creator || extra || this.typeLabel;
  }
}
