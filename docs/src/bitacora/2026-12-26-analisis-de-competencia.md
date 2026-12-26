# 26 dic 2026 · Análisis de la competencia

**Sesión:** Fuera del plan · **Área:** docs

## Qué se hizo

- Se comparó Voxa con otro planeador de carga durante su prueba gratuita, solo con datos simulados: casos de restricciones,
  cargas BR, importación de Excel, informes y varios equipos.
- El detalle, el catálogo y las capturas quedaron en `docs/datos/competencia/`, que no se sube a git.
- Del análisis salieron P-092 a P-094 y se amplió P-083.

## Decisiones

- En los archivos versionados no se nombra al producto comparado: el repositorio es público.
- Su catálogo sirve de referencia, no de fuente: ningún dato pasa a `contracts/equipment.json` sin ficha o medición.
- Ninguna regla de Voxa se relaja para cargar lo mismo que el otro planeador.

## Verificación

- `gofmt -l backend` sin salida, `go vet ./backend/...` y `go test -count=1 ./backend/...` sin errores. No cambió código.
- No se corrieron las pruebas de TypeScript: no hubo cambios en sus paquetes.

## Pendientes

P-083 (ampliado), P-092, P-093, P-094 y P-095.
