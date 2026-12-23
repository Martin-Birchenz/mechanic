import { useEffect, useState } from "react";
import { apiFetch } from "../api/client";

const texto = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim();
const numeros = (s) => String(s || "").replace(/\D/g, "");

// Mientras se cargan nombre y teléfono, ofrece los clientes que ya existen para no repetirlos.
export default function ClientesParecidos({ nombre, telefono, onElegir }) {
  const [clientes, setClientes] = useState([]);

  useEffect(() => {
    let vivo = true;
    apiFetch("/gestion/clientes-lista")
      .then((r) => vivo && setClientes(r.data || []))
      .catch(() => {}); // sin la lista se puede cargar el cliente igual
    return () => { vivo = false; };
  }, []);

  const n = texto(nombre);
  const t = numeros(telefono);
  const parecidos = clientes
    .filter((c) => (n.length >= 3 && texto(c.nombre_completo).includes(n)) || (t.length >= 6 && numeros(c.telefono).includes(t)))
    .slice(0, 4);
  if (parecidos.length === 0) return null;

  return (
    <div className="col-span-2 bg-white border border-emerald-400 rounded-lg p-2 space-y-1.5">
      <p className="text-xs font-extrabold text-emerald-900">¿Ya es cliente tuyo? Tocalo para no cargarlo dos veces:</p>
      {parecidos.map((c) => (
        <button key={c.id} type="button" onClick={() => onElegir(c)} className="w-full text-left px-3 py-2.5 rounded-lg border border-stone-200 bg-stone-50 hover:bg-emerald-50 text-sm font-bold text-stone-900 cursor-pointer">
          {c.nombre_completo} <span className="font-semibold text-stone-600">· {c.telefono || "sin teléfono"}</span>
        </button>
      ))}
    </div>
  );
}
