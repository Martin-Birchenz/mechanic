import { useEffect, useState } from "react";
import { ImagePlus, Trash2, Loader2 } from "lucide-react";
import { apiFetch } from "../api/client";
import Cargando from "./Cargando";

const MAX = 8;

// Imágenes (promos, sorteos, consejos) que se muestran en la página pública del taller.
export default function NovedadesTaller() {
  const [items, setItems] = useState(null);
  const [archivo, setArchivo] = useState(null);
  const [titulo, setTitulo] = useState("");
  const [subiendo, setSubiendo] = useState(false);
  const [error, setError] = useState(null);
  const [aviso, setAviso] = useState(null);

  useEffect(() => {
    let vivo = true;
    apiFetch("/gestion/novedades")
      .then((r) => vivo && setItems(r.data || []))
      .catch((e) => {
        if (vivo) {
          setItems([]);
          setError(e.message || "No se pudieron cargar las novedades.");
        }
      });
    return () => {
      vivo = false;
    };
  }, []);

  const subir = async (e) => {
    e.preventDefault();
    if (!archivo) return setError("Elegí una imagen.");
    setError(null);
    setAviso(null);
    setSubiendo(true);
    try {
      const fd = new FormData();
      fd.append("imagen", archivo);
      if (titulo.trim()) fd.append("titulo", titulo.trim());
      const r = await apiFetch("/gestion/novedades", { method: "POST", body: fd });
      setItems((prev) => [r.data, ...(prev || [])]);
      setArchivo(null);
      setTitulo("");
      e.target.reset();
      setAviso("Listo: ya se ve en la página pública.");
    } catch (err) {
      setError(err.message || "No se pudo subir la imagen.");
    } finally {
      setSubiendo(false);
    }
  };

  const borrar = async (item) => {
    if (!window.confirm("¿Borrar esta novedad de la página pública?")) return;
    setError(null);
    setAviso(null);
    try {
      await apiFetch(`/gestion/novedades/${item.id}`, { method: "DELETE" });
      setItems((prev) => prev.filter((x) => x.id !== item.id));
    } catch (err) {
      setError(err.message || "No se pudo borrar.");
    }
  };

  const lleno = (items?.length || 0) >= MAX;

  return (
    <section aria-label="Novedades de la página pública" className="bg-white border border-stone-300 rounded-xl p-5 shadow-xs space-y-4 text-xs">
      <div>
        <h2 className="text-sm font-black text-stone-900 flex items-center gap-1.5">
          <ImagePlus className="w-4 h-4 text-amber-600" /> Novedades de la página pública
        </h2>
        <p className="text-stone-600 font-medium mt-0.5">
          Subí volantes de promos, sorteos o consejos. Los clientes los ven en tu página. Podés tener hasta {MAX}.
        </p>
      </div>

      {error && <p role="alert" className="font-bold text-red-700">{error}</p>}
      {aviso && <p className="font-bold text-emerald-800">{aviso}</p>}

      <form onSubmit={subir} className="flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="nov-img" className="block font-extrabold text-stone-700 mb-1">Imagen</label>
          <input id="nov-img" type="file" accept="image/*" disabled={lleno || subiendo} onChange={(e) => setArchivo(e.target.files?.[0] || null)} className="block text-xs font-semibold" />
        </div>
        <div className="flex-1 min-w-[200px]">
          <label htmlFor="nov-tit" className="block font-extrabold text-stone-700 mb-1">Título (opcional)</label>
          <input id="nov-tit" value={titulo} maxLength={120} onChange={(e) => setTitulo(e.target.value)} placeholder="Ej: Sorteo Día del Padre" className="w-full bg-stone-50 border border-stone-300 rounded-lg px-3 py-2 font-semibold" />
        </div>
        <button type="submit" disabled={lleno || subiendo || !archivo} className="px-4 py-2.5 rounded-lg bg-stone-900 text-white font-extrabold disabled:opacity-50 cursor-pointer inline-flex items-center gap-1.5">
          {subiendo && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
          {subiendo ? "Subiendo..." : "Subir novedad"}
        </button>
      </form>
      {lleno && <p className="font-bold text-amber-800">Ya tenés {MAX}. Borrá alguna para subir otra.</p>}

      {items === null ? (
        <p className="font-semibold text-stone-500"><Cargando /></p>
      ) : items.length === 0 ? (
        <p className="font-semibold text-stone-500">Todavía no subiste ninguna.</p>
      ) : (
        <ul className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {items.map((it) => (
            <li key={it.id} className="border border-stone-200 rounded-lg overflow-hidden bg-stone-50">
              <img src={it.imagen_url} alt={it.titulo || "Novedad"} className="w-full aspect-square object-cover" loading="lazy" />
              <div className="p-2 flex items-center justify-between gap-2">
                <span className="font-bold truncate">{it.titulo || "Sin título"}</span>
                <button type="button" aria-label={`Borrar ${it.titulo || "novedad"}`} onClick={() => borrar(it)} className="p-1.5 text-red-700 hover:bg-red-50 rounded cursor-pointer">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
