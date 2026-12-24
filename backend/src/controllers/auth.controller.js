const authService = require("../services/auth.service");
const auditService = require("../services/audit.service");

class AuthController {
  async login(req, res, next) {
    try {
      const { email, password } = req.body;
      const result = await authService.login(email, password);
      // registrar() nunca tira error: auditar no puede impedir el login.
      auditService.registrar({
        tallerId: result.user.taller_id,
        usuario: { userId: result.user.id, nombre: result.user.nombre, rol: result.user.rol },
        accion: "LOGIN",
        entidad: "usuario",
        entidadId: result.user.id,
        ip: req.ip,
      });
      return res.status(200).json({
        status: "success",
        message: "Inicio de sesión exitoso",
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  olvide(req, res, next) {
    try {
      authService.pedirRestablecer(req.body.email);
      return res.status(200).json({
        status: "success",
        message: "Si ese correo tiene una cuenta, en unos minutos te llega el enlace. Revisá también el correo no deseado.",
      });
    } catch (error) {
      next(error);
    }
  }

  async restablecer(req, res, next) {
    try {
      await authService.restablecer(req.body, req.ip);
      return res.status(200).json({ status: "success", message: "Listo, ya podés entrar con la contraseña nueva." });
    } catch (error) {
      next(error);
    }
  }

  async register(req, res, next) {
    try {
      const result = await authService.register(req.body, {
        rol: req.user.rol,
        // req.tallerId: taller del token, o el taller en el que opera un SUPERADMIN (x-taller-id)
        tallerId: req.tallerId,
      });
      return res.status(201).json({
        status: "success",
        message: "Usuario registrado con éxito",
        data: result,
      });
    } catch (error) {
      next(error);
    }
  }

  async getProfile(req, res, next) {
    try {
      return res.status(200).json({
        status: "success",
        data: { user: req.user },
      });
    } catch (error) {
      next(error);
    }
  }
}

module.exports = new AuthController();
