# 02 — El visor 3D

Este capítulo explica cómo `packages/viewer-3d` convierte un plan en un dibujo que se puede girar, con el código de la
sesión 1.6.2. Para seguirlo con el visor abierto, sin la API:

```bash
pnpm --filter @cargo-3d/viewer-3d example   # http://localhost:5174
```

## 1. Qué hace falta para dibujar en 3D

| Pieza | Qué es | En el visor |
|---|---|---|
| Escena | El lugar donde se ponen los objetos | `<Canvas>` la crea |
| Malla | Un objeto: geometría + material | Las piezas |
| Geometría | La forma | `boxGeometry`, un cubo de 1 × 1 × 1 |
| Material | Cómo se ve la superficie | `meshLambertMaterial`: mate, reacciona a la luz |
| Luz | Sin ella, ese material se ve negro | Una ambiental y una direccional |
| Cámara | Desde dónde se mira | Cámara de perspectiva: lo lejano se ve más chico |

**Three.js** es la librería que hace todo eso con la tarjeta gráfica. **React Three Fiber (R3F)** permite escribirlo con
componentes.

## 2. Una escena como componentes

```tsx
<Canvas frameloop="demand" camera={{ fov: 35 }}>
  <ambientLight intensity={…} />
  <mesh position={[0, 1, 0]}>
    <boxGeometry />
    <meshLambertMaterial color="…" />
  </mesh>
</Canvas>
```

Dentro de `<Canvas>`, una etiqueta en minúscula no es HTML: es un objeto de Three.js. `<mesh>` crea un `Mesh`, sus
propiedades son las del objeto y sus hijos se le conectan. Lo demás es React normal: propiedades, estado y efectos.

Un `<p>` dentro de `<Canvas>` falla, y un `<mesh>` afuera no dibuja nada. Por eso los botones y la etiqueta van **encima** del
dibujo, en `LoadPlanViewer.tsx`, y no dentro.

## 3. De milímetros a la pantalla

`buildScene` (`scene.ts`) hace la única conversión: divide entre 1 000 y pasa de **esquina** a **centro**, porque Three.js
dibuja las cajas centradas. Con el segundo cajón de `20dv-heavy`:

```text
sobre z:  esquina 1 100 mm, medida 1 100 mm  ──►  centro (1 100 + 550) / 1 000 = 1.65 m
```

Los ejes no se tocan: son los mismos del [sistema de coordenadas](../../conceptos/sistema-coordenadas.md).

Esas cuentas están aparte, sin Three.js, para poder probarlas con números.

## 4. Dos mil piezas en una sola orden

Lo caro no son los triángulos, sino las **órdenes** que se mandan a la tarjeta gráfica. Con un `<mesh>` por pieza habría
una orden por pieza, en cada cuadro. Un `instancedMesh` dice una sola vez «dibuja este cubo 2 000 veces», y cada
repetición tiene:

- **una matriz:** 16 números que dicen dónde va y cuánto se estira;
- **un color.**

```ts
matrix.makeScale(...size).setPosition(...center); // Pieces.tsx
mesh.current.setMatrixAt(index, matrix);
```

Las aristas usan la misma idea: `edgePositions` junta las 12 de cada caja en una sola lista de números.

## 5. `useRef`, `useMemo` y `useLayoutEffect`

- **`useRef`** guarda algo entre un dibujo y otro **sin** volver a dibujar cuando cambia. `mesh` es una referencia al
  objeto de Three.js, para llamar a sus métodos.
- **`useMemo`** guarda el resultado de un cálculo mientras no cambien sus dependencias. Aquí no solo ahorra tiempo:
  `buildScene` da un objeto nuevo cada vez, y los efectos que dependen de él correrían en cada dibujo.
- **`useLayoutEffect`** es como `useEffect`, pero corre antes de que el navegador pinte. Con `useEffect` se podría ver un
  instante con las cajas sin acomodar.

## 6. Dibujar solo cuando hace falta

Un juego dibuja 60 veces por segundo aunque nada se mueva. Una carga está quieta casi siempre, así que
`frameloop="demand"` dibuja solo cuando cambia una propiedad de la escena o alguien llama a `invalidate()`. Los cambios
hechos a mano, como las matrices o la cámara, tienen que llamarlo.

**Trampa real:** en la primera versión, los textos «Puerta», «x», «y» y «z» no aparecían. `useFrame` corre **antes** de
dibujar, y Three.js actualiza la cámara **al** dibujar: los textos se colocaban con la cámara del cuadro anterior. Con 60
cuadros por segundo nadie lo notaría, porque el siguiente lo corrige; con uno solo, el error se queda. Se arregla con
`camera.updateMatrixWorld()` en `SceneLabels.tsx`.

**Otra trampa:** Three.js no dibuja lo que queda fuera de la vista. Para saberlo guarda una esfera que encierra al objeto y
no la recalcula sola. Al pasar de un contenedor de 20' a una caja de 53', las líneas conservaban la esfera del primero y
desaparecían al acercarse. Por eso `Pieces.tsx` y `Edges.tsx` llaman a `computeBoundingSphere()` cuando cambian de lugar.

## 7. Saber qué pieza se señala

R3F lanza un rayo desde la cámara hacia el puntero y avisa a los objetos que toca. En un `instancedMesh`, el evento trae
`instanceId`: cuál de las repeticiones es. El rayo atraviesa todo, así que `event.stopPropagation()` hace que solo avise
la pieza de enfrente.

## 8. La cámara

`frameCamera` calcula a qué distancia caben las 8 esquinas del equipo. `OrbitControls` es de Three.js y no sabe de React:
se crea en un efecto y se desconecta en la limpieza, igual que la petición del
[capítulo anterior](01-estructura-de-react.md#5-efectos-hablar-con-lo-que-está-fuera-de-react).

La cámara se acomoda al abrir, al cambiar de plan y al oprimir un botón de vista. No al cambiar el tamaño de la ventana,
porque desharía el giro que ya hizo la persona.

## 9. Colores del sistema de diseño

Un `<canvas>` no sigue al CSS. `useThemeColors` lee cada token con un elemento oculto, que obliga al navegador a resolver
`light-dark(…)`, y los vuelve a leer cuando cambia el tema.

También los vuelve a leer cuando una hoja de estilos termina de cargar. Firefox no aplica una hoja hasta que responden sus
`@import`, y la del sistema de diseño importaba las fuentes de Google. En la primera visita el visor leía los colores antes que
eso y dibujaba todo en negro; al recargar, con las fuentes ya guardadas, se veía bien. Desde la sesión 1.7.1b las fuentes las
sirve la app y ese `@import` ya no existe, pero la protección se queda: una hoja puede tardar por otras razones.

## 10. Probar sin navegador

`@react-three/test-renderer` arma la escena sin dibujarla. Las pruebas revisan la matriz de cada pieza contra los 27
ejemplos del contrato y simulan el puntero. **No ven la imagen:** la trampa de los textos y unas flechas tapadas por las
piezas pasaron las pruebas y se descubrieron mirando la página de ejemplo.

## Ejercicios

1. En la página de ejemplo, elige «2 000 cajas (inventada)» y gira la vista. En `Pieces.tsx`, ¿qué línea evita que
   aparezca la etiqueta mientras arrastras?
2. Quita `event.stopPropagation()` y pasa el puntero por piezas que se tapan. ¿Qué cambia?
3. En `scene.ts`, cambia la dirección de la vista `general` a `[-1, 0.9, 1.4]`. ¿Desde qué lado del equipo miras ahora?
