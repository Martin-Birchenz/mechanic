// Líquidos a granel (aceite, refrigerante...): artículos del stock medidos en litros.
export const esGranel = (it) => String(it?.unidad || "u").toLowerCase() === "l";

export const redondear3 = (n) => Math.round((Number(n) || 0) * 1000) / 1000;

// 187.5 -> "187,5 L" (si es granel) o "12" (si es unidad).
export const fmtCant = (n, it) => {
  const t = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 3 }).format(Number(n) || 0);
  return esGranel(it) ? `${t} L` : t;
};
