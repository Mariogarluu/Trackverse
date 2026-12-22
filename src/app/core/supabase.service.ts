import { Injectable } from '@angular/core';
import { createClient, SupabaseClient, User } from '@supabase/supabase-js';
import { Database } from '../models/supabase';

import { environment } from '../../environments/environment';

@Injectable({
    providedIn: 'root'
})
/**
 * Servicio central para la comunicación con Supabase.
 *
 * Gestiona la autenticación, las consultas a la base de datos (schema `trackverse`)
 * y el almacenamiento de archivos.
 */
export class SupabaseService {
    private supabase: SupabaseClient<Database, 'trackverse'>;

    constructor() {
        this.supabase = createClient<Database, 'trackverse'>(
            environment.supabase.url,
            environment.supabase.key,
            {
                db: {
                    schema: 'trackverse'
                },
                auth: {
                    persistSession: true,
                    autoRefreshToken: true,
                    detectSessionInUrl: true,
                    storage: typeof window !== 'undefined' ? window.localStorage : undefined,
                    // Usar PKCE flow y lock en memoria para evitar errores de Navigator LockManager en Angular/zone.js
                    flowType: 'pkce',
                    lock: async <R>(_name: string, _acquireTimeout: number, fn: () => Promise<R>): Promise<R> => {
                        return await fn();
                    }
                },
                global: {
                    headers: {
                        'x-client-info': 'trackverse-web'
                    }
                }
            }
        );

        // Escucha cambios en la autenticación, útil especialmente para OAuth redirect.
        // Importante: diferir llamadas a la API fuera del callback para evitar deadlock con el auth lock.
        this.supabase.auth.onAuthStateChange((event, session) => {
            if (event === 'SIGNED_IN' && session?.user) {
                setTimeout(() => {
                    void this.checkAndCreateProfile(session.user);
                }, 0);
            }
        });
    }

    get client(): SupabaseClient<Database, 'trackverse'> {
        return this.supabase;
    }

    /**
     * Obtiene los ítems multimedia formateados para un usuario.
     *
     * Realiza uniones (joins) con las tablas de catálogos (juegos, series/anime, libros/manga, películas)
     * para recuperar la información completa.
     *
     * @param userId El ID del usuario.
     * @returns Promesa con los datos crudos de `user_media_items` y sus relaciones.
     */
    async getUserMediaItems(userId: string) {
        return this.supabase
            .from('user_media_items')
            .select(`
        *,
        game:catalog_games(*),
        show:catalog_shows(*),
        book:catalog_books(*),
        movie:catalog_movies(*)
      `)
            .eq('user_id', userId);
    }

    async signInWithEmail(email: string) {
        const emailRedirectTo = typeof window !== 'undefined'
            ? `${window.location.origin}/home`
            : undefined;

        return this.supabase.auth.signInWithOtp({
            email: email.trim(),
            options: { emailRedirectTo }
        });
    }

    /**
     * Verifica el código OTP enviado al correo del usuario.
     */
    async verifyOtp(email: string, token: string, type: 'email' | 'signup' | 'recovery' | 'magiclink' = 'email') {
        return this.supabase.auth.verifyOtp({ email, token, type });
    }

    /**
     * Verifica si el usuario tiene un perfil asociado en `trackverse.profiles`,
     * y si no existe lo crea.
     */
    async checkAndCreateProfile(user: User) {
        if (!user) return;

        try {
            const { data } = await this.supabase
                .from('profiles')
                .select('id')
                .eq('id', user.id)
                .maybeSingle();

            if (!data) {
                const baseUsername = user.email
                    ? user.email.split('@')[0]
                    : `user_${Math.floor(Math.random() * 10000)}`;

                const { error: insertError } = await this.supabase
                    .from('profiles')
                    .insert({
                        id: user.id,
                        username: baseUsername
                    });

                // Fallback si ya existe un usuario con ese prefijo de email
                if (insertError?.code === '23505') {
                    await this.supabase
                        .from('profiles')
                        .insert({
                            id: user.id,
                            username: `${baseUsername}_${user.id.slice(0, 6)}`
                        });
                }
            }
        } catch (e) {
            console.error('Error checking/creating profile:', e);
        }
    }

    async signInWithGoogle() {
        const redirectTo = typeof window !== 'undefined'
            ? `${window.location.origin}/home`
            : undefined;

        return this.supabase.auth.signInWithOAuth({
            provider: 'google',
            options: { redirectTo }
        });
    }

    async signInWithPassword(email: string, password: string) {
        return this.supabase.auth.signInWithPassword({
            email,
            password
        });
    }

    async signUp(email: string, password: string) {
        const emailRedirectTo = typeof window !== 'undefined'
            ? `${window.location.origin}/onboarding`
            : undefined;

        return this.supabase.auth.signUp({
            email: email.trim(),
            password,
            options: { emailRedirectTo }
        });
    }

    async signOut() {
        return this.supabase.auth.signOut();
    }

    get currentUser() {
        return this.supabase.auth.getUser();
    }

    /**
     * Sube un avatar al bucket de almacenamiento 'avatars'.
     *
     * @param file El archivo de imagen a subir.
     * @returns La URL pública de la imagen subida.
     * @throws Error si no hay usuario logueado o si falla la subida.
     */
    async uploadAvatar(file: File) {
        const { data: { user } } = await this.supabase.auth.getUser();
        if (!user) throw new Error('No user logged in');

        const fileExt = file.name.split('.').pop();
        const filePath = `${user.id}/${Date.now()}.${fileExt}`;

        const { error } = await this.supabase.storage
            .from('avatars')
            .upload(filePath, file);

        if (error) throw error;

        const { data } = this.supabase.storage
            .from('avatars')
            .getPublicUrl(filePath);

        return data.publicUrl;
    }

    /**
     * Actualiza el perfil del usuario actual en `trackverse.profiles`.
     *
     * @param profile Objeto con los datos del perfil a actualizar.
     */
    async updateProfile(profile: Database['trackverse']['Tables']['profiles']['Update']) {
        const { data: { user } } = await this.supabase.auth.getUser();
        if (!user) throw new Error('No user logged in');

        const { error } = await this.supabase
            .from('profiles')
            .update(profile)
            .eq('id', user.id);

        if (error) throw error;
    }
}
