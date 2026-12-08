# MB.command & MB Chatbot Motor

Plataforma multi-tenant para operaciones SaaS, gestión comercial y conexión de cuentas de WhatsApp Business (WhatsApp Cloud API / flujo Tech Provider y vinculación de tenants).

## Arquitectura general

* **Frontend (`MB.command`):** panel de operaciones en React + Vite + React Router. Incluye gestión de verticales/tarifas, simulador MRR, CRM B2B, playbook/SLA, finanzas y la vista aislada `/conectar-whatsapp` para el alta de WhatsApp sin exponer el panel privado.
* **Backend / Proxy (`mb-hub-backend`):** capa intermedia autenticada que expone endpoints bajo `/api/bots/*` y conecta el panel con el motor de chatbot y Meta Graph API.
* **Motor WhatsApp (`mb-chatbot-motor`):** servicio multi-tenant aislado por `(rubro, empresa_id)` con persistencia en MySQL (`whatsapp_tenants`, `whatsapp_handoffs`, `wa_mensajes`), resolución estricta de credenciales por tenant (sin fallbacks globales) y gestión de conversaciones, handoff y plantillas.

## Rutas principales del frontend

* `/` — Web pública / portfolio.
* `/login` — Inicio de sesión.
* `/panel` — Centro de operaciones privado (protegido con `PrivateRoute`).
* `/conectar-whatsapp` — Vista aislada para conectar WhatsApp Business sin acceder al panel interno.
* `/privacy-policy`, `/terms-of-service`, `/data-deletion` — Páginas legales requeridas para integración con Meta.

## Variables de entorno habituales

### Frontend (`VITE_*`)
* `VITE_META_APP_ID` — ID de la app de Meta.
* `VITE_META_CONFIG_ID` — Configuration ID para Embedded Signup (cuando aplique).

### Backend / Proxy (`mb-hub-backend`)
* `CHATBOT_API_URL` — URL base de `mb-chatbot-motor`.
* `CHATBOT_ADMIN_KEY` — Clave de administración enviada en `x-admin-key`.
* `META_APP_ID` / `META_APP_SECRET` — Credenciales de app de Meta para intercambio OAuth.
* `META_GRAPH_VERSION` — Versión de Graph API (por defecto `v21.0`).

### Motor (`mb-chatbot-motor`)
* Variables de conexión a MySQL (`config/db.js`).
* Clave de administración (`HUB_ADMIN_KEY` / `requireAdminKey`).
* `WHATSAPP_API_VERSION` — Versión de Graph API (por defecto `v21.0`).

## Desarrollo y despliegue

```bash
npm install
npm run dev
