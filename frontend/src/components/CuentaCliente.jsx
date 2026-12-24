import { useEffect, useState } from "react";
import { apiFetch } from "../api/client";
import { Wallet, MessageCircle, CalendarClock } from "lucide-react";
import Cargando from "./Cargando";

const pesos = (n) => `$${Number(n || 0).toLocaleString("es-AR")}`;
const fecha = (f) => {
  if (!f) return "—";
  const d = new Date(f);
  return Number.isNaN(d.getTime()) ? String(f).slice(0, 10) : d.toLocaleDateString("es-AR", { timeZone: "UTC" });
};
const ESTADOS = {
  INGRESADO: "Ingresado",
  EN_DIAGNOSTICO: "En diagnóstico",
  ESPERANDO_REPUESTO: "Esperando repuesto",
  EN_REPARACION: "En reparación",
  LISTO: "Listo",
  ENTREGADO: "Entregado",
};
const MEDIOS = { EFECTIVO: "Efectivo", TRANSFERENCIA: "Transferencia", TARJETA: "Tarjeta", MERCADO_PAGO: "Mercado Pago", OTRO: "Otro" };

function numeroWhatsApp(telefono) {
  const d = String(telefono || "").replace(/\D/g, "").replace(/^0+/, "");
  if (d.length < 8) return "";
  return d.startsWith("54") ? d : `549${d}`;
}

// Cuenta del cliente: qué se le hizo, cuánto pagó y cuánto debe. Solo para administradores.
export default function CuentaCliente({ clienteId }) {
  const [estado, setEstado] = useState({ clienteId: null, cuenta: null, error: null });

  useEffect(() => {
    if (!clienteId) return undefined;
    let vivo = true;
    apiFetch(`/clientes-vehiculos/cliente/${clienteId}/cuenta`)
      .then((res) => vivo && setEstado({ clienteId, cuenta: res.data, error: null }))
      .catch((e) => vivo && setEstado({ clienteId, cuenta: null, error: e.message || "No se pudo cargar la cuenta." }));
    return () => {
      vivo = false;
    };
  }, [clienteId]);

  if (!clienteId || estado.clienteId !== clienteId) {
    return clienteId ? <p className="text-xs font-bold text-stone-500"><Cargando texto="Cargando cuenta del cliente..." /></p> : null;
  }
  if (estado.error) return <p className="text-xs font-bold text-red-700">{estado.error}</p>;

  const { cliente, totales, ordenes, pagos, proximos_services: servicios } = estado.cuenta;
  const wa = numeroWhatsApp(cliente.telefono);
  const conDeuda = ordenes.filter((o) => o.saldo > 0.009);
  const textoDeuda = `Hola ${cliente.nombre_completo}, te escribimos desde el taller. Tenés un saldo pendiente de ${pesos(totales.deuda)}. ¡Gracias!`;

  return (
    <section className="bg-white border border-stone-300 rounded-xl p-4 shadow-xs text-xs space-y-3" aria-label="Cuenta del cliente">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-black text-stone-900 flex items-center gap-1.5">
          <Wallet className="w-4 h-4 text-amber-600" /> Cuenta de {cliente.nombre_completo}
        </h3>
        {totales.deuda > 0.009 && wa && (
          <a href={`https://wa.me/${wa}?text=${encodeURIComponent(textoDeuda)}`} target="_blank" rel="noreferrer" className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold inline-flex items-center gap-1.5">
            <MessageCircle className="w-3.5 h-3.5" /> Avisar saldo por WhatsApp
          </a>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        <div className="bg-stone-100 p-2.5 rounded-lg border border-stone-200">
          <span className="text-[10px] font-bold text-stone-500 block">Trabajos</span>
          <span className="text-sm font-extrabold">{totales.ordenes}</span>
        </div>
        <div className="bg-stone-100 p-2.5 rounded-lg border border-stone-200">
          <span className="text-[10px] font-bold text-stone-500 block">Total de trabajos</span>
          <span className="text-sm font-extrabold font-mono">{pesos(totales.facturado)}</span>
        </div>
        <div className="bg-stone-100 p-2.5 rounded-lg border border-stone-200">
          <span className="text-[10px] font-bold text-stone-500 block">Pagó</span>
          <span className="text-sm font-extrabold font-mono text-emerald-700">{pesos(totales.pagado)}</span>
        </div>
        <div className={`p-2.5 rounded-lg border ${totales.deuda > 0.009 ? "bg-red-50 border-red-300" : "bg-emerald-50 border-emerald-300"}`}>
          <span className="text-[10px] font-bold text-stone-500 block">Debe</span>
          <span className={`text-sm font-extrabold font-mono ${totales.deuda > 0.009 ? "text-red-700" : "text-emerald-700"}`}>
            {totales.deuda > 0.009 ? pesos(totales.deuda) : "Al día"}
          </span>
        </div>
      </div>

      {conDeuda.length > 0 && (
        <div>
          <h4 className="font-extrabold text-stone-700 mb-1">Trabajos con saldo pendiente</h4>
          <ul className="divide-y divide-stone-100 border border-stone-200 rounded-lg">
            {conDeuda.map((o) => (
              <li key={o.id} className="px-2.5 py-1.5 flex flex-wrap justify-between gap-2">
                <span className="font-bold">
                  Orden #{o.id} · <span className="font-mono">{o.patente}</span> · {ESTADOS[o.estado] || o.estado}
                </span>
                <span className="font-mono">
                  {pesos(o.pagado)} de {pesos(o.total_final)} · <b className="text-red-700">falta {pesos(o.saldo)}</b>
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="grid md:grid-cols-2 gap-3">
        <div>
          <h4 className="font-extrabold text-stone-700 mb-1">Últimos pagos</h4>
          {pagos.length === 0 ? (
            <p className="text-stone-500 font-medium">Todavía no registró pagos.</p>
          ) : (
            <ul className="divide-y divide-stone-100 border border-stone-200 rounded-lg">
              {pagos.slice(0, 6).map((p) => (
                <li key={p.id} className="px-2.5 py-1.5 flex justify-between gap-2">
                  <span>
                    {fecha(p.created_at)} · {MEDIOS[p.metodo_pago] || p.metodo_pago} · <span className="font-mono">{p.patente}</span>
                    {p.notas ? <span className="text-stone-500"> · {p.notas}</span> : null}
                  </span>
                  <span className="font-mono font-bold">{pesos(p.monto)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div>
          <h4 className="font-extrabold text-stone-700 mb-1">Próximo service</h4>
          {servicios.length === 0 ? (
            <p className="text-stone-500 font-medium">No tiene services programados.</p>
          ) : (
            <ul className="divide-y divide-stone-100 border border-stone-200 rounded-lg">
              {servicios.map((s) => (
                <li key={s.id} className="px-2.5 py-1.5 flex items-center gap-2">
                  <CalendarClock className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  <span>
                    {fecha(s.fecha_recordatorio)} · <span className="font-mono">{s.patente}</span> · {s.motivo}
                    {s.km_proximo ? ` (a los ${Number(s.km_proximo).toLocaleString("es-AR")} km)` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {totales.ultima_visita && <p className="mt-2 text-stone-500 font-medium">Última visita: {fecha(totales.ultima_visita)}</p>}
        </div>
      </div>
    </section>
  );
}
