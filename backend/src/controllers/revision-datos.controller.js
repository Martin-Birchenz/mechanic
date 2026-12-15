// Revisión de datos del taller: avisa de lo que suele quedar mal después de cargar o importar
// (precios en $0, costos sin cargar, listas sin proveedor, IVA sin definir...). Solo cuenta; no cambia nada.
const pool = require("../config/db");

const sinTabla = (e) => e?.code === "ER_NO_SUCH_TABLE" || e?.code === "ER_BAD_FIELD_ERROR";
const n = (v) => Number(v || 0);

async function resumen(req, res, next) {
  try {
    const t = req.tallerId;
    const [[a]] = await pool.query(
      `SELECT
         SUM(UPPER(COALESCE(tipo, 'REPUESTO')) = 'MANO_DE_OBRA') AS mano_de_obra,
         SUM(UPPER(COALESCE(tipo, 'REPUESTO')) <> 'MANO_DE_OBRA') AS articulos,
         SUM(precio_venta <= 0) AS sin_precio,
         SUM(UPPER(COALESCE(tipo, 'REPUESTO')) <> 'MANO_DE_OBRA' AND precio_costo <= 0) AS sin_costo,
         SUM(UPPER(COALESCE(tipo, 'REPUESTO')) <> 'MANO_DE_OBRA' AND stock_actual <= 0) AS en_cero,
         SUM(UPPER(COALESCE(tipo, 'REPUESTO')) <> 'MANO_DE_OBRA' AND precio_costo > 0 AND precio_venta > 0 AND precio_venta < precio_costo) AS vendiendo_bajo_costo
       FROM repuestos_stock WHERE taller_id = ?`,
      [t],
    );
    let listas = { total: 0, sin_proveedor: 0, iva_sin_definir: 0 };
    try {
      const [[l]] = await pool.query(
        `SELECT COUNT(*) AS total, SUM(proveedor IS NULL) AS sin_proveedor, SUM(iva_incluido IS NULL) AS iva_sin_definir
           FROM lista_precios_proveedor WHERE taller_id = ?`,
        [t],
      );
      listas = { total: n(l.total), sin_proveedor: n(l.sin_proveedor), iva_sin_definir: n(l.iva_sin_definir) };
    } catch (e) {
      if (!sinTabla(e)) throw e;
    }

    const avisos = [
      { clave: "sin_precio", cantidad: n(a.sin_precio), titulo: "Artículos o trabajos con precio $0", ayuda: "Si se venden así, salen gratis. Poneles precio en Stock o Mano de obra." },
      { clave: "vendiendo_bajo_costo", cantidad: n(a.vendiendo_bajo_costo), titulo: "Artículos que se venden por debajo de su costo", ayuda: "Revisá si el costo o el precio de venta están bien cargados." },
      { clave: "sin_costo", cantidad: n(a.sin_costo), titulo: "Artículos sin costo cargado", ayuda: "Sin costo, las estadísticas de ganancia salen infladas. Se puede traer el costo desde Listas de precios." },
      { clave: "listas_sin_proveedor", cantidad: listas.sin_proveedor, titulo: "Líneas de listas de precios sin proveedor", ayuda: "Asignales el proveedor para saber a quién le comprás cada marca." },
      { clave: "listas_iva", cantidad: listas.iva_sin_definir, titulo: "Líneas de listas de precios con IVA sin definir", ayuda: "Indicá si esos precios incluyen IVA; si no, el costo calculado puede quedar 21% más bajo." },
    ].filter((x) => x.cantidad > 0);

    res.json({
      status: "success",
      data: {
        totales: { articulos: n(a.articulos), mano_de_obra: n(a.mano_de_obra), en_cero: n(a.en_cero), lineas_de_listas: listas.total },
        avisos,
      },
    });
  } catch (e) {
    next(e);
  }
}

module.exports = { resumen };
