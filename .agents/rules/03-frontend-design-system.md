# Regla 03 — Sistema de Diseño Frontend (Oscuro Editorial)

1. **Estética:** oscuro editorial / streaming sobrio (`#0B0D12` canvas, `#12151C` surface, `#181C26` elevated, bordes `rgba(255,255,255,0.07)`, texto `#F5F7FA` / `#8E95A5`, acento `#6366F1` y ámbar `#E5A93C` puntual para valoraciones y novedades).
2. **Cero emojis como iconos:** utiliza siempre iconos SVG de trazo fino (`stroke-width="1.75"`, estilo Lucide).
3. **Tipografía:** `Plus Jakarta Sans` para UI/texto y `Space Grotesk` con `tabular-nums` para titulares, métricas, contadores y valoraciones.
4. **Identidad de color por tipo de media:**
   - `game`: `#818CF8` (índigo/violeta)
   - `show`: `#38BDF8` (azul cielo)
   - `movie`: `#F59E0B` (ámbar)
   - `anime`: `#F472B6` (rosa)
   - `book`: `#34D399` (esmeralda)
   - `manga`: `#FB923C` (coral/naranja)
5. **Estados de carga y vacíos:**
   - Usa **skeleton loaders** (`.skeleton-block`) en lugar de flashes de `0`, `Usuario` o estados vacíos durante la carga inicial.
   - Usa `assets/empty-library-art.jpg` para estados vacíos principales y `assets/placeholder-portrait.svg` como fallback `(error)` de portadas.
6. **Etiquetas unificadas en español:**
   - `watching` → siempre **`En curso`** (nunca *Viendo*).
   - `pending` → `Pendiente`, `completed` → `Completado`, `dropped` → `Abandonado`.
7. **Accesibilidad y modales:**
   - Todo modal lleva `role="dialog"`, `aria-modal="true"` y `[attr.aria-label]`.
   - Mantén el fondo del backdrop de modales con opacidad alta (`bg-black/85`) y superficies sólidas (`#12151C` / `#0B0D12`) para que no se transparente el texto detrás.
   - Mantén `line-clamp-3` en sinopsis del Hero y badges `whitespace-nowrap shrink-0` para que no se trunquen en grids.
8. **Rendimiento:** todas las rutas en `app.routes.ts` deben usar **`loadComponent`** (*lazy loading*).
