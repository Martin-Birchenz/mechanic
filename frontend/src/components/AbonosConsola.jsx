import { useEffect, useState, useCallback } from "react";
import { apiFetch } from "../api/client";
import { dinero, fechaCorta } from "../lib/imprimir";

const ESTADOS = {
  VENCIDO: { t: "Vencido", c: "bg-red-100 text-red-800" },
  POR_VENCER: { t: "Por vencer", c: "bg-amber-100 text-amber-900" },
  AL_DIA: { t: "Al día", c: "bg-emerald-100 text-emerald-800" },
  SIN_ABONO: { t: "Sin abono cargado", c: "bg-stone-100 text-stone-600" },
};
const hoy = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Argentina/Cordoba" });

function Fila({ t, onCambio }) {
  const [abierto, setAbierto] = useState(false);
  const [pagos, setPagos] = useState([]);
  const [f, setF] = useState({ monto: t.monto || "", meses: 1, metodo: "TRANSFERENCIA", fecha: hoy(), nota: "" });
  const [cfg, setCfg] = useState({ monto: t.monto || "", vence: t.vence || "" });
  const [msg, setMsg] = useState("");
  const e = ESTADOS[t.estado];

  const cargarPagos = useCallback(() => apiFetch(`/superadmin/abonos/${t.id}/pagos`).then((r) => setPagos(r.data || [])).catch(() => {}), [t.id]);
  useEffect(() => { if (abierto) cargarPagos(); }, [abierto, cargarPagos]);

  const pagar = async () => {
    setMsg("");
    try {
      const r = await apiFetch(`/superadmin/abonos/${t.id}/pagos`, { method: "POST", body: JSON.stringify({ ...f, monto: Number(f.monto), meses: Number(f.meses) }) });
      setMsg(`Pago registrado. Nuevo vencimiento: ${fechaCorta(r.data.vence)}.`);
      cargarPagos(); onCambio();
    } catch (er) { setMsg(er.message); }
  };
  const guardar = async () => {
    setMsg("");
    try {
      await apiFetch(`/superadmin/abonos/${t.id}`, { method: "PUT", body: JSON.stringify({ monto: Number(cfg.monto) || 0, vence: cfg.vence || null }) });
      setMsg("Guardado."); onCambio();
    } catch (er) { setMsg(er.message); }
  };
  const inp = "border border-stone-300 rounded-lg px-2 py-1.5 text-sm font-semibold w-full";

  return (
    <li className="border-b border-stone-200 last:border-0">
      <button type="button" onClick={() => setAbierto(!abierto)} className="w-full p-4 flex flex-wrap items-center gap-3 text-left cursor-pointer hover:bg-stone-50">
        <span className="font-extrabold flex-1 min-w-40">{t.nombre}</span>
        <span className={`text-xs font-black px-2 py-1 rounded-full ${e.c}`}>{e.t}</span>
        <span className="text-xs font-semibold text-stone-600 min-w-44">
          {t.vence ? `Vence ${fechaCorta(t.vence)}${t.dias < 0 ? ` (hace ${-t.dias} d)` : t.dias <= 5 ? ` (en ${t.dias} d)` : ""}` : "—"}
        </span>
        <span className="text-sm font-black w-28 text-right">{t.monto ? dinero(t.monto) : ""}</span>
      </button>
      {abierto && (
        <div className="p-4 bg-stone-50 grid md:grid-cols-2 gap-6">
          <div className="space-y-2">
            <h4 className="font-black text-sm">Registrar un pago</h4>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs font-bold">Monto pagado<input type="number" min="0" value={f.monto} onChange={(x) => setF({ ...f, monto: x.target.value })} className={inp} /></label>
              <label className="text-xs font-bold">Meses que cubre<input type="number" min="1" max="24" value={f.meses} onChange={(x) => setF({ ...f, meses: x.target.value })} className={inp} /></label>
              <label className="text-xs font-bold">Forma de pago
                <select value={f.metodo} onChange={(x) => setF({ ...f, metodo: x.target.value })} className={inp}>
                  <option value="TRANSFERENCIA">Transferencia</option><option value="EFECTIVO">Efectivo</option><option value="MERCADO_PAGO">Mercado Pago</option><option value="OTRO">Otro</option>
                </select>
              </label>
              <label className="text-xs font-bold">Fecha<input type="date" value={f.fecha} onChange={(x) => setF({ ...f, fecha: x.target.value })} className={inp} /></label>
            </div>
            <input aria-label="Nota" placeholder="Nota (opcional)" value={f.nota} onChange={(x) => setF({ ...f, nota: x.target.value })} className={inp} />
            <button type="button" onClick={pagar} className="bg-stone-900 text-amber-400 font-black rounded-lg px-4 py-2 text-sm cursor-pointer">Registrar pago</button>
            <h4 className="font-black text-sm pt-3">Datos del abono</h4>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-xs font-bold">Monto mensual<input type="number" min="0" value={cfg.monto} onChange={(x) => setCfg({ ...cfg, monto: x.target.value })} className={inp} /></label>
              <label className="text-xs font-bold">Vence el<input type="date" value={cfg.vence} onChange={(x) => setCfg({ ...cfg, vence: x.target.value })} className={inp} /></label>
            </div>
            <button type="button" onClick={guardar} className="border-2 border-stone-900 font-black rounded-lg px-4 py-1.5 text-sm cursor-pointer">Guardar datos</button>
            {msg && <p role="status" className="text-sm font-bold text-stone-800">{msg}</p>}
          </div>
          <div>
            <h4 className="font-black text-sm mb-2">Pagos registrados</h4>
            {pagos.length === 0 ? <p className="text-xs font-semibold text-stone-500">Todavía no hay pagos.</p> : (
              <ul className="text-xs space-y-1">
                {pagos.map((p) => (
                  <li key={p.id} className="flex justify-between gap-2 border-b border-stone-200 pb-1">
                    <span className="font-semibold">{fechaCorta(p.fecha)} · {p.metodo.toLowerCase().replace("_", " ")} · {p.meses} {p.meses === 1 ? "mes" : "meses"}</span>
                    <span className="font-black">{dinero(p.monto)}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </li>
  );
}

// Consola central: cuánto debe cada taller y registro de los pagos.
export default function AbonosConsola() {
  const [lista, setLista] = useState(null);
  const cargar = useCallback(() => apiFetch("/superadmin/abonos").then((r) => setLista(r.data || [])).catch(() => setLista([])), []);
  useEffect(() => { cargar(); }, [cargar]);
  if (!lista) return null;
  const pendientes = lista.filter((t) => t.estado === "VENCIDO" || t.estado === "POR_VENCER").length;
  return (
    <section aria-label="Abonos" className="bg-white border-2 border-stone-300 rounded-2xl shadow-sm overflow-hidden">
      <div className="p-4 border-b-2 border-stone-300 flex flex-wrap justify-between gap-2">
        <h3 className="text-xl font-black">Abonos</h3>
        <span className="text-sm font-bold text-stone-600">{pendientes ? `${pendientes} para cobrar o por vencer` : "Todos al día"}</span>
      </div>
      <ul>{lista.map((t) => <Fila key={t.id} t={t} onCambio={cargar} />)}</ul>
    </section>
  );
}
