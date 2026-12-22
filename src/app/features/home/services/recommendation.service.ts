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
     * 1. Ítems actualmente en estado 'watching' (Viendo/Jugando), para fomentar terminar lo empezado.
     * 2. Ítems en 'pending' (Pendientes), si no hay nada en curso.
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

            let chosen: UniversalMediaItem | null = null;

            if (watching.length > 0) {
                const idx = Math.floor(Math.random() * watching.length);
                chosen = watching[idx];
            } else if (pending.length > 0) {
                const idx = Math.floor(Math.random() * pending.length);
                chosen = pending[idx];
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
