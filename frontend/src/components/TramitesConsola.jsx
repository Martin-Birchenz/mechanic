import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { apiFetch } from "../api/client";
import EtiquetaEstado from "./EtiquetaEstadoTramite";

const SIGUIENTES = { COMPLETO: ["EN_PROCESO"], EN_PROCESO: ["ACTIVO", "COMPLETO"], ACTIVO: ["EN_PROCESO"] };
const TEXTO_BOTON = { EN_PROCESO: "Marcar en proceso", ACTIVO: "Marcar activo", COMPLETO: "Volver a revisión" };

const cargado = (t, c) => {
  const v = t.datos[c.clave];
  return Array.isArray(v) ? v.length > 0 : v !== undefined && v !== "" && v !== false;
};
const mostrar = (t, c) => {
  const v = t.datos[c.clave];
  const etiqueta = (x) => c.opciones?.find((o) => o.valor === x)?.etiqueta || x;
  return c.tipo === "boolean" ? "Sí" : Array.isArray(v) ? v.map(etiqueta).join(", ") : etiqueta(v);
};
const nombreCampo = (c) => c.etiqueta.replace(/ \(opcional\)/, "");
// ARCA lo activa el taller solo; WhatsApp con todo cargado espera al equipo.
const esperaAlEquipo = (tl) => tl.tramites.some((t) => t.tipo === "WHATSAPP" && t.estado === "COMPLETO");

function CopiarDatos({ taller, t }) {
  const [msg, setMsg] = useState("Copiar datos");
  const copiar = async () => {
    const lineas = t.campos.filter((c) => cargado(t, c)).map((c) => `${nombreCampo(c)}: ${mostrar(t, c)}`);
    try {
      await navigator.clipboard.writeText([`Taller: ${taller.nombre}`, `Taller N°: ${taller.taller_id}`, ...lineas].join("\n"));
      setMsg("Copiado");
    } catch {
      setMsg("No se pudo copiar");
    }
    setTimeout(() => setMsg("Copiar datos"), 2000);
  };
  return (
    <button type="button" onClick={copiar} className="text-xs font-extrabold px-3 py-1.5 rounded-lg border border-stone-300 bg-white text-stone-800 hover:bg-stone-100 cursor-pointer">
      <span aria-live="polite">{msg}</span>
    </button>
  );
}

function Datos({ t }) {
  const filas = t.campos.filter((c) => cargado(t, c));
  if (!filas.length) return <p className="text-xs font-semibold text-stone-500">Todavía no cargó datos.</p>;
  return (
    <dl className="grid sm:grid-cols-2 gap-x-6 gap-y-1 text-xs">
      {filas.map((c) => {
        return (
          <div key={c.clave} className="flex flex-wrap gap-x-2">
            <dt className="font-bold text-stone-500">{nombreCampo(c)}:</dt>
            <dd className="font-extrabold text-stone-900 break-words min-w-0">{mostrar(t, c)}</dd>
          </div>
        );
      })}
    </dl>
  );
}

// Solo SUPERADMIN: estado de los trámites de todos los talleres, para avanzarlos sin perseguir a nadie.
export default function TramitesConsola({ onEsperando }) {
  const [talleres, setTalleres] = useState(null);
  const [error, setError] = useState(null);
  const [nota, setNota] = useState({});

  // Primero los que esperan algo del equipo.
  const recibir = (lista = []) => {
    setTalleres([...lista].sort((a, b) => esperaAlEquipo(b) - esperaAlEquipo(a)));
    onEsperando(lista.filter(esperaAlEquipo).map((tl) => tl.nombre));
  };

  const cargar = () =>
    apiFetch("/superadmin/tramites")
      .then((r) => recibir(r.data))
      .catch((e) => (setTalleres([]), setError(e.message || "No se pudieron cargar los trámites.")));

  useEffect(() => {
    let vivo = true;
    apiFetch("/superadmin/tramites")
      .then((r) => vivo && recibir(r.data))
      .catch((e) => vivo && (setTalleres([]), setError(e.message || "No se pudieron cargar los trámites.")));
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al abrir la consola
  }, []);

  const [diag, setDiag] = useState({});
  const probar = async (tallerId) => {
    setDiag((d) => ({ ...d, [tallerId]: { cargando: true } }));
    try {
      const r = await apiFetch("/superadmin/arca/probar", { method: "POST", body: JSON.stringify({ taller_id: tallerId }) });
      setDiag((d) => ({ ...d, [tallerId]: r.data }));
    } catch (e) {
      setDiag((d) => ({ ...d, [tallerId]: { error: e.message || "No se pudo probar." } }));
    }
  };

  const cambiar = async (tallerId, tipo, estado) => {
    setError(null);
    try {
      const k = `${tallerId}-${tipo}`;
      await apiFetch(`/superadmin/tramites/${tallerId}/${tipo}`, { method: "PUT", body: JSON.stringify({ estado, ...(nota[k] !== undefined ? { nota: nota[k] } : {}) }) });
      await cargar();
    } catch (e) {
      setError(e.message || "No se pudo cambiar el estado.");
    }
  };

  return (
    <section id="tramites" className="scroll-mt-4 bg-white border-2 border-stone-300 rounded-2xl shadow-sm overflow-hidden">
      <div className="p-4 border-b-2 border-stone-300 bg-stone-100">
        <h2 className="text-xl font-black text-stone-900">Trámites de los talleres</h2>
        <p className="text-xs font-semibold text-stone-600">Facturación ARCA y WhatsApp: qué completó cada taller y en qué estado está.</p>
      </div>
      {error && <div className="m-4 bg-red-50 border border-red-300 text-red-800 rounded-lg p-3 text-sm font-bold">{error}</div>}
      {talleres === null ? (
        <div className="p-6 flex items-center gap-2 text-stone-500 font-bold"><Loader2 className="w-4 h-4 animate-spin" /> Cargando...</div>
      ) : (
        <div className="divide-y divide-stone-200">
          {talleres.map((tl) => (
            <div key={tl.taller_id} className="p-4 space-y-3">
              <div className="font-black text-stone-900 text-base">{tl.nombre} <span className="text-xs font-bold text-stone-500">Taller N° {tl.taller_id}</span></div>
              <div className="grid lg:grid-cols-2 gap-3">
                {tl.tramites.map((t) => {
                  const faltan = t.campos.filter((c) => c.requerido && !cargado(t, c));
                  const k = `${tl.taller_id}-${t.tipo}`;
                  return (
                    <div key={t.tipo} className="border border-stone-300 rounded-xl p-3 space-y-2 bg-stone-50">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-extrabold text-stone-800">{t.titulo}</span>
                        <EtiquetaEstado estado={t.estado} />
                      </div>
                      <Datos t={t} />
                      {faltan.length > 0 && (
                        <div className="text-xs font-semibold text-red-800">
                          <span className="font-black">Falta ({faltan.length}):</span>
                          <ul className="list-disc pl-4">{faltan.map((c) => <li key={c.clave}>{nombreCampo(c)}</li>)}</ul>
                        </div>
                      )}
                      {t.campos.some((c) => cargado(t, c)) && <CopiarDatos taller={tl} t={t} />}
                      {t.tipo === "FACTURACION" && (
                        <div className="space-y-1.5">
                          <button type="button" onClick={() => probar(tl.taller_id)} disabled={diag[tl.taller_id]?.cargando} className="text-xs font-extrabold px-3 py-1.5 rounded-lg border-2 border-amber-500 text-stone-900 bg-amber-50 hover:bg-amber-100 disabled:opacity-60 cursor-pointer">
                            {diag[tl.taller_id]?.cargando ? "Probando..." : "Probar conexión con ARCA"}
                          </button>
                          {diag[tl.taller_id]?.error && <p className="text-xs font-bold text-red-700">{diag[tl.taller_id].error}</p>}
                          {diag[tl.taller_id]?.pasos && (
                            <ul data-testid="diag-arca" className="text-xs space-y-0.5">
                              {diag[tl.taller_id].pasos.map((p) => (
                                <li key={p.nombre} className={p.ok ? "text-emerald-800" : "text-red-700"}>
                                  <span className="font-black">{p.ok ? "✔" : "✘"} {p.nombre}</span>
                                  {p.detalle ? <span className="font-semibold"> · {p.detalle}</span> : null}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      )}
                      {t.estado !== "PENDIENTE" && (
                        <div className="space-y-2">
                          <input
                            type="text"
                            maxLength={500}
                            placeholder="Mensaje para el taller (opcional)"
                            value={nota[k] ?? t.nota_equipo ?? ""}
                            onChange={(e) => setNota((n) => ({ ...n, [k]: e.target.value }))}
                            className="w-full bg-white border border-stone-300 rounded-lg px-2.5 py-1.5 text-xs font-semibold"
                          />
                          <div className="flex flex-wrap gap-2">
                            {(SIGUIENTES[t.estado] || []).map((s) => (
                              <button key={s} type="button" onClick={() => cambiar(tl.taller_id, t.tipo, s)} className="text-xs font-extrabold px-3 py-1.5 rounded-lg bg-stone-900 text-white hover:bg-stone-800 cursor-pointer">
                                {TEXTO_BOTON[s]}
                              </button>
                            ))}
                            <button type="button" onClick={() => cambiar(tl.taller_id, t.tipo, t.estado)} className="text-xs font-extrabold px-3 py-1.5 rounded-lg border border-stone-300 text-stone-700 cursor-pointer">
                              Guardar mensaje
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
