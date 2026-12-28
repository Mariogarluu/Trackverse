import { Injectable, signal } from '@angular/core';

export type ToastType = 'success' | 'error' | 'info';

export interface ToastAction {
    label: string;
    callback: () => void;
}

export interface Toast {
    message: string;
    type: ToastType;
    id: number;
    action?: ToastAction;
}

@Injectable({
    providedIn: 'root'
})
export class ToastService {
    toasts = signal<Toast[]>([]);

    show(message: string, type: ToastType = 'info', action?: ToastAction, durationMs?: number) {
        const id = Date.now() + Math.floor(Math.random() * 1000);
        const toast: Toast = { message, type, id, action };

        this.toasts.update(current => [...current, toast]);

        const timeout = durationMs ?? (action ? 5000 : 3000);
        // Auto dismiss
        setTimeout(() => {
            this.remove(id);
        }, timeout);
    }

    runAction(toast: Toast) {
        if (!toast.action) return;
        const cb = toast.action.callback;
        this.remove(toast.id);
        cb();
    }

    remove(id: number) {
        this.toasts.update(current => current.filter(t => t.id !== id));
    }

    success(message: string, action?: ToastAction) { this.show(message, 'success', action); }
    error(message: string, action?: ToastAction) { this.show(message, 'error', action); }
    info(message: string, action?: ToastAction) { this.show(message, 'info', action); }
}
