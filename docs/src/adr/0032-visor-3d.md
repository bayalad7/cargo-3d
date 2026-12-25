# ADR-0032: Cómo dibuja el visor 3D

- **Estado:** Aceptado
- **Fecha:** 2026-12-24

## Contexto

El ADR-0003 eligió React Three Fiber (R3F) y un paquete aparte, `packages/viewer-3d`. Al construirlo (sesión 1.6.2) faltaba
decidir qué recibe, cómo dibujar hasta 2 000 piezas (el tope de la API, ADR-0029), con qué controles y con qué colores.

## Decisión

1. **`<LoadPlanViewer input plan />` recibe la entrada y el plan.** El plan solo dice dónde quedó cada pieza; las medidas
   del equipo, el peso y la descripción están en la entrada.
2. **Todas las piezas son un solo objeto** (`InstancedMesh`) y todas sus aristas, otro.
3. **Se dibuja solo cuando algo cambia** (`frameloop="demand"`).
4. **Los controles son los de Three.js** (`OrbitControls`), sin `drei`, que el ADR-0011 preveía.
5. **Los textos son HTML** encima del dibujo: usan la tipografía del sistema y se leen nítidos.
6. **Un color por tipo de pieza, con 8 tokens nuevos** (`--piece-1` a `--piece-8`), iguales en claro y oscuro. Salen de la
   posición de la pieza en la entrada; con más de 8 tipos se repiten y la etiqueta los distingue. La pieza señalada se
   pinta del amarillo de la marca.
7. **Las cuentas viven en `scene.ts`,** sin Three.js ni React, y la escena se prueba con `@react-three/test-renderer`, sin
   navegador.
8. **El paquete tiene dos entradas** (sesión 1.7.1b). La principal trae el visor con Three.js, y la web la descarga con
   `import()` al presionar «Calcular plan». `@cargo-3d/viewer-3d/light` trae los formatos y los colores, sin Three.js.

## Alternativas consideradas

| Opción | A favor | En contra |
|---|---|---|
| **`InstancedMesh` (elegida)** | Dos órdenes de dibujo para todas las piezas; 60 cuadros por segundo con 2 000 (Apple M4, Firefox) | Las posiciones y los colores se escriben a mano en un efecto |
| Un componente por pieza | Más fácil de leer | Miles de órdenes de dibujo por cuadro |
| **Controles de Three.js (elegida)** | Ya vienen con `three` | Hay que conectarlos a React (unas 30 líneas) |
| `drei` | Controles, textos y aristas listos | 19 dependencias para usar una parte mínima |
| Agregar las medidas del equipo al `LoadPlan` | Un solo dato para el visor | Repite la entrada en la respuesta y cambia el contrato |
| **Descargar el visor al calcular (elegida)** | La página abre con 113 kB de JavaScript en lugar de 364 (comprimidos) | La primera vista 3D necesita otra descarga, de 251 kB |
| Descargarlo al abrir, en segundo plano | Estaría listo antes | Gasta datos del celular aunque no se calcule nada |
| Colores calculados según el número de tipos | Nunca se repiten | Se parecen cada vez más y no se pueden revisar de antemano |

## Consecuencias

- **Positivas:** el visor no depende de la API ni del tamaño de la carga, y la web y el escritorio usan el mismo.
- **Negativas / costos:** si se corta la descarga del visor, la vista 3D no sale; la lista y las métricas sí, y el siguiente
  cálculo lo intenta de nuevo (probado en Chrome y Firefox). R3F 9.8 usa `THREE.Clock`, que Three.js 0.188 ya marca como
  obsoleto: sale un aviso en la consola, sin efecto. El aspecto no lo cubren las pruebas: se revisa con la página de
  ejemplo.
- **Qué tendríamos que hacer para revertirla:** todo está dentro de `packages/viewer-3d`; quien lo usa solo conoce
  `LoadPlanViewer`.
