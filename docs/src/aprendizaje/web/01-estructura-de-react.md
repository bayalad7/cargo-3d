# 01 — Estructura de una app de React

Este capítulo recorre `apps/web` desde que abres la página hasta que aparece la versión del motor, con el código de la
sesión 1.6.1. Para seguirlo con la app abierta, levanta la API y corre `pnpm dev`
([Levantar y detener servicios](../../desarrollo/entorno/servicios.md#la-web)).

Desde la sesión 1.6.3 la pantalla también captura la carga ([capítulo 03](03-formularios-y-estado.md)): `App.tsx` es más
grande y «Comprobar conexión» solo aparece si no hay conexión. Lo que se explica aquí sigue igual.

## 1. El viaje completo

```text
index.html ──► main.tsx ──► <App /> ──► useEngineVersion ──► api.GET("/health")
una página     arranca      dibuja la     guarda el            petición a
vacía          React        pantalla      estado               /api/health
                               ▲              │                     │
                               └── se vuelve a dibujar ◄── respuesta┘
```

| Archivo | Qué hace |
|---|---|
| `index.html` | La única página. Trae un `<div id="root">` vacío y carga `main.tsx` |
| `src/main.tsx` | Arranca React dentro de ese `div` |
| `src/App.tsx` | La pantalla: qué se ve en cada estado |
| `src/useEngineVersion.ts` | Pregunta a la API y guarda la respuesta |
| `src/api.ts` | Crea el cliente de la API con su dirección |
| `src/main.css` | Importa el sistema de diseño |
| `vite.config.ts` | Configura Vite, que sirve la web en desarrollo y la compila para publicarla |

## 2. Un componente es una función

```tsx
export function App({ api }: AppProps) {
  // …
  return <main>…</main>;
}
```

Un **componente** recibe datos y regresa lo que se debe ver. Su nombre empieza con mayúscula: `<App />` es un componente
nuestro y `<main>`, una etiqueta de HTML.

Lo que parece HTML dentro del código es **JSX**. Tres diferencias que verás aquí:

- `className` en lugar de `class`.
- Entre llaves va cualquier expresión: `{badge.label}`.
- `{condición && <p>…</p>}` dibuja el párrafo solo si la condición es verdadera. Cuidado con los números: si la condición
  es `0`, React dibuja un «0». Por eso se compara (`lista.length > 0`), no se pone el número solo.

## 3. Propiedades: lo que llega de fuera

```tsx
<Button className="self-start" onClick={recheck}>Comprobar conexión</Button>
```

`className` y `onClick` son **propiedades**; el texto de adentro llega como `children`. Los datos bajan del componente
padre al hijo, y el hijo avisa hacia arriba llamando una función: `Button` no sabe qué hace `recheck`, solo la llama.

`App` recibe `api` igual. Así las pruebas le pasan un cliente que no usa la red.

## 4. Estado: lo que cambia

```tsx
const [connection, setConnection] = useState<Connection>({ status: "checking" });
```

`useState` guarda un valor entre un dibujo y otro, y da la función para cambiarlo. Al llamar a `setConnection`, React
**vuelve a ejecutar la función del componente** y cambia en la página solo lo que quedó distinto. Nadie busca el párrafo
para reescribirlo: se describe cómo se ve cada estado.

Una variable normal no serviría. Se crea otra vez en cada dibujo, y cambiarla no avisa a React.

El tipo `Connection` es una unión:

```ts
type Connection =
  | { status: "checking" }
  | { status: "connected"; engineVersion: string }
  | { status: "offline" };
```

`engineVersion` solo existe en `connected`. Después de `connection.status === "connected"`, el compilador lo sabe y deja
leerla; sin esa comparación, no compila.

## 5. Efectos: hablar con lo que está fuera de React

Pedir datos no es dibujar, así que no va directo en el componente: se repetiría en cada dibujo. Va en `useEffect`, que
corre **después** de que la pantalla se dibujó. Este es su esqueleto, sin el tiempo límite ni la revisión de la respuesta:

```ts
useEffect(() => {
  const controller = new AbortController();
  // … pide /health con controller.signal y guarda el resultado
  return () => controller.abort();
}, [api, attempt]);
```

- **La lista del final** son las dependencias: el efecto corre al abrir la pantalla y cada vez que una cambia. El botón
  suma 1 a `attempt`, y eso basta para volver a preguntar.
- **La función que regresa** es la limpieza. React la llama antes de repetir el efecto y al quitar la pantalla. Aquí
  cancela la petición: si no, una respuesta vieja podría llegar tarde y tapar la nueva.

**Trampa:** las dependencias se comparan por identidad. Un objeto creado dentro del componente es otro en cada dibujo,
aunque se vea igual, y el efecto correría sin parar. Por eso el cliente se crea una sola vez, en `api.ts`.

## 6. Un hook propio

`useEngineVersion` junta el estado y el efecto en una función. `App` solo recibe el resultado:

```ts
const { connection, recheck } = useEngineVersion(api);
```

Las funciones que empiezan con `use` son **hooks**. Se llaman siempre en el mismo orden, en la parte de arriba del
componente y nunca dentro de un `if` o un ciclo: React reconoce cada `useState` por el orden en que se llama.

## 7. Por qué se ven dos peticiones

Con `pnpm dev`, la pestaña de red del navegador muestra dos peticiones a `/api/health`: una cancelada y otra con 200. Es
`StrictMode`, que en desarrollo monta, desmonta y vuelve a montar cada componente para descubrir efectos sin limpieza. En
la versión publicada solo hay una.

## 8. Cómo llega la petición a la API

```text
navegador ──► http://localhost:5173/api/health ──► Vite ──► http://localhost:8090/health
```

El navegador no deja que una página lea respuestas de otro **origen** (protocolo + servidor + puerto) si ese servidor no
lo permite; esa regla se llama CORS. Vite evita el problema: para el navegador, todo viene del puerto 5173
([ADR-0031](../../adr/0031-estructura-de-la-web.md)).

La dirección sale de `VITE_API_URL`, en el `.env` de la raíz. Dos reglas de Vite:

- **Solo llegan al navegador las variables que empiezan con `VITE_`.** Todo lo que llega es público: nunca va ahí una
  contraseña.
- **Se escriben dentro del código al compilar.** Cambiar la variable obliga a compilar otra vez.

## 9. Los tipos no revisan la red

`data.engineVersion` tiene tipo `string` porque lo dice el contrato, pero los tipos desaparecen al ejecutar. Si otro
programa ocupa el puerto de la API, puede contestar 200 con otro JSON. No es un caso inventado: pasó al probar esta
sesión. Por eso el hook comprueba `typeof engineVersion === "string"` antes de decir «Conectado».

## 10. Probar una pantalla

```tsx
render(<App api={api} />);
expect(await screen.findByText("0.2.0")).toBeTruthy();
```

- `render` dibuja en **jsdom**, una página simulada dentro de Node: no hay navegador ni se ve nada.
- `getBy…` busca algo que ya está y falla si no lo encuentra. `findBy…` espera a que aparezca. `queryBy…` da `null` si no
  está, y sirve para comprobar que algo **no** se ve.
- Se busca como lo haría una persona: por el texto o por el tipo de elemento (`getByRole("button", { name: … })`). Así la
  prueba no se rompe al cambiar clases o etiquetas internas.

## Ejercicios

1. Detén la API, oprime «Comprobar conexión» y mira la petición en la pestaña de red. ¿Qué estado HTTP da Vite?
2. En `useEngineVersion.ts`, quita `attempt` de la lista de dependencias y corre `pnpm --filter @cargo-3d/web test`.
   ¿Qué pruebas fallan y por qué? Regrésalo después.
3. Agrega a la pantalla la hora de la última comprobación. ¿Qué forma de `Connection` tiene que guardarla?
