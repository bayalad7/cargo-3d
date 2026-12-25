# 04 — Fallas y accesibilidad

Este capítulo explica qué hace la web cuando algo sale mal, y cómo se usa sin ratón o sin ver la pantalla. El código es de la
sesión 1.6.4.

## 1. Cada falla en su lugar

| Qué falla | Quién lo atiende | Qué se ve |
|---|---|---|
| Un dato que no se entiende | `buildInput` | La celda marcada |
| Un dato que la API rechaza | `placeProblems` | La celda marcada |
| No contesta la API, o contesta otro servidor | `useOptimize` | «No hay conexión con el servidor» |
| El plan rompe una regla o llega incompleto | `checkPlan` | «No uses este plan para cargar» |
| Un componente falla al dibujarse | `ErrorBoundary` | Un aviso en ese lugar; lo demás sigue |

En todas, lo capturado se queda, salvo que falle la captura misma.

## 2. Los tipos no revisan lo que llega de la red

El cliente de la API dice que la respuesta es un `LoadPlan`. Es lo que **promete** el contrato: los tipos se borran al
compilar y nadie comprueba el JSON. Por eso `checkPlan` recibe el plan como `unknown`:

```ts
export function checkPlan(input: EngineInput, plan: unknown): PlanCheck
```

Con `unknown`, TypeScript no deja leer nada hasta comprobarlo. Quien comprueba es el
[validador](../../conceptos/validador.md), que aplica el contrato completo y las reglas físicas. Su respuesta se resume en dos
datos:

- **`issues`**: los problemas. Vacía si el plan es válido.
- **`drawable`**: si se puede leer sin tropezar. `PlanResult` no toca `plan` cuando es falso.

## 3. Barreras de errores

Si un componente lanza un error al dibujarse y nadie lo detiene, React quita **toda** la página, con las piezas capturadas.
`ErrorBoundary` lo detiene:

```tsx
<ErrorBoundary resetKey={plan} fallback={<p>No se pudo mostrar la vista 3D…</p>}>
  <PlanViewer input={input} plan={plan} />
</ErrorBoundary>
```

- Es una **clase** porque React no ofrece esto en funciones. `getDerivedStateFromError` corre cuando un hijo falla y dice el
  nuevo estado; con él, `render` muestra el `fallback`.
- **`resetKey`** da otra oportunidad: al llegar otro plan se vuelve a intentar.
- **No atrapa** los errores de un clic ni de una petición. Esos no ocurren al dibujar, y se manejan con `try` donde pasan.

Hay cuatro, una dentro de otra: el dibujo 3D, los detalles del plan, el resultado y toda la aplicación. Cada una salva lo que
queda afuera. Por eso la alerta del validador está afuera de la de los detalles: un plan malo es el que más puede fallar al
dibujarse. En la última ya no queda captura que salvar; solo evita la página en blanco.

### El visor llega aparte

Three.js pesa más que el resto de la web junta, así que no va en el archivo que abre la página. `import()`, con paréntesis, le
dice a Vite que ponga ese módulo en **otro** archivo y regresa una promesa que lo descarga:

```tsx
viewer = import("@cargo-3d/viewer-3d"); // viewer.tsx, loadViewer
const { LoadPlanViewer } = use(viewer); // viewer.tsx, PlanViewer
```

- **Un solo `import` normal lo echa a perder:** si otro archivo de la web importa el paquete completo, Three.js regresa al
  archivo principal sin ningún aviso. Una prueba de `viewer.test.tsx` lo revisa. Los formatos se importan de
  `@cargo-3d/viewer-3d/light`.
- **`use`** lee una promesa al dibujar. Mientras no termina, `Suspense` muestra «Cargando la vista 3D…»; si falla, lanza el
  error y lo atrapa la barrera.
- **`React.lazy` no sirve aquí:** recuerda la primera falla para siempre. Con la red del patio, un corte de un segundo dejaría
  sin vista 3D hasta recargar, y recargar borra la captura. `loadViewer` lo intenta de nuevo en cada cálculo.
- **A `use` se le da siempre la misma promesa,** guardada fuera del componente. `use(import(…))` crea una nueva en cada dibujo:
  tras una falla, cada dibujo pediría el archivo otra vez. Además, si la promesa tarda, React puede no terminar: en una prueba,
  con un módulo ya cargado terminó, y con una promesa de 50 ms seguía esperando después de 600.
- **Una versión nueva cambia el nombre del archivo.** Quien tenía la página abierta pide uno que quizá ya no existe, y volver a
  calcular no lo arregla: por eso el aviso también dice que recargue.

## 4. No perder el foco

El **foco** es dónde está quien usa el teclado. Si su botón desaparece, el foco vuelve al inicio de la página.

- «Cancelar» lo regresa a «Calcular plan», y «Comprobar conexión» lo pasa a la píldora.
- «Calcular plan» usa `aria-disabled` y no `disabled` mientras calcula: un botón con `disabled` no puede tener el foco. A
  cambio, el botón sigue recibiendo clics, y `calculate` los ignora.

## 5. Que se escuche lo que cambia

- **`role="status"`** anuncia sin interrumpir: «Calculando». La región está siempre, aunque vacía; si apareciera junto con su
  texto, algunos lectores no la anunciarían.
- **`role="alert"`** interrumpe: es para un plan que no se debe usar.
- **`tabIndex={0}`** en una zona que se desliza permite moverla con las flechas. Sin él, en una pantalla angosta, quien usa el
  teclado no llega a la última columna.

## 6. Qué revisa una herramienta y qué no

`axe-core` encuentra HTML mal armado y contraste bajo. Aquí encontró que las métricas usaban una `<dl>` con íconos adentro, que
no se permite, y los lectores perdían la lista. No sabe si un texto se entiende ni si el orden tiene sentido: para eso hay que
usar la pantalla con teclado y con un lector.

## Ejercicios

1. En `PlanResult.tsx`, escribe `throw new Error("prueba")` al inicio de `PlanDetails` y calcula. ¿Qué queda en pantalla? ¿Y
   si quitas las barreras de `PlanResult.tsx`, `App.tsx` y `main.tsx`?
2. Recorre la pantalla solo con Tab, Enter y las flechas: pega, calcula y cancela.
3. Apaga la API y calcula. ¿Qué dice la píldora? Enciéndela y calcula otra vez.
