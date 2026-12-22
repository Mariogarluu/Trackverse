import { Component, Input, Output, EventEmitter } from '@angular/core';
import { CommonModule } from '@angular/common';

@Component({
    selector: 'app-rating-stars',
    standalone: true,
    imports: [CommonModule],
    template: `
    <div class="inline-flex flex-wrap items-center gap-3">
      <div
        class="inline-flex items-center gap-1"
        role="group"
        aria-label="Valoración en estrellas"
        (mouseleave)="!readonly && (hoverValue = null)">
        <div
          *ngFor="let star of stars; let i = index"
          class="relative w-6 h-6 shrink-0 transition-transform duration-150"
          [class.scale-110]="!readonly && hoverValue !== null && hoverValue >= i + 0.5">

          <!-- Empty star base -->
          <svg
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 24 24"
            fill="currentColor"
            aria-hidden="true"
            class="w-6 h-6 text-white/15">
            <path fill-rule="evenodd" d="M10.788 3.21c.448-1.077 1.976-1.077 2.424 0l2.082 5.007 5.404.433c1.164.093 1.636 1.545.749 2.305l-4.117 3.527 1.257 5.273c.271 1.136-.964 2.033-1.96 1.425L12 18.354 7.373 21.18c-.996.608-2.231-.29-1.96-1.425l1.257-5.273-4.117-3.527c-.887-.76-.415-2.212.749-2.305l5.404-.433 2.082-5.006z" clip-rule="evenodd" />
          </svg>

          <!-- Filled / half-filled overlay -->
          <div
            *ngIf="getStarFillPercent(i) > 0"
            aria-hidden="true"
            class="absolute inset-y-0 left-0 overflow-hidden pointer-events-none"
            [style.width.%]="getStarFillPercent(i)">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              viewBox="0 0 24 24"
              fill="currentColor"
              class="w-6 h-6 max-w-none transition-colors duration-150"
              [ngClass]="hoverValue !== null ? 'text-[#F5B94A]' : 'text-[#E5A93C]'">
              <path fill-rule="evenodd" d="M10.788 3.21c.448-1.077 1.976-1.077 2.424 0l2.082 5.007 5.404.433c1.164.093 1.636 1.545.749 2.305l-4.117 3.527 1.257 5.273c.271 1.136-.964 2.033-1.96 1.425L12 18.354 7.373 21.18c-.996.608-2.231-.29-1.96-1.425l1.257-5.273-4.117-3.527c-.887-.76-.415-2.212.749-2.305l5.404-.433 2.082-5.006z" clip-rule="evenodd" />
            </svg>
          </div>

          <!-- Left half-star hit area (i + 0.5) -->
          <button
            type="button"
            [disabled]="readonly"
            (click)="rate(i + 0.5)"
            (mouseenter)="!readonly && (hoverValue = i + 0.5)"
            (focus)="!readonly && (hoverValue = i + 0.5)"
            (blur)="!readonly && (hoverValue = null)"
            [attr.aria-label]="'Valorar con ' + (i + 0.5) + ' de 5 estrellas'"
            class="absolute inset-y-0 left-0 w-1/2 z-10 focus:outline-none"
            [class.cursor-pointer]="!readonly"
            [class.cursor-default]="readonly">
          </button>

          <!-- Right full-star hit area (i + 1) -->
          <button
            type="button"
            [disabled]="readonly"
            (click)="rate(i + 1)"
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

      <span *ngIf="displayValue > 0" class="text-xs font-semibold tabular-nums text-slate-200">
        {{ displayValue }} / 5
      </span>

      <button
        *ngIf="!readonly && value"
        type="button"
        (click)="clear()"
        class="text-xs text-slate-400 hover:text-slate-200 underline underline-offset-2 transition-colors">
        Limpiar
      </button>
    </div>
  `
})
export class RatingStarsComponent {
    @Input() value: number | null = null;
    @Input() readonly: boolean = false;
    @Output() valueChange = new EventEmitter<number | null>();

    readonly stars = [0, 1, 2, 3, 4];
    hoverValue: number | null = null;

    get displayValue(): number {
        return this.hoverValue ?? this.value ?? 0;
    }

    getStarFillPercent(index: number): number {
        const active = this.displayValue;
        if (active >= index + 1) return 100;
        if (active >= index + 0.5) return 50;
        return 0;
    }

    rate(rating: number) {
        if (this.readonly) return;
        const next = this.value === rating ? null : rating;
        this.value = next;
        this.valueChange.emit(next);
    }

    clear() {
        if (this.readonly) return;
        this.value = null;
        this.hoverValue = null;
        this.valueChange.emit(null);
    }
}
