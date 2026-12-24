import { useEffect, useState, useCallback } from "react";
import { apiFetch } from "../../api/client";
import AdminNavbar from "../../components/AdminNavbar";
import { fechaCorta } from "../../lib/imprimir";
import { RotateCcw, Trash2 } from "lucide-react";
import Cargando from "../../components/Cargando";

export default function Papelera() {
  const [items, setItems] = useState(null);
  const [dias, setDias] = useState(90);
  const [aviso, setAviso] = useState("");
  const [error, setError] = useState("");

  const cargar = useCallback(() =>
    apiFetch("/gestion/papelera").then((r) => { setItems(r.data || []); setDias(r.dias || 90); }).catch((e) => { setError(e.message); setItems([]); }), []);
  useEffect(() => { cargar(); }, [cargar]);

  const accion = async (it, tipo) => {
    setAviso(""); setError("");
    if (tipo === "borrar" && !window.confirm(`¿Eliminar «${it.nombre}» para siempre? Ya no se podrá recuperar.`)) return;
    try {
      const r = tipo === "restaurar"
        ? await apiFetch(`/gestion/papelera/${it.id}/restaurar`, { method: "POST" })
        : await apiFetch(`/gestion/papelera/${it.id}`, { method: "DELETE" });
      setAviso(r.message);
      cargar();
    } catch (e) { setError(e.message); }
  };

  return (
    <div className="min-h-screen bg-stone-100 text-stone-900 pb-10">
      <AdminNavbar />
      <main className="max-w-3xl mx-auto px-4 pt-6 space-y-4">
        <div>
          <h1 className="text-2xl font-black">Papelera</h1>
          <p className="text-sm font-semibold text-stone-600">Lo que borraste (repuestos, paquetes, gastos) se guarda {dias} días por si te arrepentís.</p>
        </div>
        {aviso && <p role="status" className="bg-emerald-50 border border-emerald-300 text-emerald-900 font-bold text-sm rounded-lg px-3 py-2">{aviso}</p>}
        {error && <p role="alert" className="bg-red-50 border border-red-300 text-red-900 font-bold text-sm rounded-lg px-3 py-2">{error}</p>}
        <div className="bg-white border border-stone-300 rounded-xl overflow-hidden">
          {items === null ? <p className="p-6 text-sm font-semibold text-stone-500"><Cargando /></p>
            : items.length === 0 ? <p className="p-6 text-sm font-semibold text-stone-500">La papelera está vacía.</p>
            : (
              <ul>
                {items.map((it) => (
                  <li key={it.id} className="px-4 py-3 border-b border-stone-100 last:border-0 flex flex-wrap items-center gap-3">
                    <div className="flex-1 min-w-48">
                      <p className="font-extrabold text-sm">{it.nombre}</p>
                      <p className="text-xs font-semibold text-stone-500">{it.etiqueta} · borrado el {fechaCorta(it.borrado_en)}</p>
                    </div>
                    <button type="button" onClick={() => accion(it, "restaurar")} className="inline-flex items-center gap-1.5 bg-stone-900 text-amber-400 font-black text-xs rounded-lg px-3 py-2 cursor-pointer"><RotateCcw className="w-3.5 h-3.5" /> Recuperar</button>
                    <button type="button" onClick={() => accion(it, "borrar")} aria-label={`Eliminar para siempre ${it.nombre}`} className="bg-red-50 text-red-700 border border-red-200 rounded-lg px-2.5 py-2 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                  </li>
                ))}
              </ul>
            )}
        </div>
      </main>
    </div>
  );
}
