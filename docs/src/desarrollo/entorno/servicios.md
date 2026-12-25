# Levantar y detener servicios

Los servicios del proyecto corren en Docker, en un solo grupo llamado `cargo-3d`:

| Contenedor | Imagen | Puerto en tu computadora | Cuándo corre |
|---|---|---|---|
| `cargo-3d-db-1` | `postgres:19` | `127.0.0.1:5433` | Siempre que trabajes con datos |
| `cargo-3d-api-1` | `cargo-3d-api` (se construye del `backend/Dockerfile`) | `127.0.0.1:8090` | Solo con `--profile api` |

Requisito: haber copiado `.env.example` a `.env` ([Instalación del entorno](instalacion.md#3-docker)). Los scripts lo
hacen solos si falta. Con `docker compose` directo y sin `.env`, el contenedor de PostgreSQL arranca y se detiene, porque
la contraseña queda vacía sin `POSTGRES_HOST_AUTH_METHOD=trust` (ADR-0024); el motivo se ve con
`docker compose logs db`.
Para ver los datos de PostgreSQL con pgAdmin o `psql`: [Base de datos](base-de-datos.md).

## Día a día: el script

Mientras programas el backend, PostgreSQL corre en Docker y la API con `go run` (recompila en segundos y se
depura desde el editor). **Un script lo hace todo:** abre Docker si está cerrado, crea `.env` si falta, apaga
el contenedor de la API, levanta PostgreSQL, espera a que esté listo y corre la API; al detenerla con `Ctrl+C`,
apaga PostgreSQL.

| Cómo | Windows | macOS / Linux |
| --- | --- | --- |
| VS Code | `Ctrl+Shift+B` (tarea "Levantar servicios") | `Cmd+Shift+B` / `Ctrl+Shift+B` |
| Doble clic | `scripts\servicios\levantar.cmd` | `scripts/servicios/levantar.command` (Finder) |
| Terminal | `.\scripts\servicios\levantar.ps1` | `./scripts/servicios/levantar.sh` |
| Dejar PostgreSQL encendido al salir | `levantar.ps1 -DejarDb` | `levantar.sh --dejar-db` |
| Apagar todo | `detener.ps1` / `detener.cmd` o la tarea "Detener servicios" | `detener.sh` / `detener.command` |

En macOS, la primera vez que hagas doble clic en un `.command`, macOS puede pedir permiso:
clic derecho → **Abrir**.

> **Para usar pgAdmin** mientras programas, levanta con `--dejar-db` (o `docker compose up -d db`):
> así PostgreSQL sigue encendido aunque detengas la API.

Lo que hace el script por dentro:

- `docker compose up -d db` levanta solo PostgreSQL (el mismo contenedor `cargo-3d-db-1`, no uno nuevo)
  y la API se corre con `go run ./backend/cmd/api`.
- No mezcles las dos formas al mismo tiempo: `go run` y el contenedor de la API usan el puerto 8090.
  Antes de `go run`, apaga el grupo con `docker compose --profile api down`.
- Las dos formas usan el mismo volumen `cargo-3d_db-data`: la base de datos es la misma.

## La web

Con la API levantada, en **otra** terminal desde la raíz del repo:

```bash
pnpm install   # la primera vez y cuando cambien las dependencias
pnpm dev       # http://localhost:5173 (Ctrl+C para detener)
```

- La página se actualiza sola al guardar un archivo.
- Vite reenvía `/api` a la API, en el puerto `API_PORT` de `.env` ([ADR-0031](../../adr/0031-estructura-de-la-web.md)).
  Si cambias `.env`, reinicia `pnpm dev`.
- Si dice «Sin conexión», abre `http://localhost:8090/health`: tiene que responder `engineVersion`. Si responde otra cosa,
  otro programa ocupa el puerto (ver «Puerto 8090» abajo).

## Todo dentro de Docker

Para probar la imagen de producción de la API, siempre desde la raíz del repo:

```bash
docker compose --profile api up -d --build   # levanta PostgreSQL y la API
docker compose --profile api ps              # db "healthy", api "running"
docker compose --profile api down            # apaga todo; los datos se conservan en el volumen
```

En Docker Desktop aparece **un solo grupo** con dos contenedores:

```
▾ cargo-3d
    ├─ cargo-3d-db-1    postgres:19    (127.0.0.1:5433)
    └─ cargo-3d-api-1   cargo-3d-api   (127.0.0.1:8090)
```

Para liberar la imagen de la API y la caché de construcción:
`docker compose --profile api down --rmi local` y `docker builder prune -f`.

## Topes de la API

`POST /plans/optimize` rechaza lo que pasa de estos topes ([ADR-0029](../../adr/0029-limites-de-la-api.md)). Se cambian
en `.env`, y los usan tanto los scripts de levantar como Docker:

| Variable | Por omisión | Qué pasa al superarlo |
|---|---|---|
| `API_MAX_BODY_BYTES` | `1048576` (1 MiB) | 413 `BODY_TOO_LARGE` |
| `API_MAX_UNITS` | `2000` unidades, sumando todas las piezas | 413 `TOO_MANY_UNITS` |
| `API_OPTIMIZE_TIMEOUT` | `10s` | 504 `TIME_LIMIT_EXCEEDED` |
| `API_MAX_CONCURRENT` | Uno por núcleo | Espera hasta 2 s un lugar; si no hay, 503 `SERVER_BUSY` |

- Un valor inválido (`2,000`, `10` sin unidad de tiempo) impide que la API arranque; el motivo sale en su log.
- Al arrancar, la API escribe en el log los topes que está usando.
- `go run ./backend/cmd/api` **no** lee `.env`; para probar otro tope sin los scripts:
  `API_OPTIMIZE_TIMEOUT=1s go run ./backend/cmd/api`.

Para probar el endpoint:

```bash
curl -s -X POST http://localhost:8090/plans/optimize \
  --data @contracts/examples/maritime/dry/20dv-heavy/input.json
```

## Reglas para no llenar el disco

- **Usa siempre `docker compose` desde la raíz del repo**, nunca `docker run` ni `docker build` sueltos:
  esos crean contenedores e imágenes fuera del grupo `cargo-3d`.
- El nombre del grupo está fijo en `docker-compose.yml` (`name: cargo-3d`), así que es el mismo aunque
  la carpeta se llame distinto o estés en otra computadora; volver a correr el comando reutiliza lo que ya existe.
- Incluye siempre `--profile api` al levantar **y** al apagar; sin él, el contenedor de la API queda fuera del comando.
- Los contenedores no arrancan solos al abrir Docker: solo corren cuando los levantas.
- **Puerto 5433:** PostgreSQL de Docker usa el 5433 de tu computadora para no chocar con un PostgreSQL
  instalado en el sistema (que ocupa el 5432). Si el 5433 también está ocupado, cambia `POSTGRES_PORT` en `.env`.
- **Puerto 8090:** la API no usa el 8080 porque suelen ocuparlo otros proyectos. Para usar otro, cambia `API_PORT` en
  `.env`: lo leen Docker y los scripts de levantar. Con `go run` suelto se cambia con `PORT=9000 go run ./backend/cmd/api`.
  Dentro del contenedor la API sigue en el 8080; solo cambia el puerto de tu computadora.
  Si otro programa ya atiende ese puerto, la API no arranca y lo dice en su log («no se puede usar el puerto»). Para ver
  quién es, en macOS y Linux: `lsof -nP -iTCP:8090 -sTCP:LISTEN`.

## Pruebas en un proyecto aparte

Para probar algo sin tocar la base de datos de desarrollo se usa el proyecto `cargo3d-test`, y **todo lo que
se crea se borra al terminar**, pase o falle (reglas completas en «Reglas de Docker» de `CLAUDE.md`):

```bash
docker system df && docker image ls                    # 1. anotar lo que ya existe
export POSTGRES_PORT=15433 API_PORT=18091              # otros puertos: los de desarrollo pueden estar ocupados

# 2. probar solo PostgreSQL…
docker compose -p cargo3d-test up -d db
#    …o también la API, construida con un builder temporal
docker buildx create --name cargo3d-test --driver docker-container
BUILDX_BUILDER=cargo3d-test docker compose -p cargo3d-test --profile api up -d --build

# 3. limpiar
docker compose -p cargo3d-test --profile api down -v --rmi local --remove-orphans
docker buildx rm cargo3d-test                           # solo si lo creaste
docker image rm moby/buildkit:buildx-stable-1 postgres:19   # cada una, solo si no existía antes

docker system df                                        # 4. confirmar que quedó como al inicio
```

El **builder temporal** guarda aparte la caché de construcción, y al borrarlo se va toda. En una prueba no se usa
`--rmi all` ni `docker builder prune`: alcanzan imágenes y caché de tus otros proyectos.

Nunca uses `docker system prune -a --volumes`: borraría también el volumen con tu base de datos de desarrollo.
