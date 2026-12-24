import { useEffect, useState } from "react";
import { apiFetch } from "../../api/client";
import AdminNavbar from "../../components/AdminNavbar";
import PagarConMercadoPago from "../../components/PagarConMercadoPago";
import { dinero, fechaCorta } from "../../lib/imprimir";
import Cargando from "../../components/Cargando";

const ESTADOS = {
  AL_DIA: { t: "Al día", c: "bg-emerald-100 text-emerald-800" },
  POR_VENCER: { t: "Por vencer", c: "bg-amber-100 text-amber-900" },
  VENCIDO: { t: "Vencido", c: "bg-red-100 text-red-800" },
  SIN_ABONO: { t: "Sin abono cargado", c: "bg-stone-100 text-stone-600" },
};
const METODOS = { TRANSFERENCIA: "Transferencia", EFECTIVO: "Efectivo", MERCADO_PAGO: "Mercado Pago", OTRO: "Otro" };

export default function MiAbono() {
  const [abono, setAbono] = useState(null);
  const [pagos, setPagos] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    apiFetch("/gestion/mi-abono").then((r) => setAbono(r.data)).catch((e) => setError(e.message));
    apiFetch("/gestion/mi-abono/pagos").then((r) => setPagos(r.data || [])).catch(() => setPagos([]));
  }, []);

  const e = abono ? ESTADOS[abono.estado] : null;
  const cuando = !abono?.vence ? ""
    : abono.dias < 0 ? `Venció el ${fechaCorta(abono.vence)} (hace ${-abono.dias} ${abono.dias === -1 ? "día" : "días"})`
    : abono.dias === 0 ? "Vence hoy"
    : `Vence el ${fechaCorta(abono.vence)} (en ${abono.dias} ${abono.dias === 1 ? "día" : "días"})`;

  return (
    <div className="min-h-screen bg-stone-100 text-stone-900 pb-10">
      <AdminNavbar />
      <main className="max-w-2xl mx-auto px-4 pt-6 space-y-4">
        <div>
          <h1 className="text-2xl font-black">Mi abono</h1>
          <p className="text-sm font-semibold text-stone-600">El abono mensual del sistema GestoCar. El sistema nunca se bloquea por falta de pago.</p>
        </div>
        {error && <p role="alert" className="bg-red-50 border border-red-300 text-red-900 font-bold text-sm rounded-lg px-3 py-2">{error}</p>}

        {abono && (
          <section aria-label="Estado del abono" className="bg-white border border-stone-300 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className={`text-xs font-black px-2.5 py-1 rounded-full ${e.c}`}>{e.t}</span>
              {cuando && <span className="text-sm font-extrabold">{cuando}</span>}
            </div>
            {abono.estado === "SIN_ABONO" ? (
              <p className="text-sm font-semibold text-stone-600">Todavía no tenés un abono cargado. Consultale a MB Software.</p>
            ) : (
              <p className="text-sm font-semibold text-stone-600">Abono mensual: <strong className="text-stone-900">{dinero(abono.monto)}</strong></p>
            )}
            {abono.mp_disponible ? (
              <div className="pt-1">
                <p className="text-xs font-bold text-stone-600 mb-1.5">Pagá con Mercado Pago. Se acredita solo en unos segundos:</p>
                <PagarConMercadoPago monto={abono.monto} />
              </div>
            ) : abono.estado !== "SIN_ABONO" && (
              <p className="text-xs font-semibold text-stone-500">Para pagar (transferencia o efectivo) coordiná con MB Software y te registramos el pago.</p>
            )}
          </section>
        )}

        <section aria-label="Pagos registrados" className="bg-white border border-stone-300 rounded-xl overflow-hidden">
          <h2 className="px-4 py-3 border-b border-stone-200 font-black text-sm">Pagos registrados</h2>
          {pagos === null ? <p className="p-5 text-sm font-semibold text-stone-500"><Cargando /></p>
            : pagos.length === 0 ? <p className="p-5 text-sm font-semibold text-stone-500">Todavía no hay pagos registrados.</p>
            : (
              <ul>
                {pagos.map((p) => (
                  <li key={p.id} className="px-4 py-3 border-b border-stone-100 last:border-0 flex flex-wrap justify-between gap-2 text-sm">
                    <span className="font-semibold">{fechaCorta(p.fecha)} · {METODOS[p.metodo] || p.metodo} · {p.meses} {p.meses === 1 ? "mes" : "meses"}
                      <span className="block text-xs text-stone-500">Cubre hasta el {fechaCorta(p.vence_nuevo)}</span>
                    </span>
                    <span className="font-black">{dinero(p.monto)}</span>
                  </li>
                ))}
              </ul>
            )}
        </section>
      </main>
    </div>
  );
}
