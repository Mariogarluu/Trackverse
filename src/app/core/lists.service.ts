import { Injectable, inject } from '@angular/core';
import { SupabaseService } from './supabase.service';
import { CustomList, CustomListItem, ListVisibility, MediaType } from '../models/media';

@Injectable({
  providedIn: 'root'
})
/**
 * Servicio para gestionar listas personalizadas de usuario y sus obras asociadas
 * en `trackverse.custom_lists` y `trackverse.custom_list_items`.
 */
export class ListsService {
  private supabase = inject(SupabaseService);

  /**
   * Obtiene todas las listas personalizadas de un usuario junto con sus ítems ordenados.
   */
  async getMyLists(userId: string): Promise<CustomList[]> {
    if (!userId) return [];

    const { data, error } = await this.supabase.client
      .from('custom_lists')
      .select('*, items:custom_list_items(*)')
      .eq('user_id', userId)
      .order('updated_at', { ascending: false });

    if (error || !data) {
      if (error) console.error('Error al cargar listas personalizadas:', error);
      return [];
    }

    return data.map((row: any) => ({
      ...row,
      items: this.sortItems(row.items ?? [])
    })) as CustomList[];
  }

  /**
   * Crea una nueva lista personalizada para el usuario.
   */
  async createList(
    userId: string,
    payload: { title: string; description?: string | null; visibility: ListVisibility }
  ): Promise<CustomList | null> {
    const cleanTitle = payload.title.trim();
    if (!userId || !cleanTitle) return null;

    const cleanDescription = payload.description?.trim() || null;

    const { data, error } = await this.supabase.client
      .from('custom_lists')
      .insert({
        user_id: userId,
        title: cleanTitle,
        description: cleanDescription,
        visibility: payload.visibility
      })
      .select('*, items:custom_list_items(*)')
      .single();

    if (error || !data) {
      console.error('Error al crear lista:', error);
      return null;
    }

    return {
      ...(data as any),
      items: this.sortItems((data as any).items ?? [])
    } as CustomList;
  }

  /**
   * Actualiza los metadatos de una lista existente.
   */
  async updateList(
    listId: string,
    payload: { title?: string; description?: string | null; visibility?: ListVisibility }
  ) {
    const updates: Record<string, unknown> = {
      updated_at: new Date().toISOString()
    };

    if (payload.title !== undefined) {
      const cleanTitle = payload.title.trim();
      if (cleanTitle) updates['title'] = cleanTitle;
    }
    if (payload.description !== undefined) {
      updates['description'] = payload.description?.trim() || null;
    }
    if (payload.visibility !== undefined) {
      updates['visibility'] = payload.visibility;
    }

    return await this.supabase.client
      .from('custom_lists')
      .update(updates)
      .eq('id', listId)
      .select('*')
      .single();
  }

  /**
   * Elimina una lista personalizada y sus ítems asociados (por cascada en BD).
   */
  async deleteList(listId: string) {
    return await this.supabase.client
      .from('custom_lists')
      .delete()
      .eq('id', listId);
  }

  /**
   * Añade una obra a una lista personalizada evitando duplicados.
   */
  async addItemToList(
    listId: string,
    item: { media_type: MediaType; external_id: string; title: string; cover_url: string | null }
  ) {
    const { data: existing } = await this.supabase.client
      .from('custom_list_items')
      .select('*')
      .eq('list_id', listId)
      .eq('external_id', item.external_id)
      .maybeSingle();

    if (existing) {
      return { data: existing as CustomListItem, error: null };
    }

    const { data: lastItem } = await this.supabase.client
      .from('custom_list_items')
      .select('position')
      .eq('list_id', listId)
      .order('position', { ascending: false })
      .limit(1)
      .maybeSingle();

    const nextPosition = (lastItem?.position ?? -1) + 1;

    const { data, error } = await this.supabase.client
      .from('custom_list_items')
      .insert({
        list_id: listId,
        media_type: item.media_type,
        external_id: item.external_id,
        title: item.title,
        cover_url: item.cover_url,
        position: nextPosition
      })
      .select('*')
      .single();

    if (!error) {
      await this.touchListUpdatedAt(listId);
    }

    return { data: (data as CustomListItem | null) ?? null, error };
  }

  /**
   * Quita una obra de una lista personalizada.
   */
  async removeItemFromList(listId: string, externalId: string) {
    const { error } = await this.supabase.client
      .from('custom_list_items')
      .delete()
      .eq('list_id', listId)
      .eq('external_id', externalId);

    if (!error) {
      await this.touchListUpdatedAt(listId);
    }

    return { error };
  }

  /**
   * Devuelve el conjunto de IDs de listas del usuario que contienen una obra determinada.
   */
  async getListIdsForItem(userId: string, externalId: string): Promise<Set<string>> {
    if (!userId || !externalId) return new Set<string>();

    const { data: userLists, error: listsError } = await this.supabase.client
      .from('custom_lists')
      .select('id')
      .eq('user_id', userId);

    if (listsError || !userLists?.length) {
      return new Set<string>();
    }

    const listIds = userLists.map(l => l.id);
    const { data: matches, error: itemsError } = await this.supabase.client
      .from('custom_list_items')
      .select('list_id')
      .in('list_id', listIds)
      .eq('external_id', externalId);

    if (itemsError || !matches) {
      return new Set<string>();
    }

    return new Set(matches.map(m => m.list_id));
  }

  private async touchListUpdatedAt(listId: string) {
    await this.supabase.client
      .from('custom_lists')
      .update({ updated_at: new Date().toISOString() })
      .eq('id', listId);
  }

  private sortItems(items: CustomListItem[]): CustomListItem[] {
    return [...items].sort((a, b) => {
      const posDiff = (a.position ?? 0) - (b.position ?? 0);
      if (posDiff !== 0) return posDiff;
      return (a.added_at ?? '').localeCompare(b.added_at ?? '');
    });
  }
}
