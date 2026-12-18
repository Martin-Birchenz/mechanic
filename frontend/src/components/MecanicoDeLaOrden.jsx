import { useEffect, useState } from "react";
import { apiFetch } from "../api/client";

// Elegir qué mecánico hizo la orden (solo ADMIN). Sirve para calcular su comisión al liquidar el sueldo.
export default function MecanicoDeLaOrden({ ordenId, valorInicial, onAviso, onError }) {
  const [empleados, setEmpleados] = useState([]);
  const [valor, setValor] = useState(valorInicial ? String(valorInicial) : "");

  useEffect(() => {
    let vivo = true;
    apiFetch("/gestion/empleados")
      .then((r) => vivo && setEmpleados((r.data || []).filter((e) => e.activo)))
      .catch(() => {});
    return () => { vivo = false; };
  }, []);

  if (empleados.length === 0) return null;

  const cambiar = async (e) => {
    const nuevo = e.target.value;
    const anterior = valor;
    setValor(nuevo);
    try {
      await apiFetch(`/gestion/ordenes/${ordenId}/mecanico`, { method: "PATCH", body: JSON.stringify({ empleado_id: nuevo ? Number(nuevo) : null }) });
      onAviso?.(nuevo ? "Mecánico asignado a la orden." : "Mecánico quitado de la orden.");
    } catch (err) {
      setValor(anterior);
      onError?.(err.message || "No se pudo asignar el mecánico.");
    }
  };

  return (
    <label className="mt-2 flex items-center gap-2 text-[11px] font-bold text-stone-700">
      Mecánico
      <select value={valor} onChange={cambiar} className="bg-white border border-stone-300 rounded-lg px-2 py-1 font-bold">
        <option value="">Sin asignar</option>
        {empleados.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
      </select>
    </label>
  );
}
