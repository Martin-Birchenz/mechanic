// Página pública de cada taller. La elige el superadmin (estándar o un diseño a medida);
// todas se ven en /p/:slug.
export const OPCIONES_PAGINA = [
  { valor: "auto", etiqueta: "Automática" },
  { valor: "estandar", etiqueta: "Estándar" },
  { valor: "fischer", etiqueta: "A medida: Fischer" },
  { valor: "litoral", etiqueta: "A medida: Taller Litoral" },
  { valor: "ozono", etiqueta: "A medida: Ozono" },
  { valor: "sp", etiqueta: "A medida: SP Taller Mecánico" },
];

// Si el superadmin no eligió nada, se decide por el nombre del taller (como antes).
export function paginaPorSlug(slug) {
  if (!slug) return null;
  const s = slug.toLowerCase();
  if (s.includes("fischer")) return "fischer";
  if (s.includes("litoral") || s.includes("diego")) return "litoral";
  if (s.includes("ozono")) return "ozono";
  if (s === "taller-sp") return "sp";
  return null;
}

// null = portal estándar.
export const paginaEfectiva = (slug, elegida) =>
  !elegida || elegida === "auto" ? paginaPorSlug(slug) : elegida === "estandar" ? null : elegida;

export const rutaPaginaTaller = (slug) => `/p/${slug}`;
