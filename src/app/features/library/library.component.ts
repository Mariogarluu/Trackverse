import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { MediaService } from '../../core/media.service';
import { ListsService } from '../../core/lists.service';
import { CustomList, CustomListItem, ListVisibility, UniversalMediaItem, MediaStatus, MediaType } from '../../models/media';
import { ToastService } from '../../core/toast.service';
import { MediaCardComponent } from '../../shared/components/media-card/media-card.component';
import { MediaDetailModalComponent } from '../../shared/components/media-detail-modal/media-detail-modal.component';
import { SupabaseService } from '../../core/supabase.service';

type LibraryFilter = MediaType | 'all';
type LibraryViewMode = 'items' | 'lists';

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
          (listsUpdated)="loadLists()"
        ></app-media-detail-modal>

        <!-- Create / Edit List Modal -->
        <div *ngIf="listFormOpen()" class="fixed inset-0 z-[60] flex items-center justify-center p-4">
          <div
            (click)="closeListForm()"
            class="absolute inset-0 bg-black/85 backdrop-blur-md animate-fade-in"></div>

          <div
            role="dialog"
            aria-modal="true"
            [attr.aria-label]="editingList() ? 'Editar lista' : 'Nueva lista'"
            (keydown.escape)="closeListForm()"
            class="relative w-full max-w-lg rounded-2xl bg-[#12151C] border border-white/10 shadow-2xl overflow-hidden animate-scale-up">
            <div class="px-6 py-4 border-b border-hairline flex items-center justify-between gap-3">
              <div>
                <h2 class="font-display text-lg font-semibold text-ink">
                  {{ editingList() ? 'Editar lista' : 'Nueva lista' }}
                </h2>
                <p class="text-xs text-muted mt-0.5">
                  {{ editingList() ? 'Actualiza los detalles y visibilidad de tu colección.' : 'Organiza obras por saga, temática o estado de ánimo.' }}
                </p>
              </div>
              <button
                type="button"
                (click)="closeListForm()"
                aria-label="Cerrar formulario"
                class="p-1.5 rounded-lg text-muted hover:text-ink hover:bg-white/[0.06] transition-colors">
                <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path d="M18 6 6 18"/>
                  <path d="m6 6 12 12"/>
                </svg>
              </button>
            </div>

            <form (ngSubmit)="submitListForm()" class="p-6 space-y-4">
              <div>
                <label for="list-title-input" class="block text-xs font-medium text-ink/90 mb-1.5">
                  Título
                </label>
                <input
                  id="list-title-input"
                  type="text"
                  [ngModel]="listTitleDraft()"
                  (ngModelChange)="listTitleDraft.set($event)"
                  name="listTitle"
                  maxlength="80"
                  required
                  placeholder="Ej. Imprescindibles de ciencia ficción"
                  class="w-full h-10 px-3.5 rounded-xl bg-canvas border border-white/10 text-sm text-ink placeholder:text-muted/60 focus:outline-none focus:border-accent/70 transition-colors">
              </div>

              <div>
                <label for="list-desc-input" class="block text-xs font-medium text-ink/90 mb-1.5">
                  Descripción <span class="text-muted font-normal">(opcional)</span>
                </label>
                <textarea
                  id="list-desc-input"
                  rows="3"
                  [ngModel]="listDescriptionDraft()"
                  (ngModelChange)="listDescriptionDraft.set($event)"
                  name="listDescription"
                  maxlength="400"
                  placeholder="Añade contexto o criterios para esta lista..."
                  class="w-full px-3.5 py-2.5 rounded-xl bg-[#0B0D12] border border-white/10 text-sm text-ink placeholder:text-muted/60 focus:outline-none focus:border-accent/70 transition-colors resize-y min-h-[84px]"></textarea>
              </div>

              <div>
                <span class="block text-xs font-medium text-ink/90 mb-2">Visibilidad</span>
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <button
                    *ngFor="let vis of visibilityOptions"
                    type="button"
                    (click)="listVisibilityDraft.set(vis.value)"
                    [attr.aria-pressed]="listVisibilityDraft() === vis.value"
                    class="p-3 rounded-xl border text-left transition-all flex flex-col gap-1"
                    [ngClass]="listVisibilityDraft() === vis.value
                      ? 'bg-accent/15 border-accent/60 text-ink'
                      : 'bg-canvas/70 border-hairline text-muted hover:text-ink hover:border-white/15'">
                    <div class="flex items-center gap-1.5 text-xs font-semibold">
                      <svg *ngIf="vis.value === 'public'" class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <circle cx="12" cy="12" r="10"/>
                        <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/>
                        <path d="M2 12h20"/>
                      </svg>
                      <svg *ngIf="vis.value === 'friends'" class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/>
                        <circle cx="9" cy="7" r="4"/>
                        <path d="M22 21v-2a4 4 0 0 0-3-3.87"/>
                        <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
                      </svg>
                      <svg *ngIf="vis.value === 'private'" class="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <rect width="18" height="11" x="3" y="11" rx="2" ry="2"/>
                        <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
                      </svg>
                      <span>{{ vis.label }}</span>
                    </div>
                    <span class="text-[11px] leading-snug opacity-80">{{ vis.hint }}</span>
                  </button>
                </div>
              </div>

              <div class="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  (click)="closeListForm()"
                  [disabled]="savingList()"
                  class="px-4 py-2.5 rounded-xl border border-hairline bg-surface hover:bg-elevated text-xs font-medium text-ink transition-colors disabled:opacity-50">
                  Cancelar
                </button>
                <button
                  type="submit"
                  [disabled]="!listTitleDraft().trim() || savingList()"
                  class="px-5 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-white text-xs font-semibold transition-colors disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2">
                  <span *ngIf="savingList()" class="animate-spin h-3.5 w-3.5 border-2 border-white border-t-transparent rounded-full"></span>
                  <span>{{ editingList() ? 'Guardar cambios' : 'Crear lista' }}</span>
                </button>
              </div>
            </form>
          </div>
        </div>

        <p class="sr-only" role="status">{{ loadingStatusText() }}</p>

        <!-- Header -->
        <header class="mb-7">
          <div class="flex items-end justify-between gap-4 mb-6">
            <div>
              <h1 class="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-ink">Biblioteca</h1>
              <ng-container *ngIf="viewMode() === 'items'">
                <div *ngIf="loading()" class="h-4 w-20 rounded skeleton-block mt-1.5" aria-hidden="true"></div>
                <p *ngIf="!loading()" class="text-xs text-muted mt-1 tabular-nums">
                  {{ filteredItems().length }} {{ filteredItems().length === 1 ? 'obra' : 'obras' }}
                  <ng-container *ngIf="activeType() !== 'all'"> en {{ activeTypeLabel() }}</ng-container>
                </p>
              </ng-container>
              <ng-container *ngIf="viewMode() === 'lists'">
                <div *ngIf="showListsSkeleton()" class="h-4 w-24 rounded skeleton-block mt-1.5" aria-hidden="true"></div>
                <p *ngIf="!showListsSkeleton()" class="text-xs text-muted mt-1 tabular-nums">
                  <ng-container *ngIf="selectedList() as currentList; else listsCountLabel">
                    {{ currentList.items?.length || 0 }} {{ (currentList.items?.length || 0) === 1 ? 'obra' : 'obras' }} en {{ currentList.title }}
                  </ng-container>
                  <ng-template #listsCountLabel>
                    {{ lists().length }} {{ lists().length === 1 ? 'lista' : 'listas' }}
                  </ng-template>
                </p>
              </ng-container>
            </div>

            <button
              *ngIf="viewMode() === 'items'"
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

            <button
              *ngIf="viewMode() === 'lists'"
              type="button"
              (click)="openCreateListForm()"
              class="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-accent hover:bg-accent-hover text-xs font-semibold text-white transition-colors shadow-[0_8px_22px_-8px_rgba(99,102,241,0.7)]"
            >
              <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M12 5v14"/>
                <path d="M5 12h14"/>
              </svg>
              <span>Nueva lista</span>
            </button>
          </div>

          <!-- Type Tabs (All 6 types + Todo + Listas) -->
          <div
            role="tablist"
            aria-label="Filtrar biblioteca por tipo o listas"
            class="flex items-center gap-1 border-b border-hairline overflow-x-auto scrollbar-hide -mx-5 px-5 sm:mx-0 sm:px-0"
          >
            <button
              *ngFor="let type of types"
              type="button"
              role="tab"
              [attr.aria-selected]="viewMode() === 'items' && activeType() === type.id"
              (click)="selectTypeTab(type.id)"
              class="relative px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap flex items-center gap-2 shrink-0"
              [ngClass]="viewMode() === 'items' && activeType() === type.id ? 'text-ink' : 'text-muted hover:text-ink/80'"
            >
              <span>{{ type.label }}</span>
              <span
                *ngIf="!loading()"
                class="text-[11px] font-display tabular-nums"
                [ngClass]="viewMode() === 'items' && activeType() === type.id ? 'text-accent' : 'text-muted/60'"
              >
                {{ countByType(type.id) }}
              </span>
              <span
                *ngIf="viewMode() === 'items' && activeType() === type.id"
                class="absolute bottom-0 inset-x-2 h-[2px] bg-accent rounded-full"
              ></span>
            </button>

            <span class="h-4 w-px bg-hairline mx-1 shrink-0" aria-hidden="true"></span>

            <button
              type="button"
              role="tab"
              [attr.aria-selected]="viewMode() === 'lists'"
              (click)="selectListsTab()"
              class="relative px-3.5 py-2.5 text-sm font-medium transition-colors whitespace-nowrap flex items-center gap-2 shrink-0"
              [ngClass]="viewMode() === 'lists' ? 'text-ink' : 'text-muted hover:text-ink/80'"
            >
              <svg class="w-3.5 h-3.5" [ngClass]="viewMode() === 'lists' ? 'text-accent' : 'text-muted'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <rect width="7" height="7" x="3" y="3" rx="1"/>
                <rect width="7" height="7" x="14" y="3" rx="1"/>
                <rect width="7" height="7" x="14" y="14" rx="1"/>
                <rect width="7" height="7" x="3" y="14" rx="1"/>
              </svg>
              <span>Listas</span>
              <span
                *ngIf="listsLoaded()"
                class="text-[11px] font-display tabular-nums"
                [ngClass]="viewMode() === 'lists' ? 'text-accent' : 'text-muted/60'"
              >
                {{ lists().length }}
              </span>
              <span
                *ngIf="viewMode() === 'lists'"
                class="absolute bottom-0 inset-x-2 h-[2px] bg-accent rounded-full"
              ></span>
            </button>
          </div>

          <!-- Editorial Filter, Search & Sort Bar (only in items mode) -->
          <div *ngIf="viewMode() === 'items'" class="mt-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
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

        <!-- ITEMS MODE -->
        <ng-container *ngIf="viewMode() === 'items'">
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
        </ng-container>

        <!-- LISTS MODE -->
        <ng-container *ngIf="viewMode() === 'lists'">
          <!-- Lists Skeleton -->
          <div
            *ngIf="showListsSkeleton()"
            aria-busy="true"
            inert
            aria-hidden="true"
            class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5"
          >
            <div *ngFor="let s of skeletonLists" class="rounded-2xl bg-surface border border-hairline overflow-hidden">
              <div class="aspect-[4/3] w-full skeleton-block"></div>
              <div class="p-4 space-y-2.5">
                <div class="h-4 w-3/4 rounded skeleton-block"></div>
                <div class="h-3 w-1/2 rounded skeleton-block"></div>
              </div>
            </div>
          </div>

          <ng-container *ngIf="!showListsSkeleton()">
            <!-- SELECTED LIST DETAIL VIEW -->
            <ng-container *ngIf="selectedList() as currentList; else listsOverview">
              <div class="animate-fade-in">
                <!-- Detail Top Bar -->
                <div class="mb-6 rounded-2xl bg-surface border border-hairline p-5 sm:p-6">
                  <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
                    <button
                      type="button"
                      (click)="closeListDetail()"
                      class="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-elevated hover:bg-white/[0.08] border border-hairline text-xs font-medium text-ink transition-colors"
                    >
                      <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="m15 18-6-6 6-6"/>
                      </svg>
                      <span>Volver a listas</span>
                    </button>

                    <div class="flex items-center gap-2">
                      <button
                        type="button"
                        (click)="openEditListForm(currentList)"
                        class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-elevated hover:bg-white/[0.08] border border-hairline text-xs font-medium text-ink transition-colors"
                      >
                        <svg class="w-3.5 h-3.5 text-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <path d="M12 20h9"/>
                          <path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>
                        </svg>
                        <span>Editar</span>
                      </button>

                      <ng-container *ngIf="confirmDeleteListId() !== currentList.id; else detailDeleteConfirm">
                        <button
                          type="button"
                          (click)="confirmDeleteListId.set(currentList.id)"
                          class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-elevated hover:bg-red-500/15 border border-hairline hover:border-red-500/30 text-xs font-medium text-muted hover:text-red-300 transition-colors"
                        >
                          <svg class="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <path d="M3 6h18"/>
                            <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/>
                            <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>
                          </svg>
                          <span>Eliminar</span>
                        </button>
                      </ng-container>
                      <ng-template #detailDeleteConfirm>
                        <div class="inline-flex items-center gap-1.5 bg-red-500/10 border border-red-500/25 rounded-xl px-2.5 py-1">
                          <span class="text-[11px] font-medium text-red-200 mr-1">¿Eliminar?</span>
                          <button
                            type="button"
                            (click)="confirmDeleteListId.set(null)"
                            [disabled]="deletingListId() === currentList.id"
                            class="px-2 py-1 rounded-lg text-[11px] font-medium text-ink/80 hover:bg-white/10 transition-colors">
                            Cancelar
                          </button>
                          <button
                            type="button"
                            (click)="deleteList(currentList)"
                            [disabled]="deletingListId() === currentList.id"
                            class="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-500 text-white text-[11px] font-semibold transition-colors disabled:opacity-50">
                            Confirmar
                          </button>
                        </div>
                      </ng-template>
                    </div>
                  </div>

                  <div class="flex flex-wrap items-center gap-2.5 mb-2">
                    <h2 class="font-display text-xl sm:text-2xl font-semibold tracking-tight text-ink">
                      {{ currentList.title }}
                    </h2>
                    <span
                      class="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-medium border"
                      [ngClass]="getVisibilityBadgeClass(currentList.visibility)"
                    >
                      <svg *ngIf="currentList.visibility === 'public'" class="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <circle cx="12" cy="12" r="10"/>
                        <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/>
                        <path d="M2 12h20"/>
                      </svg>
                      <svg *ngIf="currentList.visibility === 'friends'" class="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/>
                        <circle cx="9" cy="7" r="4"/>
                        <path d="M22 21v-2a4 4 0 0 0-3-3.87"/>
                        <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
                      </svg>
                      <svg *ngIf="currentList.visibility === 'private'" class="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                        <rect width="18" height="11" x="3" y="11" rx="2" ry="2"/>
                        <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
                      </svg>
                      <span>{{ getVisibilityLabel(currentList.visibility) }}</span>
                    </span>
                    <span class="text-xs text-muted tabular-nums">
                      {{ currentList.items?.length || 0 }} {{ (currentList.items?.length || 0) === 1 ? 'obra' : 'obras' }}
                    </span>
                  </div>

                  <p *ngIf="currentList.description" class="text-sm text-muted leading-relaxed max-w-2xl">
                    {{ currentList.description }}
                  </p>
                </div>

                <!-- Selected List Items Grid -->
                <div
                  *ngIf="(currentList.items?.length || 0) > 0"
                  class="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-5"
                >
                  <article
                    *ngFor="let listItem of currentList.items"
                    (click)="onListItemClick(listItem)"
                    class="group relative flex flex-col w-full cursor-pointer select-none"
                  >
                    <div
                      class="relative aspect-[2/3] w-full rounded-xl overflow-hidden bg-elevated border border-white/[0.08] ring-1 ring-inset ring-white/[0.04] transition-all duration-300 ease-out motion-safe:group-hover:-translate-y-1"
                      [ngClass]="getCardGlowClass(listItem.media_type)"
                    >
                      <img
                        [src]="listItem.cover_url || 'assets/placeholder-portrait.svg'"
                        [alt]="listItem.title"
                        loading="lazy"
                        decoding="async"
                        (error)="onMosaicImgError($event)"
                        class="w-full h-full object-cover transition-transform duration-500 ease-out motion-safe:group-hover:scale-[1.05]"
                      >

                      <div class="pointer-events-none absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-black/[0.68] via-black/25 to-transparent"></div>

                      <!-- Type Badge -->
                      <span class="pointer-events-none absolute top-2 left-2 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[10px] font-semibold tracking-wide text-ink bg-[#0B0D12]/75 backdrop-blur-md border border-white/[0.12] shadow-sm">
                        <span
                          class="w-1.5 h-1.5 rounded-full shrink-0"
                          [style.backgroundColor]="getTypeAccentColor(listItem.media_type)"
                          [style.boxShadow]="'0 0 8px ' + getTypeAccentColor(listItem.media_type)"
                        ></span>
                        {{ getTypeLabel(listItem.media_type) }}
                      </span>

                      <!-- Remove from List Button -->
                      <button
                        type="button"
                        (click)="removeItemFromSelectedList(currentList.id, listItem, $event)"
                        [disabled]="removingItemKey() === (currentList.id + ':' + listItem.external_id)"
                        aria-label="Quitar de la lista"
                        title="Quitar de la lista"
                        class="absolute top-2 right-2 h-7 px-2 rounded-lg bg-[#0B0D12]/85 hover:bg-red-600/90 backdrop-blur-md border border-white/[0.15] hover:border-red-400/50 text-[11px] font-medium text-ink/90 hover:text-white flex items-center gap-1 transition-all opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100 disabled:opacity-50"
                      >
                        <svg class="w-3 h-3 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <path d="M18 6 6 18"/>
                          <path d="m6 6 12 12"/>
                        </svg>
                        <span>Quitar</span>
                      </button>
                    </div>

                    <div class="pt-2.5 px-0.5 min-w-0">
                      <h3 class="text-[13px] font-semibold text-ink/95 truncate leading-snug group-hover:text-white transition-colors">
                        {{ listItem.title }}
                      </h3>
                      <p class="mt-0.5 text-[11px] text-muted truncate">
                        {{ getTypeLabel(listItem.media_type) }}
                      </p>
                    </div>
                  </article>
                </div>

                <!-- Selected List Empty State -->
                <div
                  *ngIf="(currentList.items?.length || 0) === 0"
                  class="rounded-2xl bg-surface border border-hairline min-h-[280px] flex flex-col items-center justify-center text-center p-8"
                >
                  <div class="w-12 h-12 rounded-2xl bg-elevated border border-hairline flex items-center justify-center text-muted mb-4">
                    <svg class="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                      <rect width="7" height="7" x="3" y="3" rx="1"/>
                      <rect width="7" height="7" x="14" y="3" rx="1"/>
                      <rect width="7" height="7" x="14" y="14" rx="1"/>
                      <rect width="7" height="7" x="3" y="14" rx="1"/>
                    </svg>
                  </div>
                  <h3 class="font-display text-lg font-semibold text-ink mb-1.5">Esta lista aún no tiene obras</h3>
                  <p class="text-sm text-muted max-w-md mb-6">
                    Abre cualquier obra desde tu biblioteca o el buscador y pulsa «Añadir a lista» para guardarla aquí.
                  </p>
                  <div class="flex flex-wrap items-center justify-center gap-2.5">
                    <button
                      type="button"
                      (click)="closeListDetail()"
                      class="px-4 py-2 rounded-xl bg-elevated hover:bg-white/[0.08] border border-hairline text-xs font-medium text-ink transition-colors"
                    >
                      Volver a listas
                    </button>
                    <button
                      type="button"
                      (click)="goToSearch()"
                      class="px-4 py-2 rounded-xl bg-accent hover:bg-accent-hover text-xs font-semibold text-white transition-colors"
                    >
                      Explorar catálogo
                    </button>
                  </div>
                </div>
              </div>
            </ng-container>

            <!-- LISTS OVERVIEW GRID (Letterboxd-style 2x2 mosaic cards) -->
            <ng-template #listsOverview>
              <div
                *ngIf="lists().length > 0"
                class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5 animate-fade-in"
              >
                <article
                  *ngFor="let list of lists()"
                  class="group rounded-2xl bg-surface border border-hairline hover:border-white/[0.16] transition-all overflow-hidden flex flex-col shadow-card"
                >
                  <!-- 2x2 Cover Mosaic -->
                  <div
                    (click)="openList(list)"
                    role="button"
                    tabindex="0"
                    (keydown.enter)="openList(list)"
                    (keydown.space)="openList(list); $event.preventDefault()"
                    [attr.aria-label]="'Abrir lista ' + list.title"
                    class="relative aspect-[4/3] w-full bg-[#0B0D12] p-1.5 grid grid-cols-2 grid-rows-2 gap-1 cursor-pointer overflow-hidden border-b border-hairline"
                  >
                    <div
                      *ngFor="let slot of getMosaicSlots(list)"
                      class="relative rounded-lg overflow-hidden bg-elevated/80 border border-white/[0.04] flex items-center justify-center"
                    >
                      <img
                        *ngIf="slot?.cover_url"
                        [src]="slot!.cover_url!"
                        [alt]="slot!.title"
                        loading="lazy"
                        decoding="async"
                        (error)="onMosaicImgError($event)"
                        class="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
                      >
                      <div
                        *ngIf="!slot?.cover_url"
                        class="w-full h-full flex items-center justify-center bg-gradient-to-br from-elevated to-canvas text-muted/25"
                      >
                        <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <rect width="18" height="18" x="3" y="3" rx="2"/>
                          <path d="M3 9h18"/>
                          <path d="M9 21V9"/>
                        </svg>
                      </div>
                    </div>
                  </div>

                  <!-- Card Metadata -->
                  <div class="p-4 flex-1 flex flex-col">
                    <div class="flex items-start justify-between gap-2 mb-1.5">
                      <h2
                        (click)="openList(list)"
                        class="font-display text-base font-semibold text-ink truncate cursor-pointer hover:text-accent transition-colors"
                        [title]="list.title"
                      >
                        {{ list.title }}
                      </h2>
                    </div>

                    <p *ngIf="list.description" class="text-xs text-muted line-clamp-2 mb-3 leading-relaxed">
                      {{ list.description }}
                    </p>

                    <div class="mt-auto pt-2 flex items-center justify-between gap-2">
                      <span
                        class="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-medium border"
                        [ngClass]="getVisibilityBadgeClass(list.visibility)"
                      >
                        <svg *ngIf="list.visibility === 'public'" class="w-2.5 h-2.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <circle cx="12" cy="12" r="10"/>
                          <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/>
                          <path d="M2 12h20"/>
                        </svg>
                        <svg *ngIf="list.visibility === 'friends'" class="w-2.5 h-2.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/>
                          <circle cx="9" cy="7" r="4"/>
                          <path d="M22 21v-2a4 4 0 0 0-3-3.87"/>
                          <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
                        </svg>
                        <svg *ngIf="list.visibility === 'private'" class="w-2.5 h-2.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                          <rect width="18" height="11" x="3" y="11" rx="2" ry="2"/>
                          <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
                        </svg>
                        <span>{{ getVisibilityLabel(list.visibility) }}</span>
                      </span>

                      <span class="text-[11px] font-medium text-muted tabular-nums">
                        {{ list.items?.length || 0 }} {{ (list.items?.length || 0) === 1 ? 'obra' : 'obras' }}
                      </span>
                    </div>
                  </div>

                  <!-- Card Actions Footer (with inline delete confirmation) -->
                  <div class="px-4 py-2.5 border-t border-hairline bg-canvas/35 flex items-center justify-between gap-2">
                    <ng-container *ngIf="confirmDeleteListId() !== list.id; else cardDeleteConfirm">
                      <button
                        type="button"
                        (click)="openList(list)"
                        class="px-2.5 py-1.5 rounded-lg bg-accent/15 hover:bg-accent/25 text-indigo-200 text-xs font-semibold transition-colors"
                      >
                        Abrir
                      </button>

                      <div class="flex items-center gap-1">
                        <button
                          type="button"
                          (click)="openEditListForm(list)"
                          class="px-2.5 py-1.5 rounded-lg hover:bg-white/[0.06] text-xs font-medium text-muted hover:text-ink transition-colors"
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          (click)="confirmDeleteListId.set(list.id)"
                          class="px-2.5 py-1.5 rounded-lg hover:bg-red-500/15 text-xs font-medium text-muted hover:text-red-300 transition-colors"
                        >
                          Eliminar
                        </button>
                      </div>
                    </ng-container>

                    <ng-template #cardDeleteConfirm>
                      <span class="text-[11px] font-medium text-red-200 truncate">¿Eliminar lista?</span>
                      <div class="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          (click)="confirmDeleteListId.set(null)"
                          [disabled]="deletingListId() === list.id"
                          class="px-2.5 py-1 rounded-lg hover:bg-white/[0.08] text-[11px] font-medium text-muted hover:text-ink transition-colors">
                          Cancelar
                        </button>
                        <button
                          type="button"
                          (click)="deleteList(list)"
                          [disabled]="deletingListId() === list.id"
                          class="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-500 text-white text-[11px] font-semibold transition-colors disabled:opacity-50">
                          {{ deletingListId() === list.id ? 'Eliminando...' : 'Confirmar' }}
                        </button>
                      </div>
                    </ng-template>
                  </div>
                </article>
              </div>

              <!-- Lists Empty State -->
              <div
                *ngIf="lists().length === 0"
                class="rounded-2xl bg-surface border border-hairline min-h-[340px] flex flex-col items-center justify-center text-center p-8 animate-fade-in"
              >
                <div class="w-12 h-12 rounded-2xl bg-accent/10 border border-accent/25 flex items-center justify-center text-accent mb-4">
                  <svg class="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <rect width="7" height="7" x="3" y="3" rx="1"/>
                    <rect width="7" height="7" x="14" y="3" rx="1"/>
                    <rect width="7" height="7" x="14" y="14" rx="1"/>
                    <rect width="7" height="7" x="3" y="14" rx="1"/>
                  </svg>
                </div>
                <p class="text-[11px] font-medium uppercase tracking-[0.16em] text-muted mb-2">Colecciones</p>
                <h2 class="font-display text-2xl font-semibold tracking-tight text-ink mb-2">
                  Aún no tienes listas
                </h2>
                <p class="text-sm text-muted max-w-md leading-relaxed mb-6">
                  Crea listas personalizadas al estilo editorial para agrupar sagas, recomendaciones o maratones pendientes.
                </p>
                <button
                  type="button"
                  (click)="openCreateListForm()"
                  class="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-accent hover:bg-accent-hover text-white text-sm font-semibold transition-colors shadow-[0_10px_28px_-8px_rgba(99,102,241,0.75)]"
                >
                  <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <path d="M12 5v14"/>
                    <path d="M5 12h14"/>
                  </svg>
                  <span>Nueva lista</span>
                </button>
              </div>
            </ng-template>
          </ng-container>
        </ng-container>

      </div>
    </div>
  `
})
export class LibraryComponent implements OnInit {
  mediaService = inject(MediaService);
  listsService = inject(ListsService);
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

  visibilityOptions: { value: ListVisibility; label: string; hint: string }[] = [
    { value: 'public', label: 'Pública', hint: 'Visible para todos' },
    { value: 'friends', label: 'Solo amigos', hint: 'Solo tus amistades' },
    { value: 'private', label: 'Privada', hint: 'Solo tú puedes verla' },
  ];

  skeletonItems = Array.from({ length: 12 }, (_, i) => i);
  skeletonLists = Array.from({ length: 4 }, (_, i) => i);

  viewMode = signal<LibraryViewMode>('items');
  activeType = signal<LibraryFilter>('all');
  activeStatus = signal<MediaStatus | 'all'>('all');
  searchTerm = signal('');
  sortBy = signal<'recent' | 'rating' | 'title' | 'progress'>('recent');
  items = signal<UniversalMediaItem[]>([]);
  loading = signal(true);
  loadingStatusText = signal('');
  selectedItem = signal<UniversalMediaItem | null>(null);

  currentUserId = signal<string | null>(null);
  lists = signal<CustomList[]>([]);
  listsLoading = signal(false);
  listsLoaded = signal(false);
  selectedListId = signal<string | null>(null);

  listFormOpen = signal(false);
  editingList = signal<CustomList | null>(null);
  listTitleDraft = signal('');
  listDescriptionDraft = signal('');
  listVisibilityDraft = signal<ListVisibility>('public');
  savingList = signal(false);

  confirmDeleteListId = signal<string | null>(null);
  deletingListId = signal<string | null>(null);
  removingItemKey = signal<string | null>(null);

  showListsSkeleton = computed(() => this.listsLoading() && !this.listsLoaded());
  selectedList = computed(() => {
    const id = this.selectedListId();
    return id ? this.lists().find(l => l.id === id) ?? null : null;
  });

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
        this.currentUserId.set(session.user.id);
        const [data] = await Promise.all([
          this.mediaService.getLibrary(session.user.id),
          this.loadLists(session.user.id)
        ]);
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

  async loadLists(userId?: string) {
    this.listsLoading.set(true);
    try {
      let uid = userId ?? this.currentUserId();
      if (!uid) {
        const { data: { session } } = await this.supabase.client.auth.getSession();
        uid = session?.user?.id ?? null;
        this.currentUserId.set(uid);
      }
      if (!uid) return;

      const data = await this.listsService.getMyLists(uid);
      this.lists.set(data);
      this.listsLoaded.set(true);
    } catch (e) {
      console.error('Error al cargar listas:', e);
      this.toast.error('No se pudieron cargar tus listas.');
    } finally {
      this.listsLoading.set(false);
    }
  }

  selectTypeTab(type: LibraryFilter) {
    this.viewMode.set('items');
    this.activeType.set(type);
    this.selectedListId.set(null);
    this.confirmDeleteListId.set(null);
  }

  selectListsTab() {
    this.viewMode.set('lists');
    this.selectedListId.set(null);
    this.confirmDeleteListId.set(null);
    if (!this.listsLoaded()) {
      void this.loadLists();
    }
  }

  openList(list: CustomList) {
    this.confirmDeleteListId.set(null);
    this.selectedListId.set(list.id);
  }

  closeListDetail() {
    this.confirmDeleteListId.set(null);
    this.selectedListId.set(null);
  }

  openCreateListForm() {
    this.editingList.set(null);
    this.listTitleDraft.set('');
    this.listDescriptionDraft.set('');
    this.listVisibilityDraft.set('public');
    this.listFormOpen.set(true);
  }

  openEditListForm(list: CustomList) {
    this.editingList.set(list);
    this.listTitleDraft.set(list.title);
    this.listDescriptionDraft.set(list.description ?? '');
    this.listVisibilityDraft.set(list.visibility);
    this.listFormOpen.set(true);
  }

  closeListForm() {
    if (this.savingList()) return;
    this.listFormOpen.set(false);
    this.editingList.set(null);
  }

  async submitListForm() {
    const title = this.listTitleDraft().trim();
    if (!title || this.savingList()) return;

    const description = this.listDescriptionDraft().trim() || null;
    const visibility = this.listVisibilityDraft();
    const editing = this.editingList();

    this.savingList.set(true);
    try {
      if (editing) {
        const { data, error } = await this.listsService.updateList(editing.id, {
          title,
          description,
          visibility
        });
        if (error) throw error;

        this.lists.update(all =>
          all.map(l =>
            l.id === editing.id
              ? {
                  ...l,
                  title: (data as any)?.title ?? title,
                  description: (data as any)?.description ?? description,
                  visibility: (data as any)?.visibility ?? visibility,
                  updated_at: (data as any)?.updated_at ?? new Date().toISOString()
                }
              : l
          )
        );
        this.toast.success('Lista actualizada');
        this.listFormOpen.set(false);
        this.editingList.set(null);
        return;
      }

      let uid = this.currentUserId();
      if (!uid) {
        const { data: { session } } = await this.supabase.client.auth.getSession();
        uid = session?.user?.id ?? null;
        this.currentUserId.set(uid);
      }
      if (!uid) {
        this.toast.info('Inicia sesión para crear listas.');
        return;
      }

      const created = await this.listsService.createList(uid, {
        title,
        description,
        visibility
      });
      if (!created) throw new Error('No se pudo crear la lista');

      this.lists.update(all => [created, ...all]);
      this.listsLoaded.set(true);
      this.toast.success(`Lista "${created.title}" creada`);
      this.listFormOpen.set(false);
    } catch (e) {
      console.error('Error al guardar lista:', e);
      this.toast.error(editing ? 'No se pudo actualizar la lista.' : 'No se pudo crear la lista.');
    } finally {
      this.savingList.set(false);
    }
  }

  async deleteList(list: CustomList) {
    if (this.deletingListId()) return;

    this.deletingListId.set(list.id);
    try {
      const { error } = await this.listsService.deleteList(list.id);
      if (error) throw error;

      this.lists.update(all => all.filter(l => l.id !== list.id));
      if (this.selectedListId() === list.id) {
        this.selectedListId.set(null);
      }
      this.confirmDeleteListId.set(null);
      this.toast.success(`Lista "${list.title}" eliminada`);
    } catch (e) {
      console.error('Error al eliminar lista:', e);
      this.toast.error('No se pudo eliminar la lista.');
    } finally {
      this.deletingListId.set(null);
    }
  }

  async removeItemFromSelectedList(listId: string, listItem: CustomListItem, event: MouseEvent) {
    event.stopPropagation();
    const key = `${listId}:${listItem.external_id}`;
    if (this.removingItemKey() === key) return;

    this.removingItemKey.set(key);
    try {
      const { error } = await this.listsService.removeItemFromList(listId, listItem.external_id);
      if (error) throw error;

      this.lists.update(all =>
        all.map(l =>
          l.id === listId
            ? { ...l, items: (l.items ?? []).filter(i => i.external_id !== listItem.external_id) }
            : l
        )
      );
      this.toast.success(`"${listItem.title}" quitado de la lista`);
    } catch (e) {
      console.error('Error al quitar obra de la lista:', e);
      this.toast.error('No se pudo quitar la obra de la lista.');
    } finally {
      this.removingItemKey.set(null);
    }
  }

  onListItemClick(listItem: CustomListItem) {
    const existing = this.items().find(
      i =>
        (i.external_id && String(i.external_id) === String(listItem.external_id)) ||
        String(i.id) === String(listItem.external_id)
    );
    if (existing) {
      this.selectedItem.set(existing);
      return;
    }

    this.selectedItem.set({
      id: listItem.external_id,
      external_id: listItem.external_id,
      type: listItem.media_type,
      title: listItem.title,
      cover_url: listItem.cover_url,
      metadata: {}
    });
  }

  getMosaicSlots(list: CustomList): (CustomListItem | null)[] {
    const items = list.items ?? [];
    return [items[0] ?? null, items[1] ?? null, items[2] ?? null, items[3] ?? null];
  }

  onMosaicImgError(event: Event) {
    const img = event.target as HTMLImageElement | null;
    if (img && !img.src.endsWith('placeholder-portrait.svg')) {
      img.src = 'assets/placeholder-portrait.svg';
    }
  }

  getVisibilityLabel(visibility: ListVisibility): string {
    switch (visibility) {
      case 'public': return 'Pública';
      case 'friends': return 'Solo amigos';
      case 'private': return 'Privada';
    }
  }

  getVisibilityBadgeClass(visibility: ListVisibility): string {
    switch (visibility) {
      case 'public': return 'bg-emerald-500/10 text-emerald-300 border-emerald-500/25';
      case 'friends': return 'bg-sky-500/10 text-sky-300 border-sky-500/25';
      case 'private': return 'bg-white/[0.05] text-muted border-white/10';
    }
  }

  getTypeLabel(type: MediaType): string {
    switch (type) {
      case 'game': return 'Juego';
      case 'show': return 'Serie';
      case 'movie': return 'Película';
      case 'anime': return 'Anime';
      case 'book': return 'Libro';
      case 'manga': return 'Manga';
    }
  }

  getTypeAccentColor(type: MediaType): string {
    switch (type) {
      case 'game': return '#818CF8';
      case 'show': return '#38BDF8';
      case 'movie': return '#F59E0B';
      case 'anime': return '#F472B6';
      case 'book': return '#34D399';
      case 'manga': return '#FB923C';
    }
  }

  getCardGlowClass(type: MediaType): string {
    switch (type) {
      case 'game': return 'card-glow-game';
      case 'show': return 'card-glow-show';
      case 'movie': return 'card-glow-movie';
      case 'anime': return 'card-glow-anime';
      case 'book': return 'card-glow-book';
      case 'manga': return 'card-glow-manga';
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
