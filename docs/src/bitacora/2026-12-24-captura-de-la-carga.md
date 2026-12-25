# 24 dic 2026 · Captura de la carga y cálculo

**Sesión:** 1.6.3 · **Área:** web, ui, docs

## Qué se hizo

- **`apps/web`:** elegir el equipo del catálogo y su carga máxima, capturar piezas en una tabla o pegarlas desde Excel,
  «Calcular plan» contra `POST /plans/optimize` (con cancelar), errores 400 marcados en su celda y el plan con métricas,
  visor 3D y lista de piezas.
- **Sistema de diseño:** `TextField`, `SelectField` y las clases de campo, casilla y tabla en `packages/ui`. Quedan solo en
  código: no se tocó el artefacto de Voxa en claude.ai, como se acordó en el plan (P-055).
- **Visor:** se exporta `pieceColor` para que la lista use el mismo color que el dibujo.
- **Turbo:** las entradas del build incluyen `contracts/**`, porque la web lee el catálogo de ahí.
- **Revisión (`/revisar`):** sin bloqueantes; tres importantes y seis menores, los nueve corregidos:
  los refrigerados podían pasar la línea roja; el pegado suponía orden y unidades sin avisar; se aceptaba una carga máxima
  mayor que la del equipo; nombres repetidos al pegar dos veces; un pegado fallido borraba el deshacer; la zona de avisos
  no se anunciaba a lectores de pantalla; «Quitar fila» no se podía deshacer y perdía el foco; la plataforma «48' / 53'»
  no decía qué largo usaba; y los equipos abiertos se detectaban por el texto del id.
- **Documentación:** [ADR-0033](../adr/0033-captura-de-la-carga.md), guía
  [Formularios y estado](../aprendizaje/web/03-formularios-y-estado.md) y el sistema de diseño.

## Decisiones

- ADR-0033: la web convierte el catálogo; lo ambiguo no se adivina y lo que se supone se avisa; la web solo revisa que los
  datos se puedan leer, más el tope de carga del catálogo; el estado vive en un `useReducer`.
- En refrigerados el alto útil es el menor entre el techo y la línea roja de carga.

## Verificación

- `gofmt -l backend` sin salida; `go vet ./backend/...`, `go test ./backend/...`, `pnpm lint` y `pnpm test` (373 pruebas,
  147 de la web) sin errores; `mdbook build docs` y la compilación de la web, bien (con el aviso de Vite por el tamaño,
  P-053).
- En Firefox sin ventana con la API real, con herramientas temporales fuera del repo: antes de la revisión, los casos
  CS-001, 006, 007, 011, 022 y 025 dieron las piezas colocadas y los motivos esperados; después, las correcciones 1 a 7.
- «Terminada cuando»: cumplido solo con un pegado simulado. Falta probarlo con Excel real (P-052).

## Pendientes

P-052, P-053, P-054, P-055, P-056, P-057 y P-058 nuevos.
