const pool = require("../config/db");
const { subirBufferACloudinary } = require("../config/cloudinary");

const MAX_NOVEDADES = 8;

const err = (status, message) => Object.assign(new Error(message), { statusCode: status });

// Admin: lista las novedades del taller (las más nuevas primero).
async function listar(req, res, next) {
  try {
    const [rows] = await pool.query(
      "SELECT id, imagen_url, titulo FROM taller_novedades WHERE taller_id = ? ORDER BY id DESC",
      [req.tallerId],
    );
    res.json({ status: "success", data: rows });
  } catch (e) {
    next(e);
  }
}

async function crear(req, res, next) {
  try {
    if (!req.file?.buffer) throw err(400, "Elegí una imagen para subir.");
    const titulo = String(req.body?.titulo || "").trim().slice(0, 120) || null;
    const [[{ total }]] = await pool.query(
      "SELECT COUNT(*) AS total FROM taller_novedades WHERE taller_id = ?",
      [req.tallerId],
    );
    if (Number(total) >= MAX_NOVEDADES) {
      throw err(400, `Ya hay ${MAX_NOVEDADES} novedades. Borrá alguna antes de subir otra.`);
    }
    const url = await subirBufferACloudinary(req.file.buffer, "gestorcar/novedades");
    const [r] = await pool.query(
      "INSERT INTO taller_novedades (taller_id, imagen_url, titulo) VALUES (?, ?, ?)",
      [req.tallerId, url, titulo],
    );
    res.status(201).json({ status: "success", data: { id: r.insertId, imagen_url: url, titulo } });
  } catch (e) {
    next(e);
  }
}

async function eliminar(req, res, next) {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) throw err(400, "Identificador inválido.");
    const [r] = await pool.query(
      "DELETE FROM taller_novedades WHERE id = ? AND taller_id = ?",
      [id, req.tallerId],
    );
    if (!r.affectedRows) throw err(404, "No encontré esa novedad.");
    res.json({ status: "success", data: { id } });
  } catch (e) {
    next(e);
  }
}

module.exports = { listar, crear, eliminar, MAX_NOVEDADES };
