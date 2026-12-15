import { useEffect, useState } from "react";
import { X, CheckCircle2, AlertTriangle, Pencil } from "lucide-react";
import { apiFetch } from "../api/client";

// Muestra los códigos (internos o de barras) que hoy están en más de un artículo.
// El lector toma el primero que encuentra, así que conviene dejar cada código en un solo artículo.
export default function RevisarCodigos({ onCerrar, onEditar }) {
  const [grupos, setGrupos] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let vivo = true;
    apiFetch("/gestion/stock/codigos-repetidos")
      .then((r) => vivo && setGrupos(r.data || []))
      .catch((e) => vivo && setError(e.message || "No se pudo revisar."));
    return () => { vivo = false; };
  }, []);

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-start justify-center p-3 overflow-y-auto" role="dialog" aria-modal="true" aria-label="Códigos repetidos">
      <div className="bg-white rounded-xl border border-stone-300 w-full max-w-2xl mt-6 p-4 space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-black">Revisar códigos repetidos</h2>
            <p className="text-xs font-semibold text-stone-600">Un código tiene que ser de un solo artículo. Si está en dos, el lector puede agarrar el equivocado.</p>
          </div>
          <button type="button" onClick={onCerrar} aria-label="Cerrar" className="p-1.5 rounded-lg hover:bg-stone-100 cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
        {error && <p role="alert" className="text-xs font-bold text-red-700">{error}</p>}
        {!error && grupos === null && <p className="text-xs font-semibold text-stone-500">Revisando…</p>}
        {grupos && grupos.length === 0 && (
          <p role="status" className="flex items-center gap-2 text-sm font-bold text-emerald-800 bg-emerald-50 border border-emerald-300 rounded-lg px-3 py-2">
            <CheckCircle2 className="w-4 h-4" /> Está todo bien: ningún código se repite.
          </p>
        )}
        {grupos && grupos.length > 0 && (
          <>
            <p className="text-xs font-bold text-amber-800 flex items-center gap-1.5"><AlertTriangle className="w-4 h-4" /> {grupos.length} código(s) repetidos. Tocá «Editar» en uno de los artículos y sacale ese código (o borrá el artículo duplicado).</p>
            <ul className="space-y-2">
              {grupos.map((g) => (
                <li key={g.codigo} className="border border-stone-200 rounded-lg p-2">
                  <p className="text-xs font-black mb-1">Código <span className="font-mono">{g.codigo}</span></p>
                  <ul className="divide-y divide-stone-100">
                    {g.articulos.map((a) => (
                      <li key={a.id} className="py-1 flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold">{a.nombre}{a.marca ? ` (${a.marca})` : ""} <span className="text-stone-500">· stock {a.stock_actual}</span></span>
                        <button type="button" onClick={() => onEditar(a.id)} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-stone-300 font-extrabold hover:bg-stone-50 cursor-pointer"><Pencil className="w-3 h-3" /> Editar</button>
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
