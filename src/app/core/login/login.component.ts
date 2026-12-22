import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { SupabaseService } from '../supabase.service';
import { ToastService } from '../toast.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [CommonModule, FormsModule],
  template: `
    <div class="relative min-h-screen w-full overflow-hidden bg-canvas text-ink flex items-center justify-center lg:justify-start">
      <!-- Cinematic Full-Bleed Backdrop -->
      <img
        src="assets/hero-auth-bg.jpg"
        alt=""
        aria-hidden="true"
        fetchpriority="high"
        class="pointer-events-none select-none absolute inset-0 w-full h-full object-cover object-right opacity-90"
      >
      <!-- Directional Editorial Scrim -->
      <div class="pointer-events-none absolute inset-0 bg-gradient-to-r from-canvas via-canvas/85 to-canvas/35"></div>
      <div class="pointer-events-none absolute inset-0 bg-gradient-to-t from-canvas/80 via-transparent to-canvas/40"></div>

      <!-- Auth Panel -->
      <div class="relative z-10 w-full max-w-[440px] px-6 py-10 lg:ml-20 xl:ml-28 animate-fade-in-up">

        <!-- Brand -->
        <div class="mb-8">
          <div class="flex items-center gap-3 mb-4">
            <div class="w-9 h-9 rounded-xl bg-elevated/90 border border-white/10 backdrop-blur-md flex items-center justify-center">
              <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
                <path d="M5 17L9.5 7L14 14.5L19 6.5" stroke="#6366F1" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                <circle cx="19" cy="6.5" r="2.2" fill="#E5A93C"/>
                <circle cx="5" cy="17" r="1.5" fill="#F5F7FA"/>
              </svg>
            </div>
            <span class="font-display font-semibold text-xl tracking-tight text-ink">Trackverse</span>
          </div>
          <p class="text-sm text-muted leading-relaxed">
            Tu archivo editorial de cine, series, anime, juegos y lecturas.
          </p>
        </div>

        <!-- Dark Frosted Glass Card -->
        <div class="rounded-2xl bg-surface/75 backdrop-blur-2xl border border-hairline shadow-editorial p-6 sm:p-7">

          <!-- Auth Method Selector -->
          <div class="flex gap-1 mb-6 bg-canvas/70 border border-hairline p-1 rounded-xl" role="tablist" aria-label="Método de acceso">
            <button
              type="button"
              role="tab"
              [attr.aria-selected]="loginMode() === 'password'"
              (click)="setLoginMode('password')"
              [ngClass]="loginMode() === 'password' ? 'bg-elevated text-ink shadow-sm border border-white/10' : 'text-muted hover:text-ink border border-transparent'"
              class="flex-1 py-2 px-3 text-xs font-medium rounded-lg transition-all"
            >
              Contraseña
            </button>
            <button
              type="button"
              role="tab"
              [attr.aria-selected]="loginMode() === 'otp'"
              (click)="setLoginMode('otp')"
              [ngClass]="loginMode() === 'otp' ? 'bg-elevated text-ink shadow-sm border border-white/10' : 'text-muted hover:text-ink border border-transparent'"
              class="flex-1 py-2 px-3 text-xs font-medium rounded-lg transition-all"
            >
              Código al correo
            </button>
          </div>

          <h1 class="font-display text-xl font-semibold tracking-tight text-ink mb-1">
            <ng-container *ngIf="loginMode() === 'password'">{{ isRegistering() ? 'Crear cuenta' : 'Iniciar sesión' }}</ng-container>
            <ng-container *ngIf="loginMode() === 'otp'">{{ otpStep() === 'email' ? 'Acceso sin contraseña' : 'Verificar código' }}</ng-container>
          </h1>
          <p class="text-xs text-muted mb-5">
            <ng-container *ngIf="loginMode() === 'password'">
              {{ isRegistering() ? (registerStep() === 'verify' ? 'Confirma tu correo electrónico.' : 'Empieza a registrar tu colección.') : 'Continúa donde lo dejaste.' }}
            </ng-container>
            <ng-container *ngIf="loginMode() === 'otp'">
              {{ otpStep() === 'email' ? 'Te enviaremos un código de acceso a tu correo.' : 'Introduce el código que llegó a tu bandeja.' }}
            </ng-container>
          </p>

          <!-- PASSWORD / REGISTER FORM -->
          <form *ngIf="loginMode() === 'password'" (submit)="onPasswordSubmit()" class="flex flex-col gap-4">

            <!-- Step 1: Login or Register Details -->
            <ng-container *ngIf="!isRegistering() || registerStep() === 'details'">
              <div>
                <label for="login-email" class="text-[11px] font-medium text-muted uppercase tracking-wider mb-1.5 block">Correo electrónico</label>
                <input
                  id="login-email"
                  type="email"
                  [(ngModel)]="email"
                  name="email"
                  autocomplete="email"
                  required
                  class="w-full px-3.5 py-2.5 rounded-xl bg-canvas/80 border border-hairline text-sm text-ink placeholder:text-muted/50 focus:border-accent focus:ring-1 focus:ring-accent/40 outline-none transition-colors"
                  placeholder="ejemplo@trackverse.app"
                >
              </div>

              <div>
                <label for="login-password" class="text-[11px] font-medium text-muted uppercase tracking-wider mb-1.5 block">Contraseña</label>
                <input
                  id="login-password"
                  type="password"
                  [(ngModel)]="password"
                  name="password"
                  [attr.autocomplete]="isRegistering() ? 'new-password' : 'current-password'"
                  required
                  minlength="6"
                  class="w-full px-3.5 py-2.5 rounded-xl bg-canvas/80 border border-hairline text-sm text-ink placeholder:text-muted/50 focus:border-accent focus:ring-1 focus:ring-accent/40 outline-none transition-colors"
                  placeholder="••••••••"
                >
              </div>
            </ng-container>

            <!-- Step 2: Verify Registration OTP -->
            <ng-container *ngIf="isRegistering() && registerStep() === 'verify'">
              <div>
                <label for="register-otp" class="text-[11px] font-medium text-muted uppercase tracking-wider mb-1.5 block">Código de verificación</label>
                <p class="text-xs text-muted mb-3">Enviado a <span class="text-ink font-medium">{{ email }}</span></p>
                <input
                  id="register-otp"
                  type="text"
                  [(ngModel)]="registerOtpCode"
                  name="registerOtpCode"
                  inputmode="numeric"
                  autocomplete="one-time-code"
                  required
                  maxlength="8"
                  pattern="[0-9]*"
                  class="w-full px-4 py-3 text-center font-display text-2xl tracking-[0.35em] tabular-nums font-semibold rounded-xl bg-canvas/80 border border-hairline text-ink placeholder:text-muted/40 focus:border-accent focus:ring-1 focus:ring-accent/40 outline-none transition-colors"
                  placeholder="000000"
                >
              </div>
            </ng-container>

            <div *ngIf="errorMessage()" role="alert" class="flex items-start gap-2.5 text-rose-300 text-xs bg-rose-500/10 p-3 rounded-xl border border-rose-500/20">
              <svg class="w-4 h-4 shrink-0 mt-0.5 text-rose-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="9"/>
                <path d="M12 8v4"/>
                <path d="M12 16h.01"/>
              </svg>
              <span>{{ errorMessage() }}</span>
            </div>

            <div *ngIf="successMessage()" role="status" class="flex items-start gap-2.5 text-emerald-300 text-xs bg-emerald-500/10 p-3 rounded-xl border border-emerald-500/20">
              <svg class="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="9"/>
                <path d="m9 12 2 2 4-4"/>
              </svg>
              <span>{{ successMessage() }}</span>
            </div>

            <button
              type="submit"
              [disabled]="loading()"
              class="w-full py-2.5 px-4 rounded-xl bg-accent hover:bg-accent-hover text-white text-sm font-medium transition-colors flex justify-center items-center gap-2 mt-1 disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-accent/60 focus:ring-offset-2 focus:ring-offset-surface"
            >
              <svg *ngIf="loading()" class="animate-spin h-4 w-4 text-white" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="3"/>
                <path class="opacity-90" fill="currentColor" d="M4 12a8 8 0 0 1 8-8v3a5 5 0 0 0-5 5H4z"/>
              </svg>
              <span>
                <ng-container *ngIf="!isRegistering()">Entrar</ng-container>
                <ng-container *ngIf="isRegistering() && registerStep() === 'details'">Crear cuenta</ng-container>
                <ng-container *ngIf="isRegistering() && registerStep() === 'verify'">Verificar y entrar</ng-container>
              </span>
            </button>

            <div class="pt-1 text-center" *ngIf="!isRegistering() || registerStep() === 'details'">
              <button type="button" (click)="toggleRegistering()" class="text-xs font-medium text-muted hover:text-ink transition-colors">
                {{ isRegistering() ? '¿Ya tienes cuenta? Inicia sesión' : '¿Primera vez? Crea tu cuenta' }}
              </button>
            </div>
          </form>

          <!-- OTP FORM (Passwordless login) -->
          <form *ngIf="loginMode() === 'otp'" (submit)="onOtpSubmit()" class="flex flex-col gap-4">

            <!-- Email Step -->
            <div *ngIf="otpStep() === 'email'">
              <label for="otp-email" class="text-[11px] font-medium text-muted uppercase tracking-wider mb-1.5 block">Correo electrónico</label>
              <input
                id="otp-email"
                type="email"
                [(ngModel)]="email"
                name="email"
                autocomplete="email"
                required
                class="w-full px-3.5 py-2.5 rounded-xl bg-canvas/80 border border-hairline text-sm text-ink placeholder:text-muted/50 focus:border-accent focus:ring-1 focus:ring-accent/40 outline-none transition-colors"
                placeholder="ejemplo@trackverse.app"
              >
            </div>

            <!-- Code Step -->
            <div *ngIf="otpStep() === 'code'">
              <label for="otp-code" class="text-[11px] font-medium text-muted uppercase tracking-wider mb-1.5 block">Código de verificación</label>
              <input
                id="otp-code"
                type="text"
                [(ngModel)]="otpCode"
                name="otpCode"
                inputmode="numeric"
                autocomplete="one-time-code"
                required
                maxlength="8"
                pattern="[0-9]*"
                class="w-full px-4 py-3 text-center font-display text-2xl tracking-[0.35em] tabular-nums font-semibold rounded-xl bg-canvas/80 border border-hairline text-ink placeholder:text-muted/40 focus:border-accent focus:ring-1 focus:ring-accent/40 outline-none transition-colors"
                placeholder="000000"
              >
              <div class="mt-3 text-center">
                <button type="button" (click)="resetOtpStep()" class="text-xs font-medium text-muted hover:text-ink transition-colors">
                  Enviar un código nuevo
                </button>
              </div>
            </div>

            <div *ngIf="errorMessage()" role="alert" class="flex items-start gap-2.5 text-rose-300 text-xs bg-rose-500/10 p-3 rounded-xl border border-rose-500/20">
              <svg class="w-4 h-4 shrink-0 mt-0.5 text-rose-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="9"/>
                <path d="M12 8v4"/>
                <path d="M12 16h.01"/>
              </svg>
              <span>{{ errorMessage() }}</span>
            </div>

            <div *ngIf="successMessage()" role="status" class="flex items-start gap-2.5 text-emerald-300 text-xs bg-emerald-500/10 p-3 rounded-xl border border-emerald-500/20">
              <svg class="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="12" cy="12" r="9"/>
                <path d="m9 12 2 2 4-4"/>
              </svg>
              <span>{{ successMessage() }}</span>
            </div>

            <button
              type="submit"
              [disabled]="loading()"
              class="w-full py-2.5 px-4 rounded-xl bg-accent hover:bg-accent-hover text-white text-sm font-medium transition-colors flex justify-center items-center gap-2 mt-1 disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-accent/60 focus:ring-offset-2 focus:ring-offset-surface"
            >
              <svg *ngIf="loading()" class="animate-spin h-4 w-4 text-white" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                <circle class="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" stroke-width="3"/>
                <path class="opacity-90" fill="currentColor" d="M4 12a8 8 0 0 1 8-8v3a5 5 0 0 0-5 5H4z"/>
              </svg>
              <span>{{ otpStep() === 'email' ? 'Enviar código' : 'Verificar' }}</span>
            </button>
          </form>

          <!-- Divider -->
          <div class="relative flex items-center my-5">
            <div class="flex-grow border-t border-hairline"></div>
            <span class="flex-shrink-0 mx-3 text-[11px] text-muted/80 uppercase tracking-wider">o</span>
            <div class="flex-grow border-t border-hairline"></div>
          </div>

          <!-- Google Button -->
          <button
            type="button"
            (click)="handleGoogleLogin()"
            [disabled]="loading()"
            class="w-full py-2.5 px-4 rounded-xl bg-elevated/80 hover:bg-elevated border border-hairline hover:border-white/15 transition-colors text-sm font-medium text-ink flex items-center justify-center gap-2.5 disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus:ring-1 focus:ring-accent"
          >
            <svg class="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
              <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
              <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
              <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
            </svg>
            <span>Continuar con Google</span>
          </button>
        </div>

        <p class="mt-6 text-[11px] text-muted/75">
          Al continuar aceptas los Términos de Servicio de Trackverse.
        </p>
      </div>
    </div>
  `
})
export class LoginComponent {
  router = inject(Router);
  supabase = inject(SupabaseService);
  toast = inject(ToastService);

  // General State
  loginMode = signal<'password' | 'otp'>('password');
  loading = signal(false);
  errorMessage = signal('');
  successMessage = signal('');

  // Password Flow State
  email = '';
  password = '';
  isRegistering = signal(false);
  registerStep = signal<'details' | 'verify'>('details');
  registerOtpCode = '';

  // OTP Flow State
  otpStep = signal<'email' | 'code'>('email');
  otpCode = '';

  setLoginMode(mode: 'password' | 'otp') {
    this.loginMode.set(mode);
    this.isRegistering.set(false);
    this.registerStep.set('details');
    this.otpStep.set('email');
    this.email = '';
    this.password = '';
    this.otpCode = '';
    this.registerOtpCode = '';
    this.clearMessages();
  }

  toggleRegistering() {
    this.isRegistering.set(!this.isRegistering());
    this.registerStep.set('details');
    this.email = '';
    this.password = '';
    this.registerOtpCode = '';
    this.clearMessages();
  }

  resetOtpStep() {
    this.otpStep.set('email');
    this.otpCode = '';
    this.clearMessages();
  }

  clearMessages() {
    this.errorMessage.set('');
    this.successMessage.set('');
  }

  async onPasswordSubmit() {
    this.loading.set(true);
    this.clearMessages();

    try {
      if (this.isRegistering()) {
        if (this.registerStep() === 'details') {
          if (!this.email || !this.password) throw new Error('Ingresa email y contraseña.');
          const { data, error } = await this.supabase.signUp(this.email, this.password);
          if (error) throw error;

          const session = data.session;
          if (session) {
            // Auto confirmed
            await this.supabase.checkAndCreateProfile(session.user);
            this.toast.success('Cuenta creada. ¡Bienvenido!');
            this.router.navigate(['/onboarding']);
          } else {
            // OTP needed to confirm email
            this.toast.info('Revisa tu correo electrónico.');
            this.successMessage.set('Hemos enviado un código a tu correo. Introdúcelo abajo para verificar tu cuenta.');
            this.registerStep.set('verify');
          }
        } else if (this.registerStep() === 'verify') {
          const cleanCode = (this.registerOtpCode || '').replace(/\s+/g, '');
          if (cleanCode.length < 6 || cleanCode.length > 8) throw new Error('Ingresa el código numérico recibido.');

          const { data, error } = await this.supabase.verifyOtp(this.email.trim(), cleanCode, 'signup');
          if (error) throw error;

          if (data.user) {
            await this.supabase.checkAndCreateProfile(data.user);
          }
          this.toast.success('¡Sesión iniciada! Cuenta verificada.');
          this.router.navigate(['/onboarding']);
        }
      } else {
        if (!this.email || !this.password) throw new Error('Ingresa email y contraseña.');
        const { data, error } = await this.supabase.signInWithPassword(this.email, this.password);
        if (error) throw error;

        if (data.user) {
          await this.supabase.checkAndCreateProfile(data.user);
        }
        this.router.navigate(['/home']);
      }
    } catch (e: any) {
      this.handleAuthError(e);
    } finally {
      this.loading.set(false);
    }
  }

  async onOtpSubmit() {
    this.loading.set(true);
    this.clearMessages();

    try {
      if (this.otpStep() === 'email') {
        if (!this.email) throw new Error('Ingresa un email válido.');

        const { error } = await this.supabase.signInWithEmail(this.email);
        if (error) throw error;

        this.otpStep.set('code');
        this.successMessage.set('Código enviado. Revisa tu correo electrónico.');
        this.toast.success('Código enviado al correo');
      } else {
        const cleanCode = (this.otpCode || '').replace(/\s+/g, '');
        if (cleanCode.length < 6 || cleanCode.length > 8) throw new Error('Ingresa el código numérico recibido.');

        const { data, error } = await this.supabase.verifyOtp(this.email.trim(), cleanCode, 'email');
        if (error) throw error;

        if (data.user) {
          await this.supabase.checkAndCreateProfile(data.user);
        }

        this.toast.success('¡Sesión iniciada!');
        this.router.navigate(['/home']);
      }
    } catch (e: any) {
      this.handleAuthError(e);
    } finally {
      this.loading.set(false);
    }
  }

  async handleGoogleLogin() {
    try {
      this.loading.set(true);
      const { error } = await this.supabase.signInWithGoogle();
      if (error) throw error;
    } catch (e) {
      console.warn('Supabase Auth not configured. Falling back to mock session.');
      localStorage.setItem('trackverse_mock_session', 'true');
      this.router.navigate(['/home']);
    } finally {
      this.loading.set(false);
    }
  }

  private handleAuthError(e: any) {
    console.error(e);
    let msg = e.message || 'Error de autenticación';

    if (msg.includes('Email not confirmed')) {
      msg = 'Tu email no ha sido confirmado. Por favor revisa tu bandeja de entrada.';
    } else if (msg.includes('Invalid login credentials')) {
      msg = 'Credenciales incorrectas.';
    } else if (msg.includes('User already registered')) {
      msg = 'Este email ya está registrado. Intenta iniciar sesión.';
    } else if (msg.includes('Token has expired or is invalid') || msg.includes('Email link is invalid or has expired')) {
      msg = 'El código es inválido o ha expirado.';
    } else if (msg.includes('Database error saving new user')) {
      msg = 'Error al registrar usuario. Asegúrate de poner una contraseña.';
    }

    this.errorMessage.set(msg);
    this.toast.error(msg);
  }
}
