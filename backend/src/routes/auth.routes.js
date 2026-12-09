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
} = require("../middlewares/rateLimit.middleware");
const {
  loginSchema,
  registerUsuarioSchema,
} = require("../schemas/auth.schema");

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

// Crear usuarios requiere sesión de ADMIN (de su taller) o SUPERADMIN.
router.post(
  "/register",
  authenticate,
  requireAdmin,
  validate(registerUsuarioSchema),
  (req, res, next) => authController.register(req, res, next),
);

router.get("/me", authenticate, (req, res, next) =>
  authController.getProfile(req, res, next),
);

module.exports = router;
