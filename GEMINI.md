# GEMINI.md — Trackverse

Guía principal para agentes y desarrolladores que trabajen en **Trackverse** (tracker unificado de videojuegos, series, películas, anime, libros y manga).

---

## 1. Stack y arquitectura

- **Frontend:** Angular 18 (standalone components + signals + *lazy loading* de todas las rutas) + Tailwind CSS 3 + TypeScript 5.4.
- **Backend / BBDD:** Supabase compartido con **`Lol-Fantasy`** (`project_ref`: `bnllyhqvtpwmlisigauc`, región `eu-central-1`).
  - **REGLA CRÍTICA:** Todo Trackverse vive en el schema aislado **`trackverse.*`**. **Nunca** modifiques tablas, políticas ni funciones de `public.*`, y **nunca** añadas triggers globales sobre `auth.users`.
  - El cliente Angular se inicializa con `db: { schema: 'trackverse' }` en [src/app/core/supabase.service.ts](src/app/core/supabase.service.ts).
  - El proyecto antiguo `Trackverse` (`iqfhaymgvhlnwvkfyjjj`) está pausado; no apuntes despliegues allí.
- **Producción:**
  - Web: `https://trackverse-kohl.vercel.app/` (auto-deploy desde rama `main` de GitHub).
  - Auth: Google OAuth + Magic Link (`emailRedirectTo` dinámico a `${window.location.origin}/home` o `/onboarding`, sin depender de SMTP propio).
  - PWA: [public/manifest.webmanifest](public/manifest.webmanifest) + [public/favicon.svg](public/favicon.svg).

---

## 2. Estructura clave del repositorio

```text
src/app/
  app.component.ts           # Shell, sidebar desktop, bottom nav móvil (6 items), skeleton de perfil
  app.routes.ts              # Todas las rutas con loadComponent (lazy loading)
  core/
    supabase.service.ts      # Cliente Supabase (schema 'trackverse'), auth lock en memoria, OAuth/Magic Link
    media.service.ts         # CRUD tracking, DLCs, capítulos (bulk markChaptersRead), relaciones, notificaciones
    social.service.ts        # Búsqueda por username, amistades, feed real, opiniones de amigos por obra
    lists.service.ts         # Listas personalizadas estilo Letterboxd (public | friends | private)
    calendar.service.ts      # Próximos estrenos (episodios, capítulos, DLCs, películas)
    export-import.service.ts # Backup JSON, CSV UTF-8 BOM, importación Letterboxd CSV
    toast.service.ts         # Notificaciones toast
    auth.guard.ts            # Guard de sesión con try/catch seguro
  models/
    supabase.ts              # Tipos del schema `trackverse`
    media.ts                 # MediaType, MediaStatus, UniversalMediaItem, CustomList, MediaDlc, etc.
  features/
    home/                    # Hero cinematográfico, métricas, categorías, descubre, próximos 7 días, campana
    library/                 # 6 tipos + estado + buscador local + orden + pestaña Listas (mosaico 2x2)
    search/                  # Debounce 400 ms, filtros por tipo, sync real con biblioteca del usuario
    calendar/                # Agenda de estrenos (-2 días a +60 días) con filtros por tipo
    social/                  # Buscador de usuarios, solicitudes, amigos, feed real, user-profile (/user/:username)
    profile/                 # Estadísticas CSS/SVG (horas, eps, págs, caps, histograma 0.5–5.0) + Datos y respaldo
    onboarding/              # Onboarding inicial
  shared/components/
    media-card/              # Póster 2:3, color por categoría, estrella rating, hover (+1 y cambio rápido de estado)
    media-detail-modal/      # Backdrop, traducción ES automática, DLCs anidados, volúmenes manga, TOC libros,
                             # temporadas encadenadas AniList, relaciones, valoración 0.5–5.0, notas, añadir a lista,
                             # opiniones de amigos
    rating-stars/            # Selector interactivo 0.5–5.0 estilo Letterboxd
supabase/
  migrations/                # Migraciones SQL secuenciales (única fuente de verdad del esquema)
  functions/
    search-universal/        # Búsqueda multi-API (IGDB, TMDB, AniList, Google Books/Open Library) + dedup 4 pasadas
    media-details/           # Detalles, time_to_beat en horas, DLCs, cadena SEQUEL AniList, MangaDex, OL TOC
    sync-show-details/       # Sync por proveedor (TMDB paralelo, AniList cadena, MangaDex, IGDB DLCs, OL TOC)
    sync-catalog-updates/    # Cron por lotes para detectar novedades y crear user_notifications con dedup_key
    translate-text/          # Traducción ES gratuita (Google GTX + MyMemory fallback) con caché SHA-256
  config.toml                # Configuración verify_jwt de las 5 Edge Functions
  email_template_*.html      # Plantillas HTML oscuras listas si algún día se configura SMTP propio
```

---

## 3. Convenciones de dominio

- **Tipos de media (`MediaType`):** `'game' | 'show' | 'movie' | 'anime' | 'book' | 'manga'`.
- **Unidades de progreso:**
  - `game`: **horas** (`time_to_beat`, desde IGDB `/v4/game_time_to_beats`).
  - `show` / `anime`: **episodios** (en anime se encadenan secuelas `TV`/`TV_SHORT`/`ONA`/`MOVIE` canon y se suma `+1` por película).
  - `movie`: **minutos** (`runtime`).
  - `book`: **páginas** (`total_pages`), con checklist opcional si Open Library devuelve `table_of_contents`.
  - `manga`: **capítulos** (`total_chapters`) agrupados por **Volumen**, enriquecidos con MangaDex (`es > es-la > en`) y fallback a AniList.
- **Estados (`MediaStatus`):** `'pending'` (*Pendiente*), `'watching'` (**`En curso`** — nunca usar *Viendo*), `'completed'` (*Completado* → al marcarse se rellena `progress = total` si `total > 0`), `'dropped'` (*Abandonado*).
- **Valoraciones:** `0.5` a `5.0` en pasos de `0.5` (`NUMERIC(2,1)` en `trackverse.user_media_items.rating`).
- **DLCs vs. Spin-offs:** los DLCs/expansiones van **anidados** en el juego padre (`catalog_dlcs` / `user_dlcs`); las secuelas, precuelas y spin-offs van en `media_relations` como ítems independientes.

---

## 4. Comandos esenciales

```powershell
# Desarrollo local
npm start

# Verificación de tipos Angular
npx tsc --noEmit -p tsconfig.app.json

# Build de producción (0 errores obligatorios)
npm run build

# Desplegar Edge Functions en Lol-Fantasy
npx supabase functions deploy search-universal media-details sync-show-details sync-catalog-updates translate-text --project-ref bnllyhqvtpwmlisigauc

# Listar funciones activas en Lol-Fantasy
npx supabase functions list --project-ref bnllyhqvtpwmlisigauc
```

---

## 5. Reglas detalladas del workspace

Consulta también las reglas modulares en `.agents/rules/`:
- `.agents/rules/01-supabase-and-schema.md`
- `.agents/rules/02-edge-functions-and-apis.md`
- `.agents/rules/03-frontend-design-system.md`
- `.agents/rules/04-workflow-and-verification.md`
