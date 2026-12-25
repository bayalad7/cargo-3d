# ADR-0031: Estructura de la web, conexión con la API y pruebas de pantallas

- **Estado:** Aceptado
- **Fecha:** 2026-12-24

## Contexto

`apps/web` nace en el sprint 1.6. El ADR-0003 ya eligió React con Vite y el ADR-0014 el sistema de diseño. Faltaba decidir
cómo encuentra la web a la API, cómo se evita el bloqueo del navegador entre orígenes distintos (CORS: la web está en el
puerto 5173 y la API en el 8090) y con qué se prueban las pantallas.

## Decisión

1. **`VITE_API_URL` dice dónde está la API;** si falta, es `/api`. Se lee del `.env` de la raíz, el único del repo.
2. **En desarrollo, Vite reenvía `/api` a la API** (`vite.config.ts`), en el puerto `API_PORT` del mismo `.env`. El
   navegador solo habla con Vite y el backend no cambia.
3. **La web se prueba con Testing Library y jsdom**, sobre Vitest (ADR-0026). Las pruebas buscan lo que ve la persona
   (textos, botones, títulos) y usan un cliente de la API sin red.
4. **El cliente de la API le llega a la pantalla como propiedad.** `main.tsx` pone el real y las pruebas, uno falso.

Testing Library y jsdom son dependencias de desarrollo: no llegan a la aplicación.

## Alternativas consideradas

| Opción | A favor | En contra |
|---|---|---|
| **Proxy de Vite (elegida)** | No toca el backend; el navegador ve un solo origen | Solo existe en desarrollo |
| CORS en la API desde ahora | Serviría también en producción | Hay que decidir qué orígenes se permiten antes de saber dónde se publica |
| **Testing Library con jsdom (elegida)** | Rápida; corre en la CI sin navegador | jsdom no dibuja: no detecta errores de aspecto ni de 3D |
| Pruebas en un navegador (Playwright) | Prueba la página real | Más lenta, y hay que instalar navegadores en la CI |
| Probar solo funciones, sin pantallas | Ninguna dependencia nueva | La captura de piezas (1.6.3) quedaría sin pruebas |

## Consecuencias

- **Positivas:** la web se levanta con `pnpm dev`, sin configurar nada, y sus pruebas corren en la CI con `pnpm test`.
- **Negativas / costos:** la web publicada no tendrá proxy. En la sesión 2.6.1 hay que elegir entre CORS y un mismo dominio para la
  web y la API (P-048). El aspecto se revisa a mano en el navegador.
- **Qué tendríamos que hacer para revertirla:** apuntar `VITE_API_URL` directo a la API y permitir ese origen en Go; las
  pruebas solo dependen de Testing Library dentro de `apps/web/test`.
