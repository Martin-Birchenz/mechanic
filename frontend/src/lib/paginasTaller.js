// Talleres que tienen una página a medida (por slug). Los demás usan el portal estándar /p/:slug.
export const PAGINAS_A_MEDIDA_POR_SLUG = {
  "taller-integral-litoral": "/clientes/taller-litoral",
  "taller-sp": "/clientes/sp-taller-mecanico",
};

export const rutaPaginaTaller = (slug) => PAGINAS_A_MEDIDA_POR_SLUG[slug] || `/p/${slug}`;
