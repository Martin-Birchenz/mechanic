const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const errorHandler = require("./middlewares/errorHandler");
const {
  apiLimiter,
  publicLimiter,
} = require("./middlewares/rateLimit.middleware");

const authRoutes = require("./routes/auth.routes.js");
const clienteVehiculoRoutes = require("./routes/cliente-vehiculo.routes");
const otRoutes = require("./routes/ot.routes");
const cajaRoutes = require("./routes/caja.routes");
const portalRoutes = require("./routes/portal.routes");
const superAdminRoutes = require("./routes/superadmin.routes");
const gestionRoutes = require("./routes/gestion.routes");
const presupuestoRoutes = require("./routes/presupuesto.routes");
const auditRoutes = require("./routes/audit.routes");

const app = express();

// La API corre detrás del proxy del hosting (Render). Sin esto, todos los clientes
// compartirían la IP del proxy y el rate limiting bloquearía a todos juntos.
// Si cambiás de hosting y hay más de un proxy delante, ajustá este número.
app.set("trust proxy", 1);

app.use(helmet());

const allowedOrigins = [
  "http://localhost:5173",
  "http://localhost:3000",
  process.env.FRONTEND_URL,
]
  .filter(Boolean)
  .map((url) => url.trim().replace(/\/$/, ""));

// Además de las direcciones de arriba se aceptan:
// - el dominio propio (mbsoftware.com.ar) y sus subdominios;
// - las versiones de prueba (previews) de ESTE proyecto en Vercel, que tienen la forma
//   mechanic-xxxx-birchenz.vercel.app. Ya no se acepta cualquier *.vercel.app.
const origenPermitidoPorPatron = (origen) =>
  /^https:\/\/([a-z0-9-]+\.)*mbsoftware\.com\.ar$/.test(origen) ||
  /^https:\/\/mechanic[a-z0-9-]*-birchenz\.vercel\.app$/.test(origen);

const corsOptions = {
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);

    const cleanOrigin = origin.trim().replace(/\/$/, "");
    const isAllowed =
      allowedOrigins.includes(cleanOrigin) || origenPermitidoPorPatron(cleanOrigin);

    if (isAllowed) {
      return callback(null, true);
    }

    return callback(null, false);
  },
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: [
    "Content-Type",
    "Authorization",
    "X-Requested-With",
    "x-taller-id",
  ],
};

app.use(cors(corsOptions));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Endpoint de verificación
app.get("/api/health", (req, res) => {
  res
    .status(200)
    .json({ status: "success", message: "Taller SaaS API en línea" });
});

app.post("/api/webhooks/mercadopago", (req, res) => require("./controllers/abono-mp.controller").webhook(req, res));
app.use("/api", apiLimiter);
app.get("/api/webhooks/mercadopago/conexion", (req, res) => require("./controllers/mp-taller.controller").volver(req, res));

app.use("/api/auth", authRoutes);
app.use("/api/clientes-vehiculos", clienteVehiculoRoutes);
app.use("/api/ordenes", otRoutes);
app.use("/api/caja", cajaRoutes);
app.use("/api/public", publicLimiter, portalRoutes);
app.use("/api/superadmin", superAdminRoutes);
app.use("/api/gestion", gestionRoutes);
app.use("/api/presupuestos", presupuestoRoutes);
app.use("/api/auditoria", auditRoutes);

// Manejador central de errores
app.use(errorHandler);

module.exports = app;
