# 24 dic 2026 · Validador en la web y revisión

**Sesión:** 1.6.4 · **Área:** web, docs

## Qué se hizo

- **Validador en la web:** cada plan se revisa con `validatePlan` antes de mostrarse. Si rompe una regla sale «No uses este
  plan para cargar» con los primeros 5 problemas; si llega incompleto, solo la alerta. «Descargar reporte» guarda la
  entrada, el plan, los problemas y la versión del motor.
- **Validador:** sus mensajes cuentan las unidades desde 1, como el visor 3D.
- **Revisión de la web:** barreras de errores para que una falla al dibujar no borre la captura; la píldora de conexión se
  corrige con cada cálculo; «Calculando» y «Cambiaste la carga» en regiones que ya existen; el foco no se pierde al cancelar
  ni al comprobar la conexión; la tabla y la lista de errores se desplazan con el teclado; las métricas dejaron la `<dl>`
  mal armada (lo encontró `axe-core`); un error en JSON de un intermediario se trata como falta de conexión; los textos
  dicen «servidor» y no «API».
- **Revisión (`/revisar`):** sin bloqueantes; un importante y seis menores, los siete corregidos: el reporte podía llevar una
  versión del motor vieja o ninguna; la alerta podía omitir el nombre de la pieza; faltaba decir cómo guardar un reporte con
  datos de un cliente; las pruebas no veían si se quitaba una barrera; una falla en los detalles se habría llevado la alerta;
  algunos mensajes mostraban códigos en inglés; y una prueba dejaba `URL` cambiado para las demás.
- **Documentación:** [ADR-0034](../adr/0034-validador-en-la-web.md), guía
  [Fallas y accesibilidad](../aprendizaje/web/04-fallas-y-accesibilidad.md) y el
  [validador](../conceptos/validador.md) (dónde corre y qué hacer con un reporte).

## Decisiones

- ADR-0034: el validador corre en el navegador; un plan con errores se muestra con alerta en lugar de esconderse; el reporte
  se descarga y no se envía a ningún lado.

## Verificación

- `gofmt -l backend` sin salida; `go vet ./backend/...`, `go test ./backend/...`, `pnpm lint` y `pnpm test` (402 pruebas,
  176 de la web) sin errores; `mdbook build docs` y la compilación de la web, bien.
- `pnpm bank`, antes de las correcciones de la revisión: 9 536 planes sin errores. Las correcciones no tocaron el validador.
- En Firefox sin ventana con la API real, con herramientas temporales fuera del repo (P-061): planes encimados e
  incompletos, cortes de red, error 502 y respuesta a medias; `axe-core` sin hallazgos en escritorio claro y celular oscuro;
  un reporte descargado y vuelto a calcular con el comando documentado. Se quitaron a propósito dos barreras y las pruebas
  fallaron.
- El validador tarda unos 30 ms con 2 000 piezas. La web pesa 364 kB comprimidos antes de las correcciones de la revisión.

## Pendientes

P-059, P-060 y P-061 nuevos. P-051, P-052 y P-058 siguen abiertos: se hacen antes de cerrar el sprint 1.6.
