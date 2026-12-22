import { Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterOutlet, RouterModule, Router } from '@angular/router';
import { ToastContainerComponent } from './shared/components/toast-container/toast-container.component';
import { SupabaseService } from './core/supabase.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [CommonModule, RouterOutlet, RouterModule, ToastContainerComponent],
  template: `
    <app-toast-container></app-toast-container>

    <div *ngIf="isInitialized()" class="min-h-screen text-ink font-sans">

      <!-- Desktop Sidebar -->
      <aside
        *ngIf="user()"
        class="hidden sm:flex fixed top-0 left-0 h-full w-60 bg-[#0B0D12]/[0.65] backdrop-blur-xl border-r border-white/[0.08] shadow-[inset_-1px_0_0_rgba(255,255,255,0.03),8px_0_40px_-20px_rgba(0,0,0,0.65)] flex-col py-6 px-4 z-40"
      >
        <!-- Brand -->
        <a routerLink="/home" class="flex items-center gap-3 px-3 mb-9 group focus:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-xl">
          <div class="w-8 h-8 rounded-lg bg-elevated/90 border border-white/[0.1] flex items-center justify-center shrink-0 transition-all duration-200 group-hover:border-accent/40 group-hover:shadow-[0_0_16px_-4px_rgba(99,102,241,0.55)]">
            <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
              <path d="M5 17L9.5 7L14 14.5L19 6.5" stroke="#818CF8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
              <circle cx="19" cy="6.5" r="2.2" fill="#E5A93C"/>
              <circle cx="5" cy="17" r="1.5" fill="#F5F7FA"/>
            </svg>
          </div>
          <span class="font-display font-semibold text-lg tracking-tight text-ink">Trackverse</span>
        </a>

        <!-- Navigation -->
        <nav aria-label="Navegación principal" class="flex flex-col gap-1 flex-grow">
          <a
            routerLink="/home"
            routerLinkActive="nav-active"
            class="nav-link relative flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-muted hover:text-ink hover:bg-white/[0.04] transition-colors"
          >
            <span class="nav-indicator absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-accent opacity-0 transition-opacity"></span>
            <svg class="w-[18px] h-[18px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6.5h-5V21H4a1 1 0 0 1-1-1v-9.5z"/>
            </svg>
            <span>Inicio</span>
          </a>

          <a
            routerLink="/library"
            routerLinkActive="nav-active"
            class="nav-link relative flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-muted hover:text-ink hover:bg-white/[0.04] transition-colors"
          >
            <span class="nav-indicator absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-accent opacity-0 transition-opacity"></span>
            <svg class="w-[18px] h-[18px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M4 19.5V5a2 2 0 0 1 2-2h13.5v16H6a2 2 0 0 0-2 2"/>
              <path d="M6 19.5a2 2 0 0 0 2 2h11.5"/>
              <path d="M8 7h7"/>
              <path d="M8 11h5"/>
            </svg>
            <span>Biblioteca</span>
          </a>

          <a
            routerLink="/calendar"
            routerLinkActive="nav-active"
            class="nav-link relative flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-muted hover:text-ink hover:bg-white/[0.04] transition-colors"
          >
            <span class="nav-indicator absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-accent opacity-0 transition-opacity"></span>
            <svg class="w-[18px] h-[18px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect x="3" y="4" width="18" height="18" rx="2"/>
              <path d="M16 2v4"/>
              <path d="M8 2v4"/>
              <path d="M3 10h18"/>
            </svg>
            <span>Calendario</span>
          </a>

          <a
            routerLink="/search"
            routerLinkActive="nav-active"
            class="nav-link relative flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-muted hover:text-ink hover:bg-white/[0.04] transition-colors"
          >
            <span class="nav-indicator absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-accent opacity-0 transition-opacity"></span>
            <svg class="w-[18px] h-[18px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <circle cx="11" cy="11" r="7"/>
              <path d="m20 20-3.5-3.5"/>
            </svg>
            <span>Buscar</span>
          </a>

          <a
            routerLink="/social"
            routerLinkActive="nav-active"
            class="nav-link relative flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-muted hover:text-ink hover:bg-white/[0.04] transition-colors"
          >
            <span class="nav-indicator absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-accent opacity-0 transition-opacity"></span>
            <svg class="w-[18px] h-[18px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/>
              <circle cx="9" cy="7" r="4"/>
              <path d="M22 21v-2a4 4 0 0 0-3-3.87"/>
              <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
            </svg>
            <span>Social</span>
          </a>
        </nav>

        <!-- Minimal Profile Block -->
        <div class="mt-auto pt-4 border-t border-hairline">
          <div class="flex items-center gap-2.5 px-2 py-2 rounded-xl hover:bg-white/[0.04] transition-colors">
            <a routerLink="/profile" class="flex items-center gap-3 flex-1 min-w-0 focus:outline-none">
              <div class="w-9 h-9 rounded-full bg-elevated border border-hairline overflow-hidden shrink-0 flex items-center justify-center">
                <div *ngIf="profileLoading() && !user()?.avatar_url" class="w-full h-full skeleton-block" aria-hidden="true"></div>
                <img
                  *ngIf="user()?.avatar_url"
                  [src]="user()?.avatar_url"
                  [alt]="user()?.username || 'Perfil'"
                  class="w-full h-full object-cover"
                >
                <span *ngIf="!profileLoading() && !user()?.avatar_url" class="font-display text-sm font-semibold text-ink">
                  {{ (user()?.username || 'U').charAt(0).toUpperCase() }}
                </span>
              </div>
              <div class="min-w-0 flex-1">
                <div *ngIf="profileLoading() && !user()?.username" class="h-3.5 w-24 rounded skeleton-block" aria-hidden="true"></div>
                <p *ngIf="!profileLoading() || user()?.username" class="text-sm font-medium text-ink truncate leading-tight">
                  {{ user()?.username || 'Usuario' }}
                </p>
                <p class="text-xs text-muted truncate mt-0.5">Mi perfil</p>
              </div>
            </a>

            <button
              type="button"
              (click)="logout()"
              title="Cerrar sesión"
              aria-label="Cerrar sesión"
              class="p-2 rounded-lg text-muted hover:text-red-400 hover:bg-red-500/10 transition-colors shrink-0 focus:outline-none focus:ring-1 focus:ring-accent"
            >
              <svg class="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
                <polyline points="16 17 21 12 16 7"/>
                <line x1="21" y1="12" x2="9" y2="12"/>
              </svg>
            </button>
          </div>
        </div>
      </aside>

      <!-- Main Content Area -->
      <main [class.sm:pl-60]="user()" [class.pb-20]="user()" class="min-h-screen sm:pb-0">
        <router-outlet></router-outlet>
      </main>

      <!-- Mobile Bottom Navigation -->
      <nav
        *ngIf="user()"
        aria-label="Navegación móvil"
        class="fixed bottom-0 inset-x-0 z-50 sm:hidden bg-[#0B0D12]/[0.72] backdrop-blur-xl border-t border-white/[0.09] shadow-[0_-8px_32px_-12px_rgba(0,0,0,0.8)] px-1 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] grid grid-cols-6 items-center"
      >
        <a routerLink="/home" routerLinkActive="mobile-active" class="mobile-link relative min-w-0 flex flex-col items-center gap-0.5 px-1 py-1 text-muted transition-colors">
          <svg class="w-[18px] h-[18px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6.5h-5V21H4a1 1 0 0 1-1-1v-9.5z"/>
          </svg>
          <span class="text-[9.5px] font-medium tracking-tight truncate max-w-full">Inicio</span>
        </a>

        <a routerLink="/library" routerLinkActive="mobile-active" class="mobile-link relative min-w-0 flex flex-col items-center gap-0.5 px-1 py-1 text-muted transition-colors">
          <svg class="w-[18px] h-[18px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M4 19.5V5a2 2 0 0 1 2-2h13.5v16H6a2 2 0 0 0-2 2"/>
            <path d="M6 19.5a2 2 0 0 0 2 2h11.5"/>
          </svg>
          <span class="text-[9.5px] font-medium tracking-tight truncate max-w-full">Biblioteca</span>
        </a>

        <a routerLink="/calendar" routerLinkActive="mobile-active" class="mobile-link relative min-w-0 flex flex-col items-center gap-0.5 px-1 py-1 text-muted transition-colors">
          <svg class="w-[18px] h-[18px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <rect x="3" y="4" width="18" height="18" rx="2"/>
            <path d="M16 2v4"/>
            <path d="M8 2v4"/>
            <path d="M3 10h18"/>
          </svg>
          <span class="text-[9.5px] font-medium tracking-tight truncate max-w-full">Calendario</span>
        </a>

        <a routerLink="/search" routerLinkActive="mobile-active" class="mobile-link relative min-w-0 flex flex-col items-center gap-0.5 px-1 py-1 text-muted transition-colors">
          <svg class="w-[18px] h-[18px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="11" cy="11" r="7"/>
            <path d="m20 20-3.5-3.5"/>
          </svg>
          <span class="text-[9.5px] font-medium tracking-tight truncate max-w-full">Buscar</span>
        </a>

        <a routerLink="/social" routerLinkActive="mobile-active" class="mobile-link relative min-w-0 flex flex-col items-center gap-0.5 px-1 py-1 text-muted transition-colors">
          <svg class="w-[18px] h-[18px] shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/>
            <circle cx="9" cy="7" r="4"/>
            <path d="M22 21v-2a4 4 0 0 0-3-3.87"/>
            <path d="M16 3.13a4 4 0 0 1 0 7.75"/>
          </svg>
          <span class="text-[9.5px] font-medium tracking-tight truncate max-w-full">Social</span>
        </a>

        <a routerLink="/profile" routerLinkActive="mobile-active" class="mobile-link relative min-w-0 flex flex-col items-center gap-0.5 px-1 py-1 text-muted transition-colors">
          <div class="w-[18px] h-[18px] rounded-full bg-elevated border border-hairline overflow-hidden flex items-center justify-center shrink-0">
            <div *ngIf="profileLoading() && !user()?.avatar_url" class="w-full h-full skeleton-block" aria-hidden="true"></div>
            <img *ngIf="user()?.avatar_url" [src]="user()?.avatar_url" alt="" class="w-full h-full object-cover">
            <span *ngIf="!profileLoading() && !user()?.avatar_url" class="text-[9.5px] font-display font-semibold text-ink">
              {{ (user()?.username || 'U').charAt(0).toUpperCase() }}
            </span>
          </div>
          <span class="text-[9.5px] font-medium tracking-tight truncate max-w-full">Perfil</span>
        </a>
      </nav>
    </div>
  `,
  styles: [`
    .nav-link.nav-active {
      color: #F5F7FA;
      background: linear-gradient(90deg, rgba(99, 102, 241, 0.16) 0%, rgba(99, 102, 241, 0.04) 75%, transparent 100%);
      box-shadow: inset 0 0 0 1px rgba(129, 140, 248, 0.18);
    }
    .nav-link.nav-active svg {
      color: #818CF8;
      filter: drop-shadow(0 0 8px rgba(99, 102, 241, 0.45));
    }
    .nav-link.nav-active .nav-indicator {
      opacity: 1;
      background: linear-gradient(180deg, #818CF8, #6366F1);
      box-shadow: 0 0 12px rgba(99, 102, 241, 0.8);
    }
    .mobile-link.mobile-active {
      color: #F5F7FA;
    }
    .mobile-link.mobile-active svg {
      color: #818CF8;
      filter: drop-shadow(0 0 8px rgba(99, 102, 241, 0.45));
    }
    .mobile-link.mobile-active::after {
      content: '';
      position: absolute;
      top: 0;
      width: 24px;
      height: 2px;
      border-radius: 9999px;
      background: linear-gradient(90deg, transparent, #818CF8, #6366F1, transparent);
      box-shadow: 0 0 10px rgba(99, 102, 241, 0.9);
    }
  `]
})
export class AppComponent implements OnInit {
  private supabase = inject(SupabaseService);
  private router = inject(Router);

  user = signal<any>(null);
  profileLoading = signal<boolean>(false);
  isInitialized = signal<boolean>(false);

  async ngOnInit() {
    // Seguridad: nunca dejar la app bloqueada en pantalla negra si auth tarda o falla
    const fallbackTimer = setTimeout(() => {
      if (!this.isInitialized()) {
        this.isInitialized.set(true);
      }
    }, 3000);

    // Registrar listener sin hacer await de queries dentro del callback (evita deadlock de auth lock)
    this.supabase.client.auth.onAuthStateChange((_event, session) => {
      if (session?.user) {
        setTimeout(() => {
          void this.loadProfile(session.user.id);
        }, 0);
      } else {
        this.user.set(null);
        this.profileLoading.set(false);
      }
    });

    try {
      await this.checkSession();
      this.cleanPkceCodeFromUrl();
    } catch (e) {
      console.error('Fast boot session check failed:', e);
    } finally {
      clearTimeout(fallbackTimer);
      this.isInitialized.set(true);
    }
  }

  private cleanPkceCodeFromUrl() {
    if (typeof window === 'undefined') return;
    const search = window.location.search;
    if (!search || (!search.includes('?code=') && !search.includes('&code='))) return;

    const params = new URLSearchParams(search);
    if (!params.has('code')) return;
    params.delete('code');

    const remaining = params.toString();
    const cleanUrl = window.location.pathname + (remaining ? `?${remaining}` : '') + window.location.hash;
    window.history.replaceState({}, document.title, cleanUrl);
  }

  async checkSession() {
    try {
      const { data: { session }, error } = await this.supabase.client.auth.getSession();
      if (error) throw error;

      if (session?.user) {
        // Mostrar navegación de inmediato con skeleton mientras carga el perfil real
        if (!this.user()) {
          this.profileLoading.set(true);
          this.user.set({ id: session.user.id });
        }
        void this.loadProfile(session.user.id);
      }
    } catch (e) {
      console.error('checkSession Error:', e);
    }
  }

  async loadProfile(userId: string) {
    if (!this.user()?.username) {
      this.profileLoading.set(true);
    }
    try {
      const { data, error } = await this.supabase.client
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (!error && data) {
        this.user.set(data);
      } else if (!this.user()?.username) {
        console.warn('Profile not found, falling back to id representation.', error);
        this.user.set({ id: userId, username: 'Usuario' });
      }
    } catch (e) {
      console.error('loadProfile critical error:', e);
      if (!this.user()?.username) {
        this.user.set({ id: userId, username: 'Usuario' });
      }
    } finally {
      this.profileLoading.set(false);
    }
  }

  async logout() {
    await this.supabase.signOut();
    this.router.navigate(['/login']);
  }
}
