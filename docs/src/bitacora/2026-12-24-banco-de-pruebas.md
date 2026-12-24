# 24 dic 2026 · Banco de pruebas con instancias BR

**Sesión:** 1.4.3 · **Área:** motor, infra, docs

## Qué se hizo

- **Instancias BR** (descargadas el 23, antes de la sesión): BR1 a BR10 de la OR-Library y BR11 a BR15 de
  `Oscar-Oliveira/OR-Datasets`, en `docs/datos/br/`.
- **1 500 fixtures** en `engine/fixtures/br/`, un `.jsonl` por conjunto, con sus licencias, convertidos con
  `scripts/banco/convert-br.mjs`.
- **Banco de pruebas, `pnpm bank`:** `backend/cmd/plans` corre el motor sobre los 36 casos, las BR y 8 000 entradas al
  azar; `packages/validator/bank` revisa cada plan contra su entrada original.
- **Error del motor corregido:** una pieza no apilable podía entrar justo debajo de otra ya colocada, que quedaba
  apoyada en ella. Lo encontraron las entradas al azar: 11 planes de 24 000 (tres semillas). Los planes de los casos y
  de las BR no cambiaron.
- **CI y publicación:** job `bank` en `ci.yml` (tipos, pruebas de TypeScript y banco) y los mismos pasos en
  `release.yml`.
- **Documentación:** ADR-0028, capítulo 01c de la guía, formato y conversión en `engine/fixtures/README.md`, regla 5 de
  `conceptos/puntos-extremos.md`, ADR-0013 y 0025, guía de commits y README.
- **Revisión (`/revisar`):** sin hallazgos bloqueantes; dos importantes y tres menores, todos corregidos.

## Decisiones

- ADR-0028: un `.jsonl` por conjunto BR, subido a git; peso simulado en BR (1 kg por pieza, límite de 200 000 kg); el
  validador lee la entrada original y no una copia del motor; la CI corre el banco completo.
- Las entradas al azar subieron de 300 a 8 000, porque con 300 no salía el error del motor.

## Verificación

- `gofmt -l backend` sin salida; `go vet ./backend/...` y `go test ./backend/...` sin errores (antes, también con
  `-race`).
- `pnpm test` (2 de tipos y 136 del validador) y `pnpm lint` sin errores; `mdbook build docs` compila.
- `pnpm bank`: 9 536 planes, todos pasan el validador.
- Con herramientas temporales, fuera del repo: la conversión de las 1 500 BR coincide con una segunda conversión hecha
  aparte; el banco detectó diez errores metidos a propósito en copias del motor; una copia limpia del repo pasó los
  pasos del job nuevo.
- El job `bank` todavía no corre en GitHub y `release.yml` solo se revisó como YAML (P-038).
- «Terminada cuando»: todos los planes del banco pasan el validador. Cumplido.

## Pendientes

P-036 cerrado. P-038 nuevo.
