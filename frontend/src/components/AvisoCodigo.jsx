import { useState, useEffect } from "react";
import { apiFetch } from "../api/client";
import { claveCodigo, codigosDeItem, hayCodigoExacto, pareceCodigo, separarAlternativos } from "../lib/codigos";

// Aparece debajo de un campo de código cuando lo escrito o escaneado no es de ningún artículo del stock.
// Ayuda a decidir: cargarlo como artículo nuevo, o decir que es uno que ya existe con otro código
// (por ejemplo el interno) y guardar este código para que la próxima vez lo reconozca solo.
export default function AvisoCodigo({ codigo, items, onAsociado, onRecargar }) {
  const texto = String(codigo || "").trim();
  const [estable, setEstable] = useState("");
  const [asociando, setAsociando] = useState(false);
  const [buscar, setBuscar] = useState("");
  const [error, setError] = useState(null);

  // Se espera un instante a que termine de escribirse o de leerse el código.
  useEffect(() => {
    const t = setTimeout(() => setEstable(texto), 700);
    return () => clearTimeout(t);
  }, [texto]);

  if (estable !== texto || !pareceCodigo(texto) || hayCodigoExacto(items, texto)) return null;

  const t = buscar.trim().toLowerCase();
  const tc = claveCodigo(t);
  const candidatos =
    t.length < 2
      ? []
      : items
          .filter((i) => i.tipo !== "MANO_DE_OBRA")
          .filter((i) => String(i.nombre || "").toLowerCase().includes(t) || String(i.marca || "").toLowerCase().includes(t) || (tc.length >= 2 && codigosDeItem(i).some((c) => claveCodigo(c).includes(tc))))
          .slice(0, 5);

  const asociar = async (item) => {
    setError(null);
    try {
      const nuevos = [...new Set([...separarAlternativos(item.codigos_alternativos), texto])].join(", ");
      await apiFetch(`/gestion/stock/${item.id}`, { method: "PATCH", body: JSON.stringify({ codigos_alternativos: nuevos }) });
      setAsociando(false);
      setBuscar("");
      onAsociado({ ...item, codigos_alternativos: nuevos });
    } catch (e) {
      setError(e.message || "No se pudo guardar el código. Pedile a un administrador que lo asocie.");
    }
  };

  return (
    <div role="group" aria-label="Código desconocido" className="border-2 border-amber-300 bg-amber-50 rounded-lg p-2.5 space-y-2 text-xs">
      <p className="font-black text-stone-900">Ningún artículo tiene el código «{texto}».</p>
      <p className="font-semibold text-stone-700">Puede ser un artículo nuevo, o uno que ya cargaste con otro código (por ejemplo el interno).</p>
      <div className="flex flex-wrap gap-2">
        <a href={`/admin/stock?nuevo_codigo=${encodeURIComponent(texto)}`} target="_blank" rel="noopener noreferrer" className="px-3 py-1.5 rounded-lg bg-stone-900 text-white font-black">
          Es un artículo nuevo
        </a>
        <button type="button" onClick={() => setAsociando((v) => !v)} className="px-3 py-1.5 rounded-lg border-2 border-stone-900 font-black cursor-pointer">
          Es un artículo que ya tengo
        </button>
        {onRecargar && (
          <button type="button" onClick={onRecargar} className="px-3 py-1.5 rounded-lg bg-white border border-stone-300 font-bold cursor-pointer">
            Ya lo cargué: actualizar
          </button>
        )}
      </div>
      <p className="text-[11px] font-semibold text-stone-500">«Es un artículo nuevo» se abre en otra pestaña para no perder lo que estás armando.</p>
      {asociando && (
        <div className="space-y-1.5">
          <input
            aria-label="Buscar artículo para asociar"
            value={buscar}
            onChange={(e) => setBuscar(e.target.value)}
            placeholder="Buscá por nombre, marca o código interno"
            className="w-full border-2 border-stone-300 rounded-lg px-3 py-2 font-semibold outline-none bg-white"
          />
          {candidatos.map((i) => (
            <button key={i.id} type="button" onClick={() => asociar(i)} className="w-full text-left px-3 py-2 bg-white border border-stone-200 rounded-lg hover:bg-amber-100 cursor-pointer flex justify-between gap-2">
              <span className="font-bold">{i.nombre}</span>
              <span className="font-mono font-semibold text-stone-500">{i.codigo}</span>
            </button>
          ))}
          {error && <p role="alert" className="font-bold text-red-700">{error}</p>}
        </div>
      )}
    </div>
  );
}
