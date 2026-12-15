// Sugiere a qué línea de la lista de un proveedor corresponde cada artículo del stock.
// Compara por palabras (marca, grado de aceite, presentación) y nunca "adivina": solo propone
// cuando hay una coincidencia clara y única. El usuario confirma antes de vincular.

const STOP = new Set(["X", "DE", "DEL", "LA", "EL", "BOTELLA", "BALDE", "TAMBOR", "ENVASE", "LUBRICANTE", "UN", "UNIDAD", "UNID"]);
const UNIDADES = { ML: "ML", CC: "ML", CM3: "ML", L: "L", LT: "L", LTS: "L", LITRO: "L", LITROS: "L" };

function normalizarTexto(texto) {
  return String(texto || "")
    .toUpperCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/,/g, ".")
    // "10 W 30", "75W 80", "5w-40" -> "10W30"
    .replace(/(\d+)\s*W\s*[- ]?\s*(\d+)/g, "$1W$2")
    // "1 lts", "500 ml", "4.730L" -> "1L", "500ML", "4.73L"
    .replace(/(\d+(?:\.\d+)?)\s*(ML|CC|CM3|LTS|LT|LITROS|LITRO|L)\b/g, (_, n, u) => `${Number(n)}${UNIDADES[u]}`);
}

function partir(texto) {
  return normalizarTexto(texto)
    .split(/[^A-Z0-9.]+/)
    .map((t) => t.replace(/^\.+|\.+$/g, ""))
    .filter(Boolean);
}

// `extraIgnorar`: textos que no describen el producto (marca, códigos). Se parten igual que la
// descripción, así "23-003-40" o "80061 / 81087" se descartan completos.
function tokens(texto, extraIgnorar = []) {
  const ignorar = new Set(extraIgnorar.flatMap((t) => partir(t)));
  const lista = partir(texto)
    .filter((t) => !STOP.has(t) && !ignorar.has(t))
    // palabras largas se recortan para tolerar "SYNTHETIC"/"SYNTHET"
    .map((t) => (/^[A-Z]{7,}$/.test(t) ? t.slice(0, 6) : t));
  return new Set(lista);
}

const esTamano = (t) => /^\d+(\.\d+)?(ML|L)$/.test(t);

function puntaje(a, b) {
  const tamA = [...a].filter(esTamano);
  const tamB = [...b].filter(esTamano);
  // Si los dos dicen cuánto contiene y no coincide (250 ml vs 500 ml), no es el mismo producto.
  if (tamA.length && tamB.length && !tamA.some((t) => tamB.includes(t))) return 0;
  // Si uno solo dice la presentación (1L), no pesa: no es una diferencia de producto.
  const sinTam = (set) => new Set([...set].filter((t) => !esTamano(t)));
  if (!(tamA.length && tamB.length)) { a = sinTam(a); b = sinTam(b); }
  let comunes = 0;
  for (const t of a) if (b.has(t)) comunes += 1;
  const union = a.size + b.size - comunes;
  return union === 0 ? 0 : comunes / union;
}

const soloAlfanum = (t) => String(t || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

// ¿El código de la lista aparece en el nombre o en el código del artículo? Es la forma más segura de
// reconocer repuestos ("EC48810HP" en el nombre = "EC48810 HP" en la lista). Pide al menos 5 caracteres.
function codigoCoincide(stockItem, listaItem) {
  const c = soloAlfanum(listaItem.codigo);
  if (c.length < 5) return false;
  if (soloAlfanum(stockItem.codigo) === c) return true;
  return String(stockItem.nombre || "")
    .toUpperCase()
    .split(/[\s/,;()]+/)
    .some((t) => soloAlfanum(t) === c);
}

// Las palabras de cada línea de la lista se calculan una sola vez (la lista puede tener decenas de miles).
const cacheTokens = new WeakMap();
function tokensDeLinea(it, marca) {
  let t = cacheTokens.get(it);
  if (!t) { t = tokens(it.descripcion, [marca, it.codigo]); cacheTokens.set(it, t); }
  return t;
}

// stockItem: { id, nombre, marca, codigo }   listaItems: [{ id, marca, codigo, descripcion }]
function mejorCoincidencia(stockItem, listaItems, { umbral = 0.85, ventaja = 0.1 } = {}) {
  const marca = String(stockItem.marca || "").trim().toUpperCase();
  if (!marca) return null;
  const a = tokens(stockItem.nombre, [marca, stockItem.codigo]);
  if (a.size === 0) return null;
  const candidatos = [];
  for (const it of listaItems) {
    if (String(it.marca || "").trim().toUpperCase() !== marca) continue;
    const porCodigo = codigoCoincide(stockItem, it);
    const p = porCodigo ? 1 : puntaje(a, tokensDeLinea(it, marca));
    if (p > 0) candidatos.push({ item: it, puntaje: p, porCodigo });
  }
  candidatos.sort((x, y) => y.puntaje - x.puntaje);
  const [mejor, segundo] = candidatos;
  if (!mejor || mejor.puntaje < umbral) return null;
  if (segundo && mejor.puntaje - segundo.puntaje < ventaja) return null;
  return { lista: mejor.item, puntaje: Math.round(mejor.puntaje * 100) / 100, metodo: mejor.porCodigo ? "codigo" : "nombre" };
}

module.exports = { normalizarTexto, tokens, puntaje, mejorCoincidencia };
