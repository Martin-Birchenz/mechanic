// Tema de marca del portal público: a partir del color del taller calcula las variantes
// que usan las páginas públicas (ver portal-tema.css). Sin color, queda el diseño estándar (ámbar).

const ESTANDAR = {
  "--marca": "#f59e0b",
  "--marca-texto": "#0c0a09",
  "--marca-claro": "#fbbf24",
  "--marca-oscuro": "#b45309",
  "--marca-suave": "#fef3c7",
  "--marca-borde": "#fbbf24",
};

const HEX = /^#[0-9a-fA-F]{6}$/;

const aRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const aHex = (rgb) =>
  "#" + rgb.map((n) => Math.round(Math.max(0, Math.min(255, n))).toString(16).padStart(2, "0")).join("");
const mezclar = (hex, con, parte) => {
  const a = aRgb(hex);
  const b = aRgb(con);
  return aHex(a.map((v, i) => v * (1 - parte) + b[i] * parte));
};
const luminancia = (hex) => {
  const [r, g, b] = aRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

export function colorValido(valor) {
  return typeof valor === "string" && HEX.test(valor.trim());
}

// Devuelve las variables CSS para poner en el contenedor de la página.
export function estiloTema(colorMarca) {
  if (!colorValido(colorMarca)) return ESTANDAR;
  const marca = colorMarca.trim();
  const clara = luminancia(marca) > 0.4;
  // Texto sobre el color: negro si el color es claro, blanco si es oscuro.
  const texto = clara ? "#0c0a09" : "#ffffff";
  // Para texto sobre fondo blanco: el color oscurecido hasta tener buen contraste.
  let oscuro = marca;
  for (let i = 0; i < 6 && luminancia(oscuro) > 0.16; i += 1) oscuro = mezclar(oscuro, "#000000", 0.2);
  // Para texto sobre fondo oscuro (stone-900): el color aclarado hasta ser legible.
  let claro = marca;
  for (let i = 0; i < 6 && luminancia(claro) < 0.3; i += 1) claro = mezclar(claro, "#ffffff", 0.2);
  return {
    "--marca": marca,
    "--marca-texto": texto,
    "--marca-claro": claro,
    "--marca-oscuro": oscuro,
    "--marca-suave": mezclar(marca, "#ffffff", 0.88),
    "--marca-borde": mezclar(marca, "#ffffff", 0.45),
  };
}
