// Códigos de artículos (internos y de barras): cada código tiene que pertenecer a UN solo artículo.
// Se comparan sin importar mayúsculas, espacios, guiones, puntos ni apóstrofes
// (los lectores a veces cambian "-" por "'").

const claveCodigo = (c) => String(c ?? "").toLowerCase().replace(/[\s\-_.'`´]/g, "");

const separarCodigos = (v) =>
  (Array.isArray(v) ? v : String(v ?? "").split(/[,\n;|]+/))
    .map((c) => String(c ?? "").trim())
    .filter(Boolean);

// Todos los códigos de un artículo (el interno primero), sin repetidos.
const codigosDe = (fila) => {
  const vistos = new Set();
  const lista = [];
  for (const c of [fila?.codigo, ...separarCodigos(fila?.codigos_alternativos)]) {
    const texto = String(c ?? "").trim();
    const k = claveCodigo(texto);
    if (!k || vistos.has(k)) continue;
    vistos.add(k);
    lista.push(texto);
  }
  return lista;
};

// Mapa clave -> fila del artículo dueño. Si ya hay dos dueños de la misma clave, queda el primero.
const mapaDeCodigos = (filas) => {
  const mapa = new Map();
  for (const f of filas) {
    for (const c of codigosDe(f)) {
      const k = claveCodigo(c);
      if (!mapa.has(k)) mapa.set(k, f);
    }
  }
  return mapa;
};

// Códigos de `codigos` que ya son de OTRO artículo (distinto de excluirId).
const conflictosDe = (mapa, codigos, excluirId) => {
  const res = [];
  for (const c of codigos) {
    const dueno = mapa.get(claveCodigo(c));
    if (dueno && String(dueno.id) !== String(excluirId ?? "")) res.push({ codigo: c, dueno });
  }
  return res;
};

const textoConflicto = (c) => `El código «${c.codigo}» ya es del artículo «${c.dueno.nombre}»${c.dueno.marca ? ` (${c.dueno.marca})` : ""}.`;

// Grupos de artículos que comparten algún código (para el reporte de revisión).
const gruposRepetidos = (filas) => {
  const porClave = new Map();
  for (const f of filas) {
    for (const c of codigosDe(f)) {
      const k = claveCodigo(c);
      porClave.set(k, [...(porClave.get(k) || []), { fila: f, codigo: c }]);
    }
  }
  const grupos = [];
  for (const [, lista] of porClave) {
    const ids = new Set(lista.map((x) => x.fila.id));
    if (ids.size < 2) continue;
    grupos.push({
      codigo: lista[0].codigo,
      articulos: [...ids].map((id) => {
        const f = lista.find((x) => x.fila.id === id).fila;
        return { id: f.id, nombre: f.nombre, marca: f.marca || null, codigo: f.codigo || null, stock_actual: Number(f.stock_actual) || 0 };
      }),
    });
  }
  return grupos.sort((a, b) => a.codigo.localeCompare(b.codigo));
};

module.exports = { claveCodigo, separarCodigos, codigosDe, mapaDeCodigos, conflictosDe, textoConflicto, gruposRepetidos };
