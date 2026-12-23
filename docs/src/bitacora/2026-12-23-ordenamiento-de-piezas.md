# 23 dic 2026 · Ordenamiento de piezas

**Sesión:** 1.3.2 · **Área:** motor, docs

## Qué se hizo

- **`backend/internal/engine/units.go`** (todo interno, nada exportado):
  - `unit`: una unidad de una pieza, con una copia de la `CargoItem` y su número (0, 1, 2…);
  - `expandUnits`: convierte cada pieza en sus unidades, en el orden de la entrada;
  - `unitOrder`: tipo función para las estrategias de orden;
  - `byVolume`, `byBaseArea` y `byWeight`, de mayor a menor, con desempate por id de la pieza y número de unidad
    (`tieBreak`);
  - `sortUnits`: ordena con `slices.SortFunc`; con una estrategia `nil` deja el orden de la entrada.
- **`units_test.go`**: 7 pruebas de tabla (expansión de cantidades, datos que conserva cada unidad, orden de cada
  estrategia con piezas donde las tres claves dan órdenes distintos, desempate, determinismo con la entrada al revés y
  rotada, lista vacía y estrategia `nil`). Se comprobó que detectan el error: en una copia del backend fuera del
  repo se quitó el desempate y fallaron justo las dos pruebas que debían fallar.
- **Capítulo 05b de la guía de Go** (`aprendizaje/go/05b-funciones-como-valores.md`): funciones como valores, tipos
  función, funciones anónimas y closures, `slices.SortFunc`, `cmp.Compare`, `cmp.Or` y `range` sobre un entero. Cada
  afirmación se probó con un programa aparte (Go 1.27): llamar una función `nil` detiene el programa, dos funciones no
  se comparan entre sí, `cmp.Or` calcula todos sus argumentos y el texto se compara por bytes (`"B"` antes que `"a"`).
  Enlazado en `SUMMARY.md` y en la ruta y la tabla de ideas de `00-introduccion.md`.
- **Concepto `puntos-extremos.md` §3:** decía `SortStableFunc`; ahora dice `SortFunc` y explica por qué no hace falta
  un orden estable (nunca empatan dos unidades distintas).
- **Revisión (`/revisar`):** cuatro hallazgos menores, todos corregidos:
  - el tope de ejemplo de P-034 (5 000) contradecía el máximo de `quantity` (10 000);
  - el capítulo llamaba «closure» a funciones anónimas que no encierran variables;
  - la etiqueta de las pruebas solo servía con números de un dígito (ahora `strconv.FormatInt` y un caso con 12
    unidades);
  - la estrategia `nil` falla en silencio: el prompt de la 1.3.3 pide una prueba de que ninguna variante la trae.

## Decisiones

- La unidad guarda una **copia** de la pieza y no un puntero (evita la trampa del puntero a un elemento de un slice;
  el costo se mide en la 1.4.4, P-030).
- **`SortFunc` y no `SortStableFunc`**: el desempate es total porque la validación rechaza ids repetidos.
- Una estrategia `nil` no detiene el motor; deja el orden de la entrada.
- Sin ADR nuevo: sigue lo decidido en el ADR-0025.

## Verificación

- `gofmt -l backend` sin salida; `go vet ./backend/...` y `go test ./backend/...` sin errores.
- `mdbook build docs` sin errores.
- No cambió el contrato ni la API.

## Pendientes

- P-034 (nuevo, antes de la 1.5.1): tope al número total de unidades de una entrada; sin él, 1 000 piezas con 10 000
  unidades serían más de 1 GB al expandir.
- Siguen agendados P-026 (1.3.3) y P-030 (1.4.4).
