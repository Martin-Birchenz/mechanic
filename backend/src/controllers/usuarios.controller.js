// Usuarios del taller (solo ADMIN). Crear usuarios nuevos usa POST /auth/register, que ya existía.
// Reglas: no se puede dejar al taller sin administradores ni cambiarse el rol/desactivarse a uno mismo.
const bcrypt = require("bcryptjs");
const pool = require("../config/db");
const { revocarSesiones, permitirSesiones } = require("../middlewares/auth.middleware");

const err = (status, message) => Object.assign(new Error(message), { statusCode: status });

async function listar(req, res, next) {
  try {
    const [rows] = await pool.query(
      "SELECT id, nombre, email, rol, deleted_at FROM usuarios WHERE taller_id = ? AND rol <> 'SUPERADMIN' ORDER BY (deleted_at IS NOT NULL), nombre",
      [req.tallerId],
    );
    res.json({ status: "success", data: rows.map(({ deleted_at: baja, ...u }) => ({ ...u, activo: !baja, soy_yo: u.id === req.user.userId })) });
  } catch (e) { next(e); }
}

async function actualizar(req, res, next) {
  try {
    const id = Number(req.params.id);
    const { nombre, rol, password, activo } = req.body || {};
    const [[u]] = await pool.query("SELECT id, rol, deleted_at FROM usuarios WHERE id = ? AND taller_id = ? AND rol <> 'SUPERADMIN'", [id, req.tallerId]);
    if (!u) throw err(404, "Usuario no encontrado.");
    const soyYo = id === req.user.userId;
    const sets = []; const vals = [];

    if (nombre !== undefined) {
      if (String(nombre).trim().length < 2) throw err(400, "El nombre es requerido.");
      sets.push("nombre = ?"); vals.push(String(nombre).trim().slice(0, 120));
    }
    if (password !== undefined && password !== "") {
      if (String(password).length < 8) throw err(400, "La contraseña debe tener al menos 8 caracteres.");
      sets.push("password_hash = ?"); vals.push(await bcrypt.hash(String(password), 10));
    }
    const quitaAdmin = (rol !== undefined && rol !== "ADMIN" && u.rol === "ADMIN") || (activo === false && u.rol === "ADMIN" && !u.deleted_at);
    if (rol !== undefined) {
      if (!["ADMIN", "MECANICO"].includes(rol)) throw err(400, "Rol no válido.");
      if (soyYo && rol !== u.rol) throw err(400, "No podés cambiarte el rol a vos mismo.");
      sets.push("rol = ?"); vals.push(rol);
    }
    if (activo !== undefined) {
      if (soyYo && activo === false) throw err(400, "No podés desactivarte a vos mismo.");
      sets.push(activo ? "deleted_at = NULL" : "deleted_at = NOW()");
    }
    if (!sets.length) throw err(400, "No hay nada para cambiar.");
    if (quitaAdmin) {
      const [[c]] = await pool.query("SELECT COUNT(*) AS n FROM usuarios WHERE taller_id = ? AND rol = 'ADMIN' AND deleted_at IS NULL AND id <> ?", [req.tallerId, id]);
      if (!Number(c?.n)) throw err(400, "El taller tiene que tener al menos un administrador activo.");
    }
    await pool.query(`UPDATE usuarios SET ${sets.join(", ")} WHERE id = ? AND taller_id = ?`, [...vals, id, req.tallerId]);
    if (activo === true) permitirSesiones(id);
    if (activo === false) revocarSesiones(id, true);
    else if (!u.deleted_at || activo === true) {
      if ((rol !== undefined && rol !== u.rol) || (password !== undefined && password !== "")) revocarSesiones(id);
    }
    res.json({ status: "success", message: "Usuario actualizado." });
  } catch (e) { next(e); }
}

module.exports = { listar, actualizar };
