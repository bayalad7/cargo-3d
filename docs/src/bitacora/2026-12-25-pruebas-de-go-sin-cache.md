# 25 dic 2026 · Pruebas de Go sin caché

**Sesión:** Fuera del plan · **Área:** infra, docs

## Qué se hizo

- `go test` lleva `-count=1` en la CI, la publicación, las skills que corren las pruebas, `package.json`, `CLAUDE.md`,
  el README, el plan, la guía de ramas y commits y el README de casos.

## Decisiones

- La guía de instalación, los capítulos 01 y 01b de Go y los prompts ya terminados se quedan igual.

## Verificación

- Antes del cambio, `go test ./backend/...` dio `ok (cached)` con tres pruebas que fallaban: los fixtures y los contratos
  están fuera del módulo `backend` y no invalidaron la caché.
- `go test -count=1 -race ./backend/...` pasa. La CI con el cambio todavía no ha corrido: corre al subirlo.

## Pendientes

Ninguno.
