# Tests del backend

Corrida completa (desde la carpeta `backend`):

    npm test

- No necesitan base de datos ni internet: la base se reemplaza por una simulada en memoria.
- Prueban la API real (rutas, middlewares y servicios) con pedidos HTTP de verdad.
- `arca-normal` y `arca-prueba` se corren por separado porque `ARCA_SIMULAR` se lee al arrancar.

Qué cubre cada archivo:

| Archivo | Qué protege |
|---|---|
| `security.test.js` | login, roles (mecánico vs. administrador), rate limiting, datos del taller sin claves |
| `portal.test.js` | links únicos, verificación por celular, bloqueo por intentos, respuestas de WhatsApp |
| `arca-normal.test.js` | sin certificado no se puede emitir; sin duplicados |
| `arca-prueba.test.js` | con `ARCA_SIMULAR=true` solo salen comprobantes DE PRUEBA |
| `audit.test.js` | qué se registra (incluido el login), que no se guarden claves, que auditar no rompa la operación |
| `whatsapp.test.js` | celulares argentinos, plantillas de Meta, recordatorios enviados una sola vez |

Importante: estos tests **no** corren SQL contra MySQL. Verifican la lógica y los permisos; si cambiás una
consulta SQL, probala además contra tu base real.
