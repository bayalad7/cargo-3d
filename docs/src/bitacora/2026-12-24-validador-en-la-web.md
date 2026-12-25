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

P-059, P-060 y P-061 nuevos. En el cierre del sprint: P-051, P-052 y P-058 cerrados, y P-062 nuevo.

## Cierre del sprint 1.6

**Sesión:** 1.6.4, cierre del sprint (`/cerrar-sprint 1.6`) · **Área:** web, ui, docs

Se revisó el checklist del sprint 1.6 (Visor web mínimo) contra el repositorio. Todas las tareas tienen evidencia:

| Tarea | Evidencia |
|---|---|
| `apps/web` con Vite, React y React Three Fiber | `apps/web` (sesión 1.6.1) y el visor dentro de `PlanResult.tsx` (1.6.3); ADR-0031 |
| Captura de equipo y piezas, pegar desde Excel y llamada a la API | `EquipmentForm.tsx`, `PiecesTable.tsx`, `paste.ts` y `useOptimize.ts`; `paste.test.ts` pega la tabla de cada caso y la compara con su fixture; ADR-0033 (1.6.3) |
| Visor 3D en `packages/viewer-3d` | `LoadPlanViewer`, con 62 pruebas; ADR-0032 (1.6.2) |

Fuera del checklist: el validador en la web y la revisión de fallas y accesibilidad (ADR-0034, 1.6.4), y los capítulos 01 a 04 de
la guía web.

### Pruebas a mano de Benjamín

Las tres salieron bien, según su confirmación:

- pegar una tabla desde **Google Sheets** y verla acomodada; esta Mac no tiene Excel, que queda en P-062;
- el visor en Chrome, Safari y un celular real;
- la captura con VoiceOver.

### Mediciones

- **De «Calcular plan» al dibujo:** entre 49 y 66 ms en CS-001, 006, 007, 011, 022 y 025 (Firefox sin ventana, con la API y
  la web en la misma Mac, una medición por caso). El criterio de la fase pide menos de 2 s con la red incluida: falta medirlo
  con la demo publicada (sesión 1.7.2).
- **Pruebas de TypeScript:** 402 (176 de la web, 136 del validador y el banco, 62 del visor, 18 del generador, 8 del cliente y
  2 de tipos). Al cerrar el sprint 1.5 eran 164.
- **Banco de pruebas:** 9 536 planes, todos aprobados por el validador (sesión 1.6.4).
- **Peso de la web:** 364 kB de JavaScript comprimidos, en un solo archivo (P-053).
- **CI:** en verde en el commit `6043f46`.

La fase 1 sigue abierta: falta el sprint 1.7.
