import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Bell } from "lucide-react";
import { apiFetch } from "../api/client";

const CADA_MS = 5 * 60 * 1000;

// Campanita de avisos del día (stock bajo, presupuestos respondidos, solicitudes, recordatorios de service).
export default function Campanita() {
  const [avisos, setAvisos] = useState([]);
  const [abierta, setAbierta] = useState(false);
  const caja = useRef(null);
  const navigate = useNavigate();

  useEffect(() => {
    let vivo = true;
    const cargar = () =>
      apiFetch("/gestion/avisos").then((r) => { if (vivo) setAvisos(r?.data || []); }).catch(() => {});
    cargar();
    const t = setInterval(cargar, CADA_MS);
    return () => { vivo = false; clearInterval(t); };
  }, []);

  useEffect(() => {
    if (!abierta) return;
    const fuera = (e) => { if (caja.current && !caja.current.contains(e.target)) setAbierta(false); };
    const esc = (e) => { if (e.key === "Escape") setAbierta(false); };
    document.addEventListener("mousedown", fuera);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", fuera); document.removeEventListener("keydown", esc); };
  }, [abierta]);

  return (
    <div ref={caja} className="fixed top-3.5 right-16 xl:top-5 xl:right-auto xl:left-[11.75rem] z-[45]">
      <button
        type="button"
        onClick={() => setAbierta(!abierta)}
        aria-label={avisos.length ? `Avisos (${avisos.length})` : "Avisos"}
        aria-expanded={abierta}
        className="relative p-2 rounded-xl border border-stone-300 bg-white text-stone-800 hover:bg-stone-100 shadow-sm cursor-pointer"
      >
        <Bell className="w-5 h-5" />
        {avisos.length > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-5 h-5 px-1 rounded-full bg-amber-500 text-stone-950 text-[11px] font-black flex items-center justify-center">{avisos.length}</span>
        )}
      </button>
      {abierta && (
        <div role="dialog" aria-label="Avisos" className="absolute right-0 xl:right-auto xl:left-0 mt-2 w-72 max-w-[calc(100vw-1.5rem)] bg-white border border-stone-300 rounded-xl shadow-xl overflow-hidden">
          <p className="px-4 py-2.5 border-b border-stone-200 text-sm font-black">Para hoy</p>
          {avisos.length === 0 ? (
            <p className="px-4 py-5 text-sm font-semibold text-stone-500">Nada pendiente. Todo en orden.</p>
          ) : (
            <ul>
              {avisos.map((a) => (
                <li key={a.clave} className="border-b border-stone-100 last:border-0">
                  <button type="button" onClick={() => { setAbierta(false); navigate(a.ruta); }} className="w-full text-left px-4 py-3 hover:bg-stone-50 cursor-pointer">
                    <span className="block text-sm font-extrabold text-stone-900">{a.titulo}</span>
                    {a.detalle && <span className="block text-xs font-semibold text-stone-500 mt-0.5">{a.detalle}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
