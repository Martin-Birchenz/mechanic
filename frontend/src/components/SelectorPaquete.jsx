import { useEffect, useState } from "react";
import { apiFetch } from "../api/client";
import { Package } from "lucide-react";

// Lista de paquetes de servicio para agregar de un toque.
// onElegir(paquete) recibe { id, nombre, items: [{ stock_item_id, cantidad, nombre, marca, codigo, tipo, precio_venta, precio_costo, stock_actual }] }
export default function SelectorPaquete({ onElegir, className = "" }) {
  const [paquetes, setPaquetes] = useState([]);

  useEffect(() => {
    let vivo = true;
    apiFetch("/gestion/paquetes")
      .then((res) => {
        if (vivo) setPaquetes((res.data || []).filter((p) => p.items.length > 0));
      })
      .catch(() => {
        if (vivo) setPaquetes([]);
      });
    return () => {
      vivo = false;
    };
  }, []);

  if (paquetes.length === 0) return null;

  return (
    <div className={`relative inline-flex items-center ${className}`}>
      <Package className="w-3.5 h-3.5 text-slate-500 absolute left-2 pointer-events-none" />
      <select
        aria-label="Agregar paquete de servicio"
        value=""
        onChange={(e) => {
          const p = paquetes.find((x) => String(x.id) === e.target.value);
          if (p) onElegir(p);
        }}
        className="text-xs bg-amber-100 hover:bg-amber-200 text-stone-900 border border-amber-300 pl-7 pr-2 py-1 rounded-md font-bold cursor-pointer"
      >
        <option value="">Agregar paquete…</option>
        {paquetes.map((p) => (
          <option key={p.id} value={p.id}>
            {p.nombre}
          </option>
        ))}
      </select>
    </div>
  );
}
