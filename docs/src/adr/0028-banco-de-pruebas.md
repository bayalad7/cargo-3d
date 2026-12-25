# ADR-0028: Banco de pruebas del motor

- **Estado:** Aceptado
- **Fecha:** 2026-12-24

## Contexto

El criterio de la fase 1 pide que el validador no encuentre errores en ningún plan del banco de pruebas. Hace falta
correr el motor (Go) y el validador (TypeScript) sobre los casos simulados, las 1 500 instancias académicas BR1 a BR15 y
entradas al azar (P-036), y que cualquier error detenga la CI.

Medido antes de decidir: el motor resuelve las 1 500 instancias en 11 s, una tras otra, y el validador las revisa en
1,4 s. No hace falta tomar una muestra ni correr en paralelo.

## Decisión

1. **Dos pasos unidos por un archivo.** `backend/cmd/plans` corre el motor y guarda los planes en
   `build/bank/plans.jsonl`; `packages/validator/bank` los revisa. `pnpm bank` corre los dos.
2. **El validador lee la entrada original.** El motor solo dice de qué archivo y línea salió cada plan. Si leyera mal un
   campo, una copia de la entrada escrita por él escondería el error.
3. **Cada lado tiene su propia lista de entradas.** Que falte un plan, que sobre o que un grupo esté vacío es un error.
4. **Un archivo `.jsonl` por conjunto BR,** con una entrada por línea, y subidos a git. Son 6,6 MB en 15 archivos.
5. **Peso simulado en BR:** 1 kg por pieza y 200 000 kg de límite. Las instancias no traen peso y así solo limita el
   espacio.
6. **8 000 entradas al azar con semilla fija.** Se crean en cada corrida y no se suben. Empezaron siendo 300, y con ellas
   no se vio un error real del motor (abajo).
7. **La CI corre el banco completo** en cada push, junto con las pruebas y los tipos de TypeScript, que hasta ahora no
   se revisaban ahí. `release.yml` lo repite antes de publicar.

## Alternativas consideradas

| Opción | A favor | En contra |
|---|---|---|
| **Un `.jsonl` por conjunto (elegida)** | 15 archivos; un cambio de versión del contrato toca 15 | Se lee peor a simple vista |
| Un `.json` por problema | Fácil de abrir | 1 500 archivos y 12 MB; un cambio de versión los toca todos |
| No subir las BR y convertirlas en cada corrida | Nada en git | La CI tendría que descargarlas de sitios ajenos |
| Que Go llame al validador, o al revés | Un solo paso | Une dos programas que deben ser independientes |
| Inventar pesos realistas para BR | Prueba el límite de peso | Las ocupaciones ya no se podrían comparar con las publicadas; el peso lo prueban los casos y el azar |
| Entradas con otra semilla en cada corrida | Explora más | Un push podría fallar por algo que no cambió |

## Consecuencias

- **Un error encontrado el primer día:** el motor metía una pieza no apilable justo debajo de otra ya colocada, que
  quedaba apoyada en ella. Salió en 11 de 24 000 entradas al azar (tres semillas) y en ningún caso ni instancia BR.
  Corregido en `packer.valid`; los planes de los casos y de BR no cambiaron.
- **Positivas:** 9 536 planes revisados en unos 17 s (22 s desde la sesión 1.4.4, con cuatro variantes). Se comprobó que el banco falla con diez errores puestos a
  propósito en el motor: traslape, flotar, no apilable, peso (dos), puerta, sobredimensión, giros, coordenadas y volumen.
- **Negativas / costos:** el repo crece 6,6 MB (unos 0,5 MB comprimidos). Al cambiar `schemaVersion` hay que volver a
  correr `scripts/banco/convert-br.mjs`, que necesita los originales en `docs/datos/br/`.
- **Lo que no detecta:** un plan válido pero malo. La ocupación se mide en la sesión 1.4.4.
- **Qué tendríamos que hacer para revertirla:** quitar el paso «Banco de pruebas» del job `bank` de `ci.yml`, la línea
  `pnpm bank` de `release.yml` y el script de pnpm. El resto del job se queda: revisa los tipos, las pruebas de TypeScript
  y el build de la web. El motor y el validador no dependen del banco.
