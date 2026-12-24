// PDF de la factura electrónica con el formato de ARCA: letra y código, datos del emisor y del
// receptor, detalle, totales, CAE, vencimiento y código QR obligatorio (RG 4892).
const PDFDocument = require("pdfkit");
const QRCode = require("qrcode");
const pool = require("../config/db");
const { discriminaIva } = require("../utils/iva");

const TIPOS = {
  1: { letra: "A", cod: "001", nombre: "FACTURA" },
  6: { letra: "B", cod: "006", nombre: "FACTURA" },
  11: { letra: "C", cod: "011", nombre: "FACTURA" },
  3: { letra: "A", cod: "003", nombre: "NOTA DE CRÉDITO" },
  8: { letra: "B", cod: "008", nombre: "NOTA DE CRÉDITO" },
  13: { letra: "C", cod: "013", nombre: "NOTA DE CRÉDITO" },
};
const COND_IVA_TALLER = {
  MONOTRIBUTO: "Responsable Monotributo",
  RESPONSABLE_INSCRIPTO: "IVA Responsable Inscripto",
  EXENTO: "IVA Exento",
};
const COND_IVA_RECEPTOR = { 1: "IVA Responsable Inscripto", 4: "IVA Sujeto Exento", 5: "Consumidor Final", 6: "Responsable Monotributo" };
const DOC = { 80: "CUIT", 86: "CUIL", 96: "DNI", 99: "Doc." };

function httpError(message, statusCode) {
  const e = new Error(message);
  e.statusCode = statusCode;
  return e;
}

const aYMD = (v) => {
  if (!v) return null;
  if (v instanceof Date) return new Date(v.getTime() - v.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
  const t = String(v).trim();
  if (/^\d{8}$/.test(t)) return `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}`;
  return /^\d{4}-\d{2}-\d{2}/.test(t) ? t.slice(0, 10) : null;
};
const fechaAR = (ymd) => (ymd ? `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}/${ymd.slice(0, 4)}` : "-");
const dinero = (n) => Number(n || 0).toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const cuitFmt = (c) => { const d = String(c || "").replace(/\D/g, ""); return d.length === 11 ? `${d.slice(0, 2)}-${d.slice(2, 10)}-${d.slice(10)}` : d; };

// Dirección que codifica el QR (especificación oficial de ARCA): JSON en base64.
function construirQrUrl(c) {
  const datos = {
    ver: 1,
    fecha: c.fecha,
    cuit: Number(String(c.cuit).replace(/\D/g, "")),
    ptoVta: Number(c.pto_vta),
    tipoCmp: Number(c.cbte_tipo),
    nroCmp: Number(c.cbte_nro),
    importe: Number(Number(c.importe_total).toFixed(2)),
    moneda: "PES",
    ctz: 1,
    tipoDocRec: Number(c.doc_tipo),
    nroDocRec: Number(String(c.doc_nro || "0").replace(/\D/g, "") || 0),
    tipoCodAut: "E",
    codAut: Number(c.cae),
  };
  return `https://www.afip.gob.ar/fe/qr/?p=${Buffer.from(JSON.stringify(datos)).toString("base64")}`;
}

async function cargarDatos(tallerId, comprobanteId) {
  const [[c]] = await pool.query("SELECT * FROM comprobantes_arca WHERE id = ? AND taller_id = ? LIMIT 1", [comprobanteId, tallerId]);
  if (!c) throw httpError("Comprobante no encontrado.", 404);
  const [[t]] = await pool.query("SELECT id, nombre, cuit, condicion_iva, direccion, arca_ambiente FROM talleres WHERE id = ? LIMIT 1", [tallerId]);
  let extra = {};
  try {
    const [[fila]] = await pool.query("SELECT datos FROM taller_tramites WHERE taller_id = ? AND tipo = 'FACTURACION' LIMIT 1", [tallerId]);
    const d = fila?.datos;
    extra = typeof d === "string" ? JSON.parse(d) : d || {};
  } catch { /* sin trámite cargado: se usan los datos de la ficha */ }
  const fecha = aYMD(c.fecha_emision) || aYMD(c.created_at);
  if (!fecha) {
    throw httpError("A esta factura le falta la fecha de emisión, así que no se puede armar su PDF. Ejecutá agregar-datos-factura-pdf.sql: las facturas nuevas ya la guardan.", 409);
  }
  let detalle = c.detalle;
  if (typeof detalle === "string") { try { detalle = JSON.parse(detalle); } catch { detalle = null; } }
  if (!Array.isArray(detalle) || !detalle.length) {
    detalle = [{ codigo: "", descripcion: "Servicios y repuestos", cantidad: 1, subtotal: Number(c.importe_total) }];
  }
  // La nota de crédito anula la factura inmediatamente anterior de la misma orden o venta.
  let anula = null;
  if ([3, 8, 13].includes(Number(c.cbte_tipo))) {
    const campo = c.orden_id ? "orden_id" : "venta_mostrador_id";
    const [[f]] = await pool.query(
      `SELECT cbte_tipo, pto_vta, cbte_nro FROM comprobantes_arca WHERE taller_id = ? AND ${campo} = ? AND id < ? AND cbte_tipo IN (1, 6, 11) ORDER BY id DESC LIMIT 1`,
      [tallerId, c[campo], c.id],
    );
    if (f) anula = `Factura ${TIPOS[f.cbte_tipo].letra} ${String(f.pto_vta).padStart(4, "0")}-${String(f.cbte_nro).padStart(8, "0")}`;
  }
  const cae = String(c.cae || "");
  const esReal = /^\d{14}$/.test(cae);
  const prueba = !esReal || c.estado === "PRUEBA" || String(t.arca_ambiente || "HOMO").toUpperCase() !== "PROD";
  return {
    c: { ...c, fecha, detalle, cuit: t.cuit },
    emisor: {
      razon: extra.razon_social || t.nombre,
      domicilio: extra.domicilio_fiscal || t.direccion || "-",
      condicion: COND_IVA_TALLER[t.condicion_iva] || "Responsable Monotributo",
      cuit: t.cuit,
      iibb: extra.ingresos_brutos || null,
      inicio: aYMD(extra.inicio_actividades),
      discrimina: discriminaIva(t.condicion_iva),
    },
    prueba,
    esReal,
    anula,
  };
}

function dibujar(doc, d) {
  const { c, emisor } = d;
  const tipo = TIPOS[c.cbte_tipo] || { letra: "?", cod: String(c.cbte_tipo).padStart(3, "0"), nombre: "COMPROBANTE" };
  const L = 28, R = 567, W = R - L, MID = 297.5;
  const numero = `${String(c.pto_vta).padStart(4, "0")}-${String(c.cbte_nro).padStart(8, "0")}`;
  const linea = (x1, y1, x2, y2) => doc.moveTo(x1, y1).lineTo(x2, y2).lineWidth(0.7).strokeColor("#000").stroke();

  // Marca de agua para pruebas (en todas las páginas)
  const marcaAgua = () => {
    doc.save();
    doc.rotate(-35, { origin: [MID, 420] });
    doc.fillColor("#bbbbbb").opacity(0.35).font("Helvetica-Bold").fontSize(46).text("SIN VALIDEZ FISCAL", 60, 380, { width: 480, align: "center", lineBreak: false });
    doc.fontSize(26).text("COMPROBANTE DE PRUEBA", 60, 435, { width: 480, align: "center", lineBreak: false });
    doc.restore();
  };
  if (d.prueba) {
    marcaAgua();
    doc.on("pageAdded", marcaAgua);
  }
  doc.fillColor("#000").opacity(1);

  // Cabecera
  doc.rect(L, 28, W, 18).lineWidth(0.7).stroke();
  doc.font("Helvetica-Bold").fontSize(11).text("ORIGINAL", L, 32, { width: W, align: "center" });
  doc.rect(L, 46, W, 112).stroke();
  linea(MID, 46, MID, 158);
  doc.rect(MID - 25, 46, 50, 42).fillAndStroke("#fff", "#000");
  doc.fillColor("#000").font("Helvetica-Bold").fontSize(30).text(tipo.letra, MID - 25, 49, { width: 50, align: "center" });
  doc.fontSize(7).text(`COD. ${tipo.cod}`, MID - 25, 80, { width: 50, align: "center" });

  doc.font("Helvetica-Bold").fontSize(14).text(emisor.razon, L + 8, 56, { width: MID - L - 38 });
  const yEm = 56 + doc.heightOfString(emisor.razon, { width: MID - L - 38 }) + 10;
  doc.font("Helvetica-Bold").fontSize(8.5).text("Razón Social: ", L + 8, yEm, { continued: true }).font("Helvetica").text(emisor.razon, { width: MID - L - 38 });
  doc.font("Helvetica-Bold").text("Domicilio Comercial: ", L + 8, doc.y + 3, { continued: true }).font("Helvetica").text(emisor.domicilio, { width: MID - L - 38 });
  doc.font("Helvetica-Bold").text("Condición frente al IVA: ", L + 8, doc.y + 3, { continued: true }).font("Helvetica").text(emisor.condicion, { width: MID - L - 38 });

  const xr = MID + 36;
  doc.font("Helvetica-Bold").fontSize(20).text(tipo.nombre, xr, 54, { width: R - xr - 6 });
  doc.fontSize(9).text("Punto de Venta: ", xr, 82, { continued: true }).font("Helvetica").text(String(c.pto_vta).padStart(4, "0"), { continued: true }).font("Helvetica-Bold").text("   Comp. Nro: ", { continued: true }).font("Helvetica").text(String(c.cbte_nro).padStart(8, "0"));
  doc.font("Helvetica-Bold").text("Fecha de Emisión: ", xr, 97, { continued: true }).font("Helvetica").text(fechaAR(c.fecha));
  doc.font("Helvetica-Bold").text("CUIT: ", xr, 112, { continued: true }).font("Helvetica").text(String(emisor.cuit || "").replace(/\D/g, ""));
  doc.font("Helvetica-Bold").text("Ingresos Brutos: ", xr, 126, { continued: true }).font("Helvetica").text(emisor.iibb || "-");
  doc.font("Helvetica-Bold").text("Fecha de Inicio de Actividades: ", xr, 140, { continued: true }).font("Helvetica").text(fechaAR(emisor.inicio));

  // Período facturado (se informó a ARCA como productos y servicios, el mismo día)
  doc.rect(L, 164, W, 20).stroke();
  doc.font("Helvetica-Bold").fontSize(8.5).text("Período Facturado Desde: ", L + 8, 170, { continued: true }).font("Helvetica").text(fechaAR(c.fecha), { continued: true }).font("Helvetica-Bold").text("   Hasta: ", { continued: true }).font("Helvetica").text(fechaAR(c.fecha), { continued: true }).font("Helvetica-Bold").text("   Fecha de Vto. para el pago: ", { continued: true }).font("Helvetica").text(fechaAR(c.fecha));

  // Receptor
  const docNro = String(c.doc_nro || "0").replace(/\D/g, "");
  const consumidor = Number(c.doc_tipo) === 99;
  doc.rect(L, 190, W, 62).stroke();
  doc.fontSize(8.5).font("Helvetica-Bold").text(`${DOC[c.doc_tipo] || "Doc."}: `, L + 8, 197, { continued: true }).font("Helvetica").text(consumidor ? "-" : docNro);
  doc.font("Helvetica-Bold").text("Apellido y Nombre / Razón Social: ", L + 8, 211, { continued: true }).font("Helvetica").text(consumidor ? "Consumidor Final" : c.receptor_nombre || "-", { width: W - 24 });
  doc.font("Helvetica-Bold").text("Condición frente al IVA: ", L + 8, 225, { continued: true }).font("Helvetica").text(COND_IVA_RECEPTOR[c.receptor_cond_iva] || (consumidor ? "Consumidor Final" : "-"));
  doc.font("Helvetica-Bold").text("Condición de venta: ", MID, 225, { continued: true }).font("Helvetica").text("Contado");
  doc.font("Helvetica-Bold").text("Domicilio: ", L + 8, 239, { continued: true }).font("Helvetica").text(c.receptor_domicilio || "-", { width: W - 24 });

  // Detalle
  const discr = emisor.discrimina && [1, 3].includes(Number(c.cbte_tipo));
  const cols = discr
    ? [["Código", 28, 52], ["Producto / Servicio", 80, 190], ["Cant.", 270, 36], ["U. Medida", 306, 50], ["Precio Unit.", 356, 62], ["% IVA", 418, 34], ["Subtotal", 452, 52], ["Subt. c/IVA", 504, 63]]
    : [["Código", 28, 52], ["Producto / Servicio", 80, 200], ["Cant.", 280, 36], ["U. Medida", 316, 56], ["Precio Unit.", 372, 64], ["% Bonif", 436, 36], ["Imp. Bonif.", 472, 46], ["Subtotal", 518, 49]];
  const encabezado = (y) => {
    doc.rect(L, y, W, 18).fillAndStroke("#e6e6e6", "#000");
    doc.fillColor("#000").font("Helvetica-Bold").fontSize(7);
    cols.forEach(([n, x, w]) => doc.text(n, x + 2, y + 5, { width: w - 4, align: n === "Código" || n === "Producto / Servicio" ? "left" : "right", lineBreak: false }));
  };
  let y = 260;
  encabezado(y);
  y += 22;
  const filaTxt = (vals, yy) => {
    doc.font("Helvetica").fontSize(8);
    vals.forEach((v, i) => doc.text(v, cols[i][1] + 2, yy, { width: cols[i][2] - 4, align: i < 2 ? "left" : "right", lineBreak: i === 1 }));
  };
  for (const l of c.detalle) {
    const cant = Number(l.cantidad) || 1;
    const sub = Number(l.subtotal);
    const unit = sub / cant;
    const alto = Math.max(12, doc.font("Helvetica").fontSize(8).heightOfString(l.descripcion, { width: cols[1][2] - 4 }));
    if (y + alto > 600) {
      doc.addPage();
      y = 40;
      encabezado(y);
      y += 22;
    }
    if (discr) {
      const neto = sub / 1.21, unitNeto = neto / cant;
      filaTxt([l.codigo || "", l.descripcion, dinero(cant), "unidades", dinero(unitNeto), "21,00", dinero(neto), dinero(sub)], y);
    } else {
      filaTxt([l.codigo || "", l.descripcion, dinero(cant), "unidades", dinero(unit), "0,00", "0,00", dinero(sub)], y);
    }
    y += alto + 4;
  }

  // Totales
  if (y > 560) { doc.addPage(); y = 40; }
  const yT = Math.max(y + 8, 600);
  const total = Number(c.importe_total);
  const neto = Number(c.importe_neto), iva = Number(c.importe_iva);
  const filas = discr
    ? [["Importe Neto Gravado: $", neto], ["IVA 21%: $", iva], ["Importe Otros Tributos: $", 0], ["Importe Total: $", total]]
    : [["Subtotal: $", total], ["Importe Otros Tributos: $", 0], ["Importe Total: $", total]];
  const alto = filas.length * 15 + 8;
  doc.rect(330, yT, R - 330, alto).stroke();
  filas.forEach(([n, v], i) => {
    const ultimo = i === filas.length - 1;
    doc.font("Helvetica-Bold").fontSize(ultimo ? 10 : 9).text(n, 336, yT + 6 + i * 15, { width: 140, align: "right", lineBreak: false });
    doc.font(ultimo ? "Helvetica-Bold" : "Helvetica").text(dinero(v), 480, yT + 6 + i * 15, { width: R - 486, align: "right", lineBreak: false });
  });
  if (d.anula) doc.font("Helvetica-Bold").fontSize(9).text(`Comprobante asociado: ${d.anula}`, L, yT + 34, { width: 290 });
  if ([6, 8].includes(Number(c.cbte_tipo))) {
    doc.font("Helvetica").fontSize(7.5).text(`Régimen de Transparencia Fiscal al Consumidor (Ley 27.743) - IVA Contenido: $ ${dinero(iva)} - Otros Impuestos Nacionales Indirectos: $ 0,00`, L, yT + 4, { width: 290 });
  }
  return { yT, alto, numero, tipo };
}

// Devuelve un Buffer con el PDF. `comprimir:false` solo se usa en las pruebas, para poder leer el texto.
async function generarPdf(tallerId, comprobanteId, { comprimir = true } = {}) {
  const d = await cargarDatos(tallerId, comprobanteId);
  const qrUrl = construirQrUrl({ ...d.c, cuit: d.emisor.cuit });
  const qrPng = await QRCode.toBuffer(qrUrl, { errorCorrectionLevel: "M", margin: 1, width: 300 });
  const doc = new PDFDocument({ size: "A4", margin: 0, bufferPages: true, compress: comprimir, info: { Title: `${(TIPOS[d.c.cbte_tipo] || {}).nombre || "Comprobante"} ${String(d.c.pto_vta).padStart(4, "0")}-${String(d.c.cbte_nro).padStart(8, "0")}`, Author: d.emisor.razon } });
  const trozos = [];
  doc.on("data", (t) => trozos.push(t));
  const fin = new Promise((ok) => doc.on("end", ok));
  const { numero } = dibujar(doc, d);

  // Pie: QR + CAE
  const yP = 722;
  doc.rect(28, yP - 6, 539, 100).lineWidth(0.7).strokeColor("#000").stroke();
  doc.image(qrPng, 34, yP, { width: 88 });
  doc.fillColor("#000").font("Helvetica-Bold").fontSize(11).text("Comprobante Autorizado", 134, yP + 6);
  doc.font("Helvetica").fontSize(7).text("Esta Agencia no se responsabiliza por los datos ingresados en el detalle de la operación", 134, yP + 22, { width: 185 });
  doc.font("Helvetica-Bold").fontSize(10).text("CAE N°: ", 134, yP + 48, { continued: true }).font("Helvetica").text(String(d.c.cae));
  doc.font("Helvetica-Bold").text("Fecha de Vto. de CAE: ", 134, yP + 64, { continued: true }).font("Helvetica").text(fechaAR(aYMD(d.c.cae_vto)));
  if (d.prueba) {
    doc.font("Helvetica-Bold").fontSize(8).fillColor("#b00020").text("Comprobante emitido en el ambiente de pruebas de ARCA: no tiene validez fiscal.", 335, yP + 6, { width: 225 });
    doc.fillColor("#000");
  }
  const { start, count } = doc.bufferedPageRange();
  for (let i = 0; i < count; i++) {
    doc.switchToPage(start + i);
    doc.fillColor("#000").font("Helvetica").fontSize(8).text(`Pág. ${i + 1}/${count}  -  ${numero}`, 400, 806, { width: 160, align: "right", lineBreak: false });
  }
  doc.end();
  await fin;
  return { buffer: Buffer.concat(trozos), nombre: `${[3, 8, 13].includes(Number(d.c.cbte_tipo)) ? "Nota de credito" : "Factura"} ${(TIPOS[d.c.cbte_tipo] || {}).letra || ""} ${numero}.pdf`.replace(/\s+/g, " "), prueba: d.prueba };
}

module.exports = { generarPdf, construirQrUrl, cuitFmt };
