# Regla 02 — Edge Functions e Integraciones de APIs

1. **Cliente Supabase en Edge Functions:** crea siempre el cliente con `{ db: { schema: "trackverse" } }`.
2. **Aislamiento de proveedores:**
   - **Nunca** envíes IDs de AniList (`anime-*`, `manga-*`, `*-anime`) a TMDB.
   - **Juegos (IGDB):** cachea el token OAuth de Twitch en memoria, escapa `query` para APICalypse (`escapeApicalypse`), pide `time_to_beat` desde `/v4/game_time_to_beats` (en **horas**), guarda DLCs/expansiones en `catalog_dlcs` y relaciones en `media_relations`.
   - **Series y películas (TMDB):** usa `language=es-ES` con fallback a `en-US` si falta título u `overview`. Sincroniza temporadas en lotes concurrentes (máx. 4).
   - **Anime (AniList):** en `search-universal` colapsa múltiples temporadas del mismo anime en una sola tarjeta (usando `title` + `altTitles`). En `media-details` y `sync-show-details`, encadena `SEQUEL` (`TV`, `TV_SHORT`, `ONA`, `MOVIE` canon) en orden cronológico con `visited` anti-ciclos y suma el total de episodios (`+1` por película).
   - **Manga (AniList + MangaDex):** enriquece capítulos con MangaDex (`es > es-la > en`, deduplicado por `chapter_number`, con header `User-Agent: Trackverse/1.0`) y cae con seguridad a `1..N` de AniList si MangaDex falla.
   - **Libros (Google Books + Open Library):** usa `GOOGLE_BOOKS_API_KEY` si existe, con fallback automático a Open Library ante error/429. Extrae `table_of_contents` de Open Library cuando exista.
   - **Traducción (`translate-text`):** usa caché SHA-256 en `trackverse.translations` antes de llamar a Google GTX / MyMemory.
3. **Timeouts y resiliencia:** todas las peticiones externas deben usar `AbortController` con timeout y manejar errores por proveedor sin tumbar el resto.
4. **Contrato de respuesta:**
   - `media-details` siempre devuelve `{ data: { ... } }` (el frontend lee `res?.data`).
   - `track_new_item` devuelve `{ success, tracking_id, catalog_id, is_new }` (el frontend lee `res?.data?.tracking_id`).
5. **Despliegue:** despliega usando:
   ```powershell
   npx supabase functions deploy <nombres> --project-ref bnllyhqvtpwmlisigauc
   ```
   y verifica sintaxis TypeScript/balanceo antes de desplegar. No hardcodees API keys ni secretos.
