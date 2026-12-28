import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
  selector: 'app-rating-stars',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="inline-flex items-center gap-2.5 select-none">
      <!-- Fixed star strip: no gaps between hitboxes so hover never flickers or shifts -->
      <div
        class="inline-flex items-center"
        role="group"
        aria-label="Valoración en estrellas"
        (mouseleave)="!readonly && (hoverValue = null)">
        <div
          *ngFor="let star of stars; let i = index"
          class="relative w-8 h-8 flex items-center justify-center shrink-0"
          [class.star-pop]="isPopping(i)"
          [style.animationDelay.ms]="isPopping(i) ? i * 35 : 0">

          <!-- Subtle golden burst ring on click -->
          <span
            *ngIf="!readonly && burstIndex === i"
            aria-hidden="true"
            class="pointer-events-none absolute inset-0 rounded-full star-burst">
          </span>

          <!-- Star visual wrapper (transforms cleanly without moving hitboxes) -->
          <div
            class="relative w-6 h-6 transition-transform duration-200 ease-[cubic-bezier(0.34,1.56,0.64,1)]"
            [ngClass]="getStarScaleClass(i)">

            <!-- Empty star base -->
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="currentColor"
              aria-hidden="true"
              class="w-6 h-6 text-white/15 transition-colors duration-150">
              <path fill-rule="evenodd" d="M10.788 3.21c.448-1.077 1.976-1.077 2.424 0l2.082 5.007 5.404.433c1.164.093 1.636 1.545.749 2.305l-4.117 3.527 1.257 5.273c.271 1.136-.964 2.033-1.96 1.425L12 18.354 7.373 21.18c-.996.608-2.231-.29-1.96-1.425l1.257-5.273-4.117-3.527c-.887-.76-.415-2.212.749-2.305l5.404-.433 2.082-5.006z" clip-rule="evenodd" />
            </svg>

            <!-- Filled / half-filled overlay -->
            <div
              *ngIf="getStarFillPercent(i) > 0"
              aria-hidden="true"
              class="absolute inset-y-0 left-0 overflow-hidden pointer-events-none transition-[width] duration-100 ease-out"
              [style.width.%]="getStarFillPercent(i)">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                viewBox="0 0 24 24"
                fill="currentColor"
                class="w-6 h-6 max-w-none transition-all duration-150"
                [ngClass]="hoverValue !== null
                  ? 'text-[#F8C156] drop-shadow-[0_0_8px_rgba(248,193,86,0.55)]'
                  : 'text-[#E5A93C] drop-shadow-[0_0_4px_rgba(229,169,60,0.3)]'">
                <path fill-rule="evenodd" d="M10.788 3.21c.448-1.077 1.976-1.077 2.424 0l2.082 5.007 5.404.433c1.164.093 1.636 1.545.749 2.305l-4.117 3.527 1.257 5.273c.271 1.136-.964 2.033-1.96 1.425L12 18.354 7.373 21.18c-.996.608-2.231-.29-1.96-1.425l1.257-5.273-4.117-3.527c-.887-.76-.415-2.212.749-2.305l5.404-.433 2.082-5.006z" clip-rule="evenodd" />
              </svg>
            </div>
          </div>

          <!-- Left half-star hit area (i + 0.5) - stationary -->
          <button
            type="button"
            [disabled]="readonly"
            (click)="rate(i + 0.5, i)"
            (mouseenter)="!readonly && (hoverValue = i + 0.5)"
            (focus)="!readonly && (hoverValue = i + 0.5)"
            (blur)="!readonly && (hoverValue = null)"
            [attr.aria-label]="'Valorar con ' + (i + 0.5) + ' de 5 estrellas'"
            class="absolute inset-y-0 left-0 w-1/2 z-10 focus:outline-none"
            [class.cursor-pointer]="!readonly"
            [class.cursor-default]="readonly">
          </button>

          <!-- Right full-star hit area (i + 1) - stationary -->
          <button
            type="button"
            [disabled]="readonly"
            (click)="rate(i + 1, i)"
            (mouseenter)="!readonly && (hoverValue = i + 1)"
            (focus)="!readonly && (hoverValue = i + 1)"
            (blur)="!readonly && (hoverValue = null)"
            [attr.aria-label]="'Valorar con ' + (i + 1) + ' de 5 estrellas'"
            class="absolute inset-y-0 right-0 w-1/2 z-10 focus:outline-none"
            [class.cursor-pointer]="!readonly"
            [class.cursor-default]="readonly">
          </button>
        </div>
      </div>

      <!-- Fixed-width score readout so stars never shift horizontally -->
      <span
        class="inline-flex items-center justify-center min-w-[3.4rem] text-xs font-semibold tabular-nums transition-opacity duration-150"
        [ngClass]="displayValue > 0 ? 'opacity-100 text-[#F8C156]' : 'opacity-0 pointer-events-none'">
        {{ displayValue > 0 ? (displayValue % 1 === 0 ? displayValue : displayValue.toFixed(1)) + ' / 5' : '0 / 5' }}
      </span>

      <!-- Reserved space for Limpiar button to eliminate layout shift -->
      <button
        *ngIf="!readonly"
        type="button"
        (click)="clear()"
        [attr.tabindex]="value ? 0 : -1"
        [class.opacity-0]="!value"
        [class.pointer-events-none]="!value"
        class="w-12 text-left text-xs text-slate-400 hover:text-slate-200 underline underline-offset-2 transition-opacity duration-150">
        Limpiar
      </button>
    </div>
  `,
  styles: [`
    .star-pop {
      animation: starPop 0.36s cubic-bezier(0.34, 1.56, 0.64, 1);
    }

    @keyframes starPop {
      0% { transform: scale(1); }
      45% { transform: scale(1.28) rotate(-6deg); }
      100% { transform: scale(1) rotate(0deg); }
    }

    .star-burst {
      animation: starBurst 0.42s ease-out forwards;
      border: 2px solid rgba(248, 193, 86, 0.7);
    }

    @keyframes starBurst {
      0% {
        transform: scale(0.55);
        opacity: 0.9;
      }
      100% {
        transform: scale(1.45);
        opacity: 0;
      }
    }
  `]
})
export class RatingStarsComponent {
  @Input() value: number | null = null;
  @Input() readonly = false;
  @Output() valueChange = new EventEmitter<number | null>();

  readonly stars = [0, 1, 2, 3, 4];
  hoverValue: number | null = null;
  popUpTo = -1;
  burstIndex = -1;
  private animTimer: ReturnType<typeof setTimeout> | null = null;

  get displayValue(): number {
    return this.hoverValue ?? this.value ?? 0;
  }

  getStarFillPercent(index: number): number {
    const active = this.displayValue;
    if (active >= index + 1) return 100;
    if (active >= index + 0.5) return 50;
    return 0;
  }

  getStarScaleClass(index: number): string {
    if (this.readonly || this.hoverValue === null) return 'scale-100';
    const isExactHovered = this.hoverValue === index + 0.5 || this.hoverValue === index + 1;
    if (isExactHovered) return 'scale-[1.2]';
    if (this.hoverValue > index + 1) return 'scale-[1.06]';
    return 'scale-95 opacity-80';
  }

  isPopping(index: number): boolean {
    return this.popUpTo >= index;
  }

  rate(rating: number, index: number) {
    if (this.readonly) return;
    const next = this.value === rating ? null : rating;
    this.value = next;

    if (this.animTimer) {
      clearTimeout(this.animTimer);
      this.animTimer = null;
    }

    if (next !== null) {
      // Trigger reflow-safe staggered pop & burst ring
      this.popUpTo = -1;
      this.burstIndex = -1;
      requestAnimationFrame(() => {
        this.popUpTo = index;
        this.burstIndex = index;
        this.animTimer = setTimeout(() => {
          this.popUpTo = -1;
          this.burstIndex = -1;
        }, 520);
      });
    } else {
      this.popUpTo = -1;
      this.burstIndex = -1;
    }

    this.valueChange.emit(next);
  }

  clear() {
    if (this.readonly) return;
    this.value = null;
    this.hoverValue = null;
    this.popUpTo = -1;
    this.burstIndex = -1;
    this.valueChange.emit(null);
  }
}
