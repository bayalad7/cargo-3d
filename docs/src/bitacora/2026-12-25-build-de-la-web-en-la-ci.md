# 25 dic 2026 · Build de la web en la CI

**Sesión:** 1.7.1 · **Área:** infra, docs

## Qué se hizo

- **`ci.yml`:** paso «Build de la web (Vite)» (`pnpm build`) en el job `bank`, que ahora se llama «TypeScript, web y banco
  de pruebas».
- **`release.yml`:** el mismo `pnpm build` antes de publicar.
- **Paquetes:** sin scripts de build nuevos; la web compila su código fuente.
- **Documentación:** ADR-0013, ADR-0028 y la guía de ramas y commits.
- **Revisión (`/revisar`):** sin hallazgos bloqueantes ni importantes; tres menores, los tres corregidos: cómo revertir el
  banco habría borrado el job completo; la lista de revisión local no pedía las pruebas al tocar solo la web; y un
  comentario decía que la CI compila la web «como se va a publicar».

## Decisiones

- El build va en el job `bank` para instalar las dependencias una sola vez. Anotado en el ADR-0013.

## Verificación

- `gofmt -l backend` sin salida; `go vet ./backend/...`, `go test ./backend/...` y `mdbook build docs` sin errores.
- En una copia limpia del repo: `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm test`, `pnpm build` y `pnpm bank`
  (9 536 planes) sin errores.
- A propósito: con una hoja de estilos inexistente solo falló el build; con una imagen inexistente en `index.html` el
  build **no** falló.
- `release.yml` solo se revisó como YAML (P-040).
- «Terminada cuando» (todos los jobs en verde tras el push): cumplido en el commit 81ceca7; la CI tardó 1 min 40 s.

## Pendientes

P-063 nuevo y cerrado el mismo día; P-040 actualizado.
