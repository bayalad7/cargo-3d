# 25 dic 2026 · La demo publicada pasa al sprint 2.6; cierre del sprint 1.7

**Sesión:** 1.7.2 · **Área:** docs

## Qué se hizo

- Se empezó la sesión 1.7.2 comparando opciones para publicar (VPS de DigitalOcean, Cloud Run, Fly.io y Cloudflare
  Pages). No se aprobó ningún plan, ni se contrató, creó o publicó nada. Lo investigado quedó en P-068.
- Benjamín decidió trabajar solo en local y cerrar la fase 1 sin la demo.
- [Plan](../plan.md): la demo salió del sprint 1.7 y es una tarea del 2.6; el criterio 1 de la fase 1 se mide en local.
- [Prompts](../prompts.md): la 1.7.2 remite a la 2.6.1, que ahora incluye publicar la web; la 1.7.3 toma el tiempo de la
  medición del celular.
- [Pendientes](../pendientes.md), [ADR-0031](../adr/0031-estructura-de-la-web.md) y `CLAUDE.md`: referencias al día.

## Decisiones

- Publicar la web queda en la sesión 2.6.1, junto con el despliegue de producción, que ya usa un servidor. Dejar la fase 1
  abierta habría detenido la fase 2.
- El criterio «menos de 2 segundos» se mide desde un celular por wifi. No incluye internet: se repite al publicar.

## Verificación

- `gofmt -l backend` sin salida; `go vet` y `go test ./backend/...` sin errores. No cambió código.
- `mdbook build docs` y `git diff --check` sin errores.
- La web compilada, servida con `vite preview --host`, respondió en la dirección de red local (la página y
  `/api/health`). **No se probó** el cálculo por esa vía ni desde un celular (P-066).

## Pendientes

P-068 nuevo. P-048, P-064, P-065 y P-068 agendados en la 2.6.1. P-066 ampliado con la medición de los 2 segundos.

## Cierre del sprint 1.7

**Sesión:** 1.7.3, primera parte (`/cerrar-sprint 1.7`) · **Área:** infra, docs

Se revisó el checklist del sprint contra el repositorio. Las dos tareas tienen evidencia:

| Tarea | Evidencia |
|---|---|
| GitHub Actions para Go y Docker | `ci.yml` (jobs `go` y `docker`), en verde en el commit `34075d0`; `release.yml` y ADR-0013. `release.yml` nunca ha corrido: no hay etiquetas todavía (P-040) |
| Job de la web en `ci.yml` | Job `bank`: tipos, Vitest, build de la web y banco de pruebas, en verde en el mismo commit; sesión 1.7.1 |

Fuera del checklist: la API y la web listas para publicarse (sesión 1.7.1b).

### Mediciones

- **Pruebas de TypeScript:** 407. **Banco:** 9 536 planes, todos aprobados por el validador.
- **CI:** Go 28 s, Docker 16 s, TypeScript, web y banco 1 min 15 s.
- **Peso inicial de la web:** 113 kB de JavaScript comprimidos (364 al cerrar el sprint 1.6).

### Criterio de terminado de la fase 1

| Punto | ¿Cumplido? | Evidencia |
|---|---|---|
| 1. Un caso en menos de 2 s, desde un celular por wifi | **Falta medir** | En la Mac, entre 49 y 66 ms de «Calcular plan» al dibujo (sprint 1.6); desde el celular no se ha medido (P-066) |
| 2. El validador no encuentra errores en el banco | Sí | `pnpm bank` de hoy: 9 536 planes sin errores |
| 3. Ocupación en BR medida y casos con su resultado | Sí | `engine/baseline/2026-12-24-br.csv`: 1 500 instancias, media de 79,83 %, y el banco de hoy da la misma ocupación en todas; `TestOptimizeMatchesCaseFixtures` pasa con los 36 fixtures |

El sprint 1.7 queda cerrado. **La fase 1 sigue abierta** hasta tener la medición de P-066.
