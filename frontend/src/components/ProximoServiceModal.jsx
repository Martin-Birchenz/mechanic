import { useState } from "react";
import { apiFetch } from "../api/client";

const MESES = [3, 6, 12];

// Fecha local AAAA-MM-DD dentro de n meses. Si ese mes es más corto usa su último día (31/08 + 6 = 28/02).
function dentroDe(meses) {
  const hoy = new Date();
  const ultimoDia = new Date(hoy.getFullYear(), hoy.getMonth() + meses + 1, 0).getDate();
  const d = new Date(hoy.getFullYear(), hoy.getMonth() + meses, Math.min(hoy.getDate(), ultimoDia));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// Al entregar un auto propone cuándo le toca volver: con un toque queda el recordatorio.
export default function ProximoServiceModal({ orden, onClose, onGuardado }) {
  const [fecha, setFecha] = useState(dentroDe(6));
  const [motivo, setMotivo] = useState("Service de mantenimiento");
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState(null);

  const guardar = async (e) => {
    e.preventDefault();
    setGuardando(true);
    setError(null);
    try {
      await apiFetch("/gestion/recordatorios", {
        method: "POST",
        body: JSON.stringify({ patente: orden.patente, fecha_recordatorio: fecha, motivo: motivo.trim() }),
      });
      onGuardado(fecha);
    } catch (err) {
      setError(err.message || "No se pudo guardar el recordatorio.");
      setGuardando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Próximo service">
      <form onSubmit={guardar} className="bg-white rounded-2xl max-w-md w-full p-5 shadow-2xl space-y-4 text-stone-900">
        <div>
          <h3 className="text-lg font-black">Auto entregado. ¿Cuándo vuelve?</h3>
          <p className="text-sm font-semibold text-stone-600">{orden.marca} {orden.modelo} ({orden.patente}) · {orden.cliente_nombre}</p>
        </div>
        <div className="grid grid-cols-3 gap-2">
          {MESES.map((m) => (
            <button key={m} type="button" aria-pressed={fecha === dentroDe(m)} onClick={() => setFecha(dentroDe(m))} className={`py-3 rounded-lg border-2 text-sm font-extrabold cursor-pointer ${fecha === dentroDe(m) ? "bg-stone-900 text-amber-400 border-stone-900" : "bg-white border-stone-300"}`}>
              {m === 12 ? "1 año" : `${m} meses`}
            </button>
          ))}
        </div>
        <label className="block text-xs font-bold text-stone-700">
          Fecha
          <input type="date" required min={dentroDe(0)} value={fecha} onChange={(e) => setFecha(e.target.value)} className="mt-1 w-full border border-stone-300 rounded-lg px-3 py-2.5 text-base font-semibold" />
        </label>
        <label className="block text-xs font-bold text-stone-700">
          Qué le toca
          <input required maxLength={150} value={motivo} onChange={(e) => setMotivo(e.target.value)} className="mt-1 w-full border border-stone-300 rounded-lg px-3 py-2.5 text-base font-semibold" />
        </label>
        {error && <p role="alert" className="text-sm font-bold text-red-700">{error}</p>}
        <div className="flex flex-col gap-2">
          <button type="submit" disabled={guardando} className="py-3.5 rounded-lg bg-amber-500 hover:bg-amber-400 font-black text-base disabled:opacity-50 cursor-pointer">{guardando ? "Guardando..." : "Guardar recordatorio"}</button>
          <button type="button" onClick={onClose} className="py-2.5 text-sm font-bold text-stone-600 cursor-pointer">No hace falta</button>
        </div>
      </form>
    </div>
  );
}
