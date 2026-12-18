import { useState } from "react";
import { X, Printer } from "lucide-react";
import { abrirImpresion } from "../lib/imprimir";
import { htmlEtiquetas, codigoParaEtiqueta } from "../lib/etiquetas";

// Ventanita para elegir cuántas etiquetas imprimir de un artículo.
export default function ImprimirEtiquetas({ item, onCerrar }) {
  const [copias, setCopias] = useState(6);
  const [conPrecio, setConPrecio] = useState(true);
  const [error, setError] = useState("");

  const imprimir = () => {
    const html = htmlEtiquetas({ item, copias, conPrecio });
    if (!html) return setError("Este artículo no tiene código.");
    if (!abrirImpresion(`Etiquetas ${item.nombre}`, html)) setError("El navegador bloqueó la ventana. Permití las ventanas emergentes e intentá de nuevo.");
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" role="dialog" aria-label="Imprimir etiquetas">
      <div className="bg-white rounded-xl p-5 w-full max-w-sm space-y-3">
        <div className="flex justify-between items-start gap-2">
          <div>
            <h2 className="font-black text-lg">Etiquetas</h2>
            <p className="text-xs text-stone-600 font-semibold">{item.nombre} · código {codigoParaEtiqueta(item)}</p>
          </div>
          <button type="button" onClick={onCerrar} aria-label="Cerrar" className="cursor-pointer"><X className="w-5 h-5" /></button>
        </div>
        <label className="block text-sm font-bold">¿Cuántas etiquetas?
          <input type="number" min="1" max="60" value={copias} onChange={(e) => setCopias(e.target.value)} className="mt-1 w-full border border-stone-300 rounded-lg px-2 py-2 font-semibold" />
        </label>
        <label className="flex items-center gap-2 text-sm font-semibold">
          <input type="checkbox" checked={conPrecio} onChange={(e) => setConPrecio(e.target.checked)} /> Mostrar el precio
        </label>
        {error && <p className="text-sm text-red-700 font-bold">{error}</p>}
        <button type="button" onClick={imprimir} className="w-full bg-stone-900 text-amber-400 font-black rounded-lg py-2.5 inline-flex items-center justify-center gap-2 cursor-pointer">
          <Printer className="w-4 h-4" /> Imprimir
        </button>
        <p className="text-[11px] text-stone-500 font-semibold">Sale en hoja A4 (3 por fila). Para tambores, pegala en el tambor y escaneala para cargar o descontar.</p>
      </div>
    </div>
  );
}
