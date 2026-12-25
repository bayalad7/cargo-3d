# 03 — Formularios y estado

Este capítulo sigue una carga desde que la pegas hasta que ves su plan, con el código de la sesión 1.6.3. Para seguirlo con
la app abierta, levanta la API y corre `pnpm dev`.

## 1. El viaje completo

```text
Excel ──► parsePaste ──► loadReducer ──► buildInput ──► useOptimize ──► PlanResult
texto     piezas y       guarda la       entrada del    POST            métricas,
          avisos         captura         motor          /plans/optimize dibujo y lista
                             ▲                              │
                             └── placeProblems ◄── error 400┘
```

| Archivo | Qué hace |
|---|---|
| `paste.ts` | Convierte lo que se copió de Excel en piezas |
| `numbers.ts` | Lee un número escrito por una persona |
| `equipment.ts` | Convierte el catálogo en equipos del contrato |
| `pieces.ts` | Los renglones de la tabla y su conversión |
| `load.ts` | Arma la entrada y ubica los errores |
| `loadReducer.ts` | Dice cómo cambia la captura |
| `useOptimize.ts` | Pide el plan y permite cancelar |

Los seis primeros no usan React: son funciones que reciben datos y regresan datos, y se prueban sin pantalla.

## 2. Campos controlados

```tsx
<TextField value={row.weightKg} onChange={(event) => edit({ weightKg: event.target.value })} />
```

En un campo **controlado**, React manda: el campo muestra `value`, y al escribir avisa con `onChange`. Si el estado no
cambia, el campo tampoco. Así hay un solo lugar con la verdad: el estado.

## 3. Lo escrito se guarda como texto

Un renglón guarda `weightKg: "1 180"`, no `1180`. Se convierte al calcular, en `toCargoItem`. Si se guardara como número:

- a medio escribir, `1 1` ya sería un error;
- lo que no se entiende, como `120 cm`, se perdería y no se podría corregir.

Por la misma razón los campos son `type="text"` y no `type="number"`: con `number`, el navegador entrega un texto vacío
cuando no entiende lo escrito.

## 4. Leer números sin adivinar

En México la coma separa miles y el punto, decimales. `parseNumber` acepta `1 180`, `1,180` y `1180.5`. En cambio `1.180`
puede ser 1 180 o 1.18, y da un error que pide corregirlo. Una medida mal leída da un plan que se ve bien y no cabe.

Las medidas se redondean hacia arriba y la carga máxima, hacia abajo: el error siempre queda del lado seguro.

## 5. `useReducer`: un estado que cambia de muchas formas

Pegar cambia a la vez los renglones, los avisos, los errores y lo que se puede deshacer. Con un `useState` para cada uno
sería fácil olvidar alguno. Con `useReducer` la pantalla dice **qué pasó** y una sola función decide **cómo queda todo**:

```ts
dispatch({ type: "paste", pieces, notices });
```

`loadReducer(state, action)` es **pura**: no cambia el estado que recibe, regresa otro. Dos cosas salen de ahí:

- **Deshacer** es guardar los renglones anteriores: nadie los modificó. Sirve para pegar, vaciar la tabla y quitar una fila.
- **Saber si el plan es viejo** es una comparación. El resultado guarda la carga con la que se calculó; si `result.load`
  ya no es el mismo objeto que `load`, algo cambió.

El reductor también pone nombre a las piezas que se pegan sin él (`pieza-1`, `pieza-2`…). `parsePaste` no puede hacerlo: solo
ve lo que se pegó, y al pegar dos veces repetiría los nombres.

## 6. Acciones como unión

```ts
type LoadAction =
  | { type: "editPiece"; key: number; change: Partial<PieceData> }
  | { type: "addRow" }
  | …
```

Dentro de `case "editPiece"`, TypeScript sabe que existen `key` y `change`. Si se agrega una acción y falta su `case`, la
función ya no regresa siempre un estado, y no compila.

## 7. `key` y `memo`: tablas de cientos de renglones

- **`key`** identifica a cada renglón. No puede ser su posición: al quitar el primero, React creería que cambiaron todos.
  Tampoco el id de la pieza, que cambia mientras se escribe. Por eso cada renglón recibe un número que no se repite.
- **`memo`** evita volver a dibujar un renglón si sus propiedades son las mismas. Funciona porque el reductor conserva los
  objetos de los renglones que no cambiaron. Con 500 renglones, escribir en uno tarda unos 16 ms.

## 8. Pedir algo no es un efecto

`useEngineVersion` consulta sola al abrir la pantalla: es un efecto. Calcular lo pide la persona, así que `optimize` es una
función que se llama desde el botón. El único efecto de `useOptimize` cancela la petición al quitar la pantalla.

Cada cálculo tiene su `AbortController`. Si se cancela o empieza otro, la respuesta vieja se descarta.

## 9. Los errores, donde se corrigen

La API contesta `items[2].weightKg`. `placeProblems` lo convierte en la celda Peso del renglón que se mandó tercero, que no
siempre es la fila 3: los renglones vacíos no se mandan. Por eso `buildInput` regresa también `rowKeys`.

El resumen recibe el foco al aparecer, para que un lector de pantalla lo lea y la página se deslice hasta él.

Dos cuidados más para quien no usa el ratón o no ve la pantalla:

- **Un botón que desaparece se lleva el foco.** «Quitar fila» lo pasa antes al botón de la fila siguiente.
- **Los avisos salen en una región `role="status"` que siempre está,** aunque vacía. Si apareciera junto con su texto, algunos
  lectores de pantalla no lo anunciarían.

## Ejercicios

1. Pega la tabla de `CS-001` y cambia el alto a `1.197`. ¿Qué dice la celda? ¿Qué línea de `numbers.ts` lo decide?
2. En `loadReducer.ts`, comenta el `case "undo"`. ¿Qué dice `pnpm lint`?
3. En `PiecesTable.tsx`, cambia `key={row.key}` por `key={index}`, escribe en la primera fila y quítala. ¿Dónde queda el
   cursor?
