import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiFetch } from "../../api/client";
import AdminNavbar from "../../components/AdminNavbar";
import { Scale, Search, AlertCircle, Trophy } from "lucide-react";

const pesos = (n) => `$${Math.round(Number(n || 0)).toLocaleString("es-AR")}`;

// Escribís un artículo y ves qué proveedor lo tiene más barato (todos con IVA incluido, para que la comparación sea justa).
export default function CompararPrecios() {
  const [q, setQ] = useState("");
  const [datos, setDatos] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    const texto = q.trim();
    if (texto.length < 2) return undefined;
    let vigente = true;
    const t = setTimeout(async () => {
      setCargando(true);
      try {
        const res = await apiFetch(`/gestion/lista-precios/comparar?q=${encodeURIComponent(texto)}`);
        if (vigente) { setDatos(res.data); setError(null); }
      } catch (e) {
        if (vigente) setError(e.message || "No se pudo comparar.");
      } finally {
        if (vigente) setCargando(false);
      }
    }, 350);
    return () => { vigente = false; clearTimeout(t); };
  }, [q]);

  const buscando = q.trim().length >= 2;
  const lineas = (buscando && datos?.lineas) || [];
  const compras = (buscando && datos?.compras) || [];
  const minimo = lineas.length ? lineas[0].precio_con_iva : null;
  const hayIvaSinDefinir = lineas.some((l) => l.iva_incluido === null);

  return (
    <div className="min-h-screen bg-stone-100">
      <AdminNavbar />
      <main className="max-w-5xl mx-auto p-4 space-y-4">
        <div>
          <h1 className="text-xl font-black flex items-center gap-2"><Scale size={20} /> Comparar precios de proveedores</h1>
          <p className="text-xs font-semibold text-stone-600">Escribí el artículo (ej. «aceite 5w30», «pastillas Clio») y mirá quién lo vende más barato. Usa las listas de precios que cargaste.</p>
        </div>

        <label className="relative block">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-stone-400" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Artículo o código…"
            className="w-full border border-stone-300 rounded-xl pl-9 pr-3 py-3 text-sm font-semibold bg-white"
            autoFocus
          />
        </label>

        {error && <p className="text-xs font-bold text-red-700 flex items-center gap-1"><AlertCircle size={14} /> {error}</p>}
        {cargando && <p className="text-xs font-semibold text-stone-500">Buscando…</p>}

        {buscando && datos && !cargando && lineas.length === 0 && (
          <p className="text-sm font-semibold text-stone-600 bg-white border border-stone-200 rounded-xl p-4">
            No encontré ese artículo en ninguna lista. Si todavía no cargaste las listas, importalas desde <Link to="/admin/proveedores" className="underline font-black">Proveedores</Link>.
          </p>
        )}

        {lineas.length > 0 && (
          <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-stone-50 text-xs text-stone-600">
                  <tr>
                    <th className="text-left font-extrabold px-3 py-2">Artículo</th>
                    <th className="text-left font-extrabold px-3 py-2">Proveedor</th>
                    <th className="text-right font-extrabold px-3 py-2">Precio con IVA</th>
                    <th className="text-left font-extrabold px-3 py-2">Lista del</th>
                  </tr>
                </thead>
                <tbody>
                  {lineas.map((l, i) => (
                    <tr key={l.id} className={`border-t border-stone-100 ${l.precio_con_iva === minimo ? "bg-emerald-50" : ""}`}>
                      <td className="px-3 py-2">
                        <span className="font-bold">{l.descripcion}</span>
                        <span className="block text-[11px] font-semibold text-stone-500">{[l.marca, l.codigo, l.presentacion].filter(Boolean).join(" · ")}</span>
                      </td>
                      <td className="px-3 py-2 font-semibold">{l.proveedor || <span className="text-stone-400">Sin proveedor</span>}</td>
                      <td className="px-3 py-2 text-right font-black whitespace-nowrap">
                        {pesos(l.precio_con_iva)}
                        {i === 0 && lineas.length > 1 && <span className="ml-2 inline-flex items-center gap-1 text-[10px] font-black text-emerald-800 bg-emerald-100 rounded-full px-2 py-0.5"><Trophy size={10} /> Más barato</span>}
                        {l.iva_incluido === null && <span className="block text-[10px] font-bold text-amber-700">IVA sin definir</span>}
                        {l.iva_incluido === false && <span className="block text-[10px] font-semibold text-stone-500">lista {pesos(l.precio)} + IVA</span>}
                      </td>
                      <td className="px-3 py-2 text-xs font-semibold text-stone-600 whitespace-nowrap">{l.fecha_lista || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {hayIvaSinDefinir && (
              <p className="text-[11px] font-semibold text-amber-800 bg-amber-50 border-t border-amber-200 px-3 py-2">
                Algunas listas no dicen si el precio incluye IVA. Se tomó tal cual; indicalo al importar la lista para comparar bien.
              </p>
            )}
          </div>
        )}

        {compras.length > 0 && (
          <div className="bg-white border border-stone-200 rounded-xl p-3">
            <h2 className="text-sm font-black mb-2">Lo que ya les compraste</h2>
            <ul className="divide-y divide-stone-100 text-sm">
              {compras.map((c, i) => (
                <li key={i} className="py-1.5 flex justify-between gap-3">
                  <span className="font-semibold">{c.proveedor_nombre || "Sin proveedor"} <span className="text-stone-500 font-medium">· {c.descripcion}</span></span>
                  <span className="font-black whitespace-nowrap">{pesos(c.costo_unitario)} <span className="text-[11px] text-stone-500 font-semibold">({c.fecha})</span></span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </main>
    </div>
  );
}
