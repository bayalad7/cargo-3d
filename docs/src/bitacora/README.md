# Bitácora

Un archivo por tema, con la fecha al inicio del nombre: `AAAA-MM-DD-tema.md` (por ejemplo
`2026-11-21-contrato-del-motor.md`). Si en un día se trabajan dos temas distintos, son dos archivos. Cada uno empieza
con su título, la sesión de `prompts.md` (o «Fuera del plan») y el área, y tiene las secciones «Qué se hizo»,
«Decisiones», «Verificación» y «Pendientes» (solo ids `P-NNN`; el detalle vive en [Pendientes](../pendientes.md)).

Áreas (las mismas de los commits, [Ramas, commits y versiones](../desarrollo/flujo/ramas-y-commits.md)): `motor`, `api`, `web`, `escritorio`, `movil`, `contratos`, `docs`, `infra`, `ui`.

| Fecha | Tema | Sesión | Área | Pendientes |
|---|---|---|---|---|
| 2026-12-26 | [Maquetas de Voxa e ideas de mejora](2026-12-26-maquetas-e-ideas.md) | Fuera del plan | docs, ui | P-096 a P-106 |
| 2026-12-26 | [Análisis de la competencia](2026-12-26-analisis-de-competencia.md) | Fuera del plan | docs | P-083, P-092 a P-095 |
| 2026-12-26 | [Equipos con varios tramos; cierre del sprint 2.1](2026-12-26-equipos-con-varios-tramos.md) | 2.1.6 y cierre del sprint | motor, contratos, web, docs | P-012, P-028, P-073, P-089, P-090, P-091 |
| 2026-12-25 | [Carga indivisible y centrada](2026-12-25-carga-indivisible.md) | 2.1.5b | motor, contratos, web, docs | P-023, P-032, P-054, P-087, P-088 |
| 2026-12-25 | [Peso por eje](2026-12-25-peso-por-eje.md) | 2.1.5 | motor, contratos, web, docs | P-023, P-028, P-032, P-041, P-072, P-073, P-082 a P-086 |
| 2026-12-25 | [Orden de descarga por destino](2026-12-25-orden-de-descarga.md) | 2.1.4 | motor, contratos, web, docs | P-028, P-041, P-075, P-077 a P-081 |
| 2026-12-25 | [Apilado: peso que aguanta cada pieza](2026-12-25-apilado.md) | 2.1.3 | motor, contratos, web, docs | P-028, P-041, P-072, P-076, P-077 |
| 2026-12-25 | [Pruebas de Go sin caché](2026-12-25-pruebas-de-go-sin-cache.md) | Fuera del plan | infra, docs | — |
| 2026-12-25 | [Apoyo mínimo de las piezas](2026-12-25-apoyo-minimo.md) | 2.1.2 | motor, contratos, web, docs | P-071, P-074, P-075 |
| 2026-12-25 | [Diseño de las restricciones del patio](2026-12-25-diseno-de-las-restricciones.md) | 2.1.1 | docs, motor | P-023, P-032, P-041, P-070 a P-073 |
| 2026-12-25 | [Versión v0.1.0](2026-12-25-version-0-1-0.md) | 1.7.4 | docs, infra | P-040, P-069 |
| 2026-12-25 | [Cierre de la fase 1](2026-12-25-cierre-de-la-fase-1.md) | 1.7.3 | docs | P-066 |
| 2026-12-25 | [La demo publicada pasa al sprint 2.6; cierre del sprint 1.7](2026-12-25-demo-en-pausa.md) | 1.7.2 y cierre del sprint | infra, docs | P-040, P-048, P-064, P-065, P-066, P-068 |
| 2026-12-25 | [Preparar la demo](2026-12-25-preparar-la-demo.md) | 1.7.1b | api, web, ui, contratos, infra, docs | P-044, P-046, P-049, P-050, P-053, P-064 a P-067 |
| 2026-12-25 | [Build de la web en la CI](2026-12-25-build-de-la-web-en-la-ci.md) | 1.7.1 | infra, docs | P-040, P-063 |
| 2026-12-24 | [Validador en la web y revisión; cierre del sprint 1.6](2026-12-24-validador-en-la-web.md) | 1.6.4 y cierre del sprint | web, docs | P-051, P-052, P-058, P-059, P-060, P-061, P-062 |
| 2026-12-24 | [Captura de la carga y cálculo](2026-12-24-captura-de-la-carga.md) | 1.6.3 | web, ui, docs | P-052, P-053, P-054, P-055, P-056, P-057, P-058 |
| 2026-12-24 | [Paquete del visor 3D](2026-12-24-visor-3d.md) | 1.6.2 | web, ui, docs | P-050, P-051 |
| 2026-12-24 | [Estructura de la web](2026-12-24-estructura-de-la-web.md) | 1.6.1 | web, ui, infra, docs | P-015, P-035, P-048, P-049 |
| 2026-12-24 | [Capítulo de HTTP y JSON; cierre del sprint 1.5](2026-12-24-guia-http-y-json.md) | 1.5.4 y cierre del sprint | docs, api | — |
| 2026-12-24 | [Tipos y cliente de la API](2026-12-24-tipos-y-cliente-de-la-api.md) | 1.5.3 | contratos, infra, docs | P-043, P-047 |
| 2026-12-24 | [Implementación de POST /plans/optimize](2026-12-24-endpoint-de-optimizacion.md) | 1.5.2 | api, motor, infra, docs | P-034, P-039, P-042, P-044, P-045, P-046 |
| 2026-12-24 | [Contrato de POST /plans/optimize](2026-12-24-contrato-del-endpoint.md) | 1.5.1 | contratos, docs | P-034, P-039, P-041, P-042, P-043 |
| 2026-12-24 | [Capítulos de interfaces y benchmarks; cierre del sprint 1.4](2026-12-24-guia-interfaces-y-benchmarks.md) | 1.4.5 y cierre del sprint | docs, motor | P-031 |
| 2026-12-24 | [Benchmarks y línea base](2026-12-24-linea-base.md) | 1.4.4 | motor, docs | P-030, P-033, P-038, P-039, P-040 |
| 2026-12-24 | [Banco de pruebas con instancias BR](2026-12-24-banco-de-pruebas.md) | 1.4.3 | motor, infra, docs | P-036, P-038 |
| 2026-12-23 | [Reglas del validador y contrato 0.2.0](2026-12-23-reglas-del-validador.md) | 1.4.2 | contratos, motor, docs | P-010, P-029, P-036, P-037 |
| 2026-12-23 | [Paquete del validador en TypeScript](2026-12-23-paquete-del-validador.md) | 1.4.1 | contratos, infra, docs | P-019, P-024, P-035 |
| 2026-12-23 | [Métricas del plan; cierre del sprint 1.3](2026-12-23-metricas-del-plan.md) | 1.3.4 y cierre del sprint | motor, docs | — |
| 2026-12-23 | [Colocación por puntos extremos](2026-12-23-colocacion-por-puntos-extremos.md) | 1.3.3 | motor, docs | P-026 |
| 2026-12-23 | [Ordenamiento de piezas](2026-12-23-ordenamiento-de-piezas.md) | 1.3.2 | motor, docs | P-034 |
| 2026-12-23 | [Diseño del algoritmo de puntos extremos](2026-12-23-diseno-puntos-extremos.md) | 1.3.1 | docs, motor | P-032, P-033 |
| 2026-11-27 | [Punteros y revisión del motor; cierre del sprint 1.2](2026-11-27-punteros.md) | 1.2.4 y cierre del sprint | docs, motor | P-030 |
| 2026-11-27 | [Fuzzing de la geometría](2026-11-27-fuzzing-de-la-geometria.md) | 1.2.3 | motor, docs | P-029, P-031 |
| 2026-11-26 | [Candidatas por orientación](2026-11-26-orientaciones-y-candidatas.md) | 1.2.2 | motor, docs | P-029, P-030 |
| 2026-11-26 | [Cajas en el espacio](2026-11-26-cajas-en-el-espacio.md) | 1.2.1 | motor, docs | P-029 |
| 2026-11-26 | [Cierre del sprint 1.1](2026-11-26-cierre-sprint-1-1.md) | 1.1.6 | motor, docs | — |
| 2026-11-26 | [Fixtures de los casos simulados](2026-11-26-fixtures-de-casos.md) | 1.1.5 | motor, docs | P-020, P-028 |
| 2026-11-26 | [PostgreSQL sin contraseña en desarrollo](2026-11-26-postgresql-sin-contrasena.md) | Fuera del plan | infra, docs | P-024 |
| 2026-11-26 | [Lectura y validación de la entrada](2026-11-26-validacion-de-la-entrada.md) | 1.1.4 | motor, docs | P-008, P-025, P-027 |
| 2026-11-26 | [Orientaciones, colocaciones y plan de carga](2026-11-26-orientaciones-y-plan-de-carga.md) | 1.1.3 | motor, docs | P-010, P-025, P-026, P-027 |
| 2026-11-26 | [Tipos del motor y Go explicado solo con Go](2026-11-26-tipos-del-motor-y-go-puro.md) | 1.1.2 | motor, docs | P-025 |
| 2026-11-26 | [Documentación de desarrollo y pgAdmin](2026-11-26-documentacion-de-desarrollo.md) | Fuera del plan | docs, infra | P-024 |
| 2026-11-25 | [Casos simulados y ajustes al flujo](2026-11-25-casos-simulados-y-ajustes.md) | Fuera del plan | docs, contratos | P-001, P-003, P-004, P-007, P-013, P-019, P-022, P-023 |
| 2026-11-23 | [Catálogo de equipos y correcciones de P-004](2026-11-23-catalogo-de-equipos.md) | 1.1.5 (datos) | contratos, docs | P-002, P-004, P-013, P-020, P-021 |
| 2026-11-21 | [Recorrido de pendientes](2026-11-21-recorrido-de-pendientes.md) | 1.1.1 | docs | P-001 a P-019 |
| 2026-11-21 | [Contrato del motor](2026-11-21-contrato-del-motor.md) | 1.1.1 | contratos | P-001 a P-014, P-017, P-018 |
| 2026-11-21 | [Sistema de diseño Voxa](2026-11-21-sistema-de-diseno-voxa.md) | Fuera del plan | ui | — |
| 2026-11-20 | [Prompts por sesión y skills de Claude Code](2026-11-20-prompts-y-skills.md) | Fase 0 | docs | — |
| 2026-11-20 | [Ramas, CI y flujo en develop](2026-11-20-ramas-ci-y-flujo.md) | Fase 0 | infra | — |
| 2026-11-20 | [Docker y entorno de desarrollo](2026-11-20-docker-y-entorno.md) | Fase 0 | infra | — |
| 2026-11-20 | [Cimientos del proyecto](2026-11-20-cimientos.md) | Fase 0 | infra, docs | — |
