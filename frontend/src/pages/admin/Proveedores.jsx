import { useState, useEffect, useMemo, useCallback } from "react";
import { Link } from "react-router-dom";
import { apiFetch } from "../../api/client";
import { useAuth } from "../../context/AuthContext";
import AdminNavbar from "../../components/AdminNavbar";
import ImportarLista from "../../components/ImportarLista";
import FormularioCompra from "../../components/FormularioCompra";
import { fechaCorta, nombreMetodo } from "../../lib/imprimir";
import { comprasPendientes, estadoVencimiento, hoyISO } from "../../lib/vencimientos";
import { Truck, Plus, Search, AlertCircle, CheckCircle2, ChevronLeft, ClipboardList, ShoppingCart, Wallet, IdCard } from "lucide-react";
import Cargando from "../../components/Cargando";

const pesos = (n) => `$${Number(n || 0).toLocaleString("es-AR", { maximumFractionDigits: 2 })}`;
const mismo = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
const numero = (v) => {
  const n = Number(String(v ?? "").replace(/\./g, "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};

const TABS = [
  { id: "LISTA", label: "Lista de precios", icon: ClipboardList },
  { id: "COMPRAS", label: "Compras", icon: ShoppingCart },
  { id: "CUENTA", label: "Cuenta corriente", icon: Wallet },
  { id: "DATOS", label: "Datos", icon: IdCard },
];

export default function Proveedores() {
  const { user } = useAuth();
  const esAdmin = user?.rol === "ADMIN" || user?.rol === "SUPERADMIN";
  const [proveedores, setProveedores] = useState([]);
  const [resumen, setResumen] = useState([]); // [{proveedor, iva_incluido, marca, lineas}]
  const [compras, setCompras] = useState([]);
  const [movimientos, setMovimientos] = useState([]);
  const [sinCosto, setSinCosto] = useState(0);
  const [stockItems, setStockItems] = useState([]);
  const [cargando, setCargando] = useState(esAdmin);
  const [error, setError] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [recarga, setRecarga] = useState(0);
  const [busqueda, setBusqueda] = useState("");
  const [elegidoId, setElegidoId] = useState(null);
  const [tab, setTab] = useState("LISTA");
  const [nuevo, setNuevo] = useState(null); // null = formulario cerrado

  const mostrar = (msg) => {
    setAviso(msg);
    setTimeout(() => setAviso(null), 4000);
  };
  const recargar = useCallback(() => setRecarga((n) => n + 1), []);

  useEffect(() => {
    if (!esAdmin) return undefined;
    let vivo = true;
    Promise.all([
      apiFetch("/gestion/proveedores"),
      apiFetch("/gestion/lista-precios/resumen"),
      apiFetch("/gestion/compras"),
      apiFetch("/gestion/cuenta-corriente"),
      apiFetch("/gestion/stock"),
    ])
      .then(([p, r, c, m, s]) => {
        if (!vivo) return;
        setProveedores(Array.isArray(p.data) ? p.data : []);
        setResumen(Array.isArray(r.data) ? r.data : []);
        setCompras(Array.isArray(c.data) ? c.data : []);
        setMovimientos(Array.isArray(m.data) ? m.data : []);
        const stock = Array.isArray(s.data) ? s.data : [];
        setStockItems(stock);
        setSinCosto(stock.filter((x) => x.tipo !== "MANO_DE_OBRA" && !(Number(x.precio_costo) > 0)).length);
        setError(null);
      })
      .catch((e) => vivo && setError(e.message || "No se pudieron cargar los proveedores."))
      .finally(() => vivo && setCargando(false));
    return () => {
      vivo = false;
    };
  }, [esAdmin, recarga]);

  const lineasDe = useCallback((nombre) => resumen.filter((r) => mismo(r.proveedor, nombre)).reduce((a, r) => a + r.lineas, 0), [resumen]);
  const sinProveedor = useMemo(() => resumen.filter((r) => !r.proveedor), [resumen]);
  const lineasSinProveedor = sinProveedor.reduce((a, r) => a + r.lineas, 0);
  const elegido = proveedores.find((p) => p.id === elegidoId) || null;
  const filtrados = proveedores
    .filter((p) => !busqueda.trim() || `${p.nombre} ${p.rubro || ""}`.toLowerCase().includes(busqueda.trim().toLowerCase()))
    .sort((a, b) => Number(b.saldo || 0) - Number(a.saldo || 0) || String(a.nombre).localeCompare(String(b.nombre)));
  const conDeuda = proveedores.filter((p) => Number(p.saldo || 0) > 0).sort((a, b) => Number(b.saldo) - Number(a.saldo));
  const hoy = hoyISO();
  const avisosVencimiento = useMemo(() => {
    const lista = [];
    for (const p of proveedores) {
      const suyas = compras.filter((c) => (c.proveedor_id && Number(c.proveedor_id) === p.id) || (!c.proveedor_id && mismo(c.proveedor_nombre, p.nombre)));
      const pagosP = movimientos.filter((m) => m.tipo === "PAGO_PROVEEDOR" && mismo(m.entidad, p.nombre));
      for (const c of comprasPendientes(suyas, pagosP)) {
        const estado = estadoVencimiento(c.vence, hoy);
        if (estado === "vencida" || estado === "semana") lista.push({ proveedor: p, compra: c, estado });
      }
    }
    return lista.sort((a, b) => a.compra.vence.localeCompare(b.compra.vence));
  }, [proveedores, compras, movimientos, hoy]);
  const totalDeuda = proveedores.reduce((a, p) => a + Math.max(0, Number(p.saldo || 0)), 0);

  const elegir = (p, pestana) => {
    setElegidoId(p.id);
    setTab(pestana || "LISTA");
  };

  const guardarNuevo = async (e) => {
    e.preventDefault();
    if (!nuevo?.nombre?.trim()) return;
    setError(null);
    try {
      const res = await apiFetch("/gestion/proveedores", {
        method: "POST",
        body: JSON.stringify({ nombre: nuevo.nombre.trim(), telefono: nuevo.telefono.trim(), rubro: nuevo.rubro.trim(), saldo: numero(nuevo.saldo) }),
      });
      setNuevo(null);
      await recargar();
      if (res.data?.id) elegir({ id: res.data.id }, "LISTA");
      mostrar("Proveedor creado. Ahora subí su lista de precios.");
    } catch (err) {
      setError(err.message || "No se pudo guardar el proveedor.");
    }
  };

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
      <div className="max-w-6xl mx-auto px-4 pt-6 space-y-4">
        <div>
          <h1 className="text-xl font-black flex items-center gap-2"><Truck className="w-5 h-5" /> Proveedores</h1>
          <p className="text-xs text-stone-500 font-semibold">
            Cada proveedor tiene su ficha: su lista de precios, lo que le comprás y lo que le debés.
          </p>
          <Link to="/admin/comparar-precios" className="inline-block mt-2 text-xs font-black bg-stone-900 text-white rounded-lg px-3 py-1.5">Comparar precios entre proveedores</Link>
        </div>

        {error && <div role="alert" className="bg-red-50 border border-red-300 text-red-800 rounded-lg px-3 py-2 text-xs font-bold flex items-start gap-2"><AlertCircle className="w-4 h-4 shrink-0 mt-0.5" /> {error}</div>}
        {aviso && <div role="status" className="bg-emerald-50 border border-emerald-300 text-emerald-900 rounded-lg px-3 py-2 text-xs font-bold flex items-center gap-2"><CheckCircle2 className="w-4 h-4" /> {aviso}</div>}

        {cargando ? (
          <p className="text-xs font-bold text-stone-500"><Cargando /></p>
        ) : (
          <>
            {lineasSinProveedor > 0 && (
              <SinProveedor grupos={sinProveedor} total={lineasSinProveedor} proveedores={proveedores} onListo={(m) => { mostrar(m); recargar(); }} onError={setError} onNuevo={() => setNuevo({ nombre: "", telefono: "", rubro: "", saldo: "" })} />
            )}

            {avisosVencimiento.length > 0 && (
              <section className="bg-red-50 border border-red-300 rounded-xl p-3 space-y-2" aria-label="Vencimientos">
                <h2 className="text-sm font-black flex items-center gap-1.5"><AlertCircle className="w-4 h-4 text-red-700" /> Pagos que vencen o ya vencieron</h2>
                <ul className="divide-y divide-red-200 text-xs">
                  {avisosVencimiento.slice(0, 6).map(({ proveedor: p, compra: c, estado }) => (
                    <li key={`${p.id}-${c.id}`}>
                      <button type="button" onClick={() => elegir(p, "CUENTA")} className="w-full text-left py-1.5 flex items-center justify-between gap-2 cursor-pointer hover:bg-red-100/60 rounded">
                        <span className="font-semibold"><span className="font-black">{p.nombre}</span> · {c.descripcion}</span>
                        <span className="whitespace-nowrap font-mono font-black text-red-800">{pesos(c.pendiente)} · {estado === "vencida" ? "venció" : "vence"} {fechaCorta(c.vence)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
                {avisosVencimiento.length > 6 && <p className="text-[11px] font-semibold text-stone-600">Y {avisosVencimiento.length - 6} más. Entrá a cada proveedor para verlos.</p>}
                <p className="text-[11px] font-semibold text-stone-500">Estimado: los pagos que hiciste se aplican a las compras más viejas primero.</p>
              </section>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              <aside className={`lg:col-span-4 space-y-3 ${elegido ? "hidden lg:block" : ""}`} aria-label="Lista de proveedores">
                <div className="bg-white border border-stone-300 rounded-xl p-3 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-black">Mis proveedores ({proveedores.length})</h2>
                    <button type="button" onClick={() => setNuevo({ nombre: "", telefono: "", rubro: "", saldo: "" })} className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-stone-900 text-amber-400 text-xs font-extrabold cursor-pointer">
                      <Plus className="w-3.5 h-3.5" /> Nuevo proveedor
                    </button>
                  </div>
                  {totalDeuda > 0 && (
                    <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-xs font-bold text-stone-700" aria-label="Deudas">
                      En total les debés <span className="font-mono font-black text-red-700">{pesos(totalDeuda)}</span>
                      {conDeuda.length > 1 && <span className="block text-[11px] font-semibold text-stone-500">{conDeuda.length} proveedores con deuda, ordenados de mayor a menor.</span>}
                    </div>
                  )}
                  {proveedores.length > 4 && (
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-2.5" />
                      <input aria-label="Buscar proveedor" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} placeholder="Buscar proveedor..." className="w-full bg-stone-50 border border-stone-300 rounded-lg pl-8 pr-3 py-2 text-xs font-semibold" />
                    </div>
                  )}
                  {proveedores.length === 0 ? (
                    <p className="text-xs font-semibold text-stone-600">Todavía no cargaste ninguno. Tocá «Nuevo proveedor» para empezar.</p>
                  ) : (
                    <ul className="divide-y divide-stone-200">
                      {filtrados.map((p) => {
                        const n = lineasDe(p.nombre);
                        const deuda = Number(p.saldo || 0);
                        return (
                          <li key={p.id}>
                            <button type="button" onClick={() => elegir(p)} className={`w-full text-left px-2 py-2.5 rounded-lg cursor-pointer hover:bg-stone-50 ${elegidoId === p.id ? "bg-amber-50" : ""}`}>
                              <span className="flex items-center justify-between gap-2">
                                <span className="font-extrabold text-sm">{p.nombre}</span>
                                {deuda > 0 && <span className="font-mono font-black text-xs text-red-700">{pesos(deuda)}</span>}
                              </span>
                              <span className="block text-[11px] font-semibold text-stone-500">
                                {p.rubro ? `${p.rubro} · ` : ""}{n > 0 ? `${n.toLocaleString("es-AR")} artículos en su lista` : "sin lista de precios"}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                      {filtrados.length === 0 && <li className="py-3 text-xs font-semibold text-stone-500">Ninguno coincide con la búsqueda.</li>}
                    </ul>
                  )}
                </div>

                {nuevo && (
                  <form onSubmit={guardarNuevo} className="bg-white border border-amber-400 rounded-xl p-3 space-y-2.5" aria-label="Nuevo proveedor">
                    <h3 className="text-sm font-black">Nuevo proveedor</h3>
                    <Campo etiqueta="Nombre de la casa de repuestos *">
                      <input aria-label="Nombre del proveedor" required autoFocus value={nuevo.nombre} onChange={(e) => setNuevo({ ...nuevo, nombre: e.target.value })} className="w-full bg-stone-50 border border-stone-300 rounded-lg px-2.5 py-2 text-xs font-semibold" />
                    </Campo>
                    <Campo etiqueta="Teléfono o WhatsApp">
                      <input aria-label="Teléfono" value={nuevo.telefono} onChange={(e) => setNuevo({ ...nuevo, telefono: e.target.value })} className="w-full bg-stone-50 border border-stone-300 rounded-lg px-2.5 py-2 text-xs font-mono" />
                    </Campo>
                    <Campo etiqueta="Qué vende (rubro)">
                      <input aria-label="Rubro" placeholder="Ej: lubricantes, frenos, encendido" value={nuevo.rubro} onChange={(e) => setNuevo({ ...nuevo, rubro: e.target.value })} className="w-full bg-stone-50 border border-stone-300 rounded-lg px-2.5 py-2 text-xs font-semibold" />
                    </Campo>
                    <Campo etiqueta="Lo que ya le debés hoy ($), si le debés algo">
                      <input aria-label="Deuda inicial" placeholder="0" value={nuevo.saldo} onChange={(e) => setNuevo({ ...nuevo, saldo: e.target.value })} className="w-full bg-stone-50 border border-stone-300 rounded-lg px-2.5 py-2 text-xs font-mono" />
                    </Campo>
                    <div className="flex gap-2">
                      <button type="submit" className="flex-1 bg-stone-900 text-white font-extrabold text-xs py-2.5 rounded-lg cursor-pointer">Guardar proveedor</button>
                      <button type="button" onClick={() => setNuevo(null)} className="px-3 bg-stone-100 border border-stone-300 font-extrabold text-xs rounded-lg cursor-pointer">Cancelar</button>
                    </div>
                  </form>
                )}
              </aside>

              <main className={`lg:col-span-8 ${elegido ? "" : "hidden lg:block"}`}>
                {elegido ? (
                  <Ficha
                    key={elegido.id}
                    proveedor={elegido}
                    tab={tab}
                    setTab={setTab}
                    lineas={lineasDe(elegido.nombre)}
                    resumen={resumen.filter((r) => mismo(r.proveedor, elegido.nombre))}
                    compras={compras.filter((c) => (c.proveedor_id && Number(c.proveedor_id) === elegido.id) || (!c.proveedor_id && mismo(c.proveedor_nombre, elegido.nombre)))}
                    pagos={movimientos.filter((m) => m.tipo === "PAGO_PROVEEDOR" && mismo(m.entidad, elegido.nombre))}
                    sinCosto={sinCosto}
                    proveedores={proveedores}
                    stockItems={stockItems}
                    onStockChange={setStockItems}
                    onVolver={() => setElegidoId(null)}
                    onCambio={recargar}
                    onAviso={mostrar}
                    onError={setError}
                  />
                ) : (
                  <Guia vacio={proveedores.length === 0} onNuevo={() => setNuevo({ nombre: "", telefono: "", rubro: "", saldo: "" })} />
                )}
              </main>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function Campo({ etiqueta, children }) {
  return (
    <label className="block text-[11px] font-extrabold text-stone-600">
      {etiqueta}
      <span className="block mt-0.5">{children}</span>
    </label>
  );
}

// Pantalla de bienvenida: explica el orden de trabajo.
function Guia({ vacio, onNuevo }) {
  const pasos = [
    ["Cargá el proveedor", "Su nombre, teléfono y qué vende."],
    ["Subí su lista de precios", "El Excel que te manda. El sistema lo lee y te muestra qué entendió antes de guardar."],
    ["Comprá y anotá los pagos", "Al comprar, te sugiere los artículos de su lista con su precio. Lo que quede a cuenta corriente suma a lo que le debés."],
  ];
  return (
    <section className="bg-white border border-stone-300 rounded-xl p-5 space-y-4" aria-label="Cómo funciona">
      <h2 className="text-base font-black">Así se trabaja con los proveedores</h2>
      <ol className="space-y-3">
        {pasos.map(([t, d], i) => (
          <li key={t} className="flex gap-3">
            <span className="shrink-0 w-7 h-7 rounded-full bg-stone-900 text-amber-400 text-xs font-black flex items-center justify-center">{i + 1}</span>
            <span>
              <span className="block text-sm font-extrabold">{t}</span>
              <span className="block text-xs font-semibold text-stone-600">{d}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className="text-xs font-semibold text-stone-600">{vacio ? "Empezá cargando tu primer proveedor." : "Elegí un proveedor de la lista para ver su ficha."}</p>
      {vacio && <button type="button" onClick={onNuevo} className="px-4 py-2 rounded-lg bg-stone-900 text-amber-400 text-xs font-extrabold cursor-pointer">Cargar primer proveedor</button>}
    </section>
  );
}

// Listas que se cargaron sin proveedor: se unen marca por marca con el proveedor que corresponda.
function SinProveedor({ grupos, total, proveedores, onListo, onError, onNuevo }) {
  const [abierto, setAbierto] = useState(false);
  const marcas = useMemo(() => {
    const m = new Map();
    for (const g of grupos) m.set(g.marca, { marca: g.marca, lineas: (m.get(g.marca)?.lineas || 0) + g.lineas });
    return [...m.values()].sort((a, b) => a.marca.localeCompare(b.marca));
  }, [grupos]);
  const [elegidos, setElegidos] = useState({}); // marca -> { proveedor_id, iva }
  const [trabajando, setTrabajando] = useState(null);

  const unir = async (marca) => {
    const e = elegidos[marca] || {};
    if (!e.proveedor_id) return;
    setTrabajando(marca);
    onError(null);
    try {
      const body = { proveedor_id: Number(e.proveedor_id), marca };
      if (e.iva === "SI") body.iva_incluido = true;
      if (e.iva === "NO") body.iva_incluido = false;
      const res = await apiFetch("/gestion/lista-precios/asignar-proveedor", { method: "POST", body: JSON.stringify(body) });
      onListo(`${res.data?.actualizadas ?? 0} líneas de ${marca} ahora son de ${res.data?.proveedor}.`);
    } catch (err) {
      onError(err.message || "No se pudo unir la lista con el proveedor.");
    } finally {
      setTrabajando(null);
    }
  };

  return (
    <section className="bg-amber-50 border border-amber-400 rounded-xl p-4 space-y-3" aria-label="Listas sin proveedor">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-sm font-black flex items-center gap-1.5"><AlertCircle className="w-4 h-4" /> Hay {total.toLocaleString("es-AR")} líneas de precios sin proveedor</h2>
          <p className="text-xs font-semibold text-stone-700">Se cargaron antes y no saben de quién son. Decime de qué proveedor es cada marca y quedan en su ficha.</p>
        </div>
        <button type="button" onClick={() => setAbierto((v) => !v)} className="px-3 py-1.5 rounded-lg bg-stone-900 text-amber-400 text-xs font-extrabold cursor-pointer">{abierto ? "Ocultar" : "Asignar ahora"}</button>
      </div>
      {abierto && (
        <div className="space-y-2">
          {proveedores.length === 0 && (
            <p className="text-xs font-bold text-stone-700">Primero cargá el proveedor. <button type="button" onClick={onNuevo} className="underline font-black cursor-pointer">Nuevo proveedor</button></p>
          )}
          <ul className="space-y-2">
            {marcas.map((m) => {
              const e = elegidos[m.marca] || {};
              return (
                <li key={m.marca} className="bg-white border border-stone-200 rounded-lg p-2.5 flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-black min-w-28">{m.marca} <span className="font-semibold text-stone-500">({m.lineas.toLocaleString("es-AR")})</span></span>
                  <select aria-label={`Proveedor de ${m.marca}`} value={e.proveedor_id || ""} onChange={(ev) => setElegidos({ ...elegidos, [m.marca]: { ...e, proveedor_id: ev.target.value } })} className="border border-stone-300 rounded-lg px-2 py-1.5 font-semibold bg-white">
                    <option value="">Elegí el proveedor...</option>
                    {proveedores.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                  </select>
                  <select aria-label={`IVA de ${m.marca}`} value={e.iva || ""} onChange={(ev) => setElegidos({ ...elegidos, [m.marca]: { ...e, iva: ev.target.value } })} className="border border-stone-300 rounded-lg px-2 py-1.5 font-semibold bg-white">
                    <option value="">IVA: todavía no sé</option>
                    <option value="SI">Precios con IVA</option>
                    <option value="NO">Precios sin IVA (suma 21%)</option>
                  </select>
                  <button type="button" disabled={!e.proveedor_id || trabajando === m.marca} onClick={() => unir(m.marca)} className="px-3 py-1.5 rounded-lg bg-amber-500 text-stone-900 font-extrabold cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">Unir</button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}

function Ficha({ proveedor, tab, setTab, lineas, resumen, compras, pagos, sinCosto, proveedores, stockItems, onStockChange, onVolver, onCambio, onAviso, onError }) {
  const deuda = Number(proveedor.saldo || 0);
  const pasos = [
    { ok: true, texto: "Proveedor cargado" },
    { ok: lineas > 0, texto: lineas > 0 ? `Lista de precios: ${lineas.toLocaleString("es-AR")} artículos` : "Falta subir su lista de precios", ir: "LISTA" },
    { ok: compras.length > 0, texto: compras.length > 0 ? `${compras.length} ${compras.length === 1 ? "compra registrada" : "compras registradas"}` : "Todavía no le compraste", ir: "COMPRAS" },
  ];
  return (
    <section className="bg-white border border-stone-300 rounded-xl overflow-hidden" aria-label={`Ficha de ${proveedor.nombre}`}>
      <div className="p-4 space-y-3 border-b border-stone-200">
        <button type="button" onClick={onVolver} className="lg:hidden inline-flex items-center gap-1 text-xs font-extrabold text-stone-600 cursor-pointer"><ChevronLeft className="w-3.5 h-3.5" /> Todos los proveedores</button>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-black leading-tight">{proveedor.nombre}</h2>
            <p className="text-xs font-semibold text-stone-500">{[proveedor.rubro, proveedor.telefono].filter(Boolean).join(" · ") || "Sin más datos"}</p>
          </div>
          <div className="text-right">
            <span className="block text-[11px] font-extrabold text-stone-500">{deuda > 0 ? "Le debés" : "Deuda"}</span>
            <span className={`font-mono font-black text-lg ${deuda > 0 ? "text-red-700" : "text-emerald-700"}`}>{deuda > 0 ? pesos(deuda) : "Al día"}</span>
          </div>
        </div>
        <ol className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-bold" aria-label="Avance">
          {pasos.map((p) => (
            <li key={p.texto} className={`inline-flex items-center gap-1 ${p.ok ? "text-emerald-800" : "text-amber-800"}`}>
              {p.ok ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertCircle className="w-3.5 h-3.5" />}
              {!p.ok && p.ir ? <button type="button" onClick={() => setTab(p.ir)} className="underline cursor-pointer">{p.texto}</button> : p.texto}
            </li>
          ))}
        </ol>
      </div>

      <div role="tablist" aria-label="Secciones del proveedor" className="flex overflow-x-auto border-b border-stone-200 bg-stone-50">
        {TABS.map((t) => {
          const Icon = t.icon;
          return (
            <button key={t.id} role="tab" aria-selected={tab === t.id} type="button" onClick={() => setTab(t.id)} className={`px-4 py-2.5 text-xs font-extrabold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer border-b-2 ${tab === t.id ? "border-amber-500 text-stone-900 bg-white" : "border-transparent text-stone-500 hover:text-stone-800"}`}>
              <Icon className="w-3.5 h-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      <div className="p-4" role="tabpanel">
        {tab === "LISTA" && <TabLista proveedor={proveedor} lineas={lineas} resumen={resumen} sinCosto={sinCosto} onCambio={onCambio} />}
        {tab === "COMPRAS" && <TabCompras proveedor={proveedor} compras={compras} lineas={lineas} proveedores={proveedores} stockItems={stockItems} onStockChange={onStockChange} onCambio={onCambio} onAviso={onAviso} onError={onError} />}
        {tab === "CUENTA" && <TabCuenta proveedor={proveedor} compras={compras} pagos={pagos} onCambio={onCambio} onAviso={onAviso} onError={onError} />}
        {tab === "DATOS" && <TabDatos proveedor={proveedor} onCambio={onCambio} onAviso={onAviso} onError={onError} />}
      </div>
    </section>
  );
}

function TabLista({ proveedor, lineas, resumen, sinCosto, onCambio }) {
  const [q, setQ] = useState("");
  const [filas, setFilas] = useState([]);
  const [total, setTotal] = useState(0);
  const [cargando, setCargando] = useState(lineas > 0);
  const [fallo, setFallo] = useState(null);

  useEffect(() => {
    if (lineas === 0) return undefined;
    let vivo = true;
    const t = setTimeout(() => {
      const p = new URLSearchParams({ proveedor: proveedor.nombre, limit: "50" });
      if (q.trim()) p.set("q", q.trim());
      apiFetch(`/gestion/lista-precios?${p.toString()}`)
        .then((r) => {
          if (!vivo) return;
          setFilas(Array.isArray(r.data) ? r.data : []);
          setTotal(r.total ?? (r.data || []).length);
          setFallo(null);
        })
        .catch((e) => vivo && setFallo(e.message || "No se pudo leer la lista."))
        .finally(() => vivo && setCargando(false));
    }, 250);
    return () => {
      vivo = false;
      clearTimeout(t);
    };
  }, [proveedor.nombre, q, lineas]);

  const ivaSinDefinir = resumen.some((r) => r.iva_incluido === null);
  const marcas = [...new Set(resumen.map((r) => r.marca))].sort();

  return (
    <div className="space-y-4">
      {lineas === 0 ? (
        <p className="text-xs font-semibold text-stone-600">
          Subí el Excel que te manda <span className="font-black">{proveedor.nombre}</span>. Así, cuando le comprés, el sistema te sugiere sus artículos con el precio.
        </p>
      ) : (
        <>
          <div className="flex flex-wrap gap-1.5 text-[11px] font-bold">
            {marcas.map((m) => <span key={m} className="px-2 py-1 rounded-md bg-stone-100 border border-stone-200">{m}</span>)}
          </div>
          {ivaSinDefinir && <p className="text-xs font-bold text-amber-800 bg-amber-50 border border-amber-300 rounded-lg px-3 py-2">No está definido si estos precios traen IVA. Al subir la lista de nuevo, el sistema te lo pregunta.</p>}
          <CompletarCostos proveedor={proveedor} sinCosto={sinCosto} onCambio={onCambio} />
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-2.5" />
            <input aria-label="Buscar en la lista" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por código o nombre en esta lista..." className="w-full bg-stone-50 border border-stone-300 rounded-lg pl-8 pr-3 py-2 text-xs font-semibold" />
          </div>
          {fallo && <p role="alert" className="text-xs font-bold text-red-700">{fallo}</p>}
          {cargando ? (
            <p className="text-xs font-bold text-stone-500"><Cargando texto="Cargando la lista..." /></p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="text-[11px] font-black text-stone-500 border-b border-stone-200">
                  <tr><th className="py-1.5 pr-2">Código</th><th className="py-1.5 pr-2">Marca</th><th className="py-1.5 pr-2">Descripción</th><th className="py-1.5 text-right">Precio</th></tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {filas.map((l) => (
                    <tr key={l.id}>
                      <td className="py-1.5 pr-2 font-mono">{l.codigo}</td>
                      <td className="py-1.5 pr-2">{l.marca}</td>
                      <td className="py-1.5 pr-2 font-semibold">{l.descripcion}</td>
                      <td className="py-1.5 text-right font-mono font-bold">{pesos(l.precio)}</td>
                    </tr>
                  ))}
                  {filas.length === 0 && <tr><td colSpan={4} className="py-4 text-center font-semibold text-stone-500">No hay artículos con esa búsqueda.</td></tr>}
                </tbody>
              </table>
              <p className="pt-2 text-[11px] font-semibold text-stone-500">Mostrando {filas.length} de {total.toLocaleString("es-AR")}. Escribí arriba para encontrar uno puntual.</p>
            </div>
          )}
        </>
      )}
      <ImportarLista key={proveedor.id} proveedorFijo={{ id: proveedor.id, nombre: proveedor.nombre }} onListo={onCambio} />
    </div>
  );
}

// Empareja los artículos del stock con la lista de este proveedor y trae los costos, todo en un paso.
function CompletarCostos({ proveedor, sinCosto, onCambio }) {
  const [sugerencias, setSugerencias] = useState(null); // null = todavía no se buscó
  const [marcadas, setMarcadas] = useState({});
  const [iva, setIva] = useState("");
  const [trabajando, setTrabajando] = useState(false);
  const [error, setError] = useState(null);
  const [hecho, setHecho] = useState(null);

  const buscar = async () => {
    setError(null);
    setHecho(null);
    setTrabajando(true);
    try {
      const res = await apiFetch(`/gestion/lista-precios/sugerencias?proveedor=${encodeURIComponent(proveedor.nombre)}`);
      const data = Array.isArray(res.data) ? res.data : [];
      setSugerencias(data);
      setMarcadas(Object.fromEntries(data.map((d) => [d.stock.id, true])));
    } catch (e) {
      setError(e.message || "No se pudieron buscar coincidencias.");
    } finally {
      setTrabajando(false);
    }
  };

  const elegidas = (sugerencias || []).filter((d) => marcadas[d.stock.id]);
  const hayIvaSinDefinir = elegidas.some((d) => d.lista.iva_incluido === null);
  const puedeAplicar = elegidas.length > 0 && (!hayIvaSinDefinir || iva !== "") && !trabajando;

  const aplicar = async () => {
    setError(null);
    setTrabajando(true);
    try {
      await apiFetch("/gestion/lista-precios/vincular", {
        method: "POST",
        body: JSON.stringify({ pares: elegidas.map((d) => ({ stock_item_id: d.stock.id, lista_item_id: d.lista.id })) }),
      });
      const body = { stock_item_ids: elegidas.map((d) => d.stock.id) };
      if (hayIvaSinDefinir) body.iva = iva;
      const res = await apiFetch("/gestion/lista-precios/aplicar-costos", { method: "POST", body: JSON.stringify(body) });
      setHecho(res.data?.actualizados ?? elegidas.length);
      setSugerencias(null);
      onCambio();
    } catch (e) {
      setError(e.message || "No se pudo completar los costos.");
    } finally {
      setTrabajando(false);
    }
  };

  return (
    <section className="bg-stone-50 border border-stone-200 rounded-lg p-3 space-y-2.5" aria-label="Completar costos">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-bold text-stone-700">
          {sinCosto > 0 ? `${sinCosto.toLocaleString("es-AR")} artículos de tu stock no tienen costo. ` : "Tus artículos ya tienen costo. "}
          Buscá cuáles están en la lista de {proveedor.nombre} y se completan solos.
        </p>
        <button type="button" onClick={buscar} disabled={trabajando} className="px-3 py-1.5 rounded-lg bg-stone-900 text-amber-400 text-xs font-extrabold cursor-pointer disabled:opacity-50">
          {trabajando && !sugerencias ? "Buscando..." : "Buscar coincidencias"}
        </button>
      </div>
      {error && <p role="alert" className="text-xs font-bold text-red-700">{error}</p>}
      {hecho !== null && <p role="status" className="text-xs font-bold text-emerald-800">Listo: {hecho} artículos ahora tienen costo y quedaron vinculados a esta lista.</p>}
      {sugerencias && sugerencias.length === 0 && <p className="text-xs font-semibold text-stone-600">No encontré coincidencias claras. Los que falten los podés vincular a mano en <Link to="/admin/lista-proveedores" className="underline font-black">la pantalla de vincular</Link>.</p>}
      {sugerencias && sugerencias.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs font-black">Encontré {sugerencias.length} coincidencias. Destildá las que no sean:</p>
          <ul className="max-h-72 overflow-y-auto divide-y divide-stone-200 bg-white border border-stone-200 rounded-lg">
            {sugerencias.map((d) => (
              <li key={d.stock.id}>
                <label className="flex items-start gap-2 p-2 text-xs cursor-pointer">
                  <input type="checkbox" className="mt-0.5" aria-label={`Vincular ${d.stock.nombre}`} checked={!!marcadas[d.stock.id]} onChange={(e) => setMarcadas({ ...marcadas, [d.stock.id]: e.target.checked })} />
                  <span className="flex-1">
                    <span className="block font-extrabold">{d.stock.nombre}</span>
                    <span className="block text-stone-500 font-semibold">= {d.lista.descripcion}</span>
                  </span>
                  <span className="font-mono font-bold whitespace-nowrap">{pesos(d.lista.precio)}</span>
                </label>
              </li>
            ))}
          </ul>
          {hayIvaSinDefinir && (
            <fieldset className="flex flex-wrap items-center gap-4 text-xs font-bold">
              <legend className="sr-only">¿Esos precios incluyen IVA?</legend>
              <span>¿Los precios de esta lista ya incluyen IVA?</span>
              <label className="inline-flex items-center gap-1.5 cursor-pointer"><input type="radio" name="iva-costos" checked={iva === "INCLUIDO"} onChange={() => setIva("INCLUIDO")} /> Sí</label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer"><input type="radio" name="iva-costos" checked={iva === "NO_INCLUIDO"} onChange={() => setIva("NO_INCLUIDO")} /> No, sumarles 21%</label>
            </fieldset>
          )}
          <button type="button" onClick={aplicar} disabled={!puedeAplicar} className="px-4 py-2 rounded-lg bg-amber-500 text-stone-900 font-extrabold text-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">
            Vincular y poner costo a {elegidas.length} artículos
          </button>
          <p className="text-[11px] font-semibold text-stone-500">El costo queda con IVA, igual que el precio de venta.</p>
        </div>
      )}
      <p className="text-[11px] font-semibold text-stone-500">Para vincular a mano uno por uno: <Link to="/admin/lista-proveedores" className="underline font-black">pantalla de vincular</Link>.</p>
    </section>
  );
}

function TabCompras({ proveedor, compras, lineas, proveedores, stockItems, onStockChange, onCambio, onAviso, onError }) {
  const total = compras.reduce((a, c) => a + Number(c.total || 0), 0);
  const [registrando, setRegistrando] = useState(false);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-semibold text-stone-600">
          {compras.length > 0 ? <>Le compraste <span className="font-mono font-black">{pesos(total)}</span> en total.</> : "Todavía no le registraste compras."}
          {lineas > 0 && " Al cargar una, te sugiere los artículos de su lista."}
        </p>
        {!registrando && (
          <button type="button" onClick={() => setRegistrando(true)} className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-stone-900 text-amber-400 text-xs font-extrabold cursor-pointer">
            <Plus className="w-3.5 h-3.5" /> Registrar compra a {proveedor.nombre}
          </button>
        )}
      </div>
      {registrando && (
        <div className="max-w-md space-y-2">
          <FormularioCompra
            proveedores={proveedores}
            proveedorFijoId={proveedor.id}
            stockItems={stockItems}
            onStockChange={onStockChange}
            onRecargarStock={onCambio}
            onRegistrada={() => onCambio()}
            onAviso={onAviso}
            onError={onError}
          />
          <button type="button" onClick={() => setRegistrando(false)} className="text-xs font-extrabold text-stone-600 underline cursor-pointer">Cerrar formulario</button>
        </div>
      )}
      {compras.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="text-[11px] font-black text-stone-500 border-b border-stone-200">
              <tr><th className="py-1.5 pr-2">Fecha</th><th className="py-1.5 pr-2">Qué</th><th className="py-1.5 pr-2 text-right">Cant.</th><th className="py-1.5 pr-2">Pago</th><th className="py-1.5 pr-2">Vence</th><th className="py-1.5 text-right">Total</th></tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {compras.slice(0, 100).map((c) => (
                <tr key={c.id}>
                  <td className="py-1.5 pr-2 whitespace-nowrap">{fechaCorta(c.fecha)}</td>
                  <td className="py-1.5 pr-2 font-semibold">{c.descripcion}</td>
                  <td className="py-1.5 pr-2 text-right font-mono">{c.cantidad}</td>
                  <td className="py-1.5 pr-2">{c.condicion === "CTA_CTE" ? "A cuenta corriente" : "Contado"}</td>
                  <td className="py-1.5 pr-2 whitespace-nowrap">{c.condicion === "CTA_CTE" && c.fecha_vencimiento ? fechaCorta(c.fecha_vencimiento) : "—"}</td>
                  <td className="py-1.5 text-right font-mono font-bold">{pesos(c.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function TabCuenta({ proveedor, compras, pagos, onCambio, onAviso, onError }) {
  const deuda = Number(proveedor.saldo || 0);
  const [form, setForm] = useState({ monto: "", metodo_pago: "EFECTIVO", notas: "" });
  const [guardando, setGuardando] = useState(false);
  const hoy = hoyISO();
  const pendientes = useMemo(() => comprasPendientes(compras, pagos), [compras, pagos]);
  const { movimientos, aCredito, pagado, ultimoPago } = useMemo(() => {
    const cargos = compras.filter((c) => c.condicion === "CTA_CTE").map((c) => ({ clave: `c${c.id}`, fecha: String(c.fecha || ""), texto: `Compra: ${c.descripcion}`, monto: Number(c.total || 0), tipo: "CARGO" }));
    const abonos = pagos.map((m) => ({ clave: `p${m.id}`, fecha: String(m.fecha || ""), texto: `Pago (${nombreMetodo(m.metodo_pago)})${m.notas ? ` · ${m.notas}` : ""}`, monto: Number(m.monto || 0), tipo: "PAGO" }));
    const orden = [...cargos, ...abonos].sort((a, b) => b.fecha.localeCompare(a.fecha));
    // El saldo de cada línea se calcula hacia atrás desde la deuda de hoy, así siempre cierra con ella.
    const conSaldo = [];
    for (const m of orden) {
      const anterior = conSaldo.length ? conSaldo[conSaldo.length - 1] : null;
      const saldo = anterior ? anterior.saldo + (anterior.tipo === "PAGO" ? anterior.monto : -anterior.monto) : deuda;
      conSaldo.push({ ...m, saldo: Math.round(saldo * 100) / 100 });
    }
    return {
      movimientos: conSaldo,
      aCredito: cargos.reduce((a, m) => a + m.monto, 0),
      pagado: abonos.reduce((a, m) => a + m.monto, 0),
      ultimoPago: abonos.map((m) => m.fecha).sort().pop() || null,
    };
  }, [compras, pagos, deuda]);

  const pagar = async (e) => {
    e.preventDefault();
    const monto = numero(form.monto);
    if (monto <= 0) return;
    setGuardando(true);
    onError(null);
    try {
      await apiFetch(`/gestion/proveedores/${proveedor.id}/pagos`, { method: "POST", body: JSON.stringify({ monto, metodo_pago: form.metodo_pago, notas: form.notas.trim() }) });
      setForm({ monto: "", metodo_pago: "EFECTIVO", notas: "" });
      onAviso("Pago registrado: bajó la deuda y se anotó el gasto en Caja.");
      onCambio();
    } catch (err) {
      onError(err.message || "No se pudo registrar el pago.");
    } finally {
      setGuardando(false);
    }
  };

  const dato = (titulo, valor, color = "text-stone-900") => (
    <div className="bg-stone-50 border border-stone-200 rounded-lg px-3 py-2">
      <span className="block text-[11px] font-extrabold text-stone-500">{titulo}</span>
      <span className={`block font-mono font-black text-sm ${color}`}>{valor}</span>
    </div>
  );

  return (
    <div className="space-y-4">
      <p className="text-sm font-bold">
        {deuda > 0 ? <>Le debés <span className="font-mono font-black text-red-700">{pesos(deuda)}</span> a {proveedor.nombre}.</> : <>No le debés nada a {proveedor.nombre}.</>}
      </p>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2" aria-label="Resumen de la cuenta">
        {dato("Comprado a cuenta corriente", pesos(aCredito))}
        {dato("Pagado", pesos(pagado), "text-emerald-700")}
        {dato("Último pago", ultimoPago ? fechaCorta(ultimoPago) : "Todavía ninguno")}
      </div>
      {deuda > 0 && (
        <form onSubmit={pagar} className="bg-stone-50 border border-stone-200 rounded-lg p-3 grid gap-2 sm:grid-cols-4 items-end" aria-label="Registrar pago">
          <label className="text-[11px] font-extrabold text-stone-600">Monto que le pagás ($)
            <input aria-label="Monto del pago" value={form.monto} onChange={(e) => setForm({ ...form, monto: e.target.value })} placeholder="0" className="mt-0.5 w-full border border-stone-300 rounded-lg px-2 py-2 text-xs font-mono font-bold bg-white" />
          </label>
          <label className="text-[11px] font-extrabold text-stone-600">Cómo
            <select aria-label="Medio de pago" value={form.metodo_pago} onChange={(e) => setForm({ ...form, metodo_pago: e.target.value })} className="mt-0.5 w-full border border-stone-300 rounded-lg px-2 py-2 text-xs font-semibold bg-white">
              <option value="EFECTIVO">Efectivo</option>
              <option value="TRANSFERENCIA">Transferencia</option>
              <option value="TARJETA">Tarjeta</option>
            </select>
          </label>
          <label className="text-[11px] font-extrabold text-stone-600">Nota (opcional)
            <input aria-label="Nota del pago" value={form.notas} onChange={(e) => setForm({ ...form, notas: e.target.value })} placeholder="Ej: factura 0001-123" className="mt-0.5 w-full border border-stone-300 rounded-lg px-2 py-2 text-xs font-semibold bg-white" />
          </label>
          <button type="submit" disabled={guardando || numero(form.monto) <= 0} className="px-3 py-2 rounded-lg bg-amber-500 text-stone-900 font-extrabold text-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">Registrar pago</button>
        </form>
      )}
      {pendientes.length > 0 && (
        <div>
          <h3 className="text-xs font-black mb-1.5">Compras sin pagar (estimado)</h3>
          <ul className="divide-y divide-stone-100 text-xs">
            {pendientes.map((c) => {
              const estado = estadoVencimiento(c.vence, hoy);
              return (
                <li key={c.id} className="py-1.5 flex items-center justify-between gap-3">
                  <span className="font-semibold">{c.descripcion}</span>
                  <span className={`font-mono font-black whitespace-nowrap ${estado === "vencida" ? "text-red-700" : estado === "semana" ? "text-amber-800" : "text-stone-700"}`}>
                    {pesos(c.pendiente)} · {c.vence ? `${estado === "vencida" ? "venció" : "vence"} ${fechaCorta(c.vence)}` : "sin fecha de vencimiento"}
                  </span>
                </li>
              );
            })}
          </ul>
          <p className="text-[11px] font-semibold text-stone-500 mt-1">Los pagos se aplican a las compras más viejas primero.</p>
        </div>
      )}
      <div>
        <h3 className="text-xs font-black mb-1.5">Movimientos</h3>
        {movimientos.length === 0 ? (
          <p className="text-xs font-semibold text-stone-500">Todavía no hay compras a cuenta corriente ni pagos con este proveedor.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="text-[11px] font-black text-stone-500 border-b border-stone-200">
                <tr><th className="py-1.5 pr-2">Fecha</th><th className="py-1.5 pr-2">Detalle</th><th className="py-1.5 pr-2 text-right">Monto</th><th className="py-1.5 text-right">Deuda después</th></tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {movimientos.slice(0, 100).map((m) => (
                  <tr key={m.clave}>
                    <td className="py-1.5 pr-2 font-mono whitespace-nowrap">{fechaCorta(m.fecha)}</td>
                    <td className="py-1.5 pr-2 font-semibold">{m.texto}</td>
                    <td className={`py-1.5 pr-2 text-right font-mono font-black whitespace-nowrap ${m.tipo === "PAGO" ? "text-emerald-700" : "text-red-700"}`}>{m.tipo === "PAGO" ? "−" : "+"}{pesos(m.monto)}</td>
                    <td className="py-1.5 text-right font-mono whitespace-nowrap">{pesos(m.saldo)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function TabDatos({ proveedor, onCambio, onAviso, onError }) {
  const [form, setForm] = useState({ nombre: proveedor.nombre || "", rubro: proveedor.rubro || "", telefono: proveedor.telefono || "" });
  const [guardando, setGuardando] = useState(false);
  const cambio = form.nombre.trim() !== (proveedor.nombre || "") || form.rubro.trim() !== (proveedor.rubro || "") || form.telefono.trim() !== (proveedor.telefono || "");

  const guardar = async (e) => {
    e.preventDefault();
    if (!cambio || form.nombre.trim().length < 2) return;
    setGuardando(true);
    onError(null);
    try {
      await apiFetch(`/gestion/proveedores/${proveedor.id}`, { method: "PATCH", body: JSON.stringify({ nombre: form.nombre.trim(), rubro: form.rubro.trim(), telefono: form.telefono.trim() }) });
      onAviso("Datos guardados.");
      onCambio();
    } catch (err) {
      onError(err.message || "No se pudieron guardar los datos.");
    } finally {
      setGuardando(false);
    }
  };

  return (
    <form onSubmit={guardar} className="grid gap-3 sm:grid-cols-2 text-xs" aria-label="Datos del proveedor">
      <Campo etiqueta="Nombre *">
        <input aria-label="Nombre" required value={form.nombre} onChange={(e) => setForm({ ...form, nombre: e.target.value })} className="w-full bg-stone-50 border border-stone-300 rounded-lg px-2.5 py-2 text-xs font-semibold" />
      </Campo>
      <Campo etiqueta="Qué vende (rubro)">
        <input aria-label="Qué vende" value={form.rubro} onChange={(e) => setForm({ ...form, rubro: e.target.value })} className="w-full bg-stone-50 border border-stone-300 rounded-lg px-2.5 py-2 text-xs font-semibold" />
      </Campo>
      <Campo etiqueta="Teléfono o WhatsApp">
        <input aria-label="Teléfono o WhatsApp" value={form.telefono} onChange={(e) => setForm({ ...form, telefono: e.target.value })} className="w-full bg-stone-50 border border-stone-300 rounded-lg px-2.5 py-2 text-xs font-mono" />
      </Campo>
      <div className="sm:col-span-2 flex flex-wrap items-center gap-3">
        <button type="submit" disabled={!cambio || guardando} className="px-4 py-2 rounded-lg bg-stone-900 text-white font-extrabold text-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">Guardar cambios</button>
        <p className="text-[11px] font-semibold text-stone-500">Si cambiás el nombre, se actualiza también en su lista de precios, sus compras y sus pagos.</p>
      </div>
    </form>
  );
}
