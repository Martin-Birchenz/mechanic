import { desglosarIva, discriminaIva, ALICUOTA_IVA } from "./iva.js";
// Impresión de comprobantes internos (recibo de cobro, cierre de caja).
// Todo texto que viene de datos del usuario pasa por escaparHtml antes de entrar al HTML.

export const escaparHtml = (valor) =>
  String(valor ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

export const dinero = (n) =>
  `$${Number(n || 0).toLocaleString("es-AR", { maximumFractionDigits: 2 })}`;

export const fechaHora = (valor = new Date()) => {
  const d = valor instanceof Date ? valor : new Date(valor);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" });
};

// Fechas que vienen del servidor como "2026-12-09" o "2026-12-09T00:00:00.000Z".
// Se toma el día tal cual viene, sin convertirlo de zona horaria (si no, se corre un día).
export const fechaCorta = (valor) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(valor ?? ""));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : String(valor ?? "");
};

export const ETIQUETA_METODO = {
  EFECTIVO: "Efectivo",
  TRANSFERENCIA: "Transferencia",
  TARJETA: "Tarjeta",
  MERCADO_PAGO: "Mercado Pago",
  OTRO: "Otro",
};
export const nombreMetodo = (m) => ETIQUETA_METODO[m] || String(m || "");

const ESTILOS = `
  * { box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; color: #111; margin: 0; padding: 24px; font-size: 13px; }
  h1 { font-size: 20px; margin: 0 0 2px; }
  h2 { font-size: 14px; margin: 18px 0 6px; border-bottom: 2px solid #111; padding-bottom: 3px; }
  .sub { color: #555; font-size: 12px; margin: 0 0 12px; }
  .aviso { border: 1px dashed #555; padding: 6px 10px; font-size: 11px; margin: 10px 0; background: #f5f5f5; }
  table { width: 100%; border-collapse: collapse; }
  th { text-align: left; font-size: 11px; background: #eee; padding: 5px 6px; }
  td { padding: 5px 6px; border-bottom: 1px solid #ddd; vertical-align: top; }
  .der { text-align: right; white-space: nowrap; }
  .fila { display: flex; justify-content: space-between; padding: 4px 0; }
  .total { font-weight: bold; font-size: 15px; border-top: 2px solid #111; margin-top: 4px; padding-top: 6px; }
  .firmas { display: flex; gap: 40px; margin-top: 48px; }
  .firmas div { flex: 1; border-top: 1px solid #111; text-align: center; padding-top: 4px; font-size: 11px; }
  @media print { body { padding: 8px; } }
`;

// Abre una ventana con el documento y dispara la impresión. Devuelve false si el
// navegador bloqueó la ventana emergente.
export function abrirImpresion(titulo, cuerpoHtml) {
  const ventana = window.open("", "_blank", "width=850,height=960");
  if (!ventana) return false;
  ventana.document.write(`<!doctype html><html lang="es"><head><meta charset="utf-8">
    <title>${escaparHtml(titulo)}</title><style>${ESTILOS}</style></head>
    <body>${cuerpoHtml}<script>window.onload = () => { window.print(); };</script></body></html>`);
  ventana.document.close();
  return true;
}

// Renglones "Neto gravado" e "IVA" para los comprobantes impresos. Devuelve "" si el
// taller no discrimina IVA (Monotributo, Exento o sin dato). `clase` es la clase CSS de cada fila.
export function htmlLineasIva(total, condicionIva, clase = "fila") {
  if (!discriminaIva(condicionIva)) return "";
  const { neto, iva } = desglosarIva(total);
  return `<div class="${clase}"><span>Neto gravado:</span> <strong>${escaparHtml(dinero(neto))}</strong></div>
    <div class="${clase}"><span>IVA ${ALICUOTA_IVA}% (incluido en el total):</span> <strong>${escaparHtml(dinero(iva))}</strong></div>`;
}

export function htmlRecibo({ taller, orden, cobro, condicionIva }) {
  const e = escaparHtml;
  const iva = discriminaIva(condicionIva) ? desglosarIva(orden.total_final) : null;
  return `
    <h1>${e(taller || "Taller")}</h1>
    <p class="sub">Recibo de cobro N° ${e(cobro.pagoId)} · ${e(fechaHora(cobro.fecha))}</p>
    <div class="aviso"><strong>Comprobante interno.</strong> No es una factura ni tiene validez fiscal.</div>
    <h2>Trabajo</h2>
    <div class="fila"><span>Orden de trabajo</span><strong>#${e(orden.id)}</strong></div>
    <div class="fila"><span>Vehículo</span><strong>${e(orden.marca)} ${e(orden.modelo)} · ${e(orden.patente)}</strong></div>
    <div class="fila"><span>Cliente</span><strong>${e(orden.cliente_nombre)}</strong></div>
    <h2>Pago</h2>
    <div class="fila"><span>Medio de pago</span><strong>${e(nombreMetodo(cobro.metodo))}</strong></div>
    ${cobro.notas ? `<div class="fila"><span>Detalle</span><strong>${e(cobro.notas)}</strong></div>` : ""}
    ${iva ? `<div class="fila"><span>Neto gravado</span><strong>${e(dinero(iva.neto))}</strong></div>
    <div class="fila"><span>IVA ${ALICUOTA_IVA}% (incluido en el total)</span><strong>${e(dinero(iva.iva))}</strong></div>` : ""}
    <div class="fila"><span>Total del trabajo</span><strong>${e(dinero(orden.total_final))}</strong></div>
    <div class="fila"><span>Total cobrado hasta hoy</span><strong>${e(dinero(cobro.totalPagado))}</strong></div>
    <div class="fila total"><span>Este cobro</span><span>${e(dinero(cobro.monto))}</span></div>
    <div class="fila"><span>Saldo pendiente</span><strong>${e(dinero(cobro.saldoPendiente))}</strong></div>
    <div class="firmas"><div>Firma del taller</div><div>Firma del cliente</div></div>`;
}

// Comprobante de una venta de mostrador: detalle de lo que se lleva el cliente, total,
// lo cobrado y el saldo. `items`: [{ descripcion, cantidad, precio_unitario }].
export function htmlComprobanteMostrador({ taller, ordenId, vehiculo, cliente, trabajo, items, total, cobrado, metodo, fecha, condicionIva }) {
  const e = escaparHtml;
  const iva = discriminaIva(condicionIva) ? desglosarIva(total) : null;
  const saldo = Math.max(0, Number(total) - Number(cobrado || 0));
  const filas = items
    .map(
      (it) => `<tr><td>${e(it.descripcion)}</td><td class="der">${e(it.cantidad)}</td>
        <td class="der">${e(dinero(it.precio_unitario))}</td>
        <td class="der">${e(dinero(Number(it.cantidad) * Number(it.precio_unitario)))}</td></tr>`,
    )
    .join("");
  return `
    <h1>${e(taller || "Taller")}</h1>
    <p class="sub">Comprobante de atención${ordenId ? ` · Orden N° ${e(ordenId)}` : ""} · ${e(fechaHora(fecha))}</p>
    <div class="aviso"><strong>Comprobante interno.</strong> No es una factura ni tiene validez fiscal.</div>
    <div class="fila"><span>Vehículo</span><strong>${e(vehiculo)}</strong></div>
    ${cliente ? `<div class="fila"><span>Cliente</span><strong>${e(cliente)}</strong></div>` : ""}
    ${trabajo ? `<div class="fila"><span>Trabajo pedido</span><strong>${e(trabajo)}</strong></div>` : ""}
    <h2>Detalle</h2>
    <table>
      <thead><tr><th>Descripción</th><th class="der">Cant.</th><th class="der">Precio</th><th class="der">Subtotal</th></tr></thead>
      <tbody>${filas}</tbody>
    </table>
    ${iva ? `<div class="fila"><span>Neto gravado</span><strong>${e(dinero(iva.neto))}</strong></div>
    <div class="fila"><span>IVA ${ALICUOTA_IVA}% (incluido en el total)</span><strong>${e(dinero(iva.iva))}</strong></div>` : ""}
    <div class="fila total"><span>Total</span><span>${e(dinero(total))}</span></div>
    ${Number(cobrado) > 0 ? `<div class="fila"><span>Cobrado (${e(nombreMetodo(metodo))})</span><strong>${e(dinero(cobrado))}</strong></div>` : ""}
    <div class="fila"><span>Saldo pendiente</span><strong>${e(dinero(saldo))}</strong></div>
    <div class="firmas"><div>Firma del taller</div><div>Firma del cliente</div></div>`;
}

export function htmlCierreCaja({ taller, fecha, ingresos, egresos, saldos, arqueo, metricas }) {
  const e = escaparHtml;
  const totalIng = ingresos.reduce((a, x) => a + Number(x.monto || 0), 0);
  const totalEgr = egresos.reduce((a, x) => a + Number(x.monto || 0), 0);
  const filasIng = ingresos.length
    ? ingresos
        .map(
          (p) => `<tr><td>${e(fechaHora(p.created_at))}</td>
            <td>${e(p.orden_id ? `O.T. #${p.orden_id}` : "Mostrador")} ${e(p.patente || "")}</td>
            <td>${e(p.cliente_nombre || "")}</td><td>${e(nombreMetodo(p.metodo_pago))}</td>
            <td class="der">${e(dinero(p.monto))}</td></tr>`,
        )
        .join("")
    : `<tr><td colspan="5">Sin ingresos este día.</td></tr>`;
  const filasEgr = egresos.length
    ? egresos
        .map(
          (g) => `<tr><td>${e(fechaHora(g.fecha))}</td><td colspan="2">${e(g.concepto)} (${e(g.categoria)})</td>
            <td>${e(nombreMetodo(g.metodo_pago))}</td><td class="der">${e(dinero(g.monto))}</td></tr>`,
        )
        .join("")
    : `<tr><td colspan="5">Sin gastos este día.</td></tr>`;

  const filasSaldo = saldos
    .map(
      (s) => `<tr><td>${e(s.nombre)}</td><td class="der">${e(dinero(s.esperado))}</td>
        ${arqueo ? `<td class="der">${s.contado === null ? "-" : e(dinero(s.contado))}</td>
        <td class="der">${s.diferencia === null ? "-" : e(dinero(s.diferencia))}</td>` : ""}</tr>`,
    )
    .join("");

  return `
    <h1>${e(taller || "Taller")} · Cierre de caja</h1>
    <p class="sub">Día ${e(fechaCorta(fecha))} · Impreso ${e(fechaHora())}</p>
    <div class="aviso"><strong>Documento interno.</strong> No es un comprobante fiscal.</div>
    <h2>Resumen</h2>
    <div class="fila"><span>Ingresos del día</span><strong>${e(dinero(totalIng))}</strong></div>
    <div class="fila"><span>Gastos del día</span><strong>${e(dinero(totalEgr))}</strong></div>
    <div class="fila total"><span>Resultado del día</span><span>${e(dinero(totalIng - totalEgr))}</span></div>
    <h2>Por billetera</h2>
    <table><tr><th>Billetera</th><th class="der">Esperado</th>
      ${arqueo ? `<th class="der">Contado</th><th class="der">Diferencia</th>` : ""}</tr>${filasSaldo}</table>
    <h2>Ingresos</h2>
    <table><tr><th>Hora</th><th>Detalle</th><th>Cliente</th><th>Medio</th><th class="der">Monto</th></tr>${filasIng}</table>
    <h2>Gastos</h2>
    <table><tr><th>Hora</th><th colspan="2">Concepto</th><th>Medio</th><th class="der">Monto</th></tr>${filasEgr}</table>
    ${metricas ? `<h2>Acumulado del mes ${e(metricas.mes)}</h2>
      <div class="fila"><span>Ingresos</span><strong>${e(dinero(metricas.total_ingresos))}</strong></div>
      <div class="fila"><span>Gastos</span><strong>${e(dinero(metricas.total_egresos))}</strong></div>
      <div class="fila total"><span>Balance</span><span>${e(dinero(metricas.balance_neto))}</span></div>` : ""}
    <div class="firmas"><div>Responsable de caja</div><div>Dueño / Administración</div></div>`;
}
