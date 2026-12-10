// Lee una lista de precios de un proveedor (Excel o CSV ya convertido a filas) y la deja lista para importar.
// Todo pasa en el navegador: acá solo se detectan las columnas y se limpian las filas.

export const normalizar = (t) =>
  String(t ?? "")
    .toUpperCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim();

const esTexto = (v) => typeof v === "string" && v.trim() !== "";

export function aNumero(v) {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (!esTexto(v)) return null;
  let s = v.replace(/[$\s]/g, "");
  if (!/^-?[\d.,]+$/.test(s)) return null;
  if (s.includes(",") && s.includes(".")) s = s.replace(/\./g, "").replace(",", ".");
  else if (s.includes(",")) s = s.replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const aCodigo = (v) => {
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : String(v);
  return String(v ?? "").trim();
};

// Encuentra la fila de títulos y devuelve las columnas con su nombre y un ejemplo.
export function analizarHoja(filas) {
  let h = -1;
  for (let i = 0; i < Math.min(filas.length, 60); i += 1) {
    const textos = (filas[i] || []).map(normalizar);
    const hayDesc = textos.some((t) => /^(DESCRIPCION|DETALLE|PRODUCTO|ARTICULO)$/.test(t));
    const hayCod = textos.some((t) => /^(CODIGO|SKU|COD|COD\.|REFERENCIA|ARTICULO)$/.test(t));
    if (hayDesc && hayCod) { h = i; break; }
  }
  if (h === -1) return { ok: false, motivo: "No encontré la fila de títulos (necesito al menos una columna de código y una de descripción)." };

  const ancho = Math.max(...filas.slice(h, h + 50).map((f) => (f || []).length), 0);
  const muestra = filas.slice(h + 1, h + 201).filter((f) => (f || []).some((c) => c !== "" && c != null));
  const columnas = [];
  for (let c = 0; c < ancho; c += 1) {
    let label = esTexto(filas[h][c]) ? filas[h][c].trim() : "";
    // Títulos "flotantes" arriba de la fila de títulos (ej. "Precio Neto a 30 días")
    if (!label) {
      for (let r = h - 1; r >= Math.max(0, h - 8) && !label; r -= 1) if (esTexto(filas[r]?.[c])) label = filas[r][c].trim();
    }
    const valores = muestra.map((f) => f[c]).filter((v) => v !== "" && v != null);
    if (valores.length === 0) continue;
    const numericos = valores.filter((v) => aNumero(v) !== null).length;
    columnas.push({ idx: c, label: label || `Columna ${c + 1}`, ejemplo: String(valores[0]).slice(0, 40), numerica: numericos / valores.length > 0.8 });
  }

  const buscar = (re, soloTexto = true) => columnas.find((col) => re.test(normalizar(col.label)) && (!soloTexto || !col.numerica || /SKU|COD/.test(normalizar(col.label))));
  const sugerido = {
    codigo: (buscar(/^SKU$/) || buscar(/^(CODIGO|COD|COD\.|REFERENCIA|ARTICULO)$/))?.idx ?? null,
    marca: buscar(/^(LINEA|MARCA|FABRICANTE)$/)?.idx ?? null,
    rubro: buscar(/^(FAMILIA|RUBRO|CATEGORIA|GRUPO)$/)?.idx ?? null,
    descripcion: buscar(/^(DESCRIPCION|DETALLE|PRODUCTO)$/)?.idx ?? null,
  };
  const precios = columnas.filter((col) => col.numerica && /PRECIO|LISTA|NETO|COSTO|\$/.test(normalizar(col.label)));
  return { ok: true, filaTitulos: h, columnas, sugerido, precios };
}

// mapa: { codigo, marca, rubro, descripcion, precio } = índices de columna; marcaFija: texto si el archivo no tiene marca.
export function extraerLineas(filas, filaTitulos, mapa, marcaFija = "") {
  const lineas = new Map();
  const descartadas = [];
  let repetidas = 0;
  for (let i = filaTitulos + 1; i < filas.length; i += 1) {
    const f = filas[i] || [];
    if (!f.some((c) => c !== "" && c != null)) continue;
    const codigo = aCodigo(f[mapa.codigo]);
    const descBase = String(f[mapa.descripcion] ?? "").trim();
    // Filas de título, subtotales o separadores: no tienen código ni descripción
    if (!codigo && !descBase) continue;
    if (!codigo) { descartadas.push({ fila: i + 1, motivo: "sin código" }); continue; }
    const precio = aNumero(f[mapa.precio]);
    if (precio === null || precio <= 0) { descartadas.push({ fila: i + 1, codigo, motivo: "sin precio" }); continue; }
    const marca = (mapa.marca != null ? String(f[mapa.marca] ?? "").trim() : "") || marcaFija.trim();
    if (!marca) { descartadas.push({ fila: i + 1, codigo, motivo: "sin marca" }); continue; }
    const rubro = mapa.rubro != null ? String(f[mapa.rubro] ?? "").trim() : "";
    const partes = [rubro, descBase].filter((t) => t && t !== "-");
    const descripcion = (partes.join(" ") || codigo).slice(0, 255);
    const clave = `${marca}|${codigo}`;
    if (lineas.has(clave)) repetidas += 1;
    lineas.set(clave, { codigo: codigo.slice(0, 80), marca: marca.slice(0, 80), rubro: rubro.slice(0, 100), descripcion, precio: Math.round(precio * 100) / 100 });
  }
  return { lineas: [...lineas.values()], descartadas, repetidas };
}
