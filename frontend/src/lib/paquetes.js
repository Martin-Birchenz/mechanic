// Convierte un ítem de paquete en el formato de fila que usan órdenes y presupuestos.
export function filaDesdeItemPaquete(it, { conCosto = false } = {}) {
  const tipo = (it.tipo || "REPUESTO").toUpperCase();
  const fila = {
    stock_item_id: it.stock_item_id,
    codigo: it.codigo || "",
    tipo,
    stock_disponible: tipo === "MANO_DE_OBRA" ? null : Number(it.stock_actual ?? 0),
    descripcion: it.marca ? `${it.nombre} (${it.marca})` : it.nombre,
    cantidad: it.cantidad,
    precio_unitario: String(Number(it.precio_venta || 0)),
  };
  if (conCosto) fila.costo_unitario = Number(it.precio_costo || 0);
  return fila;
}
