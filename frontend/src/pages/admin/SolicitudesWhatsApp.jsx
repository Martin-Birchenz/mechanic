import { useCallback, useEffect, useState } from "react";
import { Loader2, MessageCircle, CheckCircle2, XCircle, CalendarClock, FileText } from "lucide-react";
import { apiFetch } from "../../api/client";
import AdminNavbar from "../../components/AdminNavbar";

const FILTROS = [
  { clave: "PENDIENTE", texto: "Pendientes" },
  { clave: "ATENDIDA", texto: "Atendidas" },
  { clave: "DESCARTADA", texto: "Descartadas" },
];

function hace(fecha) {
  const ms = Date.now() - new Date(fecha).getTime();
  const min = Math.max(0, Math.round(ms / 60000));
  if (min < 1) return "recién";
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `hace ${h} h`;
  return `hace ${Math.round(h / 24)} d`;
}

// Turnos y presupuestos que los clientes piden por WhatsApp al asistente del taller.
export default function SolicitudesWhatsApp() {
  const [estado, setEstado] = useState("PENDIENTE");
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);

  const cargar = useCallback(
    () =>
      apiFetch(`/gestion/solicitudes-whatsapp?estado=${estado}`)
        .then((r) => {
          setItems(r.data || []);
          setError(null);
        })
        .catch((e) => {
          setItems([]);
          setError(e.message || "No se pudieron cargar las solicitudes.");
        }),
    [estado],
  );

  useEffect(() => {
    cargar();
  }, [cargar]);

  const cambiar = async (id, nuevo) => {
    try {
      await apiFetch(`/gestion/solicitudes-whatsapp/${id}`, { method: "PATCH", body: JSON.stringify({ estado: nuevo }) });
      setItems((prev) => prev.filter((x) => x.id !== id));
      window.dispatchEvent(new Event("solicitudes-wa:cambio"));
    } catch (e) {
      setError(e.message || "No se pudo actualizar la solicitud.");
    }
  };

  const linkWa = (s) => {
    const nombre = s.cliente_nombre ? ` ${String(s.cliente_nombre).split(" ")[0]}` : "";
    const msg = `Hola${nombre}, te escribimos del taller por tu pedido de ${s.tipo === "TURNO" ? "turno" : "presupuesto"}.`;
    return `https://wa.me/${String(s.telefono).replace(/\D/g, "")}?text=${encodeURIComponent(msg)}`;
  };

  return (
    <div className="min-h-screen bg-stone-100">
      <AdminNavbar />
      <main className="max-w-4xl mx-auto p-4 sm:p-6 space-y-4">
        <div>
          <h1 className="text-2xl font-black text-stone-900 flex items-center gap-2">
            <MessageCircle className="w-6 h-6 text-amber-600" /> Solicitudes de WhatsApp
          </h1>
          <p className="text-sm font-semibold text-stone-600">Turnos y presupuestos que tus clientes piden al asistente. Contestales desde acá.</p>
        </div>

        <div className="flex gap-2">
          {FILTROS.map((f) => (
            <button
              key={f.clave}
              type="button"
              onClick={() => { setItems(null); setEstado(f.clave); }}
              className={`px-3 py-1.5 rounded-lg text-sm font-extrabold border cursor-pointer ${estado === f.clave ? "bg-stone-900 text-white border-stone-900" : "bg-white text-stone-700 border-stone-300"}`}
            >
              {f.texto}
            </button>
          ))}
        </div>

        {error && <div className="bg-red-50 border border-red-300 text-red-800 rounded-lg p-3 text-sm font-bold">{error}</div>}

        {items === null ? (
          <div className="flex items-center gap-2 text-stone-500 font-bold"><Loader2 className="w-4 h-4 animate-spin" /> Cargando...</div>
        ) : items.length === 0 ? (
          <div className="bg-white border-2 border-dashed border-stone-300 rounded-2xl p-8 text-center text-stone-500 font-bold">
            {estado === "PENDIENTE" ? "No hay solicitudes pendientes." : "No hay solicitudes en esta lista."}
          </div>
        ) : (
          <ul className="space-y-3">
            {items.map((s) => (
              <li key={s.id} data-testid="solicitud" className="bg-white border-2 border-stone-300 rounded-2xl p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className={`inline-flex items-center gap-1 text-xs font-extrabold px-2 py-0.5 rounded border ${s.tipo === "TURNO" ? "bg-sky-100 text-sky-900 border-sky-300" : "bg-amber-100 text-stone-900 border-amber-400"}`}>
                    {s.tipo === "TURNO" ? <CalendarClock className="w-3 h-3" /> : <FileText className="w-3 h-3" />}
                    {s.tipo === "TURNO" ? "Turno" : "Presupuesto"}
                  </span>
                  <span className="text-xs font-bold text-stone-500">{hace(s.created_at)}</span>
                </div>
                <p className="font-bold text-stone-900 whitespace-pre-wrap">{s.detalle}</p>
                <div className="text-sm font-semibold text-stone-600 space-y-0.5">
                  {s.cliente_nombre && <div>Cliente: <span className="font-extrabold text-stone-800">{s.cliente_nombre}</span></div>}
                  {s.patente && <div>Vehículo: <span className="font-mono font-extrabold text-stone-800">{s.patente}</span>{s.marca ? ` · ${s.marca} ${s.modelo || ""}` : ""}</div>}
                  {s.franja_horaria && <div>Cuándo le queda bien: <span className="font-extrabold text-stone-800">{s.franja_horaria}</span></div>}
                  <div>Teléfono: <span className="font-mono">{s.telefono}</span></div>
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <a href={linkWa(s)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-sm px-3 py-1.5 rounded-lg">
                    <MessageCircle className="w-4 h-4" /> Responder por WhatsApp
                  </a>
                  {s.estado === "PENDIENTE" ? (
                    <>
                      <button type="button" onClick={() => cambiar(s.id, "ATENDIDA")} className="inline-flex items-center gap-1.5 bg-stone-900 text-white font-extrabold text-sm px-3 py-1.5 rounded-lg cursor-pointer">
                        <CheckCircle2 className="w-4 h-4 text-amber-400" /> Marcar atendida
                      </button>
                      <button type="button" onClick={() => cambiar(s.id, "DESCARTADA")} className="inline-flex items-center gap-1.5 border border-stone-300 text-stone-700 font-extrabold text-sm px-3 py-1.5 rounded-lg cursor-pointer">
                        <XCircle className="w-4 h-4" /> Descartar
                      </button>
                    </>
                  ) : (
                    <button type="button" onClick={() => cambiar(s.id, "PENDIENTE")} className="border border-stone-300 text-stone-700 font-extrabold text-sm px-3 py-1.5 rounded-lg cursor-pointer">
                      Volver a pendientes
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
