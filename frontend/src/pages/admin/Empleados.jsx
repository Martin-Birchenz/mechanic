import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, Plus, Trash2, UserRound, AlertCircle, CheckCircle2 } from "lucide-react";
import { apiFetch } from "../../api/client";
import AdminNavbar from "../../components/AdminNavbar";
import Cargando from "../../components/Cargando";

const plata = (n) => `$${Number(n || 0).toLocaleString("es-AR", { maximumFractionDigits: 0 })}`;
const fechaCorta = (f) => (f ? String(f).slice(0, 10).split("-").reverse().join("/") : "");
const mesActual = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
};
const numero = (v) => Number(String(v ?? "").replace(/\./g, "").replace(",", "."));

const MODALIDADES = {
  FIJO: "Sueldo fijo mensual",
  HORA: "Por hora",
  DIA: "Por día",
  COMISION: "Solo comisión (% de la mano de obra)",
  MIXTO: "Sueldo fijo + comisión",
};
const TIPOS = { ADELANTO: "Adelanto", CONSUMO: "Consumo (sacó mercadería)", PREMIO: "Premio o bono" };
const VACIO = { nombre: "", dni: "", telefono: "", fecha_ingreso: "", modalidad: "FIJO", sueldo_base: "", comision_pct: "", notas: "" };

const claseInput = "w-full border border-stone-300 rounded-lg px-2.5 py-2 text-sm";
const claseBoton = "inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-stone-900 text-amber-400 text-xs font-extrabold cursor-pointer disabled:opacity-50";

function Campo({ etiqueta, ayuda, children }) {
  return (
    <label className="block text-xs">
      <span className="block font-extrabold text-stone-700 mb-1">{etiqueta}</span>
      {children}
      {ayuda && <span className="block mt-1 font-semibold text-stone-500">{ayuda}</span>}
    </label>
  );
}

function FormularioFicha({ inicial, onGuardar, guardando, textoBoton }) {
  const [f, setF] = useState(inicial);
  const cambiar = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const conBase = f.modalidad !== "COMISION";
  const conComision = f.modalidad === "COMISION" || f.modalidad === "MIXTO";
  const etiquetaBase = f.modalidad === "HORA" ? "Valor de la hora" : f.modalidad === "DIA" ? "Valor del día" : "Sueldo mensual";
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onGuardar({ ...f, sueldo_base: conBase ? numero(f.sueldo_base) || 0 : 0, comision_pct: conComision ? numero(f.comision_pct) || 0 : 0 });
      }}
      className="space-y-3"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Campo etiqueta="Nombre y apellido"><input required value={f.nombre} onChange={cambiar("nombre")} className={claseInput} /></Campo>
        <Campo etiqueta="DNI (opcional)"><input value={f.dni || ""} onChange={cambiar("dni")} className={claseInput} /></Campo>
        <Campo etiqueta="Teléfono (opcional)"><input value={f.telefono || ""} onChange={cambiar("telefono")} className={claseInput} /></Campo>
        <Campo etiqueta="Fecha de ingreso (opcional)"><input type="date" value={String(f.fecha_ingreso || "").slice(0, 10)} onChange={cambiar("fecha_ingreso")} className={claseInput} /></Campo>
      </div>
      <Campo etiqueta="¿Cómo cobra?">
        <select value={f.modalidad} onChange={cambiar("modalidad")} className={claseInput}>
          {Object.entries(MODALIDADES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </Campo>
      <div className="grid gap-3 sm:grid-cols-2">
        {conBase && <Campo etiqueta={etiquetaBase}><input inputMode="decimal" value={f.sueldo_base} onChange={cambiar("sueldo_base")} placeholder="0" className={`${claseInput} font-mono`} /></Campo>}
        {conComision && (
          <Campo etiqueta="Comisión (%)" ayuda="Se calcula sobre la mano de obra de las órdenes entregadas en el mes que tengan a esta persona como mecánico.">
            <input inputMode="decimal" value={f.comision_pct} onChange={cambiar("comision_pct")} placeholder="10" className={`${claseInput} font-mono`} />
          </Campo>
        )}
      </div>
      <Campo etiqueta="Notas (opcional)"><input value={f.notas || ""} onChange={cambiar("notas")} className={claseInput} /></Campo>
      <button type="submit" disabled={guardando} className={claseBoton}>{guardando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}{textoBoton}</button>
    </form>
  );
}

function TabSueldo({ emp, onCambio, onAviso, onError }) {
  const [periodo, setPeriodo] = useState(mesActual());
  const [horas, setHoras] = useState("");
  const [dias, setDias] = useState("");
  const [metodo, setMetodo] = useState("EFECTIVO");
  const [liq, setLiq] = useState(null);
  const [historial, setHistorial] = useState([]);
  const [pagando, setPagando] = useState(false);

  const cargar = useCallback(async () => {
    try {
      const q = new URLSearchParams({ periodo });
      if (emp.modalidad === "HORA") q.set("horas", String(numero(horas) || 0));
      if (emp.modalidad === "DIA") q.set("dias", String(numero(dias) || 0));
      const [a, b] = await Promise.all([apiFetch(`/gestion/empleados/${emp.id}/liquidacion?${q}`), apiFetch(`/gestion/empleados/${emp.id}/movimientos`)]);
      setLiq(a.data);
      setHistorial(b.data.liquidaciones || []);
    } catch (e) {
      onError(e.message || "No se pudo calcular el sueldo.");
    }
  }, [emp.id, emp.modalidad, periodo, horas, dias, onError]);
  useEffect(() => {
    const t = setTimeout(cargar, 250);
    return () => clearTimeout(t);
  }, [cargar]);

  const liquidar = async () => {
    setPagando(true);
    try {
      await apiFetch(`/gestion/empleados/${emp.id}/liquidacion`, { method: "POST", body: JSON.stringify({ periodo, metodo_pago: metodo, horas: numero(horas) || 0, dias: numero(dias) || 0 }) });
      onAviso(`Sueldo de ${emp.nombre} liquidado: queda como gasto en la caja.`);
      await cargar();
      onCambio();
    } catch (e) {
      onError(e.message || "No se pudo liquidar.");
    } finally {
      setPagando(false);
    }
  };

  const fila = (texto, valor, negativo = false) => (
    <div className="flex justify-between gap-3 py-1.5 text-sm"><span>{texto}</span><span className={`font-mono font-bold ${negativo ? "text-red-700" : ""}`}>{negativo ? "- " : ""}{plata(valor)}</span></div>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <Campo etiqueta="Mes"><input type="month" value={periodo} onChange={(e) => setPeriodo(e.target.value)} className={claseInput} /></Campo>
        {emp.modalidad === "HORA" && <Campo etiqueta="Horas trabajadas"><input inputMode="decimal" value={horas} onChange={(e) => setHoras(e.target.value)} className={`${claseInput} w-32 font-mono`} /></Campo>}
        {emp.modalidad === "DIA" && <Campo etiqueta="Días trabajados"><input inputMode="decimal" value={dias} onChange={(e) => setDias(e.target.value)} className={`${claseInput} w-32 font-mono`} /></Campo>}
      </div>
      {!liq ? (
        <p className="text-xs font-semibold text-stone-500"><Cargando texto="Calculando…" /></p>
      ) : (
        <div className="border border-stone-300 rounded-xl p-3 bg-stone-50 divide-y divide-stone-200">
          {fila(emp.modalidad === "HORA" ? "Horas trabajadas" : emp.modalidad === "DIA" ? "Días trabajados" : emp.modalidad === "COMISION" ? "Sueldo base" : "Sueldo base", liq.base)}
          {(emp.modalidad === "COMISION" || emp.modalidad === "MIXTO") && (
            <div>
              {fila(`Comisión ${Number(emp.comision_pct)}% de ${plata(liq.mano_de_obra)} de mano de obra (${liq.ordenes} órdenes entregadas)`, liq.comision)}
            </div>
          )}
          {liq.premios > 0 && fila("Premios y bonos", liq.premios)}
          {liq.descuentos > 0 && fila("Adelantos y consumos", liq.descuentos, true)}
          <div className="flex justify-between gap-3 pt-2 text-base font-black"><span>A pagar</span><span className="font-mono">{plata(liq.total)}</span></div>
        </div>
      )}
      {liq?.sin_asignacion && (
        <p role="alert" className="flex items-start gap-1.5 text-xs font-bold text-amber-800"><AlertCircle className="w-4 h-4 shrink-0" /> Para calcular comisiones falta correr el script agregar-mecanico-orden.sql y asignar el mecánico en cada orden.</p>
      )}
      {liq?.movimientos_que_quedan?.length > 0 && (
        <p className="text-xs font-bold text-amber-800">Hay {liq.movimientos_que_quedan.length} adelanto(s) que no entran este mes porque superan lo que le corresponde. Quedan para el mes siguiente.</p>
      )}
      {liq && (liq.ya_liquidado ? (
        <p role="status" className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-800"><CheckCircle2 className="w-4 h-4" /> Este mes ya está liquidado.</p>
      ) : (
        <div className="flex flex-wrap items-end gap-3">
          <Campo etiqueta="Se paga por">
            <select value={metodo} onChange={(e) => setMetodo(e.target.value)} className={claseInput}>
              <option value="EFECTIVO">Efectivo (sale de la caja)</option>
              <option value="TRANSFERENCIA">Transferencia</option>
            </select>
          </Campo>
          <button type="button" onClick={liquidar} disabled={pagando || !(liq.total > 0)} className={claseBoton}>{pagando ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}Liquidar y registrar el pago</button>
        </div>
      ))}
      <p className="text-[11px] font-semibold text-stone-500">Al liquidar, el sueldo queda como gasto «Sueldos». Si ya cargaste este sueldo en Gastos fijos, sacalo de ahí para que no se cuente dos veces.</p>
      {historial.length > 0 && (
        <div>
          <h3 className="text-xs font-black mb-1.5">Sueldos ya liquidados</h3>
          <ul className="divide-y divide-stone-100 text-xs">
            {historial.map((h) => <li key={h.id} className="py-1.5 flex justify-between gap-3"><span className="font-semibold">{h.periodo} · {h.metodo_pago === "EFECTIVO" ? "efectivo" : "transferencia"}</span><span className="font-mono font-bold">{plata(h.total)}</span></li>)}
          </ul>
        </div>
      )}
    </div>
  );
}

function TabMovimientos({ emp, onCambio, onAviso, onError }) {
  const [lista, setLista] = useState([]);
  const [f, setF] = useState({ tipo: "ADELANTO", monto: "", concepto: "", desde_caja: true });
  const [guardando, setGuardando] = useState(false);
  const cargar = useCallback(() => apiFetch(`/gestion/empleados/${emp.id}/movimientos`).then((r) => setLista(r.data.movimientos || [])).catch((e) => onError(e.message)), [emp.id, onError]);
  useEffect(() => { cargar(); }, [cargar]);

  const agregar = async (e) => {
    e.preventDefault();
    const monto = numero(f.monto);
    if (!(monto > 0)) return onError("Poné un monto mayor a 0.");
    setGuardando(true);
    try {
      await apiFetch(`/gestion/empleados/${emp.id}/movimientos`, { method: "POST", body: JSON.stringify({ tipo: f.tipo, monto, concepto: f.concepto, desde_caja: f.tipo === "ADELANTO" && f.desde_caja }) });
      setF({ ...f, monto: "", concepto: "" });
      onAviso(`${TIPOS[f.tipo].split(" ")[0]} registrado.`);
      await cargar();
      onCambio();
    } catch (err) {
      onError(err.message);
    } finally {
      setGuardando(false);
    }
  };
  const borrar = async (m) => {
    try {
      await apiFetch(`/gestion/empleados/${emp.id}/movimientos/${m.id}`, { method: "DELETE" });
      await cargar();
      onCambio();
    } catch (err) {
      onError(err.message);
    }
  };

  return (
    <div className="space-y-4">
      <form onSubmit={agregar} className="grid gap-3 sm:grid-cols-2 border border-stone-300 rounded-xl p-3 bg-stone-50">
        <Campo etiqueta="Qué es">
          <select value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })} className={claseInput}>{Object.entries(TIPOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        </Campo>
        <Campo etiqueta="Monto"><input inputMode="decimal" value={f.monto} onChange={(e) => setF({ ...f, monto: e.target.value })} className={`${claseInput} font-mono`} placeholder="0" /></Campo>
        <div className="sm:col-span-2"><Campo etiqueta="Detalle (opcional)"><input value={f.concepto} onChange={(e) => setF({ ...f, concepto: e.target.value })} className={claseInput} /></Campo></div>
        {f.tipo === "ADELANTO" && (
          <label className="sm:col-span-2 flex items-center gap-2 text-xs font-bold cursor-pointer">
            <input type="checkbox" checked={f.desde_caja} onChange={(e) => setF({ ...f, desde_caja: e.target.checked })} className="h-4 w-4 accent-stone-900" /> Se lo dieron de la caja (descuenta efectivo del día)
          </label>
        )}
        <div className="sm:col-span-2"><button type="submit" disabled={guardando} className={claseBoton}><Plus className="w-3.5 h-3.5" /> Registrar</button></div>
      </form>
      {lista.length === 0 ? (
        <p className="text-xs font-semibold text-stone-500">Todavía no hay adelantos ni premios.</p>
      ) : (
        <ul className="divide-y divide-stone-100 text-sm">
          {lista.map((m) => (
            <li key={m.id} className="py-2 flex items-center justify-between gap-3">
              <span><span className="font-bold">{TIPOS[m.tipo]?.split(" ")[0] || m.tipo}</span> <span className="text-stone-500">· {fechaCorta(m.fecha)}{m.concepto ? ` · ${m.concepto}` : ""}</span></span>
              <span className="flex items-center gap-2">
                <span className={`font-mono font-bold ${m.tipo === "PREMIO" ? "text-emerald-700" : "text-red-700"}`}>{m.tipo === "PREMIO" ? "+" : "-"} {plata(m.monto)}</span>
                {m.liquidacion_id ? <span className="text-[11px] font-bold text-stone-500">liquidado</span> : (
                  <button type="button" onClick={() => borrar(m)} aria-label="Borrar" className="p-1 rounded hover:bg-stone-100 cursor-pointer"><Trash2 className="w-3.5 h-3.5 text-stone-600" /></button>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function Empleados() {
  const [empleados, setEmpleados] = useState(null);
  const [elegidoId, setElegidoId] = useState(null);
  const [tab, setTab] = useState("SUELDO");
  const [nuevo, setNuevo] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const [aviso, setAviso] = useState("");
  const [error, setError] = useState("");

  const cargar = useCallback(() => apiFetch("/gestion/empleados").then((r) => setEmpleados(r.data || [])).catch((e) => setError(e.message || "No se pudieron cargar los empleados.")), []);
  useEffect(() => { cargar(); }, [cargar]);

  const elegido = useMemo(() => (empleados || []).find((e) => e.id === elegidoId) || null, [empleados, elegidoId]);
  const mostrarAviso = useCallback((t) => { setError(""); setAviso(t); }, []);
  const mostrarError = useCallback((t) => { setAviso(""); setError(t); }, []);

  const crear = async (datos) => {
    setGuardando(true);
    try {
      const r = await apiFetch("/gestion/empleados", { method: "POST", body: JSON.stringify(datos) });
      await cargar();
      setNuevo(false);
      setElegidoId(r.data.id);
      setTab("SUELDO");
      mostrarAviso("Empleado agregado.");
    } catch (e) {
      mostrarError(e.message);
    } finally {
      setGuardando(false);
    }
  };
  const guardar = async (datos) => {
    setGuardando(true);
    try {
      await apiFetch(`/gestion/empleados/${elegido.id}`, { method: "PATCH", body: JSON.stringify(datos) });
      await cargar();
      mostrarAviso("Datos guardados.");
    } catch (e) {
      mostrarError(e.message);
    } finally {
      setGuardando(false);
    }
  };
  const activar = async (activo) => {
    try {
      await apiFetch(`/gestion/empleados/${elegido.id}`, { method: "PATCH", body: JSON.stringify({ activo }) });
      await cargar();
    } catch (e) {
      mostrarError(e.message);
    }
  };

  return (
    <div className="min-h-screen bg-stone-100 text-stone-900 pb-10">
      <AdminNavbar />
      <main className="max-w-6xl mx-auto px-4 pt-4 space-y-4">
        <div>
          <h1 className="text-xl font-black">Empleados</h1>
          <p className="text-xs font-semibold text-stone-600">Quién trabaja en el taller, cómo cobra, sus adelantos y la liquidación del mes.</p>
        </div>
        {aviso && <p role="status" className="text-xs font-bold text-emerald-800 bg-emerald-50 border border-emerald-300 rounded-lg px-3 py-2">{aviso}</p>}
        {error && <p role="alert" className="text-xs font-bold text-red-800 bg-red-50 border border-red-300 rounded-lg px-3 py-2">{error}</p>}

        <div className="grid gap-4 lg:grid-cols-[18rem_1fr] items-start">
          <aside className="bg-white border border-stone-300 rounded-xl p-3 space-y-2">
            <button type="button" onClick={() => { setNuevo(true); setElegidoId(null); }} className={`${claseBoton} w-full justify-center`}><Plus className="w-3.5 h-3.5" /> Nuevo empleado</button>
            {empleados === null ? <p className="text-xs text-stone-500 font-semibold"><Cargando /></p> : empleados.length === 0 ? (
              <p className="text-xs font-semibold text-stone-600">Todavía no cargaste a nadie. Empezá por «Nuevo empleado».</p>
            ) : (
              <ul className="divide-y divide-stone-100">
                {empleados.map((e) => (
                  <li key={e.id}>
                    <button type="button" onClick={() => { setElegidoId(e.id); setNuevo(false); }} className={`w-full text-left py-2 px-2 rounded-lg flex items-center gap-2 cursor-pointer hover:bg-stone-50 ${e.id === elegidoId ? "bg-amber-50" : ""}`}>
                      <UserRound className="w-4 h-4 text-stone-500 shrink-0" aria-hidden="true" />
                      <span className="min-w-0 flex-1">
                        <span className={`block text-sm font-bold truncate ${e.activo ? "" : "text-stone-400 line-through"}`}>{e.nombre}</span>
                        <span className="block text-[11px] font-semibold text-stone-500 truncate">{MODALIDADES[e.modalidad]}{Number(e.a_descontar) > 0 ? ` · le descontamos ${plata(e.a_descontar)}` : ""}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </aside>

          <section className="bg-white border border-stone-300 rounded-xl p-4 min-h-[16rem]">
            {nuevo ? (
              <div className="space-y-3">
                <h2 className="text-base font-black">Nuevo empleado</h2>
                <FormularioFicha inicial={VACIO} onGuardar={crear} guardando={guardando} textoBoton="Guardar empleado" />
              </div>
            ) : !elegido ? (
              <div className="text-sm text-stone-600 space-y-2">
                <p className="font-bold text-stone-800">Elegí un empleado de la lista.</p>
                <p>Desde acá cargás adelantos y premios, y al fin de mes calculás el sueldo con la comisión de las órdenes que hizo. Al liquidar, el sueldo queda como gasto en la caja.</p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-black">{elegido.nombre}{!elegido.activo && <span className="ml-2 text-xs font-bold text-stone-500">(inactivo)</span>}</h2>
                </div>
                <div role="tablist" className="flex gap-1 border-b border-stone-200">
                  {[["SUELDO", "Sueldo del mes"], ["MOV", "Adelantos y premios"], ["DATOS", "Datos"]].map(([k, t]) => (
                    <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`px-3 py-2 text-xs font-extrabold cursor-pointer border-b-2 -mb-px ${tab === k ? "border-stone-900 text-stone-900" : "border-transparent text-stone-500 hover:text-stone-800"}`}>{t}</button>
                  ))}
                </div>
                {tab === "SUELDO" && <TabSueldo key={elegido.id} emp={elegido} onCambio={cargar} onAviso={mostrarAviso} onError={mostrarError} />}
                {tab === "MOV" && <TabMovimientos key={elegido.id} emp={elegido} onCambio={cargar} onAviso={mostrarAviso} onError={mostrarError} />}
                {tab === "DATOS" && (
                  <div className="space-y-4">
                    <FormularioFicha key={elegido.id} inicial={{ ...VACIO, ...elegido, sueldo_base: String(Number(elegido.sueldo_base) || ""), comision_pct: String(Number(elegido.comision_pct) || ""), fecha_ingreso: String(elegido.fecha_ingreso || "").slice(0, 10) }} onGuardar={guardar} guardando={guardando} textoBoton="Guardar cambios" />
                    <button type="button" onClick={() => activar(!elegido.activo)} className="text-xs font-extrabold underline underline-offset-4 cursor-pointer">{elegido.activo ? "Pasar a inactivo (ya no trabaja acá)" : "Volver a activar"}</button>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </main>
    </div>
  );
}
