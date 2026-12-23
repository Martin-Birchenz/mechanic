import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2 } from "lucide-react";
import { apiFetch } from "../api/client";

const input = "mt-1 w-full border border-stone-300 rounded-lg px-3 py-2.5 text-base font-semibold";

function Paso({ numero, listo, titulo, children }) {
  return (
    <li className="flex gap-3 bg-white border border-stone-300 rounded-xl p-4">
      {listo
        ? <CheckCircle2 aria-label="Hecho" className="w-8 h-8 shrink-0 text-emerald-600" />
        : <span className="w-8 h-8 shrink-0 rounded-full bg-amber-500 text-stone-950 font-black flex items-center justify-center">{numero}</span>}
      <div className="flex-1 min-w-0 space-y-2">
        <h3 className="font-black text-base text-stone-900">{titulo}</h3>
        {children}
      </div>
    </li>
  );
}

// Lo que ve un taller nuevo en el tablero. Desaparece solo cuando recibe el primer auto.
export default function PrimerosPasos({ taller, onGuardado }) {
  const [datos, setDatos] = useState({ nombre: taller.nombre || "", telefono: taller.telefono || "", direccion: taller.direccion || "" });
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState(null);
  const [whatsapp, setWhatsapp] = useState("PENDIENTE");
  useEffect(() => {
    apiFetch("/gestion/tramites")
      .then((r) => setWhatsapp(r.data?.find((t) => t.tipo === "WHATSAPP")?.estado || "PENDIENTE"))
      .catch(() => {}); // es opcional: si no carga, el paso se muestra sin hacer
  }, []);
  const datosListos = Boolean(taller.telefono && taller.direccion);

  const guardar = async (e) => {
    e.preventDefault();
    setGuardando(true);
    setError(null);
    try {
      // Horarios y descripción van tal cual están: el servidor vacía los que no llegan.
      await apiFetch("/gestion/mi-taller", {
        method: "PUT",
        body: JSON.stringify({ ...datos, horarios: taller.horarios, descripcion_servicios: taller.descripcion_servicios }),
      });
      onGuardado(datos);
    } catch (err) {
      setError(err.message || "No se pudo guardar.");
    } finally {
      setGuardando(false);
    }
  };

  return (
    <section aria-label="Primeros pasos" className="space-y-3">
      <div>
        <h2 className="text-2xl font-black text-stone-900">¡Bienvenido a GestoCar!</h2>
        <p className="text-sm font-semibold text-stone-600">Cargá tus datos y recibí tu primer auto. Lo opcional puede esperar.</p>
      </div>
      <ol className="space-y-3">
        <Paso numero={1} listo={datosListos} titulo="Los datos de tu taller">
          {datosListos ? (
            <p className="text-sm font-semibold text-stone-600">{taller.nombre} · {taller.direccion}</p>
          ) : (
            <form onSubmit={guardar} className="space-y-2">
              {[["nombre", "Nombre del taller", "text"], ["telefono", "Teléfono", "tel"], ["direccion", "Dirección", "text"]].map(([campo, etiqueta, tipo]) => (
                <label key={campo} className="block text-xs font-bold text-stone-700">
                  {etiqueta}
                  <input type={tipo} required value={datos[campo]} onChange={(e) => setDatos({ ...datos, [campo]: e.target.value })} className={input} />
                </label>
              ))}
              {error && <p role="alert" className="text-sm font-bold text-red-700">{error}</p>}
              <button type="submit" disabled={guardando} className="w-full py-3 rounded-lg bg-stone-900 text-amber-400 font-black disabled:opacity-50 cursor-pointer">{guardando ? "Guardando..." : "Guardar"}</button>
            </form>
          )}
        </Paso>
        <Paso numero={2} listo={taller.arca_ambiente === "PROD"} titulo="Facturación con ARCA (opcional)">
          {taller.arca_ambiente === "PROD" ? (
            <p className="text-sm font-semibold text-stone-600">Ya podés emitir facturas.</p>
          ) : (
            <>
              <p className="text-sm font-semibold text-stone-600">La podés activar vos, con el paso a paso. Si no la necesitás ahora, seguí de largo.</p>
              <Link to="/admin/mi-taller#tramites" className="inline-block px-4 py-2.5 rounded-lg border-2 border-stone-900 font-extrabold text-sm">Activar facturación</Link>
            </>
          )}
        </Paso>
        <Paso numero={3} listo={whatsapp !== "PENDIENTE"} titulo="Asistente de WhatsApp (opcional)">
          {whatsapp !== "PENDIENTE" ? (
            <p className="text-sm font-semibold text-stone-600">{whatsapp === "ACTIVO" ? "Ya está funcionando." : "Recibimos tus datos. Te avisamos cuando esté funcionando."}</p>
          ) : (
            <>
              <p className="text-sm font-semibold text-stone-600">Responde a tus clientes desde el número de tu taller. Cargá tus datos y nosotros lo dejamos andando.</p>
              <Link to="/admin/mi-taller#tramites" className="inline-block px-4 py-2.5 rounded-lg border-2 border-stone-900 font-extrabold text-sm">Cargar datos de WhatsApp</Link>
            </>
          )}
        </Paso>
        <Paso numero={4} titulo="Recibí tu primer auto">
          <Link to="/admin/mostrador" className="block text-center py-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-stone-950 font-black">Recibir auto</Link>
        </Paso>
      </ol>
    </section>
  );
}
