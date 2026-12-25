# ADR-0033: Captura de la carga en la web

- **Estado:** Aceptado
- **Fecha:** 2026-12-24

## Contexto

La web tiene que convertir lo que la persona captura en la entrada del motor. Faltaba decidir de dónde sale el equipo, qué
se acepta al pegar desde Excel, quién revisa los datos y cómo se guarda el estado (sesión 1.6.3).

## Decisión

1. **La web convierte el catálogo.** `equipment.ts` lee `contracts/equipment.json` y arma el equipo del contrato. Los que no
   tienen todas sus medidas interiores salen deshabilitados, con la razón. En los refrigerados, el alto llega a la línea
   roja de carga si es más baja que el techo; si no se conoce, se avisa.
2. **La carga máxima se puede editar.** Se llena con la del catálogo. Hay equipos sin ese dato, y en carretera la NOM-012
   puede permitir menos. No puede pasar de la del catálogo.
3. **Al pegar, las columnas se buscan por su encabezado;** sin encabezados, se usa el orden de la tabla. Todo lo que se
   ignora, se ajusta o se supone se avisa: también el orden de las columnas y los milímetros, si la tabla no los dice.
4. **Lo ambiguo no se adivina.** `1.180`, `1180,5`, `120 cm` y una columna en libras son errores. Un giro que no se entiende
   queda en la opción más segura, con aviso.
5. **La web solo revisa que los datos se puedan leer; los límites los revisa la API.** Los problemas del 400 se muestran en
   su celda. La excepción es la carga máxima del catálogo, que la API no conoce.
6. **El estado vive en un `useReducer`,** sin librerías de estado ni de formularios.

## Alternativas consideradas

| Opción | A favor | En contra |
|---|---|---|
| **Catálogo dentro de la web (elegida)** | Funciona ya; una sola fuente, `contracts/` | Cambiar un equipo obliga a publicar la web |
| Un endpoint de catálogo | La web no se vuelve a publicar | No hay base de datos hasta el sprint 2.3 |
| **Rechazar lo ambiguo (elegida)** | Una medida nunca se lee mal en silencio | Alguna vez hay que corregir un dato que parecía claro |
| Adivinar el formato por la mayoría de las celdas | Menos correcciones | Un error de mil veces en una medida es difícil de notar |
| **Límites solo en la API (elegida)** | Una sola copia de las reglas | Esos errores aparecen al calcular, no al escribir |
| Librería de formularios o de tablas | Validación y edición ya hechas | Otra dependencia para una sola pantalla |

## Consecuencias

- **Positivas:** las tablas de los casos simulados se pueden pegar tal cual, y las pruebas las comparan con sus fixtures.
- **Negativas / costos:** todavía no se capturan el margen de sobredimensión ni un equipo con medidas propias, así que
  algunos casos no se pueden reproducir en la web. El visor y Three.js van en el mismo archivo que la captura: 347 kB
  comprimidos.
- **Qué tendríamos que hacer para revertirla:** si el catálogo pasa a la API, cambia solo `equipment.ts`.
