import { useState, useEffect, useMemo, useCallback } from "react";
import { apiFetch } from "../../api/client";
import { useAuth } from "../../context/AuthContext";
import AdminNavbar from "../../components/AdminNavbar";
import ImportarLista from "../../components/ImportarLista";
import { ClipboardList, Link2, Unlink, Search, AlertCircle, X, Wand2, AlertTriangle } from "lucide-react";
import Cargando from "../../components/Cargando";

const pesos = (n) => `$${Math.round(Number(n || 0)).toLocaleString("es-AR")}`;
const IVA = 1.21;

export default function ListaProveedores() {
  const { user } = useAuth();
  const esAdmin = user?.rol === "ADMIN" || user?.rol === "SUPERADMIN";
  const [lista, setLista] = useState([]); // resultado de la búsqueda (hasta 100)
  const [totalLista, setTotalLista] = useState(0);
  const [vinculadasLista, setVinculadasLista] = useState([]); // líneas ya vinculadas con el stock
  const [resumen, setResumen] = useState([]); // [{proveedor, iva_incluido, marca, lineas}]
  const [stock, setStock] = useState([]);
  const [cargando, setCargando] = useState(esAdmin);
  const [error, setError] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [sugerencias, setSugerencias] = useState(null); // null = todavía no se buscó
  const [marcadas, setMarcadas] = useState({});
  const [iva, setIva] = useState(""); // solo para listas viejas sin IVA definido
  const [busqueda, setBusqueda] = useState("");
  const [marca, setMarca] = useState("");
  const [proveedor, setProveedor] = useState("");
  const [recarga, setRecarga] = useState(0);
  const [vinculando, setVinculando] = useState(null);
  const [busqStock, setBusqStock] = useState("");
  const [trabajando, setTrabajando] = useState(false);

  const mostrar = (msg) => {
    setAviso(msg);
    setTimeout(() => setAviso(null), 4000);
  };

  const parametros = useMemo(() => {
    const p = new URLSearchParams({ limit: "100" });
    if (busqueda.trim()) p.set("q", busqueda.trim());
    if (marca) p.set("marca", marca);
    if (proveedor) p.set("proveedor", proveedor);
    return p.toString();
  }, [busqueda, marca, proveedor]);

  // Datos de la pantalla. La búsqueda espera un instante para no consultar en cada tecla.
  useEffect(() => {
    if (!esAdmin) return undefined;
    let vivo = true;
    const t = setTimeout(() => {
      Promise.all([
        apiFetch(`/gestion/lista-precios?${parametros}`),
        apiFetch("/gestion/lista-precios?solo_vinculadas=1&limit=500"),
        apiFetch("/gestion/lista-precios/resumen"),
        apiFetch("/gestion/stock"),
      ])
        .then(([l, v, r, s]) => {
          if (!vivo) return;
          setLista(l.data || []);
          setTotalLista(l.total ?? (l.data || []).length);
          setVinculadasLista(v.data || []);
          setResumen(r.data || []);
          setStock(s.data || []);
          setError(null);
        })
        .catch((e) => vivo && setError(e.message || "No se pudo cargar la lista."))
        .finally(() => vivo && setCargando(false));
    }, 250);
    return () => {
      vivo = false;
      clearTimeout(t);
    };
  }, [esAdmin, parametros, recarga]);

  const cargar = useCallback(async () => setRecarga((n) => n + 1), []);

  const stockPorId = useMemo(() => new Map(stock.map((s) => [s.id, s])), [stock]);
  const proveedores = useMemo(() => [...new Set(resumen.map((r) => r.proveedor).filter(Boolean))].sort(), [resumen]);
  const marcas = useMemo(() => [...new Set(resumen.filter((r) => !proveedor || (proveedor === "__SIN__" ? !r.proveedor : r.proveedor === proveedor)).map((r) => r.marca))].sort(), [resumen, proveedor]);
  const totalLineas = resumen.reduce((a, r) => a + r.lineas, 0);
  const vinculadas = useMemo(() => vinculadasLista.filter((l) => l.stock_item_id && stockPorId.has(l.stock_item_id)), [vinculadasLista, stockPorId]);
  const hayIvaSinDefinir = vinculadas.some((l) => l.iva_incluido === null);
  const factorDe = (l) => (l.iva_incluido === true ? 1 : l.iva_incluido === false ? IVA : iva === "NO_INCLUIDO" ? IVA : 1);
  const puedeCalcular = (l) => l.iva_incluido !== null || iva !== "";
  const filas = lista;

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
    if (hayIvaSinDefinir && !iva) return;
    if (!window.confirm(`Se va a cambiar el costo de ${vinculadas.length} artículos con el precio de su lista (con IVA). ¿Confirmás?`)) return;
    setTrabajando(true);
    setError(null);
    try {
      const res = await apiFetch("/gestion/lista-precios/aplicar-costos", { method: "POST", body: JSON.stringify(hayIvaSinDefinir ? { iva } : {}) });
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
    const usados = new Set(vinculadasLista.map((l) => l.stock_item_id).filter(Boolean));
    return stock
      .filter((s) => (s.tipo || "").toUpperCase() !== "MANO_DE_OBRA" && !usados.has(s.id))
      .filter((s) => !q || String(s.nombre).toLowerCase().includes(q) || String(s.codigo || "").toLowerCase().includes(q) || String(s.marca || "").toLowerCase().includes(q))
      .slice(0, 30);
  }, [vinculando, busqStock, stock, vinculadasLista]);

  const filasCostos = vinculadas.map((l) => {
    const st = stockPorId.get(l.stock_item_id);
    const nuevo = puedeCalcular(l) ? Math.round(l.precio * factorDe(l) * 100) / 100 : null;
    return { l, s: st, nuevo, ganancia: nuevo === null ? null : Number(st.precio_venta) - nuevo };
  });
  const desactualizados = filasCostos.filter((f) => f.nuevo !== null && Math.abs(f.nuevo - Number(f.s.precio_costo)) >= 1).length;
  const bajoCosto = filasCostos.filter((f) => f.ganancia !== null && f.ganancia < 0).length;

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
          <h1 className="text-xl font-black flex items-center gap-2"><ClipboardList className="w-5 h-5" /> Listas de precios de proveedores</h1>
          <p className="text-xs text-stone-500 font-semibold">
            Los precios mayoristas de tus proveedores. Vinculá cada artículo del stock con su línea de la lista y el sistema trae el costo solo.
          </p>
        </div>

        {error && <div className="bg-red-50 border border-red-300 text-red-800 rounded-lg px-3 py-2 text-xs font-bold flex items-center gap-2"><AlertCircle className="w-4 h-4 shrink-0" /> {error}</div>}
        {aviso && <div className="bg-emerald-50 border border-emerald-300 text-emerald-900 rounded-lg px-3 py-2 text-xs font-bold">{aviso}</div>}

        {cargando ? (
          <p className="text-xs font-bold text-stone-500"><Cargando /></p>
        ) : (
          <>
            <ImportarLista onListo={cargar} />

            <section className="bg-white border border-stone-300 rounded-xl p-4 space-y-2" aria-label="Listas cargadas">
              <h2 className="text-sm font-black">Listas cargadas ({totalLineas.toLocaleString("es-AR")} líneas)</h2>
              {resumen.length === 0 ? (
                <p className="text-xs font-semibold text-stone-600">Todavía no cargaste ninguna. Subí el Excel de tu primer proveedor arriba.</p>
              ) : (
                <ul className="flex flex-wrap gap-2 text-xs font-bold">
                  {Object.values(resumen.reduce((acc, r) => {
                    const k = r.proveedor ?? "__SIN__";
                    acc[k] = acc[k] || { proveedor: r.proveedor, iva: r.iva_incluido, lineas: 0 };
                    acc[k].lineas += r.lineas;
                    return acc;
                  }, {})).map((g) => (
                    <li key={g.proveedor ?? "sin"} className="px-2.5 py-1.5 rounded-lg bg-stone-100 border border-stone-200">
                      {g.proveedor || "Sin proveedor (cargadas antes)"} · {g.lineas.toLocaleString("es-AR")} líneas ·{" "}
                      {g.iva === null ? <span className="text-amber-800">IVA sin definir</span> : g.iva ? "precios con IVA" : "precios sin IVA (se suma 21%)"}
                    </li>
                  ))}
                </ul>
              )}
            </section>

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
                        <tr><th className="p-2 w-8"></th><th className="p-2 text-left">Tu artículo</th><th className="p-2 text-left">Línea de la lista</th><th className="p-2 text-left">Cómo lo encontré</th><th className="p-2 text-right">Precio lista</th></tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100">
                        {sugerencias.map((d) => (
                          <tr key={d.stock.id}>
                            <td className="p-2"><input type="checkbox" aria-label={`Vincular ${d.stock.nombre}`} checked={!!marcadas[d.stock.id]} onChange={(e) => setMarcadas({ ...marcadas, [d.stock.id]: e.target.checked })} /></td>
                            <td className="p-2 font-bold">{d.stock.nombre}</td>
                            <td className="p-2">{d.lista.descripcion}</td>
                            <td className={`p-2 font-bold ${d.metodo === "codigo" ? "text-emerald-700" : "text-amber-800"}`}>{d.metodo === "codigo" ? "Mismo código" : "Nombre parecido: revisalo"}</td>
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
                  {hayIvaSinDefinir && (
                    <>
                      <fieldset className="flex flex-wrap items-center gap-4 text-xs font-bold">
                        <legend className="sr-only">¿El precio de la lista incluye IVA?</legend>
                        <span className="text-stone-700">Algunas líneas (cargadas antes) no dicen si el precio incluye IVA. ¿Lo incluyen?</span>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer"><input type="radio" name="iva" checked={iva === "INCLUIDO"} onChange={() => setIva("INCLUIDO")} /> Sí, ya lo incluye</label>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer"><input type="radio" name="iva" checked={iva === "NO_INCLUIDO"} onChange={() => setIva("NO_INCLUIDO")} /> No, hay que sumarle 21%</label>
                      </fieldset>
                      {!iva && <p className="text-[11px] font-bold text-amber-800">Elegí una opción para ver esos costos. Si no sabés, preguntale a tu proveedor: cambia todos los números.</p>}
                    </>
                  )}
                  {!(hayIvaSinDefinir && !iva) && (
                    <p className={`text-xs font-extrabold ${desactualizados > 0 ? "text-amber-800" : "text-emerald-700"}`}>
                      {desactualizados > 0 ? `${desactualizados} ${desactualizados === 1 ? "artículo tiene" : "artículos tienen"} un costo distinto al de la lista: tocá el botón de abajo para ponerlos al día.` : "Todos los costos están al día con la lista."}
                    </p>
                  )}
                  {bajoCosto > 0 && (
                    <p className="text-xs font-extrabold text-red-700 flex items-center gap-1.5"><AlertTriangle className="w-4 h-4" /> {bajoCosto} {bajoCosto === 1 ? "artículo se vende" : "artículos se venden"} por debajo del costo.</p>
                  )}
                  <div className="overflow-x-auto border border-stone-200 rounded-lg">
                    <table className="w-full text-xs">
                      <thead className="bg-stone-100 text-[11px] uppercase font-black text-stone-600">
                        <tr><th className="p-2 text-left">Artículo</th><th className="p-2 text-right">Precio de venta</th><th className="p-2 text-right">Costo actual</th><th className="p-2 text-right">Costo según lista</th><th className="p-2 text-right">Ganancia</th><th className="p-2 w-8"></th></tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100">
                        {filasCostos.map(({ l, s, nuevo, ganancia }) => (
                          <tr key={l.id} className={ganancia !== null && ganancia < 0 ? "bg-red-50" : ""}>
                            <td className="p-2 font-bold">{s.nombre}</td>
                            <td className="p-2 text-right font-mono">{pesos(s.precio_venta)}</td>
                            <td className="p-2 text-right font-mono text-stone-500">{pesos(s.precio_costo)}</td>
                            <td className="p-2 text-right font-mono">
                              {nuevo !== null ? pesos(nuevo) : "—"}
                              {l.precio_anterior != null && l.precio_anterior > 0 && l.precio_anterior !== l.precio && (
                                <span className={`block text-[10px] font-bold ${l.precio > l.precio_anterior ? "text-red-700" : "text-emerald-700"}`}>
                                  {l.precio > l.precio_anterior ? "▲ subió" : "▼ bajó"} {Math.abs(Math.round((l.precio / l.precio_anterior - 1) * 100))}% en la última lista
                                </span>
                              )}
                            </td>
                            <td className={`p-2 text-right font-mono font-black ${ganancia !== null && ganancia < 0 ? "text-red-700" : ""}`}>{ganancia !== null ? pesos(ganancia) : "—"}</td>
                            <td className="p-2 text-right"><button type="button" title="Desvincular" onClick={() => desvincular(s.id)} className="text-stone-400 hover:text-red-600 cursor-pointer"><Unlink className="w-3.5 h-3.5" /></button></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <button type="button" onClick={aplicarCostos} disabled={(hayIvaSinDefinir && !iva) || trabajando} className="px-4 py-2 rounded-lg bg-stone-900 text-amber-400 font-extrabold text-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">
                    Poner estos costos en el stock
                  </button>
                </>
              )}
            </section>

            <section className="bg-white border border-stone-300 rounded-xl p-4 space-y-3" aria-label="Lista completa">
              <h2 className="text-sm font-black">3. Buscar en las listas ({totalLista.toLocaleString("es-AR")} líneas)</h2>
              <div className="flex flex-wrap gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-2.5" />
                  <input aria-label="Buscar en la lista" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar por descripción o código..." className="w-full border border-stone-300 rounded-lg pl-8 pr-3 py-2 text-xs font-semibold" />
                </div>
                {proveedores.length > 0 && (
                  <select aria-label="Proveedor de la lista" value={proveedor} onChange={(e) => { setProveedor(e.target.value); setMarca(""); }} className="border border-stone-300 rounded-lg px-2 py-2 text-xs font-bold">
                    <option value="">Todos los proveedores</option>
                    {proveedores.map((p) => <option key={p} value={p}>{p}</option>)}
                    {resumen.some((r) => !r.proveedor) && <option value="__SIN__">Sin proveedor</option>}
                  </select>
                )}
                <select aria-label="Marca de la lista" value={marca} onChange={(e) => setMarca(e.target.value)} className="border border-stone-300 rounded-lg px-2 py-2 text-xs font-bold">
                  <option value="">Todas las marcas</option>
                  {marcas.map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <div className="overflow-x-auto border border-stone-200 rounded-lg max-h-[28rem] overflow-y-auto">
                <table className="w-full text-xs">
                  <thead className="bg-stone-100 text-[11px] uppercase font-black text-stone-600 sticky top-0">
                    <tr><th className="p-2 text-left">Marca</th><th className="p-2 text-left">Descripción</th><th className="p-2 text-left">Código</th><th className="p-2 text-right">Precio</th><th className="p-2 text-left">En tu stock</th></tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {filas.map((l) => {
                      const s = l.stock_item_id ? stockPorId.get(l.stock_item_id) : null;
                      return (
                        <tr key={l.id}>
                          <td className="p-2 font-bold">{l.marca}<span className="block text-[10px] font-semibold text-stone-400">{l.proveedor || "sin proveedor"}</span></td>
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
              {totalLista > filas.length && <p className="text-[11px] font-bold text-stone-500">Mostrando {filas.length} de {totalLista.toLocaleString("es-AR")}. Usá el buscador, el proveedor o la marca para ver el resto.</p>}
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
