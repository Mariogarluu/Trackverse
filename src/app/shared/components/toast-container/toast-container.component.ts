import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ToastService } from '../../../core/toast.service';

@Component({
  selector: 'app-toast-container',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="fixed top-4 right-4 z-[100] flex flex-col gap-2 pointer-events-none">
      <div 
        *ngFor="let toast of toastService.toasts()" 
        class="pointer-events-auto px-4 py-3 rounded-lg shadow-lg text-white text-sm font-medium animate-fade-in-up min-w-[200px] flex items-center justify-between gap-3"
        [ngClass]="{
          'bg-slate-800 border border-white/10': toast.type === 'info',
          'bg-green-600': toast.type === 'success',
          'bg-red-500': toast.type === 'error'
        }"
      >
        <span>{{ toast.message }}</span>
        <button
          *ngIf="toast.action"
          type="button"
          (click)="toastService.runAction(toast)"
          class="px-2 py-0.5 rounded-md bg-white/15 hover:bg-white/25 text-xs font-semibold text-white transition-colors shrink-0">
          {{ toast.action.label }}
        </button>
      </div>
    </div>
  `
})
export class ToastContainerComponent {
  toastService = inject(ToastService);
}
