import { Injectable, signal, inject } from '@angular/core';
import { SupabaseService } from '../../../core/supabase.service';
import { MediaService } from '../../../core/media.service';
import { UniversalMediaItem } from '../../../models/media';

@Injectable({
    providedIn: 'root'
})
/**
 * Servicio encargado de generar recomendaciones aleatorias ("Dice Roll").
 *
 * Analiza la biblioteca del usuario y sugiere qué ver/jugar/leer a continuación
 * basándose en el estado (Viéndolo o Pendiente).
 */
export class RecommendationService {
    private supabase = inject(SupabaseService);
    private mediaService = inject(MediaService);

    // Signals for state
    private _recommendation = signal<UniversalMediaItem | null>(null);
    readonly recommendation = this._recommendation.asReadonly();

    private _loading = signal<boolean>(false);
    readonly loading = this._loading.asReadonly();

    /**
     * Genera una recomendación aleatoria para el usuario.
     *
     * Prioridad:
     * 1. Ítems actualmente en estado 'watching' (En curso) junto con películas en 'pending' (Pendientes).
     * 2. Resto de ítems en 'pending' (Pendientes), si el grupo anterior está vacío.
     *
     * @param userId El ID del usuario.
     */
    async rollDice(userId: string) {
        this._loading.set(true);
        try {
            const { data, error } = await this.supabase.client
                .from('user_media_items')
                .select(`
          *,
          game:catalog_games(*),
          show:catalog_shows(*),
          book:catalog_books(*),
          movie:catalog_movies(*)
        `)
                .eq('user_id', userId)
                .in('status', ['watching', 'pending']);

            if (error || !data || data.length === 0) {
                this._recommendation.set(null);
                return;
            }

            const watching: UniversalMediaItem[] = [];
            const pending: UniversalMediaItem[] = [];

            for (const itemObj of data) {
                const item = itemObj as any;
                const universalItem = this.mediaService.mapToUniversal(item);
                if (item.status === 'watching') watching.push(universalItem);
                else if (item.status === 'pending') pending.push(universalItem);
            }

            const pendingMovies = pending.filter(item => item.type === 'movie');
            const pool = [...watching, ...pendingMovies];
            const candidates = pool.length > 0 ? pool : pending;

            let chosen: UniversalMediaItem | null = null;

            if (candidates.length > 0) {
                const currentId = this._recommendation()?.id;
                const filtered = candidates.length > 1 && currentId
                    ? candidates.filter(item => item.id !== currentId)
                    : candidates;
                const idx = Math.floor(Math.random() * filtered.length);
                chosen = filtered[idx];
            }

            this._recommendation.set(chosen);
        } catch (e) {
            console.error('Error rolling dice', e);
            this._recommendation.set(null);
        } finally {
            this._loading.set(false);
        }
    }

    clearRecommendation() {
        this._recommendation.set(null);
    }
}
