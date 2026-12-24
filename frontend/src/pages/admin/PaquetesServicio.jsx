import { unidadGranel } from "../../lib/granel";
import { useState, useEffect, useMemo } from "react";
import { apiFetch } from "../../api/client";
import { useAuth } from "../../context/AuthContext";
import AdminNavbar from "../../components/AdminNavbar";
import { Package, Plus, Search, Trash2, X, Pencil, AlertCircle } from "lucide-react";
import Cargando from "../../components/Cargando";

const pesos = (n) => `$${Number(n || 0).toLocaleString("es-AR")}`;

function codigosDe(it) {
  const alt = String(it?.codigos_alternativos || "").split(/[,\n;|]+/);
  return [it?.codigo, ...alt].map((c) => String(c || "").trim()).filter(Boolean);
}

export default function PaquetesServicio() {
  const { user } = useAuth();
  const esAdmin = user?.rol === "ADMIN" || user?.rol === "SUPERADMIN";
  const [paquetes, setPaquetes] = useState([]);
  const [catalogo, setCatalogo] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [form, setForm] = useState(null); // { id, nombre, items: [{stock_item_id, cantidad}] }
  const [busqueda, setBusqueda] = useState("");
  const [pestana, setPestana] = useState("MANO_DE_OBRA"); // MANO_DE_OBRA | REPUESTOS | TODO
  const [error, setError] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [guardando, setGuardando] = useState(false);

  const recargar = async () => {
    const [p, s] = await Promise.all([apiFetch("/gestion/paquetes"), apiFetch("/gestion/stock")]);
    setPaquetes(p.data || []);
    setCatalogo(s.data || []);
  };

  useEffect(() => {
    let vivo = true;
    Promise.all([apiFetch("/gestion/paquetes"), apiFetch("/gestion/stock")])
      .then(([p, s]) => {
        if (!vivo) return;
        setPaquetes(p.data || []);
        setCatalogo(s.data || []);
      })
      .catch((e) => vivo && setError(e.message || "No se pudieron cargar los paquetes."))
      .finally(() => vivo && setCargando(false));
    return () => {
      vivo = false;
    };
  }, []);

  const mostrar = (m) => {
    setAviso(m);
    setTimeout(() => setAviso(null), 4000);
  };

  const porId = useMemo(() => new Map(catalogo.map((i) => [i.id, i])), [catalogo]);

  const sugerencias = useMemo(() => {
    if (!form) return [];
    const q = busqueda.trim().toLowerCase();
    const usados = new Set(form.items.map((i) => i.stock_item_id));
    return catalogo.filter((i) => {
      if (usados.has(i.id)) return false;
      const esMO = String(i.tipo || "").toUpperCase() === "MANO_DE_OBRA";
      if (pestana === "MANO_DE_OBRA" && !esMO) return false;
      if (pestana === "REPUESTOS" && esMO) return false;
      return (
        !q ||
        String(i.nombre || "").toLowerCase().includes(q) ||
        String(i.marca || "").toLowerCase().includes(q) ||
        codigosDe(i).join(" ").toLowerCase().includes(q)
      );
    });
  }, [busqueda, catalogo, form, pestana]);

  const agregarItem = (item) => {
    setForm((f) => ({ ...f, items: [...f.items, { stock_item_id: item.id, cantidad: 1 }] }));
    setBusqueda("");
  };

  // Con lector: código exacto + Enter agrega el ítem
  const teclaBusqueda = (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const q = busqueda.trim().toLowerCase();
    if (!q) return;
    const exacto = catalogo.find((i) => codigosDe(i).some((c) => c.toLowerCase() === q));
    const elegido = exacto || (sugerencias.length === 1 ? sugerencias[0] : null);
    if (exacto && !form.items.some((i) => i.stock_item_id === exacto.id)) setPestana(String(exacto.tipo || "").toUpperCase() === "MANO_DE_OBRA" ? "MANO_DE_OBRA" : "REPUESTOS");
    if (elegido && !form.items.some((i) => i.stock_item_id === elegido.id)) agregarItem(elegido);
  };

  const totalForm = form
    ? form.items.reduce((acc, it) => acc + Number(porId.get(it.stock_item_id)?.precio_venta || 0) * Number(it.cantidad || 0), 0)
    : 0;

  const guardar = async (e) => {
    e.preventDefault();
    setError(null);
    if (!form.nombre.trim()) return setError("Poné un nombre para el paquete.");
    if (form.items.length === 0) return setError("Agregá al menos un ítem.");
    setGuardando(true);
    try {
      const cuerpo = JSON.stringify({
        nombre: form.nombre.trim(),
        items: form.items.map((i) => ({ stock_item_id: i.stock_item_id, cantidad: Number(i.cantidad) || 1 })),
      });
      if (form.id) await apiFetch(`/gestion/paquetes/${form.id}`, { method: "PUT", body: cuerpo });
      else await apiFetch("/gestion/paquetes", { method: "POST", body: cuerpo });
      setForm(null);
      await recargar();
      mostrar("Paquete guardado.");
    } catch (err) {
      setError(err.message || "No se pudo guardar el paquete.");
    } finally {
      setGuardando(false);
    }
  };

  const eliminar = async (p) => {
    if (!window.confirm(`¿Eliminar el paquete "${p.nombre}"? Los ítems del catálogo no se tocan.`)) return;
    try {
      await apiFetch(`/gestion/paquetes/${p.id}`, { method: "DELETE" });
      await recargar();
      mostrar("Paquete eliminado.");
    } catch (err) {
      setError(err.message || "No se pudo eliminar.");
    }
  };

  const abrirEdicion = (p) => {
    setError(null);
    setBusqueda("");
    setForm({
      id: p.id,
      nombre: p.nombre,
      items: p.items.map((i) => ({ stock_item_id: i.stock_item_id, cantidad: i.cantidad })),
    });
  };

  return (
    <div className="min-h-screen bg-stone-100 text-stone-900 pb-10">
      <AdminNavbar />
      <div className="max-w-5xl mx-auto px-4 pt-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-black flex items-center gap-2">
              <Package className="w-5 h-5" /> Paquetes de servicio
            </h1>
            <p className="text-xs text-stone-500 font-semibold">
              Armá un servicio completo una vez (mano de obra + repuestos) y agregalo a una orden o presupuesto de un toque. Los precios salen siempre del catálogo.
            </p>
          </div>
          {esAdmin && (
            <button
              type="button"
              onClick={() => { setError(null); setBusqueda(""); setForm({ id: null, nombre: "", items: [] }); }}
              className="px-3 py-2 rounded-lg bg-stone-900 text-amber-400 font-extrabold text-xs inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Nuevo paquete
            </button>
          )}
        </div>

        {aviso && <div className="bg-emerald-50 border border-emerald-300 text-emerald-900 rounded-lg px-3 py-2 text-xs font-bold">{aviso}</div>}
        {error && !form && (
          <div className="bg-red-50 border border-red-300 text-red-800 rounded-lg px-3 py-2 text-xs font-bold flex items-center gap-2">
            <AlertCircle className="w-4 h-4" /> {error}
          </div>
        )}

        {cargando ? (
          <p className="text-xs font-bold text-stone-500"><Cargando /></p>
        ) : paquetes.length === 0 ? (
          <div className="bg-white border border-stone-300 rounded-xl p-6 text-center text-xs font-bold text-stone-500">
            Todavía no hay paquetes. Armá el primero, por ejemplo «Service completo» con el cambio de aceite, el filtro de aceite y el filtro de aire.
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {paquetes.map((p) => {
              const total = p.items.reduce((a, i) => a + i.precio_venta * i.cantidad, 0);
              return (
                <div key={p.id} className="bg-white border border-stone-300 rounded-xl p-3">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="font-black text-sm">{p.nombre}</h2>
                    {esAdmin && (
                      <div className="flex shrink-0">
                        <button type="button" aria-label={`Editar ${p.nombre}`} title="Editar" onClick={() => abrirEdicion(p)} className="p-1.5 rounded hover:bg-stone-100 cursor-pointer"><Pencil className="w-3.5 h-3.5" /></button>
                        <button type="button" aria-label={`Eliminar ${p.nombre}`} title="Eliminar" onClick={() => eliminar(p)} className="p-1.5 rounded hover:bg-red-50 text-red-700 cursor-pointer"><Trash2 className="w-3.5 h-3.5" /></button>
                      </div>
                    )}
                  </div>
                  <ul className="mt-2 space-y-1 text-xs">
                    {p.items.map((i) => (
                      <li key={i.stock_item_id} className="flex justify-between gap-2">
                        <span className="font-semibold">
                          {Number(i.cantidad) !== 1 ? `${new Intl.NumberFormat("es-AR", { maximumFractionDigits: 3 }).format(Number(i.cantidad))}${unidadGranel(porId.get(i.stock_item_id)) === "L" ? " L" : unidadGranel(porId.get(i.stock_item_id)) === "KG" ? " kg" : " ×"} ` : ""}{i.nombre}
                          {i.tipo === "MANO_DE_OBRA" && <span className="ml-1 text-[10px] font-extrabold text-amber-700">MO</span>}
                        </span>
                        <span className="font-mono font-bold">{pesos(i.precio_venta * i.cantidad)}</span>
                      </li>
                    ))}
                  </ul>
                  <div className="mt-2 pt-2 border-t border-stone-200 flex justify-between text-xs font-black">
                    <span>Total</span><span className="font-mono">{pesos(total)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {form && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <form onSubmit={guardar} className="bg-white rounded-xl w-full max-w-lg p-4 space-y-3 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h2 className="font-black">{form.id ? "Editar paquete" : "Nuevo paquete"}</h2>
              <button type="button" aria-label="Cerrar" onClick={() => setForm(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            {error && <p className="text-xs font-bold text-red-700">{error}</p>}
            <div>
              <label htmlFor="pq-nombre" className="text-[11px] font-extrabold text-stone-600">Nombre del paquete</label>
              <input id="pq-nombre" autoFocus value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} placeholder="Ej: Service completo" className="w-full border border-stone-300 rounded-lg px-2 py-2 text-sm font-semibold" />
            </div>
            <div className="space-y-2">
              <label htmlFor="pq-buscar" className="text-[11px] font-extrabold text-stone-600">Agregar ítems (elegí de la lista, buscá o escaneá el código)</label>
              <div className="flex gap-1" role="tablist" aria-label="Tipo de ítem">
                {[["MANO_DE_OBRA", "Mano de obra"], ["REPUESTOS", "Repuestos"], ["TODO", "Todo"]].map(([k, t]) => (
                  <button key={k} type="button" role="tab" aria-selected={pestana === k} onClick={() => setPestana(k)} className={`px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer ${pestana === k ? "bg-stone-900 text-amber-400" : "bg-stone-100 text-stone-700"}`}>{t}</button>
                ))}
              </div>
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-3" />
                <input id="pq-buscar" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} onKeyDown={teclaBusqueda} placeholder="Buscar por nombre, marca o código..." className="w-full border border-stone-300 rounded-lg pl-8 pr-2 py-2 text-sm font-semibold" />
              </div>
              <ul aria-label="Ítems disponibles" className="border border-stone-200 rounded-lg divide-y divide-stone-100 max-h-56 overflow-y-auto">
                {sugerencias.map((i) => {
                  const mo = String(i.tipo || "").toUpperCase() === "MANO_DE_OBRA";
                  return (
                    <li key={i.id}>
                      <button type="button" onClick={() => agregarItem(i)} className="w-full text-left px-2 py-1.5 text-xs hover:bg-amber-50 flex items-center justify-between gap-2 cursor-pointer">
                        <span className="min-w-0">
                          <span className="font-bold">{i.nombre}{i.marca ? ` (${i.marca})` : ""}</span>
                          <span className="block text-[10px] text-stone-500 font-mono">
                            {i.codigo || "sin código"}{mo ? "" : ` · stock ${i.stock_actual ?? 0}`}
                          </span>
                        </span>
                        <span className="shrink-0 font-mono font-bold">{pesos(i.precio_venta)}</span>
                      </button>
                    </li>
                  );
                })}
                {sugerencias.length === 0 && <li className="px-2 py-3 text-xs font-semibold text-stone-500">No hay ítems con ese filtro.</li>}
              </ul>
            </div>
            <div className="space-y-1">
              {form.items.length === 0 && <p className="text-xs text-stone-500 font-semibold">Todavía no agregaste ítems.</p>}
              {form.items.map((it, idx) => {
                const c = porId.get(it.stock_item_id);
                return (
                  <div key={it.stock_item_id} className="flex items-center gap-2 text-xs">
                    <span className="flex-1 font-bold">{c ? c.nombre : `Ítem ${it.stock_item_id} (ya no existe)`}</span>
                    <input
                      type="number" min="0.001" max="999" step="any" aria-label={`Cantidad de ${c?.nombre || "ítem"}`}
                      value={it.cantidad}
                      onChange={(e) => setForm({ ...form, items: form.items.map((x, k) => (k === idx ? { ...x, cantidad: e.target.value } : x)) })}
                      className="w-20 border border-stone-300 rounded-lg px-2 py-1 font-mono font-bold"
                    />
                    <span className="w-20 text-right font-mono">{pesos(Number(c?.precio_venta || 0) * Number(it.cantidad || 0))}</span>
                    <button type="button" aria-label="Quitar ítem" onClick={() => setForm({ ...form, items: form.items.filter((_, k) => k !== idx) })} className="p-1 text-red-700 cursor-pointer"><X className="w-3.5 h-3.5" /></button>
                  </div>
                );
              })}
            </div>
            <div className="flex items-center justify-between pt-2 border-t border-stone-200">
              <span className="text-xs font-black">Total: <span className="font-mono">{pesos(totalForm)}</span></span>
              <div className="flex gap-2">
                <button type="button" onClick={() => setForm(null)} className="px-3 py-2 rounded-lg border border-stone-300 text-xs font-bold cursor-pointer">Cancelar</button>
                <button type="submit" disabled={guardando} className="px-3 py-2 rounded-lg bg-stone-900 text-amber-400 text-xs font-extrabold disabled:opacity-50 cursor-pointer">{guardando ? "Guardando..." : "Guardar"}</button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
