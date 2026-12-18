import JsBarcode from "jsbarcode";
import { escaparHtml, dinero } from "./imprimir.js";

// Código que va en la etiqueta: el interno; si no tiene, el primero alternativo.
export function codigoParaEtiqueta(item) {
  const interno = String(item?.codigo || "").trim();
  if (interno) return interno;
  return String(item?.codigos_alternativos || "").split(/[,\n;|]+/).map((c) => c.trim()).find(Boolean) || "";
}

// Dibuja el código de barras (Code 128) como SVG listo para pegar en el HTML.
export function svgCodigoBarras(texto) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  JsBarcode(svg, texto, { format: "CODE128", displayValue: false, height: 40, margin: 0, width: 1.6 });
  return svg.outerHTML;
}

// Hoja de etiquetas (3 columnas). `copias` repite la misma etiqueta.
export function htmlEtiquetas({ item, copias = 6, conPrecio = true, taller = "" }) {
  const codigo = codigoParaEtiqueta(item);
  if (!codigo) return "";
  const n = Math.min(Math.max(parseInt(copias, 10) || 1, 1), 60);
  const barras = svgCodigoBarras(codigo);
  const precio = conPrecio && Number(item.precio_venta) > 0 ? `<div class="p">${escaparHtml(dinero(item.precio_venta))}</div>` : "";
  const una = `<div class="et"><div class="n">${escaparHtml(item.nombre)}${item.marca ? ` · ${escaparHtml(item.marca)}` : ""}</div>${barras}<div class="c">${escaparHtml(codigo)}</div>${precio}</div>`;
  return `<style>
    body { padding: 8mm !important; }
    .hoja { display: grid; grid-template-columns: repeat(3, 1fr); gap: 3mm; }
    .et { border: 1px dashed #bbb; padding: 2.5mm; text-align: center; break-inside: avoid; height: 32mm; overflow: hidden; display: flex; flex-direction: column; justify-content: center; align-items: center; }
    .et svg { width: 100%; height: 11mm; }
    .n { font-size: 9px; font-weight: 700; line-height: 1.1; max-height: 2.4em; overflow: hidden; }
    .c { font-size: 9px; letter-spacing: .5px; font-family: monospace; }
    .p { font-size: 13px; font-weight: 800; }
  </style><div class="hoja" aria-label="${escaparHtml(taller)}">${Array.from({ length: n }, () => una).join("")}</div>`;
}
