// IVA: los precios del taller se cargan CON IVA incluido (precio final al cliente).
// Mismo cálculo que backend/src/utils/iva.js.
export const ALICUOTA_IVA = 21;

const redondear2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

export function desglosarIva(total, alicuota = ALICUOTA_IVA) {
  const t = redondear2(total);
  const neto = redondear2(t / (1 + Number(alicuota) / 100));
  return { neto, iva: redondear2(t - neto), total: t };
}

// Solo el Responsable Inscripto discrimina IVA en sus comprobantes.
export function discriminaIva(condicion) {
  return String(condicion || "").toUpperCase() === "RESPONSABLE_INSCRIPTO";
}
