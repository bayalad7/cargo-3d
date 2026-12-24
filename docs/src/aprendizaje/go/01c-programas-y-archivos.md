# 01c — Un programa de línea de comandos: opciones, archivos y azar

`backend/cmd/plans` es el segundo programa del backend. No es un servidor: lee archivos, corre el motor, escribe otros
archivos y termina. Aquí están las ideas de Go que usa, con su código.

## 1. Dos programas en el mismo módulo

Cada carpeta con `package main` y `func main()` produce un binario con el nombre de la carpeta: `cmd/api` da `api` y
`cmd/plans` da `plans`. Los dos importan el mismo motor, `internal/engine`.

`main` hace lo mínimo: lee las opciones y llama a `run`, que regresa un error.

```go
if err := run(opts, os.Stdout); err != nil {
	fmt.Fprintln(os.Stderr, "error:", err)
	os.Exit(1)
}
```

- **Código de salida.** Un programa termina con 0 si todo salió bien. `pnpm bank` y la CI solo miran ese número.
- **`os.Exit` no corre los `defer`.** Por eso solo aparece en `main`, donde no hay ninguno pendiente.
- **`run` se puede probar.** Una prueba no puede llamar a `main`, porque `os.Exit` terminaría también la prueba.

## 2. Opciones con `flag`

```go
flag.IntVar(&opts.random, "random", 8000, "cuántas entradas al azar crear")
flag.Parse()
```

`IntVar` recibe un puntero ([capítulo 06](06-punteros.md)), el nombre, el valor por omisión y la ayuda. Nada se lee
hasta `flag.Parse()`. `go run ./backend/cmd/plans -h` muestra todas las opciones.

## 3. Leer un archivo línea por línea

Los fixtures BR son archivos `.jsonl`: un JSON completo por línea. `bufio.Scanner` los recorre:

```go
scanner := bufio.NewScanner(file)
scanner.Buffer(nil, maxLineBytes)
for scanner.Scan() {
	cases = append(cases, bankCase{ /* … */ data: bytes.Clone(scanner.Bytes())})
}
if err := scanner.Err(); err != nil {
	return nil, err
}
```

Las tres trampas, probadas con un programa aparte:

| Si falta | Qué pasa |
|---|---|
| `scanner.Buffer` | Una línea de más de 64 KiB detiene la lectura. Con tres líneas y la segunda de 70 000 bytes, solo leyó la primera |
| `scanner.Err()` | `Scan` regresa `false` igual al terminar que al fallar: el archivo cortado parece completo |
| `bytes.Clone` | `Bytes` regresa memoria que se reutiliza. De 3 000 líneas guardadas sin copiar, 2 628 terminaron con el texto de otra |

La última es la misma idea del [capítulo 05](05-slices-maps-y-ciclos.md): un slice comparte su arreglo de fondo.

## 4. Escribir un archivo sin perder errores

```go
func writeLines[T any](path string, values []T) (err error) {
	file, err := os.Create(path)
	// …
	defer func() {
		err = errors.Join(err, file.Close())
	}()
	writer := bufio.NewWriter(file)
	// …
	return writer.Flush()
}
```

- **`Close` puede fallar al escribir**, por ejemplo con el disco lleno. Un `defer file.Close()` solo tira ese error y la
  función regresa `nil`. La función del `defer` corre después del `return` y puede cambiar el resultado **porque tiene
  nombre** (`err`). `errors.Join` ignora los `nil`.
- **`Flush` manda al disco lo que falta.** `bufio.Writer` junta lo escrito en memoria; sin `Flush`, el final del archivo
  se pierde sin ningún error.
- **`[T any]`** es un parámetro de tipo: la misma función guarda `[]engine.EngineInput` y `[]planRecord`.

## 5. Azar que se puede repetir

```go
rng := rand.New(rand.NewPCG(seed, uint64(n)))
```

Una prueba al azar que falla no sirve si no se puede repetir. `rand.NewPCG` da siempre la misma secuencia con las mismas
dos semillas; las funciones sueltas del paquete, como `rand.IntN`, dan otra en cada corrida.

La cantidad también importa: un error del motor salía en 11 de 24 000 entradas, y con 300 no se vio.

La segunda semilla es el número de la entrada. Así la entrada 137 es la misma aunque se pidan 200 o 1 000.

El azar solo prueba lo que de verdad genera. `TestRandomBankCoversTheHardSituations` cuenta cuántas veces sale cada
situación (puertas, márgenes, piezas no apilables, cada motivo) en las primeras 300 y falla si alguna casi no aparece.

## Dónde verlo en el código

| Idea | Lugar |
|---|---|
| `main` mínimo, `flag` y código de salida | `main` en `backend/cmd/plans/main.go` |
| Escribir con `Close` y `Flush` revisados | `writeLines` en `main.go` |
| `bufio.Scanner` | `readCases` en `bank.go` |
| Azar repetible | `randomInput` en `random.go` |
| Carpeta temporal en una prueba (`t.TempDir`) | `smallBank` en `plans_test.go` |

## Ejercicio

1. Corre `pnpm bank` y abre `build/bank/random.jsonl`: cada línea es una entrada completa.
2. Corre `go run ./backend/cmd/plans -seed 2` y después `pnpm --filter @cargo-3d/validator bank`. Son otras 8 000
   entradas; también deben pasar.
3. Quita el `writer.Flush()` de `writeLines`, corre `go test ./backend/cmd/plans` y mira qué falla. Vuelve a ponerlo.
