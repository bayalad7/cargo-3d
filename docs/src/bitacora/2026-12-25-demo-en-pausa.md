# 25 dic 2026 · La demo publicada pasa al sprint 2.6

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
