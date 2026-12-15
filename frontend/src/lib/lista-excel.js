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
    const hayDesc = textos.some((t) => /^(DESCRIPCION|DETALLE|PRODUCTO|ARTICULO|NOMBRE)$/.test(t));
    const hayCod = textos.some((t) => /^(CODIGO|SKU|COD|COD\.|REFERENCIA|ARTICULO|EAN|CODIGO DE BARRAS|COD\. BARRAS)$/.test(t));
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

// ---- Importar artículos al stock propio ----

export function sugerirColumnasStock(columnas) {
  const buscar = (re) => columnas.find((c) => re.test(normalizar(c.label)))?.idx ?? null;
  return {
    // Si el archivo trae una columna de código interno y otra de barras, cada una va a su campo.
    // Si solo trae barras, ese es el código del artículo.
    codigo: buscar(/^(CODIGO|COD|COD\.|SKU|CODIGO INTERNO|REFERENCIA)$/) ?? buscar(/^(EAN|CODIGO DE BARRAS|COD\.? BARRAS|CODIGO BARRAS|BARRAS)$/),
    codigos_alternativos: buscar(/^(EAN|CODIGO DE BARRAS|COD\.? BARRAS|CODIGO BARRAS|BARRAS)$/),
    nombre: buscar(/^(NOMBRE|DESCRIPCION|DETALLE|PRODUCTO|ARTICULO)$/),
    marca: buscar(/^(MARCA|LINEA|FABRICANTE)$/),
    tipo: buscar(/^(TIPO|RUBRO|CATEGORIA|FAMILIA)$/),
    stock_actual: buscar(/^(STOCK|STOCK ACTUAL|CANTIDAD|EXISTENCIA|EXISTENCIAS|UNIDADES)$/),
    stock_minimo: buscar(/^(STOCK MINIMO|MINIMO|STOCK MIN\.?)$/),
    precio_costo: buscar(/^(COSTO|PRECIO COSTO|PRECIO DE COSTO)$/),
    precio_venta: buscar(/^(PRECIO|PRECIO VENTA|PRECIO DE VENTA|PRECIO CON IVA|PVP|PRECIO FINAL)$/),
  };
}

const tipoDe = (v, porDefecto) => {
  const t = normalizar(v);
  if (!t) return porDefecto;
  if (/MANO|SERVICIO/.test(t)) return "MANO_DE_OBRA";
  if (/LUBRIC|ACEITE/.test(t)) return "LUBRICANTE";
  return "REPUESTO";
};

// mapa: índices de columna. opciones: { tipoPorDefecto, factorVenta, factorCosto }
export function extraerStock(filas, filaTitulos, mapa, { tipoPorDefecto = "REPUESTO", factorVenta = 1, factorCosto = 1 } = {}) {
  const items = new Map();
  const descartadas = [];
  const avisos = { negativos: 0, invalidos: 0, repetidos: 0 };
  const num = (v, entero) => {
    if (v === "" || v == null) return undefined;
    const n = aNumero(v);
    if (n === null) { avisos.invalidos += 1; return undefined; }
    if (n < 0) { avisos.negativos += 1; return 0; }
    return entero ? Math.round(n) : n;
  };
  for (let i = filaTitulos + 1; i < filas.length; i += 1) {
    const f = filas[i] || [];
    if (!f.some((c) => c !== "" && c != null)) continue;
    const codigo = String(f[mapa.codigo] ?? "").trim();
    const nombre = String(f[mapa.nombre] ?? "").trim();
    if (!codigo && !nombre) continue;
    if (!codigo) { descartadas.push({ fila: i + 1, motivo: "sin código" }); continue; }
    if (!nombre) { descartadas.push({ fila: i + 1, codigo, motivo: "sin nombre" }); continue; }
    const venta = mapa.precio_venta != null ? num(f[mapa.precio_venta]) : undefined;
    const costo = mapa.precio_costo != null ? num(f[mapa.precio_costo]) : undefined;
    const item = {
      codigo: codigo.slice(0, 80),
      nombre: nombre.slice(0, 255),
      marca: mapa.marca != null ? String(f[mapa.marca] ?? "").trim() || undefined : undefined,
      tipo: mapa.tipo != null ? tipoDe(f[mapa.tipo], tipoPorDefecto) : tipoPorDefecto,
      stock_actual: mapa.stock_actual != null ? num(f[mapa.stock_actual], true) : undefined,
      stock_minimo: mapa.stock_minimo != null ? num(f[mapa.stock_minimo], true) : undefined,
      precio_venta: venta === undefined ? undefined : Math.round(venta * factorVenta * 100) / 100,
      precio_costo: costo === undefined ? undefined : Math.round(costo * factorCosto * 100) / 100,
    };
    if (mapa.codigos_alternativos != null && mapa.codigos_alternativos !== mapa.codigo) {
      const barras = String(f[mapa.codigos_alternativos] ?? "").trim();
      if (barras) item.codigos_alternativos = barras.slice(0, 250);
    }
    const clave = item.codigo.toLowerCase();
    if (items.has(clave)) avisos.repetidos += 1;
    items.set(clave, item);
  }
  return { items: [...items.values()], descartadas, avisos };
}

// ---- Importar clientes / proveedores ----

// campos: { clave: { re: RegExp de títulos que lo identifican } }. Busca la fila de títulos entre las primeras 30.
export function analizarContactos(filas, campos) {
  let mejor = { fila: -1, aciertos: 0 };
  for (let i = 0; i < Math.min(filas.length, 30); i += 1) {
    const textos = (filas[i] || []).map((c) => normalizar(c));
    const aciertos = Object.values(campos).filter((c) => textos.some((t) => c.re.test(t))).length;
    if (aciertos > mejor.aciertos) mejor = { fila: i, aciertos };
  }
  if (mejor.fila === -1) return { ok: false, motivo: "No encontré la fila de títulos (por ejemplo «Nombre» y «Teléfono»)." };
  const h = mejor.fila;
  const ancho = Math.max(...filas.slice(h, h + 50).map((f) => (f || []).length), 0);
  const muestra = filas.slice(h + 1, h + 101);
  const columnas = [];
  for (let c = 0; c < ancho; c += 1) {
    const label = esTexto(filas[h][c]) ? filas[h][c].trim() : "";
    const valores = muestra.map((f) => f?.[c]).filter((v) => v !== "" && v != null);
    if (!label && valores.length === 0) continue;
    columnas.push({ idx: c, label: label || `Columna ${c + 1}`, ejemplo: valores.length ? String(valores[0]).slice(0, 40) : "" });
  }
  const sugerido = Object.fromEntries(Object.entries(campos).map(([k, v]) => [k, columnas.find((col) => v.re.test(normalizar(col.label)))?.idx ?? null]));
  return { ok: true, filaTitulos: h, columnas, sugerido };
}

const aTexto = (v) => (typeof v === "number" ? (Number.isInteger(v) ? String(v) : String(Math.round(v))) : String(v ?? "").trim());

// mapa: { campo: índice de columna }; numericos: campos que se leen como número (año, km).
export function extraerContactos(filas, filaTitulos, mapa, { obligatorio, numericos = [] }) {
  const out = [];
  const descartadas = [];
  for (let i = filaTitulos + 1; i < filas.length; i += 1) {
    const f = filas[i] || [];
    if (!f.some((c) => c !== "" && c != null)) continue;
    const fila = {};
    for (const [campo, idx] of Object.entries(mapa)) {
      if (idx == null) continue;
      if (numericos.includes(campo)) {
        const n = aNumero(f[idx]);
        if (n !== null && n >= 0) fila[campo] = Math.round(n);
      } else {
        const t = aTexto(f[idx]);
        if (t) fila[campo] = t;
      }
    }
    if (!fila[obligatorio]) { descartadas.push({ fila: i + 1, motivo: `sin ${obligatorio === "nombre_completo" || obligatorio === "nombre" ? "nombre" : obligatorio}` }); continue; }
    out.push(fila);
  }
  return { filas: out, descartadas };
}
