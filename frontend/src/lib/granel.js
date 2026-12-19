// Artículos a granel: líquidos (aceite, refrigerante) medidos en litros y garrafas de gas medidas en kilos.
// La unidad se guarda como "L", "KG" o "u" (unidades sueltas).
export const unidadGranel = (it) => {
  const u = String(it?.unidad || "u").toLowerCase();
  return u === "l" ? "L" : u === "kg" ? "KG" : null;
};
export const esGranel = (it) => unidadGranel(it) !== null;

export const redondear3 = (n) => Math.round((Number(n) || 0) * 1000) / 1000;

// 187.5 -> "187,5 L" / "11,3 kg" (si es granel) o "12" (si es unidad).
export const fmtCant = (n, it) => {
  const t = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 3 }).format(Number(n) || 0);
  const u = unidadGranel(it);
  return u === "L" ? `${t} L` : u === "KG" ? `${t} kg` : t;
};

// Nombre de la medida para los textos: "litros" / "kilos".
export const nombreMedida = (it) => (unidadGranel(it) === "KG" ? "kilos" : "litros");
