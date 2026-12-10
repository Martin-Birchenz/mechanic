import { useState, useEffect, useMemo, useCallback } from "react";
import { apiFetch } from "../../api/client";
import { useAuth } from "../../context/AuthContext";
import AdminNavbar from "../../components/AdminNavbar";
import { ClipboardList, Link2, Unlink, Search, AlertCircle, X, Wand2, AlertTriangle } from "lucide-react";

const pesos = (n) => `$${Math.round(Number(n || 0)).toLocaleString("es-AR")}`;
const IVA = 1.21;
const MAX_FILAS = 200;

export default function ListaProveedores() {
  const { user } = useAuth();
  const esAdmin = user?.rol === "ADMIN" || user?.rol === "SUPERADMIN";
  const [lista, setLista] = useState([]);
  const [stock, setStock] = useState([]);
  const [cargando, setCargando] = useState(esAdmin);
  const [error, setError] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [sugerencias, setSugerencias] = useState(null); // null = todavía no se buscó
  const [marcadas, setMarcadas] = useState({});
  const [iva, setIva] = useState(""); // "", INCLUIDO, NO_INCLUIDO
  const [busqueda, setBusqueda] = useState("");
  const [marca, setMarca] = useState("TODAS");
  const [vinculando, setVinculando] = useState(null); // línea de la lista que se está vinculando a mano
  const [busqStock, setBusqStock] = useState("");
  const [trabajando, setTrabajando] = useState(false);

  const mostrar = (msg) => {
    setAviso(msg);
    setTimeout(() => setAviso(null), 4000);
  };

  const cargar = useCallback(async () => {
    try {
      const [l, s] = await Promise.all([apiFetch("/gestion/lista-precios"), apiFetch("/gestion/stock")]);
      setLista(l.data || []);
      setStock(s.data || []);
    } catch (e) {
      setError(e.message || "No se pudo cargar la lista.");
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    if (!esAdmin) return;
    let vivo = true;
    Promise.all([apiFetch("/gestion/lista-precios"), apiFetch("/gestion/stock")])
      .then(([l, s]) => {
        if (!vivo) return;
        setLista(l.data || []);
        setStock(s.data || []);
      })
      .catch((e) => vivo && setError(e.message || "No se pudo cargar la lista."))
      .finally(() => vivo && setCargando(false));
    return () => {
      vivo = false;
    };
  }, [esAdmin]);

  const stockPorId = useMemo(() => new Map(stock.map((s) => [s.id, s])), [stock]);
  const marcas = useMemo(() => [...new Set(lista.map((l) => l.marca))].sort(), [lista]);
  const vinculadas = useMemo(() => lista.filter((l) => l.stock_item_id && stockPorId.has(l.stock_item_id)), [lista, stockPorId]);
  const factor = iva === "NO_INCLUIDO" ? IVA : 1;

  const filas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return lista.filter(
      (l) =>
        (marca === "TODAS" || l.marca === marca) &&
        (!q || l.descripcion.toLowerCase().includes(q) || String(l.codigo || "").toLowerCase().includes(q)),
    );
  }, [lista, busqueda, marca]);

  const buscarSugerencias = async () => {
    setError(null);
    setTrabajando(true);
    try {
      const res = await apiFetch("/gestion/lista-precios/sugerencias");
      const data = res.data || [];
      setSugerencias(data);
      setMarcadas(Object.fromEntries(data.map((d) => [d.stock.id, true])));
    } catch (e) {
      setError(e.message || "No se pudieron buscar coincidencias.");
    } finally {
      setTrabajando(false);
    }
  };

  const vincular = async (pares, texto) => {
    setError(null);
    setTrabajando(true);
    try {
      await apiFetch("/gestion/lista-precios/vincular", { method: "POST", body: JSON.stringify({ pares }) });
      await cargar();
      mostrar(texto);
      return true;
    } catch (e) {
      setError(e.message || "No se pudo vincular.");
      return false;
    } finally {
      setTrabajando(false);
    }
  };

  const vincularSugeridas = async () => {
    const pares = (sugerencias || []).filter((d) => marcadas[d.stock.id]).map((d) => ({ stock_item_id: d.stock.id, lista_item_id: d.lista.id }));
    if (pares.length === 0) return;
    if (await vincular(pares, `${pares.length} artículos vinculados.`)) setSugerencias(null);
  };

  const desvincular = async (stockId) => {
    try {
      await apiFetch(`/gestion/lista-precios/vinculo/${stockId}`, { method: "DELETE" });
      await cargar();
    } catch (e) {
      setError(e.message || "No se pudo desvincular.");
    }
  };

  const aplicarCostos = async () => {
    if (!iva) return;
    if (!window.confirm(`Se va a cambiar el costo de ${vinculadas.length} artículos con el precio de la lista${iva === "NO_INCLUIDO" ? " más 21% de IVA" : ""}. ¿Confirmás?`)) return;
    setTrabajando(true);
    setError(null);
    try {
      const res = await apiFetch("/gestion/lista-precios/aplicar-costos", { method: "POST", body: JSON.stringify({ iva }) });
      await cargar();
      mostrar(`Costos actualizados en ${res.data?.actualizados ?? 0} artículos.`);
    } catch (e) {
      setError(e.message || "No se pudieron actualizar los costos.");
    } finally {
      setTrabajando(false);
    }
  };

  const candidatosStock = useMemo(() => {
    if (!vinculando) return [];
    const q = busqStock.trim().toLowerCase();
    const usados = new Set(lista.map((l) => l.stock_item_id).filter(Boolean));
    return stock
      .filter((s) => (s.tipo || "").toUpperCase() !== "MANO_DE_OBRA" && !usados.has(s.id))
      .filter((s) => !q || String(s.nombre).toLowerCase().includes(q) || String(s.codigo || "").toLowerCase().includes(q) || String(s.marca || "").toLowerCase().includes(q))
      .slice(0, 30);
  }, [vinculando, busqStock, stock, lista]);

  const filasCostos = vinculadas.map((l) => {
    const s = stockPorId.get(l.stock_item_id);
    const nuevo = Math.round(l.precio * factor * 100) / 100;
    return { l, s, nuevo, ganancia: Number(s.precio_venta) - nuevo };
  });
  const bajoCosto = iva ? filasCostos.filter((f) => f.ganancia < 0).length : 0;

  if (!esAdmin) {
    return (
      <div className="min-h-screen bg-stone-100">
        <AdminNavbar />
        <p className="max-w-3xl mx-auto px-4 pt-8 text-sm font-bold text-stone-600">Esta sección es solo para administradores.</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-stone-100 text-stone-900 pb-12">
      <AdminNavbar />
      <div className="max-w-6xl mx-auto px-4 pt-6 space-y-5">
        <div>
          <h1 className="text-xl font-black flex items-center gap-2"><ClipboardList className="w-5 h-5" /> Lista de proveedores</h1>
          <p className="text-xs text-stone-500 font-semibold">
            Los precios mayoristas de tus proveedores. Vinculá cada artículo del stock con su línea de la lista y el sistema trae el costo solo.
          </p>
        </div>

        {error && <div className="bg-red-50 border border-red-300 text-red-800 rounded-lg px-3 py-2 text-xs font-bold flex items-center gap-2"><AlertCircle className="w-4 h-4 shrink-0" /> {error}</div>}
        {aviso && <div className="bg-emerald-50 border border-emerald-300 text-emerald-900 rounded-lg px-3 py-2 text-xs font-bold">{aviso}</div>}

        {cargando ? (
          <p className="text-xs font-bold text-stone-500">Cargando...</p>
        ) : lista.length === 0 ? (
          <div className="bg-white border border-stone-300 rounded-xl p-6 text-sm font-semibold text-stone-600">
            Todavía no hay listas cargadas. Cuando tengas las listas de tus proveedores, pasámelas y las cargo acá.
          </div>
        ) : (
          <>
            <section className="bg-white border border-stone-300 rounded-xl p-4 space-y-3" aria-label="Vincular">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-sm font-black">1. Vincular con tu stock</h2>
                  <p className="text-xs text-stone-500 font-semibold">{vinculadas.length} de {stock.filter((s) => (s.tipo || "").toUpperCase() !== "MANO_DE_OBRA").length} artículos del stock ya están vinculados.</p>
                </div>
                <button type="button" onClick={buscarSugerencias} disabled={trabajando} className="px-3 py-2 rounded-lg bg-stone-900 text-amber-400 font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
                  <Wand2 className="w-3.5 h-3.5" /> Buscar coincidencias automáticas
                </button>
              </div>
              {sugerencias && sugerencias.length === 0 && (
                <p className="text-xs font-bold text-stone-600">No encontré coincidencias claras nuevas. Los que falten los podés vincular a mano desde la lista de abajo.</p>
              )}
              {sugerencias && sugerencias.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-bold text-stone-700">Encontré {sugerencias.length} coincidencias. Revisalas y destildá las que no sean.</p>
                  <div className="overflow-x-auto border border-stone-200 rounded-lg">
                    <table className="w-full text-xs">
                      <thead className="bg-stone-100 text-[11px] uppercase font-black text-stone-600">
                        <tr><th className="p-2 w-8"></th><th className="p-2 text-left">Tu artículo</th><th className="p-2 text-left">Línea de la lista</th><th className="p-2 text-right">Precio lista</th></tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100">
                        {sugerencias.map((d) => (
                          <tr key={d.stock.id}>
                            <td className="p-2"><input type="checkbox" aria-label={`Vincular ${d.stock.nombre}`} checked={!!marcadas[d.stock.id]} onChange={(e) => setMarcadas({ ...marcadas, [d.stock.id]: e.target.checked })} /></td>
                            <td className="p-2 font-bold">{d.stock.nombre}</td>
                            <td className="p-2">{d.lista.descripcion}</td>
                            <td className="p-2 text-right font-mono">{pesos(d.lista.precio)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <button type="button" onClick={vincularSugeridas} disabled={trabajando} className="px-4 py-2 rounded-lg bg-amber-500 text-stone-900 font-extrabold text-xs cursor-pointer disabled:opacity-50">
                    Vincular los {Object.values(marcadas).filter(Boolean).length} marcados
                  </button>
                </div>
              )}
            </section>

            <section className="bg-white border border-stone-300 rounded-xl p-4 space-y-3" aria-label="Costos">
              <div>
                <h2 className="text-sm font-black">2. Costos desde la lista</h2>
                <p className="text-xs text-stone-500 font-semibold">Así quedarían los costos de los artículos vinculados y cuánto ganás con tu precio de venta actual (todo con IVA).</p>
              </div>
              {vinculadas.length === 0 ? (
                <p className="text-xs font-bold text-stone-600">Todavía no vinculaste ningún artículo.</p>
              ) : (
                <>
                  <fieldset className="flex flex-wrap items-center gap-4 text-xs font-bold">
                    <legend className="sr-only">¿El precio de la lista incluye IVA?</legend>
                    <span className="text-stone-700">¿El precio de la lista incluye IVA?</span>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer"><input type="radio" name="iva" checked={iva === "INCLUIDO"} onChange={() => setIva("INCLUIDO")} /> Sí, ya lo incluye</label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer"><input type="radio" name="iva" checked={iva === "NO_INCLUIDO"} onChange={() => setIva("NO_INCLUIDO")} /> No, hay que sumarle 21%</label>
                  </fieldset>
                  {!iva && <p className="text-[11px] font-bold text-amber-800">Elegí una opción para ver los costos. Si no sabés, preguntale a tu proveedor: cambia todos los números.</p>}
                  {iva && bajoCosto > 0 && (
                    <p className="text-xs font-extrabold text-red-700 flex items-center gap-1.5"><AlertTriangle className="w-4 h-4" /> {bajoCosto} {bajoCosto === 1 ? "artículo se vende" : "artículos se venden"} por debajo del costo.</p>
                  )}
                  <div className="overflow-x-auto border border-stone-200 rounded-lg">
                    <table className="w-full text-xs">
                      <thead className="bg-stone-100 text-[11px] uppercase font-black text-stone-600">
                        <tr><th className="p-2 text-left">Artículo</th><th className="p-2 text-right">Precio de venta</th><th className="p-2 text-right">Costo actual</th><th className="p-2 text-right">Costo según lista</th><th className="p-2 text-right">Ganancia</th><th className="p-2 w-8"></th></tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100">
                        {filasCostos.map(({ l, s, nuevo, ganancia }) => (
                          <tr key={l.id} className={iva && ganancia < 0 ? "bg-red-50" : ""}>
                            <td className="p-2 font-bold">{s.nombre}</td>
                            <td className="p-2 text-right font-mono">{pesos(s.precio_venta)}</td>
                            <td className="p-2 text-right font-mono text-stone-500">{pesos(s.precio_costo)}</td>
                            <td className="p-2 text-right font-mono">{iva ? pesos(nuevo) : "—"}</td>
                            <td className={`p-2 text-right font-mono font-black ${iva && ganancia < 0 ? "text-red-700" : ""}`}>{iva ? pesos(ganancia) : "—"}</td>
                            <td className="p-2 text-right"><button type="button" title="Desvincular" onClick={() => desvincular(s.id)} className="text-stone-400 hover:text-red-600 cursor-pointer"><Unlink className="w-3.5 h-3.5" /></button></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <button type="button" onClick={aplicarCostos} disabled={!iva || trabajando} className="px-4 py-2 rounded-lg bg-stone-900 text-amber-400 font-extrabold text-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">
                    Poner estos costos en el stock
                  </button>
                </>
              )}
            </section>

            <section className="bg-white border border-stone-300 rounded-xl p-4 space-y-3" aria-label="Lista completa">
              <h2 className="text-sm font-black">3. Lista completa ({lista.length} líneas)</h2>
              <div className="flex flex-wrap gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-2.5" />
                  <input aria-label="Buscar en la lista" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar por descripción o código..." className="w-full border border-stone-300 rounded-lg pl-8 pr-3 py-2 text-xs font-semibold" />
                </div>
                <select aria-label="Marca de la lista" value={marca} onChange={(e) => setMarca(e.target.value)} className="border border-stone-300 rounded-lg px-2 py-2 text-xs font-bold">
                  <option value="TODAS">Todas las marcas</option>
                  {marcas.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <div className="overflow-x-auto border border-stone-200 rounded-lg max-h-[28rem] overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="bg-stone-100 text-[11px] uppercase font-black text-stone-600 sticky top-0">
                    <tr><th className="p-2 text-left">Marca</th><th className="p-2 text-left">Descripción</th><th className="p-2 text-left">Código</th><th className="p-2 text-right">Precio</th><th className="p-2 text-left">En tu stock</th></tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {filas.slice(0, MAX_FILAS).map((l) => {
                      const s = l.stock_item_id ? stockPorId.get(l.stock_item_id) : null;
                      return (
                        <tr key={l.id}>
                          <td className="p-2 font-bold">{l.marca}</td>
                          <td className="p-2">{l.descripcion}</td>
                          <td className="p-2 font-mono text-stone-500">{l.codigo || "—"}</td>
                          <td className="p-2 text-right font-mono">{l.precio > 0 ? pesos(l.precio) : <span className="text-stone-400">sin precio</span>}</td>
                          <td className="p-2">
                            {s ? (
                              <span className="inline-flex items-center gap-1 font-bold text-emerald-700"><Link2 className="w-3 h-3" /> {s.nombre}</span>
                            ) : (
                              <button type="button" onClick={() => { setVinculando(l); setBusqStock(""); }} className="underline font-bold cursor-pointer">Vincular...</button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {filas.length === 0 && <tr><td colSpan={5} className="p-4 text-center font-semibold text-stone-500">No hay líneas con ese filtro.</td></tr>}
                  </tbody>
                </table>
              </div>
              {filas.length > MAX_FILAS && <p className="text-[11px] font-bold text-stone-500">Mostrando {MAX_FILAS} de {filas.length}. Usá el buscador o la marca para ver el resto.</p>}
            </section>
          </>
        )}
      </div>

      {vinculando && (
        <div className="fixed inset-0 bg-stone-900/60 flex items-center justify-center p-4 z-50" role="dialog" aria-label="Vincular con un artículo del stock">
          <div className="bg-white rounded-xl max-w-lg w-full p-4 space-y-3 max-h-[85vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-black">Vincular con un artículo de tu stock</h3>
                <p className="text-xs font-semibold text-stone-600">{vinculando.descripcion} · {pesos(vinculando.precio)}</p>
              </div>
              <button type="button" aria-label="Cerrar" onClick={() => setVinculando(null)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <input autoFocus aria-label="Buscar artículo del stock" value={busqStock} onChange={(e) => setBusqStock(e.target.value)} placeholder="Buscar por nombre, código o marca..." className="w-full border border-stone-300 rounded-lg px-3 py-2 text-xs font-semibold" />
            <ul className="border border-stone-200 rounded-lg divide-y divide-stone-100">
              {candidatosStock.map((s) => (
                <li key={s.id}>
                  <button type="button" disabled={trabajando} onClick={async () => { if (await vincular([{ stock_item_id: s.id, lista_item_id: vinculando.id }], "Artículo vinculado.")) setVinculando(null); }} className="w-full text-left px-3 py-2 text-xs hover:bg-amber-50 cursor-pointer">
                    <span className="font-bold">{s.nombre}</span> <span className="text-stone-500">{s.marca || ""} {s.codigo || ""}</span>
                  </button>
                </li>
              ))}
              {candidatosStock.length === 0 && <li className="px-3 py-3 text-xs font-semibold text-stone-500">No hay artículos sin vincular con eso.</li>}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
