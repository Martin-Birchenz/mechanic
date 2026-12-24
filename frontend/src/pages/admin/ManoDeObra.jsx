import { useState, useEffect, useMemo } from "react";
import { apiFetch } from "../../api/client";
import { useAuth } from "../../context/AuthContext";
import AdminNavbar from "../../components/AdminNavbar";
import { Hammer, Plus, Search, Trash2, X, AlertCircle, Percent, Pencil } from "lucide-react";
import Cargando from "../../components/Cargando";

const FORM_VACIO = { id: null, codigo: "", nombre: "", precio_venta: "" };
const pesos = (n) => `$${Number(n || 0).toLocaleString("es-AR")}`;

export default function ManoDeObra() {
  const { user } = useAuth();
  const esAdmin = user?.rol === "ADMIN" || user?.rol === "SUPERADMIN";
  const [items, setItems] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [busqueda, setBusqueda] = useState("");
  const [form, setForm] = useState(null);
  const [porcentaje, setPorcentaje] = useState("");
  const [aviso, setAviso] = useState(null);
  // Precios de antes del último ajuste por %, para poder deshacerlo mientras no se cierre la pantalla.
  const [deshacer, setDeshacer] = useState(null);
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);

  const cargar = async () => {
    try {
      const res = await apiFetch("/gestion/stock");
      setItems(
        (res.data || []).filter(
          (i) => (i.tipo || "").toUpperCase() === "MANO_DE_OBRA",
        ),
      );
    } catch (e) {
      setError(e.message || "No se pudo cargar la lista de mano de obra.");
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => {
    let vivo = true;
    apiFetch("/gestion/stock")
      .then((res) => {
        if (!vivo) return;
        setItems(
          (res.data || []).filter(
            (i) => (i.tipo || "").toUpperCase() === "MANO_DE_OBRA",
          ),
        );
      })
      .catch((e) => {
        if (vivo) setError(e.message || "No se pudo cargar la lista de mano de obra.");
      })
      .finally(() => {
        if (vivo) setCargando(false);
      });
    return () => {
      vivo = false;
    };
  }, []);

  const mostrar = (msg) => {
    setAviso(msg);
    setTimeout(() => setAviso(null), 4000);
  };

  const filtrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return items
      .filter(
        (i) =>
          !q ||
          String(i.nombre || "").toLowerCase().includes(q) ||
          String(i.codigo || "").toLowerCase().includes(q),
      )
      .sort((a, b) => String(a.nombre).localeCompare(String(b.nombre)));
  }, [items, busqueda]);

  const pct = Number(porcentaje);
  const pctValido =
    porcentaje !== "" && Number.isFinite(pct) && pct !== 0 && pct >= -50 && pct <= 100;

  const guardar = async (e) => {
    e.preventDefault();
    setError(null);
    const precio = Number(form.precio_venta);
    if (!form.nombre.trim()) return setError("Poné el nombre del servicio.");
    if (!Number.isFinite(precio) || precio < 0) return setError("El precio no es válido.");
    setGuardando(true);
    try {
      const cuerpo = {
        tipo: "MANO_DE_OBRA",
        codigo: form.codigo.trim() || null,
        nombre: form.nombre.trim(),
        precio_venta: precio,
        precio_costo: 0,
        stock_actual: 0,
        stock_minimo: 0,
      };
      if (form.id) {
        await apiFetch(`/gestion/stock/${form.id}`, { method: "PATCH", body: JSON.stringify(cuerpo) });
      } else {
        await apiFetch("/gestion/stock", { method: "POST", body: JSON.stringify(cuerpo) });
      }
      setForm(null);
      await cargar();
      mostrar(form.id ? "Servicio actualizado." : "Servicio agregado.");
    } catch (err) {
      setError(err.message || "No se pudo guardar.");
    } finally {
      setGuardando(false);
    }
  };

  const eliminar = async (item) => {
    if (!window.confirm(`¿Eliminar "${item.nombre}"? Las órdenes que ya lo usaron no cambian.`)) return;
    try {
      await apiFetch(`/gestion/stock/${item.id}`, { method: "DELETE" });
      await cargar();
      mostrar("Servicio eliminado.");
    } catch (err) {
      setError(err.message || "No se pudo eliminar.");
    }
  };

  const aplicarPorcentaje = async () => {
    if (!pctValido) return;
    const txt = `${pct > 0 ? "Subir" : "Bajar"} ${Math.abs(pct)}% los ${items.length} precios de mano de obra. Las órdenes y presupuestos ya armados no cambian. ¿Confirmás?`;
    if (!window.confirm(txt)) return;
    setError(null);
    const anteriores = items.map((i) => ({ id: i.id, precio_venta: Number(i.precio_venta) || 0 }));
    try {
      const res = await apiFetch("/gestion/stock/ajuste-porcentaje", {
        method: "POST",
        body: JSON.stringify({ tipo: "MANO_DE_OBRA", porcentaje: pct }),
      });
      setPorcentaje("");
      setDeshacer({ pct, anteriores });
      await cargar();
      mostrar(`${res.data?.actualizados ?? 0} precios actualizados (${pct > 0 ? "+" : ""}${pct}%).`);
    } catch (err) {
      setError(err.message || "No se pudo actualizar los precios.");
    }
  };

  const deshacerAjuste = async () => {
    if (!deshacer) return;
    if (!window.confirm(`¿Volver los ${deshacer.anteriores.length} precios a como estaban antes del ${deshacer.pct > 0 ? "+" : ""}${deshacer.pct}%?`)) return;
    setError(null);
    let fallidos = 0;
    for (const a of deshacer.anteriores) {
      try {
        await apiFetch(`/gestion/stock/${a.id}`, { method: "PATCH", body: JSON.stringify({ precio_venta: a.precio_venta }) });
      } catch {
        fallidos += 1;
      }
    }
    await cargar();
    if (fallidos > 0) {
      setError(`No se pudieron restaurar ${fallidos} precio(s). Revisalos a mano.`);
    } else {
      setDeshacer(null);
      mostrar("Precios restaurados.");
    }
  };

  return (
    <div className="min-h-screen bg-stone-100 text-stone-900 pb-10">
      <AdminNavbar />
      <div className="max-w-5xl mx-auto px-4 pt-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-black flex items-center gap-2">
              <Hammer className="w-5 h-5" /> Mano de obra
            </h1>
            <p className="text-xs text-stone-500 font-semibold">
              Tus servicios y sus precios. Se usan al armar órdenes y presupuestos, y no tocan el stock.
            </p>
          </div>
          {esAdmin && (
            <button
              type="button"
              onClick={() => { setError(null); setForm({ ...FORM_VACIO }); }}
              className="px-3 py-2 rounded-lg bg-stone-900 text-amber-400 font-extrabold text-xs inline-flex items-center gap-1 cursor-pointer"
            >
              <Plus className="w-4 h-4" /> Agregar servicio
            </button>
          )}
        </div>

        {deshacer && (
          <div className="bg-amber-50 border border-amber-300 rounded-lg px-3 py-2 text-xs font-bold flex flex-wrap items-center justify-between gap-2">
            <span>¿Te equivocaste? Podés volver los precios a como estaban antes del {deshacer.pct > 0 ? "+" : ""}{deshacer.pct}%.</span>
            <button type="button" onClick={deshacerAjuste} className="px-3 py-1.5 rounded-lg bg-stone-900 text-amber-400 font-extrabold cursor-pointer">Deshacer el cambio</button>
          </div>
        )}
        {aviso && <div className="bg-emerald-50 border border-emerald-300 text-emerald-900 rounded-lg px-3 py-2 text-xs font-bold">{aviso}</div>}
        {error && !form && (
          <div className="bg-red-50 border border-red-300 text-red-800 rounded-lg px-3 py-2 text-xs font-bold flex items-center gap-2">
            <AlertCircle className="w-4 h-4" /> {error}
          </div>
        )}

        {esAdmin && items.length > 0 && (
          <div className="bg-white border border-stone-300 rounded-xl p-3 flex flex-wrap items-end gap-3">
            <div>
              <label htmlFor="mo-pct" className="text-[11px] font-extrabold text-stone-600 flex items-center gap-1">
                <Percent className="w-3.5 h-3.5" /> Actualizar todos los precios
              </label>
              <div className="flex items-center gap-2 mt-1">
                <input
                  id="mo-pct"
                  type="number"
                  step="0.5"
                  value={porcentaje}
                  onChange={(e) => setPorcentaje(e.target.value)}
                  placeholder="Ej: 5 o -3"
                  className="w-28 bg-stone-50 border border-stone-300 rounded-lg px-2 py-1.5 text-sm font-bold"
                />
                <span className="text-xs font-bold text-stone-500">%</span>
                <button
                  type="button"
                  disabled={!pctValido}
                  onClick={aplicarPorcentaje}
                  className="px-3 py-1.5 rounded-lg bg-amber-500 text-stone-900 font-extrabold text-xs disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  Aplicar a todos
                </button>
              </div>
            </div>
            <p className="text-[11px] text-stone-500 font-semibold flex-1 min-w-[220px]">
              {pctValido
                ? `Ejemplo: ${pesos(10000)} pasaría a ${pesos(Math.round(10000 * (1 + pct / 100)))}. Solo afecta a lo que armes de ahora en más.`
                : "Poné un porcentaje entre -50 y 100 (positivo sube, negativo baja)."}
            </p>
          </div>
        )}

        <div className="relative max-w-sm">
          <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-2.5" />
          <input
            type="text"
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            placeholder="Buscar servicio o código..."
            className="w-full bg-white border border-stone-300 rounded-lg pl-8 pr-3 py-2 text-xs font-semibold"
          />
        </div>

        <div className="bg-white border border-stone-300 rounded-xl overflow-hidden">
          {cargando ? (
            <p className="p-4 text-xs font-bold text-stone-500"><Cargando /></p>
          ) : filtrados.length === 0 ? (
            <p className="p-6 text-xs font-bold text-stone-500 text-center">
              {items.length === 0
                ? "Todavía no hay servicios cargados. Agregá el primero, por ejemplo «Cambio de aceite y filtros»."
                : "No hay servicios con esa búsqueda."}
            </p>
          ) : (
            <table className="w-full text-xs">
              <thead className="bg-stone-50 text-stone-500 text-left">
                <tr>
                  <th className="py-2 px-3">Código</th>
                  <th className="py-2 px-3">Servicio</th>
                  <th className="py-2 px-3 text-right">Precio</th>
                  {esAdmin && <th className="py-2 px-3 w-20" />}
                </tr>
              </thead>
              <tbody>
                {filtrados.map((i) => (
                  <tr key={i.id} className="border-t border-stone-200">
                    <td className="py-2 px-3 font-mono font-bold">{i.codigo || "—"}</td>
                    <td className="py-2 px-3 font-bold">{i.nombre}</td>
                    <td className="py-2 px-3 text-right font-mono font-black">{pesos(i.precio_venta)}</td>
                    {esAdmin && (
                      <td className="py-2 px-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          title="Editar"
                          aria-label={`Editar ${i.nombre}`}
                          onClick={() => { setError(null); setForm({ id: i.id, codigo: i.codigo || "", nombre: i.nombre, precio_venta: String(Number(i.precio_venta || 0)) }); }}
                          className="p-1.5 rounded hover:bg-stone-100 cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          title="Eliminar"
                          aria-label={`Eliminar ${i.nombre}`}
                          onClick={() => eliminar(i)}
                          className="p-1.5 rounded hover:bg-red-50 text-red-700 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {form && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <form onSubmit={guardar} className="bg-white rounded-xl w-full max-w-md p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-black">{form.id ? "Editar servicio" : "Agregar servicio"}</h2>
              <button type="button" aria-label="Cerrar" onClick={() => setForm(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            {error && <p className="text-xs font-bold text-red-700">{error}</p>}
            <div>
              <label htmlFor="mo-nombre" className="text-[11px] font-extrabold text-stone-600">Servicio</label>
              <input id="mo-nombre" autoFocus value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} placeholder="Ej: Cambio de aceite y filtros" className="w-full border border-stone-300 rounded-lg px-2 py-2 text-sm font-semibold" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="mo-codigo" className="text-[11px] font-extrabold text-stone-600">Código (opcional)</label>
                <input id="mo-codigo" value={form.codigo} onChange={(e) => setForm({ ...form, codigo: e.target.value })} placeholder="MO-001" className="w-full border border-stone-300 rounded-lg px-2 py-2 text-sm font-mono font-bold" />
              </div>
              <div>
                <label htmlFor="mo-precio" className="text-[11px] font-extrabold text-stone-600">Precio ($)</label>
                <input id="mo-precio" type="number" min="0" value={form.precio_venta} onChange={(e) => setForm({ ...form, precio_venta: e.target.value })} className="w-full border border-stone-300 rounded-lg px-2 py-2 text-sm font-mono font-bold" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setForm(null)} className="px-3 py-2 rounded-lg border border-stone-300 text-xs font-bold cursor-pointer">Cancelar</button>
              <button type="submit" disabled={guardando} className="px-3 py-2 rounded-lg bg-stone-900 text-amber-400 text-xs font-extrabold disabled:opacity-50 cursor-pointer">{guardando ? "Guardando..." : "Guardar"}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
