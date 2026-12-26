/**
 * GENERADO desde contracts/openapi.yaml. No editar a mano.
 * Para regenerarlo: pnpm generate
 */
import type { EngineInput, LoadPlan } from "./engine.ts";

export interface paths {
    "/health": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** Estado del servidor */
        get: operations["getHealth"];
        put?: never;
        post?: never;
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
    "/plans/optimize": {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        get?: never;
        put?: never;
        /**
         * Acomoda una carga en un equipo
         * @description Calcula el plan de carga y lo devuelve; no guarda nada. Con la misma entrada, el plan es siempre el mismo. Que una pieza no quepa no es un error: sale en unplaced con su motivo, dentro de una respuesta 200.
         */
        post: operations["optimizePlan"];
        delete?: never;
        options?: never;
        head?: never;
        patch?: never;
        trace?: never;
    };
}
export type webhooks = Record<string, never>;
export interface components {
    schemas: {
        HealthResponse: {
            /** @example ok */
            status: string;
            /**
             * @description Versión del contrato del motor.
             * @example 0.3.0
             */
            engineVersion: string;
        };
        /** @description La forma común de los errores. */
        ErrorResponse: {
            /**
             * @description Código fijo para decidir en el programa qué hacer. El texto de message puede cambiar; este no.
             * @enum {string}
             */
            code: "INVALID_INPUT" | "BODY_TOO_LARGE" | "TOO_MANY_UNITS" | "INTERNAL_ERROR" | "SERVER_BUSY" | "TIME_LIMIT_EXCEEDED";
            /** @description Explicación en español, para mostrar. */
            message: string;
        };
        /** @description Un ErrorResponse con la lista de problemas de la entrada. */
        InvalidInputResponse: components["schemas"]["ErrorResponse"] & {
            /** @constant */
            code?: "INVALID_INPUT";
            /** @description Los problemas, en el orden en que aparecen en la entrada. A lo más los primeros 100. */
            problems: components["schemas"]["InputProblem"][];
            /** @description Cuántos problemas hay en total; puede ser mayor que el largo de problems. */
            problemCount: number;
        };
        /** @description Un problema de un campo de la entrada. */
        InputProblem: {
            /** @description Campo, con los nombres del contrato e índices desde 0, por ejemplo items[2].weightKg. Texto vacío si el problema es del documento completo o no se sabe en qué campo está. */
            path: string;
            /** @description Categoría del problema. Hoy: MALFORMED_JSON, MISSING_FIELD, SCHEMA_VERSION_MISMATCH, INVALID_ID, DUPLICATE_ID, OUT_OF_RANGE, TEXT_TOO_LONG, NO_ITEMS, INVALID_SECTION_COUNT, SECTIONS_OVERLAP, DOOR_WITH_SECTIONS, DOOR_WITH_OVERHANG, INVALID_AXLE_SUPPORTS, NO_ORIENTATIONS, UNKNOWN_ORIENTATION y DUPLICATE_ORIENTATION. Puede haber más en el futuro: el cliente debe aceptar un código que no conoce y mostrar message. */
            code: string;
            /** @description Qué pasa, en español, para mostrar junto al campo. */
            message: string;
        };
        EngineInput: EngineInput;
        LoadPlan: LoadPlan;
    };
    responses: never;
    parameters: never;
    requestBodies: never;
    headers: never;
    pathItems: never;
}
export type $defs = Record<string, never>;
export interface operations {
    getHealth: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        requestBody?: never;
        responses: {
            /** @description El servidor está vivo. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["HealthResponse"];
                };
            };
        };
    };
    optimizePlan: {
        parameters: {
            query?: never;
            header?: never;
            path?: never;
            cookie?: never;
        };
        /** @description La entrada del motor. El tamaño del cuerpo y el número total de unidades (la suma de quantity) tienen un tope que se configura en el servidor; al pasarlo se responde 413. */
        requestBody: {
            content: {
                "application/json": components["schemas"]["EngineInput"];
            };
        };
        responses: {
            /** @description El plan, aunque alguna pieza o todas hayan quedado sin colocar. */
            200: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["LoadPlan"];
                };
            };
            /** @description La entrada no cumple el contrato (INVALID_INPUT). Si el JSON se pudo leer, problems trae todos los problemas de una vez; si no, solo el primero. */
            400: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["InvalidInputResponse"];
                };
            };
            /** @description La petición es demasiado grande: el cuerpo pasa del máximo de bytes (BODY_TOO_LARGE) o la carga, del máximo de unidades (TOO_MANY_UNITS). */
            413: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description El motor falló (INTERNAL_ERROR). No es un problema de la entrada. */
            500: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description El servidor ya está calculando todos los planes que puede a la vez (SERVER_BUSY). Espera un momento a que se libere un lugar antes de responder esto. La entrada es válida: se puede volver a mandar igual. */
            503: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
            /** @description El cálculo pasó del tiempo máximo (TIME_LIMIT_EXCEEDED). No se devuelve un plan parcial: dependería de qué tan ocupado estuviera el servidor. */
            504: {
                headers: {
                    [name: string]: unknown;
                };
                content: {
                    "application/json": components["schemas"]["ErrorResponse"];
                };
            };
        };
    };
}

export type ErrorResponse = components["schemas"]["ErrorResponse"];
export type HealthResponse = components["schemas"]["HealthResponse"];
export type InputProblem = components["schemas"]["InputProblem"];
export type InvalidInputResponse = components["schemas"]["InvalidInputResponse"];
