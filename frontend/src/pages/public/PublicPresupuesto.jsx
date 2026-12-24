import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import {
  obtenerPresupuestoPublico,
  responderPresupuestoPublico,
} from "../../api/portalPublico";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Phone,
  XCircle,
} from "lucide-react";
import Cargando from "../../components/Cargando";

const pesos = (n) => `$${Number(n || 0).toLocaleString("es-AR")}`;

const fechaLarga = (valor) => {
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("es-AR", {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
};

function Aviso({ tono, icono: Icono, children }) {
  const estilos = {
    verde: "bg-emerald-50 border-emerald-300 text-emerald-900",
    rojo: "bg-red-50 border-red-300 text-red-900",
    ambar: "bg-amber-50 border-amber-300 text-amber-950",
    gris: "bg-stone-100 border-stone-300 text-stone-800",
  };
  return (
    <div
      className={`flex gap-3 rounded-xl border-2 p-4 text-sm font-semibold ${estilos[tono]}`}
      role="status"
    >
      <Icono className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
      <div className="space-y-1">{children}</div>
    </div>
  );
}

export default function PublicPresupuesto() {
  const { slug, token } = useParams();
  const [data, setData] = useState(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState(null);

  // Qué está haciendo el cliente: null | "aceptar" | "rechazar"
  const [paso, setPaso] = useState(null);
  const [comentario, setComentario] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [errorEnvio, setErrorEnvio] = useState(null);

  useEffect(() => {
    let cancelado = false;
    const cargar = async () => {
      try {
        const res = await obtenerPresupuestoPublico(slug, token);
        if (!cancelado) setData(res);
      } catch (err) {
        if (!cancelado) {
          setError(err.message || "No pudimos abrir este presupuesto.");
        }
      } finally {
        if (!cancelado) setCargando(false);
      }
    };
    cargar();
    return () => {
      cancelado = true;
    };
  }, [slug, token]);

  const enviar = async (respuesta) => {
    setEnviando(true);
    setErrorEnvio(null);
    try {
      await responderPresupuestoPublico(slug, token, respuesta, comentario.trim());
      // Se vuelve a pedir el presupuesto para mostrar lo que quedó registrado.
      setData(await obtenerPresupuestoPublico(slug, token));
      setPaso(null);
    } catch (err) {
      setErrorEnvio(err.message || "No pudimos registrar tu respuesta. Probá de nuevo.");
    } finally {
      setEnviando(false);
    }
  };

  if (cargando) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-stone-100 text-sm font-bold text-stone-700">
        <Cargando texto="Cargando presupuesto..." />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-stone-100 px-4">
        <div className="max-w-md">
          <Aviso tono="rojo" icono={AlertCircle}>
            <p>{error || "No pudimos abrir este presupuesto."}</p>
          </Aviso>
        </div>
      </div>
    );
  }

  const { taller, vehiculo, presupuesto: p } = data;
  const puedeResponder = p.estado === "PENDIENTE" && !p.respuesta && !p.vencido;
  const llamar = taller.telefono
    ? `tel:${String(taller.telefono).replace(/[^\d+]/g, "")}`
    : null;

  return (
    <div className="min-h-screen bg-stone-100 pb-12 text-stone-900">
      <header className="border-b-2 border-stone-300 bg-white">
        <div className="mx-auto flex max-w-xl items-center gap-3 px-4 py-4">
          {taller.logo_url && (
            <img
              src={taller.logo_url}
              alt=""
              className="h-10 w-10 rounded-lg object-contain"
            />
          )}
          <div>
            <p className="text-lg font-black leading-tight">{taller.nombre}</p>
            <p className="text-xs font-semibold text-stone-600">
              Presupuesto {p.numero}
            </p>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-xl space-y-4 px-4 pt-5">
        <section className="rounded-xl border border-stone-300 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-base font-extrabold">
              {vehiculo.marca} {vehiculo.modelo}
            </h1>
            <span className="rounded bg-stone-900 px-2.5 py-0.5 font-mono text-xs font-black text-white">
              {vehiculo.patente}
            </span>
          </div>
          <p className="mt-3 text-sm font-semibold text-stone-700">Trabajo a realizar</p>
          <p className="mt-1 text-sm">{p.trabajo}</p>
        </section>

        <section className="rounded-xl border border-stone-300 bg-white p-4 shadow-xs">
          <h2 className="text-sm font-extrabold">Detalle</h2>
          <ul className="mt-3 divide-y divide-stone-200 text-sm">
            {p.items.map((i, n) => (
              <li key={`${i.descripcion}-${n}`} className="flex justify-between gap-3 py-2">
                <span>
                  {i.cantidad} x {i.descripcion}
                </span>
                <span className="font-mono font-bold">{pesos(i.subtotal)}</span>
              </li>
            ))}
            <li className="flex justify-between gap-3 py-2">
              <span>Mano de obra</span>
              <span className="font-mono font-bold">{pesos(p.mano_obra)}</span>
            </li>
          </ul>
          <div className="mt-2 flex items-baseline justify-between gap-3 border-t-2 border-stone-900 pt-3">
            <span className="text-sm font-extrabold">Total</span>
            <span className="font-mono text-2xl font-black">{pesos(p.total)}</span>
          </div>
          {p.vence_el && (
            <p className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-stone-600">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" />
              {p.vencido
                ? `Venció el ${fechaLarga(p.vence_el)}`
                : `Válido hasta el ${fechaLarga(p.vence_el)}`}
            </p>
          )}
        </section>

        {/* Estado y acciones */}
        {p.respuesta?.valor === "ACEPTADO" && (
          <Aviso tono="verde" icono={CheckCircle2}>
            <p>Aceptaste este presupuesto.</p>
            <p className="font-medium">
              {taller.nombre} se va a comunicar con vos para coordinar el trabajo.
            </p>
            {p.respuesta.comentario && (
              <p className="font-medium">Tu comentario: {p.respuesta.comentario}</p>
            )}
          </Aviso>
        )}
        {p.respuesta?.valor === "RECHAZADO" && (
          <Aviso tono="gris" icono={XCircle}>
            <p>Respondiste que no querés avanzar con este presupuesto.</p>
            {p.respuesta.comentario && (
              <p className="font-medium">Tu comentario: {p.respuesta.comentario}</p>
            )}
          </Aviso>
        )}
        {!p.respuesta && p.estado === "APROBADO" && (
          <Aviso tono="verde" icono={CheckCircle2}>
            <p>Este presupuesto ya está aprobado y el trabajo está en marcha.</p>
          </Aviso>
        )}
        {!p.respuesta && p.estado === "RECHAZADO" && (
          <Aviso tono="gris" icono={XCircle}>
            <p>Este presupuesto fue cerrado por el taller.</p>
          </Aviso>
        )}
        {!p.respuesta && p.estado === "PENDIENTE" && p.vencido && (
          <Aviso tono="ambar" icono={Clock}>
            <p>Este presupuesto está vencido.</p>
            <p className="font-medium">Pedile al taller que te pase uno actualizado.</p>
          </Aviso>
        )}

        {puedeResponder && paso === null && (
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => setPaso("aceptar")}
              className="w-full rounded-xl bg-emerald-600 py-3.5 text-base font-black text-white hover:bg-emerald-500 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700"
            >
              Aceptar presupuesto
            </button>
            <button
              type="button"
              onClick={() => setPaso("rechazar")}
              className="w-full rounded-xl border-2 border-stone-300 bg-white py-3 text-sm font-bold text-stone-700 hover:bg-stone-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-600"
            >
              No quiero avanzar
            </button>
          </div>
        )}

        {puedeResponder && paso !== null && (
          <section className="space-y-3 rounded-xl border-2 border-stone-300 bg-white p-4">
            <p className="text-sm font-extrabold">
              {paso === "aceptar"
                ? `¿Confirmás que aceptás el presupuesto por ${pesos(p.total)}?`
                : "¿Querés contarle al taller por qué?"}
            </p>
            <label className="block text-xs font-semibold text-stone-600">
              Comentario (opcional)
              <textarea
                value={comentario}
                onChange={(e) => setComentario(e.target.value)}
                maxLength={300}
                rows={3}
                className="mt-1 block w-full rounded-lg border border-stone-300 p-2 text-sm font-normal text-stone-900"
              />
            </label>
            {errorEnvio && (
              <Aviso tono="rojo" icono={AlertCircle}>
                <p>{errorEnvio}</p>
              </Aviso>
            )}
            <div className="flex gap-2">
              <button
                type="button"
                disabled={enviando}
                onClick={() => enviar(paso === "aceptar" ? "ACEPTADO" : "RECHAZADO")}
                className={`flex-1 rounded-xl py-3 text-sm font-black text-white disabled:opacity-60 ${
                  paso === "aceptar" ? "bg-emerald-600 hover:bg-emerald-500" : "bg-stone-800 hover:bg-stone-700"
                }`}
              >
                {enviando
                  ? "Enviando..."
                  : paso === "aceptar"
                    ? "Sí, aceptar"
                    : "Enviar respuesta"}
              </button>
              <button
                type="button"
                disabled={enviando}
                onClick={() => {
                  setPaso(null);
                  setErrorEnvio(null);
                }}
                className="rounded-xl border-2 border-stone-300 bg-white px-4 py-3 text-sm font-bold text-stone-700 hover:bg-stone-50"
              >
                Volver
              </button>
            </div>
          </section>
        )}

        {llamar && (
          <a
            href={llamar}
            className="flex items-center justify-center gap-2 rounded-xl border-2 border-stone-300 bg-white py-3 text-sm font-bold text-stone-800 hover:bg-stone-50"
          >
            <Phone className="h-4 w-4" aria-hidden="true" />
            Llamar a {taller.nombre}
          </a>
        )}
      </main>
    </div>
  );
}
