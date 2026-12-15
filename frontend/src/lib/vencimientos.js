// Qué compras a cuenta corriente siguen sin pagarse y cuándo vencen.
// Los pagos al proveedor no se anotan factura por factura: se estima aplicando lo pagado
// a las compras más viejas primero. Es una ayuda para no olvidarse, no un dato contable.

export const diaDe = (v) => {
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(v ?? ""));
  return m ? m[1] : "";
};

export const hoyISO = (ahora = new Date()) => {
  const p2 = (n) => String(n).padStart(2, "0");
  return `${ahora.getFullYear()}-${p2(ahora.getMonth() + 1)}-${p2(ahora.getDate())}`;
};

export const sumarDias = (iso, dias) => {
  const [a, m, d] = iso.split("-").map(Number);
  const f = new Date(Date.UTC(a, m - 1, d + dias));
  return f.toISOString().slice(0, 10);
};

// compras: las de UN proveedor. pagos: sus pagos. Devuelve las compras a cuenta corriente con lo que falta pagar.
export function comprasPendientes(compras, pagos) {
  let porAplicar = pagos.reduce((a, m) => a + Number(m.monto || 0), 0);
  const cargos = compras
    .filter((c) => c.condicion === "CTA_CTE")
    .map((c) => ({ ...c, total: Number(c.total || 0), vence: diaDe(c.fecha_vencimiento), fechaDia: diaDe(c.fecha) }))
    .sort((a, b) => a.fechaDia.localeCompare(b.fechaDia) || Number(a.id) - Number(b.id));
  const pendientes = [];
  for (const c of cargos) {
    const cubierto = Math.min(c.total, porAplicar);
    porAplicar -= cubierto;
    const falta = Math.round((c.total - cubierto) * 100) / 100;
    if (falta > 0.009) pendientes.push({ ...c, pendiente: falta });
  }
  return pendientes;
}

// "vencida" (antes de hoy), "semana" (hoy y los próximos 7 días), "despues" o "sin" (sin fecha).
export function estadoVencimiento(vence, hoy) {
  if (!vence) return "sin";
  if (vence < hoy) return "vencida";
  if (vence <= sumarDias(hoy, 7)) return "semana";
  return "despues";
}
