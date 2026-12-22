import { Routes } from '@angular/router';
import { AuthGuard } from './core/auth.guard';
import { OnboardingGuard, AlreadyOnboardedGuard } from './core/guards/onboarding.guard';

export const routes: Routes = [
    {
        path: 'login',
        loadComponent: () => import('./core/login/login.component').then(m => m.LoginComponent),
        // If already logged in & onboarded, go to home. If not onboarded, go to onboarding.
        canActivate: [AlreadyOnboardedGuard]
    },
    {
        path: 'onboarding',
        loadComponent: () => import('./features/onboarding/onboarding.component').then(m => m.OnboardingComponent),
        canActivate: [AuthGuard] // Must be logged in to do onboarding
    },
    {
        path: '',
        redirectTo: 'home',
        pathMatch: 'full'
    },
    {
        path: 'home',
        loadComponent: () => import('./features/home/home.component').then(m => m.HomeComponent),
        canActivate: [AuthGuard, OnboardingGuard]
    },
    {
        path: 'library',
        loadComponent: () => import('./features/library/library.component').then(m => m.LibraryComponent),
        canActivate: [AuthGuard, OnboardingGuard]
    },
    {
        path: 'calendar',
        loadComponent: () => import('./features/calendar/calendar.component').then(m => m.CalendarComponent),
        canActivate: [AuthGuard, OnboardingGuard]
    },
    {
        path: 'search',
        loadComponent: () => import('./features/search/search.component').then(m => m.SearchComponent),
        canActivate: [AuthGuard, OnboardingGuard]
    },
    {
        path: 'social',
        loadComponent: () => import('./features/social/social.component').then(m => m.SocialComponent),
        canActivate: [AuthGuard, OnboardingGuard]
    },
    {
        path: 'user/:username',
        loadComponent: () => import('./features/social/user-profile.component').then(m => m.UserProfileComponent),
        canActivate: [AuthGuard, OnboardingGuard]
    },
    {
        path: 'profile',
        loadComponent: () => import('./features/profile/profile.component').then(m => m.ProfileComponent),
        canActivate: [AuthGuard, OnboardingGuard]
    },
    {
        path: '**',
        redirectTo: 'home'
    }
];
