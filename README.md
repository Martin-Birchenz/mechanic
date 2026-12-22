# GestorCar

Sistema de gestión para talleres mecánicos, pensado como SaaS: un mismo sistema atiende a varios talleres, y cada uno ve únicamente sus propios datos.

- **Panel del taller:** órdenes de trabajo, presupuestos, clientes y vehículos, stock, caja, compras y ventas, recordatorios de service, calendario y configuración.
- **Portal público para el cliente final:** seguimiento del auto con un link único, sin necesidad de crear cuenta.
- **Panel de superadministrador:** alta y baja de talleres clientes.

## Tecnologías

| Parte | Stack |
|---|---|
| Backend (`backend/`) | Node.js 22, Express 5, MySQL (`mysql2`), JWT, `zod`, `helmet`, `express-rate-limit`, Cloudinary (fotos) |
| Frontend (`frontend/`) | React 19, Vite, Tailwind CSS, React Router 7 |
| Hosting | Backend en Render, frontend en Vercel, base MySQL externa |
| Tests | `node:test` (incluido en Node, sin dependencias extra) + GitHub Actions |

## Roles

| Rol | Qué puede hacer |
|---|---|
| `MECANICO` | Órdenes de trabajo, presupuestos, clientes y vehículos, stock (solo lectura), recordatorios y calendario |
| `ADMIN` | Todo lo del mecánico, más caja, compras, ventas, facturación, historial de movimientos, usuarios y configuración del taller |
| `SUPERADMIN` | Todo lo anterior en cualquier taller, más alta y baja de talleres |

La matriz completa está documentada en `backend/src/middlewares/auth.middleware.js`. El frontend oculta lo que cada rol no puede usar, pero **la validación real está siempre en el backend**.

## Portal público del cliente

Cada taller tiene su dirección `/p/<slug-del-taller>`. Hay tres formas de consultar, de menor a mayor acceso:

1. **Solo con la patente:** muestra únicamente el estado del auto. Nunca importes, fotos, repuestos ni datos personales.
2. **Con el link único de la orden** (`/p/<slug>/seguimiento/<token>`): detalle completo. El token es aleatorio y no se puede adivinar.
3. **Con la patente más los últimos 4 dígitos del celular registrado:** detalle completo, con bloqueo temporal tras varios intentos fallidos.

El historial de un vehículo se ve con otro link único (`/p/<slug>/historial/<token>`).

Un administrador puede **regenerar o anular** cualquiera de estos links desde el detalle de la orden o la ficha del vehículo. El link anterior deja de funcionar en el acto.

## Estructura del proyecto

```
backend/
  server.js            Arranque
  src/
    config/            Variables de entorno, base de datos, Cloudinary
    routes/            Rutas HTTP y qué rol puede usar cada una
    controllers/       Reciben el pedido y arman la respuesta
    services/          Reglas de negocio
    repositories/      Consultas SQL
    schemas/           Validación de datos de entrada (zod)
    middlewares/       Autenticación, roles, límites de uso, auditoría
  scripts/             Migraciones (se corren a mano, ver más abajo)
  tests/               Tests automáticos
frontend/
  src/pages/           Pantallas (admin, públicas, superadmin)
  src/components/      Componentes compartidos
  src/api/             Cliente de la API
.github/workflows/     CI: corre los tests y compila el frontend en cada push
```

Las consultas filtran por `taller_id`. Esa es la regla que mantiene separados a los talleres: **toda consulta nueva tiene que incluirla**.

## Puesta en marcha local

Requisitos: Node.js 22 y una base MySQL.

```bash
# Backend
cd backend
npm install
cp .env.example .env      # y completá los valores (ver tabla de variables)
npm run dev               # http://localhost:3000

# Frontend (en otra terminal)
cd frontend
npm install
cp .env.example .env      # opcional: apunta el frontend a tu backend local
npm run dev               # http://localhost:5173
```

### Variables de entorno del backend

| Variable | Obligatoria | Para qué sirve |
|---|---|---|
| `JWT_SECRET` | **Sí** | Firma las sesiones. Sin ella el servidor no arranca. Generá una con `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | **Sí** | Conexión a MySQL |
| `DB_SSL` | No | `true` si tu proveedor de base de datos exige SSL |
| `FRONTEND_URL` | Recomendada | Dirección del frontend permitida por CORS (por ejemplo, la de Vercel) |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Para subir fotos | Almacenamiento de fotos y logos |
| `GEMINI_API_KEY` | No | Respuestas con IA del asistente del portal. Sin ella usa reglas simples |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` | Para WhatsApp automático | API oficial de Meta (las mismas que usa el chatbot). Sin ellas queda el botón manual |
| `ARCA_SIMULAR` | No | **Solo para demos.** Ver la sección de facturación |
| `PORT` | No | Puerto del servidor (3000 por defecto) |

Nunca subas el archivo `.env` al repositorio (ya está ignorado). Si una clave llegó a quedar escrita en un chat o en un commit, generá una nueva.

### Variable del frontend

| Variable | Para qué sirve |
|---|---|
| `VITE_API_URL` | Dirección de la API (termina en `/api`). Si falta, usa la del backend de Render |

## Base de datos

> **Importante:** el esquema de la base (las tablas) **todavía no está versionado en este repositorio**. Para poder levantar una instancia nueva desde cero, exportalo desde tu base actual y guardalo en el repo:
>
> ```bash
> mysqldump --no-data --routines -h <host> -u <usuario> -p <base> > backend/database/schema.sql
> ```
>
> Ese archivo no contiene datos de clientes, solo la estructura.

Los cambios de estructura posteriores se hacen con scripts en `backend/scripts/`. Son seguros de correr más de una vez y compatibles con la versión anterior del código, así que se corren **antes** de desplegar:

| Script | Qué crea |
|---|---|
| `node scripts/migrar-tokens-publicos.js` | Columna `token_publico` en órdenes y vehículos (links únicos) |
| `node scripts/crear-auditoria.js` | Tabla `auditoria` (historial de movimientos) |
| `node scripts/whatsapp-recordatorios.js` | Marca de recordatorio enviado por WhatsApp (`recordatorios_service.whatsapp_enviado_at`) |

Se corren desde la carpeta `backend`, con el `.env` que apunta a la base que querés migrar.

## Tests

```bash
cd backend
npm test
```

No necesitan base de datos ni internet: usan una base simulada en memoria y prueban la API real con pedidos HTTP. Detalle de qué cubre cada archivo en [`backend/tests/README.md`](backend/tests/README.md).

Aviso: los tests **no ejecutan SQL contra MySQL**. Si cambiás una consulta, probala además contra tu base real.

En GitHub, cada push y cada pull request corre los tests del backend y compila el frontend (pestaña *Actions*).

## Despliegue

1. Si hay migraciones nuevas, correlas contra la base de producción.
2. Cargá o actualizá las variables de entorno en Render (backend) y Vercel (frontend).
3. Hacé `git push` a `main`: Render y Vercel despliegan solos.

## Facturación electrónica (ARCA)

**Hoy el sistema no emite facturas válidas.** La conexión real con ARCA (WSAA y WSFEv1) no está implementada.

- Sin la variable `ARCA_SIMULAR`, la emisión se rechaza: sin certificado cargado el sistema avisa que falta, y con certificado informa que la conexión real todavía no existe.
- Con `ARCA_SIMULAR=true` se pueden generar comprobantes **de prueba**. Salen marcados «DE PRUEBA — sin validez fiscal», con un CAE que empieza con `SIM`.
- **No actives `ARCA_SIMULAR` en producción con clientes reales.** Está pensada solo para demostraciones.
- Una orden o venta no puede tener dos comprobantes.

Pendiente antes de facturar de verdad: implementar WSAA/WSFEv1, cifrar en la base las claves privadas de los certificados y asegurar la numeración correlativa cuando hay emisiones simultáneas.

## WhatsApp automático

Con la API oficial de Meta (`backend/src/services/whatsapp.service.js`). Sale por el número central de MB Software, con el nombre del taller en el mensaje.

- **Auto listo:** al pasar una orden a «Listo», el cliente recibe el aviso con el link de seguimiento. Si no se pudo enviar, el panel abre WhatsApp manual como antes.
- **Recordatorios de service:** una vez por hora, de 9 a 20, se envían los vencidos en los últimos 30 días que nunca se mandaron. Cada uno sale una sola vez y queda como contactado.
- **Plantillas a aprobar en Meta** (idioma `es_AR`, categoría Utilidad): `auto_listo` y `recordatorio_service`. El texto exacto está al principio del archivo del servicio.
- Si el cliente responde, la respuesta llega al chatbot del número central.

## Seguridad

Ya resuelto:
- No se puede crear un usuario sin sesión de administrador. `JWT_SECRET` es obligatoria y no tiene valor por defecto.
- Roles verificados en el backend. Límite de intentos de login y límite general de pedidos.
- Cabeceras de seguridad (`helmet`). Las claves de ARCA nunca se devuelven al navegador.
- El portal público no expone datos del cliente a quien solo conoce la patente.
- Historial de movimientos: quién hizo qué y cuándo (solo para administradores). Nunca guarda contraseñas ni claves.

Pendiente o a tener en cuenta:
- Revisar y actualizar dependencias con vulnerabilidades conocidas (`npm audit`). No uses `npm audit fix --force` sin probar, porque puede romper la aplicación.
- Los inicios de sesión quedan en el historial de movimientos (los intentos fallidos no, los frena el límite de intentos).

## Cómo colaborar

- Trabajá siempre con tests: todo cambio de permisos, datos de clientes o dinero tiene que sumar o actualizar un test en `backend/tests`.
- Antes de subir: `cd backend && npm test`.
- Nunca uses `git push --force` sobre `main`.
- No subas archivos `.env`, `node_modules` ni archivos `.patch`.
