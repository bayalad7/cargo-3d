# 25 dic 2026 · Cierre de la fase 1

**Sesión:** 1.7.3, segunda parte · **Área:** docs

## Qué se hizo

- Benjamín probó la web compilada en su iPhone, por el wifi local, y en Safari de la Mac.
- Se midió el primer cálculo del CS-001 en un Chrome frenado para parecerse a un celular.
- Se revisó el criterio de terminado de la fase 1 y se actualizaron la [hoja de ruta](../plan.md), la introducción, el
  README y el «Estado» de `CLAUDE.md`.

## Decisiones

**La fase 1 está terminada:**

| Punto | ¿Cumplido? | Evidencia |
|---|---|---|
| 1. Un caso en menos de 2 s, desde un celular por wifi | Sí | iPhone por wifi: todo bien, a ojo y sin cronómetro. En Chrome frenado, entre 465 y 756 ms |
| 2. El validador no encuentra errores en el banco | Sí | `pnpm bank` del mismo día: 9 536 planes sin errores |
| 3. Ocupación en BR medida y casos con su resultado | Sí | Media de 79,83 % en 1 500 instancias, igual que la línea base; `TestOptimizeMatchesCaseFixtures` pasa con los 36 fixtures |

El detalle de los puntos 2 y 3 está en el [cierre del sprint 1.7](2026-12-25-demo-en-pausa.md); después de esa revisión no
cambió código.

## Verificación

- **Chrome frenado:** sin ventana, procesador 4 veces más lento, red de 20 Mbps con 20 ms de espera, pantalla de celular y sin
  caché. Desde el toque en «Calcular plan» hasta el último dibujo del visor, con su descarga incluida: 756, 466, 465, 465 y
  480 ms. Es una simulación, no un iPhone; se hizo con una herramienta temporal fuera del repo (P-061).
- `mdbook build docs` y `git diff --check` sin errores.
- La medición con internet se hace al publicar (sesión 2.6.1, P-068).

## Pendientes

P-066 cerrado. Para la siguiente sesión (1.7.4): P-040.
