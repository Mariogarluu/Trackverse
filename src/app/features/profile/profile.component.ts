import { Component, inject, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { SupabaseService } from '../../core/supabase.service';
import { MediaService } from '../../core/media.service';
import { UniversalMediaItem } from '../../models/media';
import { MediaCardComponent } from '../../shared/components/media-card/media-card.component';
import { MediaDetailModalComponent } from '../../shared/components/media-detail-modal/media-detail-modal.component';
import { EditProfileModalComponent } from './edit-profile-modal.component';

@Component({
  selector: 'app-profile',
  standalone: true,
  imports: [CommonModule, RouterModule, MediaCardComponent, MediaDetailModalComponent, EditProfileModalComponent],
  template: `
    <div class="min-h-screen text-ink px-6 py-8 md:px-10 pb-28 sm:pb-12 max-w-6xl mx-auto">

      <app-media-detail-modal
        [item]="selectedItem()"
        (close)="selectedItem.set(null)"
        (statusUpdated)="refreshProfile()"
      ></app-media-detail-modal>

      <app-edit-profile-modal *ngIf="isEditing()"
        [profile]="profile()"
        (close)="isEditing.set(false)"
        (profileUpdated)="refreshProfile()"
      ></app-edit-profile-modal>

      <!-- Loading Skeletons -->
      <div *ngIf="loading()" aria-busy="true" inert aria-hidden="true" class="space-y-8">
        <section class="rounded-3xl bg-surface/80 border border-hairline p-6 md:p-8">
          <div class="flex flex-col sm:flex-row items-center sm:items-end gap-6">
            <div class="w-24 h-24 md:w-28 md:h-28 rounded-2xl skeleton-block shrink-0"></div>
            <div class="flex-1 w-full space-y-3 flex flex-col items-center sm:items-start">
              <div class="h-3 w-28 rounded skeleton-block"></div>
              <div class="h-8 w-48 rounded-lg skeleton-block"></div>
              <div class="h-4 w-72 max-w-full rounded skeleton-block"></div>
            </div>
            <div class="h-10 w-32 rounded-xl skeleton-block shrink-0"></div>
          </div>
        </section>

        <section class="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div *ngFor="let i of [1, 2, 3, 4]" class="rounded-2xl bg-surface/75 border border-hairline p-5 space-y-3">
            <div class="h-3 w-20 rounded skeleton-block"></div>
            <div class="h-8 w-12 rounded skeleton-block"></div>
          </div>
        </section>

        <section class="space-y-4">
          <div class="flex items-center justify-between">
            <div class="h-6 w-40 rounded skeleton-block"></div>
            <div class="h-4 w-24 rounded skeleton-block"></div>
          </div>
          <div class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5">
            <div *ngFor="let card of [1, 2, 3, 4, 5]" class="space-y-2.5">
              <div class="aspect-[2/3] w-full rounded-xl skeleton-block"></div>
              <div class="h-3.5 w-4/5 rounded skeleton-block"></div>
              <div class="h-2.5 w-1/2 rounded skeleton-block"></div>
            </div>
          </div>
        </section>
      </div>

      <ng-container *ngIf="!loading()">
      <!-- Profile Hero Banner -->
      <section class="relative overflow-hidden rounded-3xl bg-surface/80 border border-hairline p-6 md:p-8 mb-8">
        <div class="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-accent/15 blur-3xl"></div>
        <div class="pointer-events-none absolute -bottom-24 -left-16 w-64 h-64 rounded-full bg-gold/10 blur-3xl"></div>

        <div class="relative flex flex-col sm:flex-row items-center sm:items-end gap-6">
          <!-- Avatar -->
          <div class="w-24 h-24 md:w-28 md:h-28 rounded-2xl p-[2px] bg-gradient-to-br from-accent via-accent-hover to-gold shrink-0 shadow-editorial">
            <div class="w-full h-full rounded-[14px] overflow-hidden bg-elevated flex items-center justify-center">
              <img
                *ngIf="profile()?.avatar_url"
                [src]="profile()?.avatar_url"
                [alt]="profile()?.username || 'Avatar'"
                class="w-full h-full object-cover"
              >
              <span *ngIf="!profile()?.avatar_url" class="font-display text-3xl font-bold text-ink">
                {{ (profile()?.username || 'U').charAt(0).toUpperCase() }}
              </span>
            </div>
          </div>

          <!-- Info -->
          <div class="flex-1 text-center sm:text-left min-w-0">
            <p class="text-[11px] uppercase tracking-[0.18em] text-muted font-medium mb-1">Perfil de miembro</p>
            <h1 class="font-display text-3xl md:text-4xl font-semibold tracking-tight text-ink truncate">
              {{ profile()?.username || 'Usuario' }}
            </h1>
            <p class="text-sm text-muted max-w-xl mt-2 leading-relaxed">
              {{ profile()?.bio || 'Organizando juegos, series, películas, anime y lecturas en un solo lugar.' }}
            </p>
          </div>

          <!-- Actions -->
          <button
            type="button"
            (click)="isEditing.set(true)"
            class="shrink-0 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-elevated hover:bg-white/10 border border-hairline text-sm font-medium text-ink transition-colors"
          >
            <svg class="w-4 h-4 text-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M12 20h9"/>
              <path d="M16.5 3.5a2.1 2.1 0 1 1 3 3L7 19l-4 1 1-4Z"/>
            </svg>
            <span>Editar perfil</span>
          </button>
        </div>
      </section>

      <!-- Stats Row -->
      <section class="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-10">
        <div class="rounded-2xl bg-surface/75 backdrop-blur-md border border-hairline p-5">
          <span class="block text-[11px] uppercase tracking-wider text-muted font-medium mb-2">Total</span>
          <span class="font-display text-3xl font-semibold tabular-nums text-ink">{{ stats().total }}</span>
        </div>
        <div class="rounded-2xl bg-surface/75 backdrop-blur-md border border-hairline p-5">
          <span class="flex items-center gap-2 text-[11px] uppercase tracking-wider text-muted font-medium mb-2">
            <span class="w-1.5 h-1.5 rounded-full bg-[#38BDF8]"></span>En curso
          </span>
          <span class="font-display text-3xl font-semibold tabular-nums text-ink">{{ stats().watching }}</span>
        </div>
        <div class="rounded-2xl bg-surface/75 backdrop-blur-md border border-hairline p-5">
          <span class="flex items-center gap-2 text-[11px] uppercase tracking-wider text-muted font-medium mb-2">
            <span class="w-1.5 h-1.5 rounded-full bg-[#34D399]"></span>Completadas
          </span>
          <span class="font-display text-3xl font-semibold tabular-nums text-ink">{{ stats().completed }}</span>
        </div>
        <div class="rounded-2xl bg-surface/75 backdrop-blur-md border border-hairline p-5">
          <span class="flex items-center gap-2 text-[11px] uppercase tracking-wider text-muted font-medium mb-2">
            <span class="w-1.5 h-1.5 rounded-full bg-gold"></span>Pendientes
          </span>
          <span class="font-display text-3xl font-semibold tabular-nums text-ink">{{ stats().planned }}</span>
        </div>
      </section>

      <!-- Recent Activity Grid -->
      <section>
        <div class="flex items-center justify-between mb-4">
          <h2 class="font-display text-xl font-semibold tracking-tight text-ink">Actividad reciente</h2>
          <a routerLink="/library" class="text-xs font-medium text-accent hover:text-accent-hover transition-colors">
            Ver biblioteca
          </a>
        </div>

        <div *ngIf="recentItems().length > 0" class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-5">
          <app-media-card
            *ngFor="let item of recentItems()"
            [item]="item"
            (click)="selectedItem.set(item)"
          ></app-media-card>
        </div>

        <div *ngIf="recentItems().length === 0" class="rounded-2xl bg-surface/60 border border-dashed border-hairline p-10 text-center">
          <p class="text-sm text-muted mb-4">Aún no has añadido obras a tu colección.</p>
          <a routerLink="/search" class="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-white text-sm font-medium transition-colors">
            Explorar catálogo
          </a>
        </div>
      </section>
      </ng-container>

    </div>
  `
})
export class ProfileComponent implements OnInit {
  supabase = inject(SupabaseService);
  mediaService = inject(MediaService);

  profile = signal<any>(null);
  stats = signal({ total: 0, watching: 0, completed: 0, planned: 0 });
  recentItems = signal<UniversalMediaItem[]>([]);
  selectedItem = signal<UniversalMediaItem | null>(null);
  isEditing = signal(false);
  loading = signal(true);

  ngOnInit() {
    this.refreshProfile();
  }

  async refreshProfile() {
    this.loading.set(true);
    try {
      const { data: { user } } = await this.supabase.client.auth.getUser();
      if (!user) return;

      const { data: profile } = await this.supabase.client
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .maybeSingle();

      if (profile) {
        this.profile.set(profile);
      }

      const library = await this.mediaService.getLibrary(user.id);
      this.stats.set({
        total: library.length,
        watching: library.filter(i => i.tracking?.status === 'watching').length,
        completed: library.filter(i => i.tracking?.status === 'completed').length,
        planned: library.filter(i => i.tracking?.status === 'pending').length
      });
      this.recentItems.set(library.slice(0, 10));
    } catch (e) {
      console.error('Error refreshing profile:', e);
    } finally {
      this.loading.set(false);
    }
  }
}
