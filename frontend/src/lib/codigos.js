// Utilidades para comparar códigos de barras / internos sin que importen mayúsculas,
// espacios, guiones, puntos ni apóstrofes (los lectores a veces cambian "-" por "'").
export const claveCodigo = (c) => String(c || "").toLowerCase().replace(/[\s\-_.'`´]/g, "");

export const separarAlternativos = (valor) =>
  (Array.isArray(valor) ? valor : String(valor || "").split(/[,\n;|]+/)).map((c) => String(c || "").trim()).filter(Boolean);

export const codigosDeItem = (item) =>
  Array.from(new Set([String(item?.codigo || "").trim(), ...separarAlternativos(item?.codigos_alternativos)].filter(Boolean)));

// ¿Lo escrito parece un código (una sola palabra de 3 o más caracteres con algún número)?
export const pareceCodigo = (t) => /^[^\s]{3,}$/.test(String(t || "").trim()) && /\d/.test(String(t || ""));

export const hayCodigoExacto = (items, codigo) =>
  items.some((it) => codigosDeItem(it).some((c) => claveCodigo(c) === claveCodigo(codigo)));

// "3*codigo" -> { cantidad: 3, texto: "codigo" }. Sin "*" devuelve cantidad 1.
export function separarMultiplicador(entrada) {
  const m = String(entrada || "").trim().match(/^(\d+(?:[.,]\d{1,3})?)\s*\*\s*(.+)$/);
  if (!m) return { cantidad: 1, texto: String(entrada || "").trim() };
  const cantidad = Number(m[1].replace(",", "."));
  if (!(cantidad > 0) || cantidad > 999) return { cantidad: 1, texto: String(entrada || "").trim() };
  return { cantidad, texto: m[2].trim() };
}
