# Regla 04 — Flujo de Trabajo y Verificación Multi-Agente

1. **Leer antes de editar:** inspecciona siempre el archivo objetivo completo o el bloque afectado antes de aplicar cambios.
2. **Propiedad disjunta en paralelo:** cuando trabajen varios subagentes a la vez, cada uno debe tener una lista explícita y no solapada de archivos permitidos. No edites archivos asignados a otro subagente.
3. **Verificación obligatoria antes de terminar o hacer push:**
   - Para cambios TypeScript/Angular: `npx tsc --noEmit -p tsconfig.app.json` y `npm run build` (**0 errores**).
   - Para cambios en `supabase/functions/`: validar sintaxis y desplegar en `bnllyhqvtpwmlisigauc`, probando al menos una llamada real si aplica.
   - Para cambios de esquema SQL: aplicar con `apply_migration` en `bnllyhqvtpwmlisigauc` y confirmar columnas/índices creados.
4. **Git limpio:**
   - **Nunca** hagas commit de `supabase/.temp/cli-latest`, `.env`, claves privadas ni `node_modules/`.
   - Usa commits claros con prefijos convencionales (`feat:`, `fix:`, `chore:`, `docs:`).
   - Revisa `git status -s` antes de commitear si hubo trabajo paralelo.
5. **Idioma:** toda la interfaz, mensajes toast, etiquetas, documentación de usuario y commits descriptivos deben estar en **español** (salvo prefijos de commit y nombres técnicos estándar).
