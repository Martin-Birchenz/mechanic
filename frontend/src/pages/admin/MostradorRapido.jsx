import { useState, useEffect, useMemo, useRef } from "react";
import { Link } from "react-router-dom";
import { apiFetch } from "../../api/client";
import AdminNavbar from "../../components/AdminNavbar";
import SelectorPaquete from "../../components/SelectorPaquete";
import ClientesParecidos from "../../components/ClientesParecidos";
import { filaDesdeItemPaquete } from "../../lib/paquetes";
import { separarMultiplicador } from "../../lib/codigos";
import { abrirImpresion, htmlComprobanteMostrador } from "../../lib/imprimir";
import { desglosarIva, discriminaIva, ALICUOTA_IVA } from "../../lib/iva";
import { Zap, Search, Barcode, X, CheckCircle2, AlertCircle, Printer } from "lucide-react";

const pesos = (n) => `$${Number(n || 0).toLocaleString("es-AR")}`;
const normPatente = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
const PATENTE_OK = /^([A-Z]{3}\d{3}|[A-Z]{2}\d{3}[A-Z]{2}|\d{3}[A-Z]{3}|[A-Z]\d{3}[A-Z]{3})$/;

// Para comparar códigos se ignoran mayúsculas, espacios, guiones y puntos: "APB-12", "apb 12" y "APB12" son el mismo.
const claveCodigo = (c) => String(c || "").toLowerCase().replace(/[\s\-_.]/g, "");

function codigosDe(it) {
  const alt = String(it?.codigos_alternativos || "").split(/[,\n;|]+/);
  return [it?.codigo, ...alt].map((c) => String(c || "").trim()).filter(Boolean);
}

const NUEVO_VACIO = { cliente_id: "", nombre_completo: "", telefono: "", marca: "", modelo: "" };

export default function MostradorRapido() {
  const [vehiculos, setVehiculos] = useState([]);
  const [catalogo, setCatalogo] = useState([]);
  const [patente, setPatente] = useState("");
  const [vehiculo, setVehiculo] = useState(null);
  const [nuevo, setNuevo] = useState(NUEVO_VACIO);
  const [cargado, setCargado] = useState(false);
  const [km, setKm] = useState("");
  const [falla, setFalla] = useState("");
  const [filas, setFilas] = useState([]);
  const [escaneo, setEscaneo] = useState("");
  const [pestana, setPestana] = useState("TODO"); // TODO | MANO_DE_OBRA | REPUESTOS
  const [cobro, setCobro] = useState({ monto: "", metodo: "EFECTIVO" });
  const [error, setError] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [codigoDesconocido, setCodigoDesconocido] = useState("");
  const [asociando, setAsociando] = useState(false);
  const [busquedaAsociar, setBusquedaAsociar] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [creada, setCreada] = useState(null);
  const [condicionIva, setCondicionIva] = useState("");
  const [tallerNombre, setTallerNombre] = useState("");
  const escanerRef = useRef(null);
  const fallaRef = useRef(null);

  const cargarVehiculos = async () => {
    const res = await apiFetch("/gestion/vehiculos-lista");
    setVehiculos(res.data || []);
  };

  useEffect(() => {
    let vivo = true;
    Promise.all([apiFetch("/gestion/vehiculos-lista"), apiFetch("/gestion/stock"), apiFetch("/gestion/mi-taller").catch(() => null)])
      .then(([v, s, t]) => {
        if (!vivo) return;
        setVehiculos(v.data || []);
        setCargado(true);
        setCatalogo(s.data || []);
        setCondicionIva(t?.data?.condicion_iva || "");
        setTallerNombre(t?.data?.nombre || "");
      })
      .catch((e) => vivo && setError(e.message || "No se pudieron cargar los datos."));
    return () => {
      vivo = false;
    };
  }, []);

  const pat = normPatente(patente);
  // Lista siempre visible (con el campo vacío aparecen todos los vehículos). Se filtra por
  // patente, cliente, marca o modelo mientras se escribe.
  const coincidencias = useMemo(() => {
    if (vehiculo) return [];
    const q = patente.trim().toLowerCase();
    return vehiculos
      .filter((v) => {
        if (!q) return true;
        return (
          (pat && normPatente(v.patente).includes(pat)) ||
          [v.cliente_nombre, v.marca, v.modelo].some((x) => String(x || "").toLowerCase().includes(q))
        );
      })
      .sort((a, b) => normPatente(a.patente).localeCompare(normPatente(b.patente)));
  }, [vehiculos, pat, patente, vehiculo]);
  const exacto = vehiculos.find((v) => normPatente(v.patente) === pat);
  // Patente completa que no está en el taller: se piden los datos del cliente en esta misma pantalla.
  const esNuevo = cargado && !vehiculo && !exacto && PATENTE_OK.test(pat);

  const elegirVehiculo = (v) => {
    setVehiculo(v);
    setPatente(v.patente);
    setKm(String(v.kilometraje || ""));
    setNuevo(NUEVO_VACIO);
    setTimeout(() => fallaRef.current?.focus(), 50);
  };

  const cambiarVehiculo = () => {
    setVehiculo(null);
    setNuevo(NUEVO_VACIO);
    setPatente("");
    setKm("");
  };

  // Guarda el cliente y el vehículo nuevos. Queda elegido: si después falla la orden, reintentar no lo duplica.
  const guardarNuevo = async () => {
    const datos = Object.fromEntries(Object.entries(nuevo).map(([k, v]) => [k, String(v).trim()]));
    if (!datos.cliente_id) delete datos.cliente_id;
    const res = await apiFetch("/clientes-vehiculos", {
      method: "POST",
      body: JSON.stringify({ ...datos, patente: pat, kilometraje: Number(km) || 0 }),
    });
    const creado = { id: res.data.vehiculoId, patente: pat, marca: datos.marca, modelo: datos.modelo, kilometraje: Number(km) || 0, cliente_nombre: datos.nombre_completo };
    setVehiculo(creado);
    return creado;
  };

  const sumarItem = (item, cantidad = 1) => {
    setFilas((prev) => {
      const i = prev.findIndex((f) => f.stock_item_id === item.id);
      if (i >= 0) return prev.map((f, k) => (k === i ? { ...f, cantidad: Number(f.cantidad) + cantidad } : f));
      return [...prev, { ...filaDesdeItemPaquete({ ...item, stock_item_id: item.id, cantidad }, { conCosto: true }) }];
    });
  };

  // Lista siempre visible con TODO el catálogo (se filtra al escribir o escanear).
  const listaCatalogo = useMemo(() => {
    const q = separarMultiplicador(escaneo).texto.toLowerCase();
    return catalogo
      .filter((i) => !q || String(i.nombre || "").toLowerCase().includes(q) || String(i.marca || "").toLowerCase().includes(q) || codigosDe(i).join(" ").toLowerCase().includes(q))
      .sort((a, b) => String(a.nombre || "").localeCompare(String(b.nombre || "")));
  }, [escaneo, catalogo]);
  // Para el Enter del lector: solo cuenta cuando hay algo escrito.
  const sugerencias = escaneo.trim() ? listaCatalogo : [];

  const esMO = (i) => String(i.tipo || "").toUpperCase() === "MANO_DE_OBRA";
  // Catálogo siempre a la vista: por pestaña (mano de obra / repuestos) y filtrado por lo que se escriba o escanee.
  const catalogoVisible = useMemo(() => {
    const q = escaneo.trim().toLowerCase();
    return catalogo
      .filter((i) => (pestana === "MANO_DE_OBRA" ? esMO(i) : pestana === "REPUESTOS" ? !esMO(i) : true))
      .filter(
        (i) =>
          !q ||
          String(i.nombre || "").toLowerCase().includes(q) ||
          String(i.marca || "").toLowerCase().includes(q) ||
          codigosDe(i).join(" ").toLowerCase().includes(q),
      )
      .sort((a, b) => String(a.nombre).localeCompare(String(b.nombre)));
  }, [catalogo, pestana, escaneo]);
  const cantMO = catalogo.filter(esMO).length;

  const candidatosAsociar = useMemo(() => {
    const q = busquedaAsociar.trim().toLowerCase();
    if (q.length < 2) return [];
    return catalogo
      .filter((i) => String(i.nombre || "").toLowerCase().includes(q) || String(i.marca || "").toLowerCase().includes(q) || codigosDe(i).join(" ").toLowerCase().includes(q))
      .slice(0, 5);
  }, [busquedaAsociar, catalogo]);

  // Guarda el código de barras leído como código alternativo de un artículo que ya está cargado.
  const asociarCodigo = async (item) => {
    try {
      const actuales = String(item.codigos_alternativos || "").split(/[,\n;|]+/).map((c) => c.trim()).filter(Boolean);
      const nuevos = [...new Set([...actuales, codigoDesconocido])].join(", ");
      await apiFetch(`/gestion/stock/${item.id}`, { method: "PATCH", body: JSON.stringify({ codigos_alternativos: nuevos }) });
      setCatalogo((prev) => prev.map((i) => (i.id === item.id ? { ...i, codigos_alternativos: nuevos } : i)));
      sumarItem({ ...item, codigos_alternativos: nuevos });
      setEscaneo("");
      setAviso(null);
      setCodigoDesconocido("");
      setAsociando(false);
      setBusquedaAsociar("");
      escanerRef.current?.focus();
    } catch (e) {
      setAviso(e.message || "No se pudo guardar el código. Pedile a un administrador que lo asocie.");
    }
  };

  const teclaEscaner = (e) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const { cantidad: cantEscaneo, texto } = separarMultiplicador(escaneo);
    const q = texto.toLowerCase();
    if (!q) return;
    const exactoItem = catalogo.find((i) => codigosDe(i).some((c) => c.toLowerCase() === q || claveCodigo(c) === claveCodigo(q)));
    const elegido = exactoItem || (sugerencias.length === 1 ? sugerencias[0] : null);
    if (elegido) {
      sumarItem(elegido, cantEscaneo);
      setEscaneo("");
      setAviso(null);
      setCodigoDesconocido("");
    } else {
      setAviso(`No encontré «${texto}» en el catálogo.`);
      setCodigoDesconocido(texto);
      setAsociando(false);
    }
  };

  const agregarPaquete = (p) => {
    setFilas((prev) => {
      let next = [...prev];
      for (const it of p.items) {
        const i = next.findIndex((f) => f.stock_item_id === it.stock_item_id);
        if (i >= 0) next[i] = { ...next[i], cantidad: Number(next[i].cantidad) + it.cantidad };
        else next.push(filaDesdeItemPaquete(it, { conCosto: true }));
      }
      return next;
    });
    if (!falla.trim()) setFalla(p.nombre);
  };

  const editarFila = (idx, campo, valor) => setFilas((prev) => prev.map((f, k) => (k === idx ? { ...f, [campo]: valor } : f)));

  const total = filas.reduce((a, f) => a + (Number(f.cantidad) || 0) * (Number(f.precio_unitario) || 0), 0);
  const montoCobro = Number(cobro.monto) || 0;

  const fallaFinal = falla.trim() || filas.filter((f) => f.tipo === "MANO_DE_OBRA").map((f) => f.descripcion).join(", ");

  const crearOrden = async (cobrarTodo) => {
    setError(null);
    if (!vehiculo && !esNuevo) return setError(exacto ? "Tocá el vehículo en la lista para elegirlo." : "Escribí la patente completa, como AB123CD o ABC123 (moto: A123BCD o 123ABC).");
    if (esNuevo) {
      if (!nuevo.cliente_id && nuevo.nombre_completo.trim().length < 3) return setError("Poné el nombre del cliente.");
      if (!nuevo.cliente_id && nuevo.telefono.trim().length < 6) return setError("Poné un teléfono del cliente.");
      if (nuevo.marca.trim().length < 2 || !nuevo.modelo.trim()) return setError("Poné marca y modelo del vehículo.");
    }
    if (fallaFinal.length < 4) return setError("Contá qué le pasa al auto o qué hay que hacer (mínimo 4 letras).");
    const monto = cobrarTodo ? total : montoCobro;
    if (monto > total + 0.009) return setError("Lo que cobrás no puede superar el total.");
    setEnviando(true);
    try {
      const auto = vehiculo || (await guardarNuevo());
      const res = await apiFetch("/ordenes", {
        method: "POST",
        body: JSON.stringify({
          vehiculo_id: Number(auto.id),
          falla_declarada: fallaFinal,
          // Si no se anotó, se manda el que ya tenía: el servidor pisa el del vehículo con este valor.
          kilometraje_ingreso: Number(km) || Number(auto.kilometraje) || 0,
          total_mano_obra: 0,
          repuestos: filas.map((f) => ({
            stock_item_id: f.stock_item_id || undefined,
            codigo: String(f.codigo || "").trim() || undefined,
            descripcion: f.descripcion,
            cantidad: Number(f.cantidad) || 1,
            costo_unitario: Number(f.costo_unitario) || 0,
            precio_unitario: Number(f.precio_unitario) || 0,
          })),
          pago_inicial: monto > 0 ? { monto, metodo_pago: cobro.metodo, notas: cobrarTodo ? "Pago total" : "Seña" } : undefined,
        }),
      });
      setCreada({
        id: res.data?.ordenId,
        patente: auto.patente,
        trabajo: fallaFinal,
        total,
        cobrado: monto,
        metodo: cobro.metodo,
        vehiculo: [auto.marca, auto.modelo, auto.patente].filter(Boolean).join(" "),
        cliente: auto.cliente_nombre || "",
        items: filas.map((f) => ({ descripcion: f.descripcion, cantidad: Number(f.cantidad) || 1, precio_unitario: Number(f.precio_unitario) || 0 })),
        fecha: new Date(),
      });
    } catch (err) {
      setError(err.message || "No se pudo crear la orden.");
    } finally {
      setEnviando(false);
    }
  };

  const empezarOtra = () => {
    setCreada(null); setVehiculo(null); setPatente(""); setKm(""); setFalla(""); setFilas([]); setEscaneo(""); setCobro({ monto: "", metodo: "EFECTIVO" }); setError(null); setAviso(null); setNuevo(NUEVO_VACIO);
    cargarVehiculos().catch(() => {});
  };

  const imprimirComprobante = () => {
    const ok = abrirImpresion(
      `Comprobante orden ${creada.id || ""}`,
      htmlComprobanteMostrador({ taller: tallerNombre, ordenId: creada.id, ...creada, condicionIva }),
    );
    if (!ok) setError("El navegador bloqueó la ventana de impresión. Permitila e intentá de nuevo.");
  };

  if (creada) {
    return (
      <div className="min-h-screen bg-stone-100 text-stone-900">
        <AdminNavbar />
        <div className="max-w-xl mx-auto px-4 pt-10 text-center space-y-4">
          <CheckCircle2 className="w-14 h-14 text-emerald-600 mx-auto" />
          <h1 className="text-2xl font-black">Auto recibido: orden #{creada.id}</h1>
          <p className="text-sm font-semibold text-stone-600">
            {creada.patente}{creada.total > 0 ? ` · Total ${pesos(creada.total)}` : " · Sin precio todavía"}
            {creada.total <= 0 ? "" : creada.cobrado > 0 ? ` · Cobrado ${pesos(creada.cobrado)}` : " · Sin cobrar todavía"}
            {creada.total - creada.cobrado > 0.009 && creada.cobrado > 0 ? ` · Falta ${pesos(creada.total - creada.cobrado)}` : ""}
          </p>
          {error && <p className="text-xs font-bold text-red-700">{error}</p>}
          <div className="flex justify-center">
            <button type="button" onClick={imprimirComprobante} className="px-5 py-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-900 font-black text-sm inline-flex items-center gap-2 cursor-pointer">
              <Printer className="w-4 h-4" /> Imprimir comprobante
            </button>
          </div>
          <div className="flex justify-center gap-3 pt-2">
            <Link to="/admin/ordenes" className="px-4 py-2.5 rounded-lg border border-stone-300 bg-white font-extrabold text-sm">Ver en el tablero</Link>
            <button type="button" onClick={empezarOtra} className="px-4 py-2.5 rounded-lg bg-stone-900 text-amber-400 font-extrabold text-sm cursor-pointer">Recibir otro auto</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-stone-100 text-stone-900 pb-16">
      <AdminNavbar />
      <div className="max-w-3xl mx-auto px-4 pt-6 space-y-4">
        <div>
          <h1 className="text-xl font-black flex items-center gap-2"><Zap className="w-5 h-5" /> Recibir auto</h1>
          <p className="text-xs text-stone-500 font-semibold">Poné la patente, contá qué le pasa y listo. Los repuestos y el precio los podés cargar después.</p>
        </div>

        <section className="bg-white border border-stone-300 rounded-xl p-4 space-y-3" aria-label="Vehículo">
          <h2 className="text-sm font-black">1. ¿Qué vehículo es?</h2>
          {vehiculo ? (
            <div className="flex items-center justify-between gap-3 bg-emerald-50 border border-emerald-300 rounded-lg px-3 py-2">
              <div className="text-sm">
                <span className="font-mono font-black">{vehiculo.patente}</span> · <span className="font-bold">{vehiculo.marca} {vehiculo.modelo}</span>
                <div className="text-xs font-semibold text-stone-600">{vehiculo.cliente_nombre}</div>
              </div>
              <button type="button" onClick={cambiarVehiculo} className="text-xs font-bold underline cursor-pointer">Cambiar</button>
            </div>
          ) : (
            <>
              <div className="relative">
                <Search className="w-4 h-4 text-stone-400 absolute left-3 top-3.5" />
                <input
                  aria-label="Patente"
                  autoFocus
                  value={patente}
                  onChange={(e) => { setPatente(e.target.value.toUpperCase()); }}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (exacto) elegirVehiculo(exacto); } }}
                  placeholder="Patente (ej: AB123CD)"
                  className="w-full border-2 border-stone-300 focus:border-stone-900 rounded-lg pl-9 pr-3 py-3 text-lg font-mono font-black uppercase outline-none"
                />
              </div>
              {coincidencias.length > 0 && (
                <ul aria-label="Vehículos cargados" className="border border-stone-200 rounded-lg divide-y divide-stone-100 max-h-56 overflow-y-auto">
                  {coincidencias.map((v) => (
                    <li key={v.id}>
                      <button type="button" onClick={() => elegirVehiculo(v)} className="w-full text-left px-3 py-2 text-sm hover:bg-amber-50 cursor-pointer">
                        <span className="font-mono font-black">{v.patente}</span> · {v.marca} {v.modelo} · <span className="text-stone-600">{v.cliente_nombre}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {esNuevo && (
                <div className="grid grid-cols-2 gap-2 bg-amber-50 border border-amber-300 rounded-lg p-3">
                  <p className="col-span-2 text-sm font-extrabold">{pat} viene por primera vez. Completá estos datos:</p>
                  {nuevo.cliente_id ? (
                    <div className="col-span-2 flex items-center justify-between gap-3 bg-emerald-50 border border-emerald-300 rounded-lg px-3 py-2 text-sm">
                      <span className="font-bold">Cliente: {nuevo.nombre_completo}</span>
                      <button type="button" onClick={() => setNuevo({ ...nuevo, cliente_id: "", nombre_completo: "", telefono: "" })} className="text-xs font-bold underline cursor-pointer">Es otro cliente</button>
                    </div>
                  ) : (
                    <ClientesParecidos nombre={nuevo.nombre_completo} telefono={nuevo.telefono} onElegir={(c) => setNuevo({ ...nuevo, cliente_id: c.id, nombre_completo: c.nombre_completo, telefono: c.telefono || "" })} />
                  )}
                  {[["nombre_completo", "Nombre del cliente", "text", "col-span-2"], ["telefono", "Teléfono (WhatsApp)", "tel", "col-span-2"], ["marca", "Marca", "text", ""], ["modelo", "Modelo", "text", ""]].filter(([campo]) => !nuevo.cliente_id || campo === "marca" || campo === "modelo").map(([campo, etiqueta, tipo, ancho]) => (
                    <label key={campo} className={`text-xs font-bold text-stone-700 ${ancho}`}>
                      {etiqueta}
                      <input type={tipo} autoComplete="off" value={nuevo[campo]} onChange={(e) => setNuevo({ ...nuevo, [campo]: e.target.value })} className="mt-1 w-full bg-white border border-stone-300 rounded-lg px-3 py-2.5 text-base font-semibold" />
                    </label>
                  ))}
                </div>
              )}
            </>
          )}
          {(vehiculo || esNuevo) && (
            <div className="flex items-center gap-2 text-xs font-bold">
              <label htmlFor="mr-km" className="text-stone-600">Kilometraje (opcional)</label>
              <input id="mr-km" type="number" min="0" value={km} onChange={(e) => setKm(e.target.value)} className="w-28 border border-stone-300 rounded-lg px-2 py-1.5 font-mono" />
            </div>
          )}
        </section>

        <section className="bg-white border border-stone-300 rounded-xl p-4 space-y-3" aria-label="Trabajo">
          <h2 className="text-sm font-black">2. ¿Qué le pasa o qué hay que hacer?</h2>
          <textarea ref={fallaRef} rows={2} aria-label="Qué le pasa o qué hay que hacer" value={falla} onChange={(e) => setFalla(e.target.value)} placeholder="Ej: hace ruido al frenar" className="w-full border-2 border-stone-300 focus:border-stone-900 rounded-lg px-3 py-2.5 text-base font-semibold outline-none" />
          <details className="border border-stone-300 rounded-lg">
          <summary className="px-3 py-3 text-sm font-extrabold cursor-pointer">Agregar repuestos o mano de obra (opcional){filas.length > 0 ? ` · ${filas.length}` : ""}</summary>
          <div className="px-3 pb-3 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[220px]">
              <Barcode className="w-4 h-4 text-stone-400 absolute left-3 top-3" />
              <input ref={escanerRef} aria-label="Escanear código o buscar" value={escaneo} onChange={(e) => { setEscaneo(e.target.value); setAviso(null); setCodigoDesconocido(""); }} onKeyDown={teclaEscaner} placeholder="Escaneá un código o buscá (3*código suma 3)" className="w-full border-2 border-stone-300 focus:border-stone-900 rounded-lg pl-9 pr-3 py-2.5 text-sm font-semibold outline-none" />
            </div>
            <SelectorPaquete onElegir={agregarPaquete} />
          </div>
          {aviso && (
            <p className="text-xs font-bold text-amber-800">
              {aviso}
              {codigoDesconocido && (
                <>
                  {" "}
                  <Link to={`/admin/stock?nuevo_codigo=${encodeURIComponent(codigoDesconocido)}`} className="underline font-black text-stone-900">
                    Cargarlo como artículo nuevo
                  </Link>
                  {" · "}
                  <button type="button" onClick={() => { setAsociando(true); setBusquedaAsociar(""); }} className="underline font-black text-stone-900 cursor-pointer">
                    Es un artículo que ya tengo
                  </button>
                </>
              )}
            </p>
          )}
          {asociando && codigoDesconocido && (
            <div className="border-2 border-amber-300 bg-amber-50 rounded-lg p-2 space-y-1.5">
              <p className="text-xs font-bold text-stone-800">Buscá el artículo y tocalo: queda guardado el código «{codigoDesconocido}» y la próxima vez el lector lo encuentra solo.</p>
              <input aria-label="Buscar artículo para asociar" value={busquedaAsociar} onChange={(e) => setBusquedaAsociar(e.target.value)} placeholder="Nombre, marca o código interno (ej: APB-12)" className="w-full border-2 border-stone-300 rounded-lg px-3 py-2 text-xs font-semibold outline-none bg-white" />
              {candidatosAsociar.map((i) => (
                <button key={i.id} type="button" onClick={() => asociarCodigo(i)} className="w-full text-left px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg hover:bg-amber-100 cursor-pointer flex justify-between gap-2">
                  <span className="font-bold">{i.nombre}{i.marca ? ` · ${i.marca}` : ""}</span>
                  <span className="font-mono font-semibold text-stone-500">{i.codigo}</span>
                </button>
              ))}
            </div>
          )}
          <div className="flex gap-1.5 text-xs font-extrabold" role="tablist" aria-label="Qué mostrar">
            {[["TODO", `Todo (${catalogo.length})`], ["MANO_DE_OBRA", `Mano de obra (${cantMO})`], ["REPUESTOS", `Repuestos (${catalogo.length - cantMO})`]].map(([id, etiqueta]) => (
              <button key={id} type="button" role="tab" aria-selected={pestana === id} onClick={() => setPestana(id)} className={`px-3 py-1.5 rounded-lg border cursor-pointer ${pestana === id ? "bg-stone-900 text-amber-400 border-stone-900" : "bg-white border-stone-300"}`}>
                {etiqueta}
              </button>
            ))}
          </div>
          <ul aria-label="Catálogo" className="border border-stone-200 rounded-lg divide-y divide-stone-100 max-h-64 overflow-y-auto">
            {catalogoVisible.length === 0 && <li className="px-3 py-3 text-xs font-semibold text-stone-500">No hay nada con eso en {pestana === "MANO_DE_OBRA" ? "mano de obra" : pestana === "REPUESTOS" ? "repuestos" : "el catálogo"}.</li>}
            {catalogoVisible.map((i) => (
              <li key={i.id}>
                <button type="button" onClick={() => { sumarItem(i); setEscaneo(""); setAviso(null); escanerRef.current?.focus(); }} className="w-full text-left px-3 py-2 text-xs hover:bg-amber-50 flex justify-between gap-2 cursor-pointer">
                  <span className="font-bold">
                    {i.nombre}{i.marca ? ` (${i.marca})` : ""}
                    {esMO(i) && <span className="ml-1 text-[10px] font-extrabold text-amber-700">MO</span>}
                    {i.codigo && <span className="ml-2 font-mono font-semibold text-stone-500">{i.codigo}</span>}
                  </span>
                  <span className="flex items-center gap-3 shrink-0">
                    {!esMO(i) && <span className={`text-[11px] font-bold ${Number(i.stock_actual) <= 0 ? "text-red-700" : "text-stone-500"}`}>Stock {Number(i.stock_actual) || 0}</span>}
                    <span className="font-mono">{pesos(i.precio_venta)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>

          <div className="mt-6 space-y-2 rounded-xl border-2 border-amber-400 bg-amber-50/60 p-3" aria-label="Lo que elegiste">
            <h3 className="text-xs font-black text-stone-900">Lo que elegiste{filas.length > 0 ? ` (${filas.length})` : ""}</h3>
            {filas.length === 0 && <p className="text-xs font-semibold text-stone-500">Todavía no hay nada. Escaneá un repuesto, buscá un servicio o elegí un paquete.</p>}
            {filas.map((f, idx) => {
              const sinStock = f.stock_disponible !== null && Number(f.cantidad) > Number(f.stock_disponible);
              return (
                <div key={f.stock_item_id} className="flex flex-wrap sm:flex-nowrap items-center gap-2 text-xs bg-white border border-stone-200 rounded-lg px-2 py-1.5">
                  <div className="basis-full sm:basis-0 flex-1">
                    <div className="font-bold">{f.descripcion}{f.tipo === "MANO_DE_OBRA" && <span className="ml-1 text-[10px] font-extrabold text-amber-700">MO</span>}</div>
                    {sinStock && <div className="text-[11px] font-bold text-red-700">Hay {f.stock_disponible} en stock (se descuenta igual)</div>}
                  </div>
                  <input type="number" min="0.001" step="any" aria-label={`Cantidad de ${f.descripcion}`} value={f.cantidad} onChange={(e) => editarFila(idx, "cantidad", e.target.value)} className="w-20 border border-stone-300 rounded-lg px-1.5 py-1 font-mono font-bold" />
                  <input type="number" min="0" aria-label={`Precio de ${f.descripcion}`} value={f.precio_unitario} onChange={(e) => editarFila(idx, "precio_unitario", e.target.value)} className="w-24 border border-stone-300 rounded-lg px-1.5 py-1 font-mono font-bold" />
                  <span className="w-24 text-right font-mono font-black">{pesos((Number(f.cantidad) || 0) * (Number(f.precio_unitario) || 0))}</span>
                  <button type="button" aria-label={`Quitar ${f.descripcion}`} onClick={() => setFilas((prev) => prev.filter((_, k) => k !== idx))} className="p-1 text-red-700 cursor-pointer"><X className="w-3.5 h-3.5" /></button>
                </div>
              );
            })}
          </div>
          </div>
          </details>
        </section>

        {total > 0 && <section className="bg-white border border-stone-300 rounded-xl p-4 space-y-3" aria-label="Cobro">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-black">3. Total y cobro</h2>
            <span className="text-2xl font-black font-mono" aria-label="Total">{pesos(total)}</span>
          </div>
          {discriminaIva(condicionIva) && total > 0 && (
            <p className="text-[11px] font-semibold text-stone-600 font-mono">
              Neto {pesos(desglosarIva(total).neto)} + IVA {ALICUOTA_IVA}% {pesos(desglosarIva(total).iva)} (los precios incluyen IVA)
            </p>
          )}
          <div className="flex flex-wrap items-end gap-2">
            <div>
              <label htmlFor="mr-cobro" className="text-[11px] font-extrabold text-stone-600">Seña o anticipo (opcional)</label>
              <input id="mr-cobro" type="number" min="0" value={cobro.monto} onChange={(e) => setCobro({ ...cobro, monto: e.target.value })} className="w-32 border border-stone-300 rounded-lg px-2 py-2 text-sm font-mono font-bold block" />
            </div>
            <div>
              <label htmlFor="mr-medio" className="text-[11px] font-extrabold text-stone-600">Medio de pago</label>
              <select id="mr-medio" value={cobro.metodo} onChange={(e) => setCobro({ ...cobro, metodo: e.target.value })} className="border border-stone-300 rounded-lg px-2 py-2 text-sm font-bold block">
                <option value="EFECTIVO">Efectivo</option>
                <option value="TRANSFERENCIA">Transferencia</option>
                <option value="TARJETA">Tarjeta</option>
                <option value="MERCADO_PAGO">Mercado Pago</option>
              </select>
            </div>
          </div>
        </section>}

        {error && <div role="alert" className="bg-red-50 border border-red-300 text-red-800 rounded-lg px-3 py-2 text-sm font-bold flex items-center gap-2"><AlertCircle className="w-4 h-4 shrink-0" /> {error}</div>}
        <div className="flex flex-col sm:flex-row gap-2">
          <button type="button" disabled={enviando} onClick={() => crearOrden(false)} className="flex-1 px-4 py-4 rounded-lg bg-stone-900 text-amber-400 font-black text-base disabled:opacity-50 cursor-pointer">
            {enviando ? "Guardando..." : total > 0 && montoCobro > 0 ? `Recibir auto y cobrar ${pesos(montoCobro)}` : "Recibir auto"}
          </button>
          {total > 0 && (
            <button type="button" disabled={enviando} onClick={() => crearOrden(true)} className="flex-1 px-4 py-4 rounded-lg border-2 border-stone-900 bg-white font-extrabold text-sm disabled:opacity-50 cursor-pointer">
              Recibir y cobrar todo ({pesos(total)})
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
