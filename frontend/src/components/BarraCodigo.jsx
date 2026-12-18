import { useMemo } from "react";
import { svgCodigoBarras } from "../lib/etiquetas";

// Dibuja el código de barras (Code 128) de un código. Si el código tiene caracteres que
// no se pueden dibujar, no muestra nada. El SVG lo genera la librería: el texto no entra como HTML.
export default function BarraCodigo({ codigo, alto = 28, className = "" }) {
  const svg = useMemo(() => {
    const c = String(codigo || "").trim();
    if (!c) return "";
    try { return svgCodigoBarras(c); } catch { return ""; }
  }, [codigo]);
  if (!svg) return null;
  return <div aria-hidden="true" className={`[&>svg]:w-full [&>svg]:max-w-40 ${className}`} style={{ height: alto }} dangerouslySetInnerHTML={{ __html: svg.replace(/height="[^"]*"/, `height="${alto}"`).replace(/<svg /, '<svg preserveAspectRatio="none" ') }} />;
}
