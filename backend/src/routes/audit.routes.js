const { Router } = require("express");
const { authenticate, requireAdmin } = require("../middlewares/auth.middleware");
const auditService = require("../services/audit.service");

const router = Router();

// Solo el dueño/administrador del taller puede ver quién hizo qué.
router.use(authenticate, requireAdmin);

router.get("/", async (req, res, next) => {
  try {
    const data = await auditService.listar(req.tallerId, req.query);
    res.status(200).json({ status: "success", data });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
