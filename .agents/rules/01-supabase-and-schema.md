# Regla 01 — Supabase y Schema Aislado (`trackverse`)

1. **Proyecto activo:** `Lol-Fantasy` (`bnllyhqvtpwmlisigauc`). No uses `iqfhaymgvhlnwvkfyjjj` (proyecto antiguo pausado).
2. **Aislamiento total:** Toda tabla, índice, función, vista, política RLS y trigger debe vivir exclusivamente dentro del schema **`trackverse`**.
   - **Prohibido** crear, alterar o borrar objetos en `public.*`.
   - **Prohibido** añadir triggers sobre `auth.users` (el perfil de Trackverse se crea/verifica desde el cliente en `trackverse.profiles`).
3. **Migraciones:**
   - Añade siempre un archivo nuevo en `supabase/migrations/<YYYYMMDDHHMMSS>_<descripcion>.sql`.
   - No recrees la carpeta `supabase/bbdd/` (ya fue consolidada y eliminada).
   - Termina cada migración DDL con `NOTIFY pgrst, 'reload schema';`.
4. **Anti-duplicados y seguridad:**
   - Toda tabla de catálogo mantiene `external_id UNIQUE`.
   - `trackverse.user_media_items` mantiene índices `UNIQUE` parciales por `(user_id, <fk>)`.
   - Usa la RPC idempotente `trackverse.track_new_item(...)` (basada en `INSERT ... ON CONFLICT`) para añadir obras.
   - `user_notifications` siempre usa `dedup_key UNIQUE` con `ignoreDuplicates: true`.
   - Las políticas `SELECT` de `user_media_items` y `custom_lists` respetan `trackverse.can_view_user(user_id)` y `is_private`.
5. **Auth en cliente (`supabase-js` v2 + Angular/`zone.js`):**
   - **Nunca** hagas `await` de queries a Supabase directamente dentro del callback de `onAuthStateChange` (causa deadlock del auth lock). Difiérelo con `setTimeout(() => { void ... }, 0)`.
   - Mantén el `lock` en memoria configurado en `SupabaseService` para evitar errores de `Navigator LockManager`.
   - Siempre usa `.maybeSingle()` al consultar un perfil que podría no existir aún.
