const { Router } = require("express");
const authController = require("../controllers/auth.controller");
const validate = require("../middlewares/validate.middleware");
const {
  authenticate,
  requireAdmin,
} = require("../middlewares/auth.middleware");
const {
  loginFailureLimiter,
  loginIpLimiter,
  olvideLimiter,
  restablecerLimiter,
} = require("../middlewares/rateLimit.middleware");
const {
  loginSchema,
  olvideSchema,
  restablecerSchema,
  registerUsuarioSchema,
} = require("../schemas/auth.schema");
const { auditar } = require("../middlewares/audit.middleware");

const router = Router();

// Los limiters corren después del parseo del body (app.use(express.json())) para poder
// usar el email como parte de la clave. Solo cuentan los intentos fallidos.
router.post(
  "/login",
  loginIpLimiter,
  loginFailureLimiter,
  validate(loginSchema),
  (req, res, next) => authController.login(req, res, next),
);

router.post("/olvide", olvideLimiter, validate(olvideSchema), (req, res, next) =>
  authController.olvide(req, res, next),
);
router.post("/restablecer", restablecerLimiter, validate(restablecerSchema), (req, res, next) =>
  authController.restablecer(req, res, next),
);

// Crear usuarios requiere sesión de ADMIN (de su taller) o SUPERADMIN.
router.post(
  "/register",
  authenticate,
  requireAdmin,
  validate(registerUsuarioSchema),
  auditar("CREAR_USUARIO", "usuario", {
    detalle: (req) => ({ email: req.body?.email, rol: req.body?.rol }),
  }),
  (req, res, next) => authController.register(req, res, next),
);

router.get("/me", authenticate, (req, res, next) =>
  authController.getProfile(req, res, next),
);

module.exports = router;
