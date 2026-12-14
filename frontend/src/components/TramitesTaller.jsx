import { useEffect, useState } from "react";
import { CheckCircle2, Clock, Loader2, ShieldCheck } from "lucide-react";
import { apiFetch } from "../api/client";
import EtiquetaEstado from "./EtiquetaEstadoTramite";

const base = "w-full bg-white border border-stone-300 rounded-lg px-2.5 py-2 font-semibold text-stone-800 focus:outline-none focus:border-amber-600";

function Campo({ campo, valor, error, onChange }) {
  const id = `tr-${campo.clave}`;
  let control;
  if (campo.tipo === "boolean") {
    control = (
      <label htmlFor={id} className="flex items-start gap-2 cursor-pointer">
        <input id={id} type="checkbox" checked={valor === true} onChange={(e) => onChange(e.target.checked)} className="mt-1 w-4 h-4 accent-amber-600" />
        <span className="font-bold text-stone-800">{campo.etiqueta}{campo.requerido && " *"}</span>
      </label>
    );
  } else if (campo.tipo === "select") {
    control = (
      <select id={id} value={valor || ""} onChange={(e) => onChange(e.target.value)} className={base}>
        <option value="">Elegí una opción</option>
        {campo.opciones.map((o) => <option key={o.valor} value={o.valor}>{o.etiqueta}</option>)}
      </select>
    );
  } else if (campo.tipo === "multi") {
    const actual = Array.isArray(valor) ? valor : [];
    control = (
      <div className="space-y-1.5">
        {campo.opciones.map((o) => (
          <label key={o.valor} className="flex items-center gap-2 cursor-pointer font-bold text-stone-800">
            <input
              type="checkbox"
              checked={actual.includes(o.valor)}
              onChange={(e) => onChange(e.target.checked ? [...actual, o.valor] : actual.filter((x) => x !== o.valor))}
              className="w-4 h-4 accent-amber-600"
            />
            {o.etiqueta}
          </label>
        ))}
      </div>
    );
  } else {
    control = (
      <input
        id={id}
        type={campo.tipo === "email" ? "email" : campo.tipo === "fecha" ? "date" : "text"}
        inputMode={["cuit", "telefono", "numero"].includes(campo.tipo) ? "numeric" : undefined}
        value={valor || ""}
        onChange={(e) => onChange(e.target.value)}
        className={base}
      />
    );
  }
  return (
    <div>
      {campo.tipo !== "boolean" && (
        <label htmlFor={id} className="block font-extrabold text-stone-700 mb-1">
          {campo.etiqueta}{campo.requerido && " *"}
        </label>
      )}
      {control}
      {campo.ayuda && !error && <p className="text-xs font-semibold text-stone-500 mt-1">{campo.ayuda}</p>}
      {error && <p className="text-xs font-extrabold text-red-700 mt-1">{error}</p>}
    </div>
  );
}

function PasoAPaso({ pasos }) {
  const tuyos = pasos.filter((p) => p.quien === "CLIENTE");
  const nuestros = pasos.filter((p) => p.quien === "EQUIPO");
  return (
    <div className="space-y-3">
      <div className="font-black text-stone-900">Paso a paso: lo que tenés que hacer vos</div>
      <ol className="space-y-3">
        {tuyos.map((p, i) => (
          <li key={p.titulo} className="flex gap-3">
            <span className="shrink-0 w-7 h-7 rounded-full bg-amber-500 text-stone-950 font-black flex items-center justify-center">{i + 1}</span>
            <div className="min-w-0">
              <div className="font-extrabold text-stone-900">{p.titulo}</div>
              <ul className="mt-1 list-disc pl-5 space-y-1 text-stone-700 font-semibold">
                {p.detalle.map((l) => <li key={l}>{l}</li>)}
              </ul>
            </div>
          </li>
        ))}
      </ol>
      {nuestros.length > 0 && (
        <div className="bg-white border border-stone-300 rounded-lg p-3 space-y-1">
          <div className="font-black text-stone-900">Después lo hacemos nosotros</div>
          {nuestros.map((p) => (
            <div key={p.titulo}>
              <div className="font-extrabold text-stone-800">{p.titulo}</div>
              <ul className="list-disc pl-5 text-stone-600 font-semibold">
                {p.detalle.map((l) => <li key={l}>{l}</li>)}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Tramite({ t, onGuardado }) {
  const [abierto, setAbierto] = useState(t.estado === "PENDIENTE");
  const [datos, setDatos] = useState(t.datos || {});
  const [errores, setErrores] = useState({});
  const [guardando, setGuardando] = useState(false);
  const [msg, setMsg] = useState(null);

  const requeridos = t.campos.filter((c) => c.requerido);
  const hechos = requeridos.filter((c) => {
    const v = datos[c.clave];
    return c.tipo === "boolean" ? v === true : Array.isArray(v) ? v.length > 0 : String(v ?? "").trim() !== "";
  }).length;

  const guardar = async (e) => {
    e.preventDefault();
    setGuardando(true);
    setErrores({});
    setMsg(null);
    try {
      const r = await apiFetch(`/gestion/tramites/${t.tipo}`, { method: "PUT", body: JSON.stringify({ datos }) });
      onGuardado(r.data);
      setMsg({ ok: true, texto: r.data.completo ? "Listo, recibimos todos los datos. Te avisamos cuando esté activo." : "Guardado. Todavía faltan datos obligatorios (*)." });
    } catch (err) {
      setErrores(err.data?.errores || {});
      setMsg({ ok: false, texto: err.message || "No se pudo guardar." });
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div className="border border-stone-300 rounded-xl bg-stone-50">
      <button type="button" onClick={() => setAbierto(!abierto)} className="w-full flex flex-wrap items-center justify-between gap-2 p-4 text-left cursor-pointer">
        <div>
          <div className="font-black text-stone-900">{t.titulo}</div>
          <div className="text-xs font-bold text-stone-500">{hechos} de {requeridos.length} datos obligatorios</div>
        </div>
        <EtiquetaEstado estado={t.estado} />
      </button>
      {abierto && (
        <form onSubmit={guardar} className="px-4 pb-4 space-y-3 text-sm">
          <p className="text-stone-600 font-semibold flex items-start gap-1.5">
            <ShieldCheck className="w-4 h-4 mt-0.5 shrink-0 text-amber-600" />
            {t.ayuda}
          </p>
          {t.nota_equipo && (
            <div className="bg-amber-50 border border-amber-300 rounded-lg p-3 font-bold text-stone-800">
              Mensaje del equipo: {t.nota_equipo}
            </div>
          )}
          {t.pasos?.length > 0 && <PasoAPaso pasos={t.pasos} />}
          <div className="font-black text-stone-900 pt-2 border-t border-stone-300">Tus datos</div>
          {t.campos.map((c) => (
            <Campo key={c.clave} campo={c} valor={datos[c.clave]} error={errores[c.clave]} onChange={(v) => setDatos((d) => ({ ...d, [c.clave]: v }))} />
          ))}
          {msg && (
            <div className={`rounded-lg p-3 font-extrabold flex items-center gap-2 ${msg.ok ? "bg-emerald-50 text-emerald-900 border border-emerald-300" : "bg-red-50 text-red-800 border border-red-300"}`}>
              {msg.ok ? <CheckCircle2 className="w-4 h-4" /> : <Clock className="w-4 h-4" />}
              {msg.texto}
            </div>
          )}
          <div className="flex justify-end">
            <button type="submit" disabled={guardando} className="bg-stone-900 hover:bg-stone-800 text-white font-extrabold px-5 py-2.5 rounded-lg disabled:opacity-60 cursor-pointer">
              {guardando ? "Guardando..." : "Guardar"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

// Trámites que el taller completa solo (facturación, WhatsApp...). La consola central ve el estado de todos.
export default function TramitesTaller() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let vivo = true;
    apiFetch("/gestion/tramites")
      .then((r) => vivo && setItems(r.data || []))
      .catch((e) => vivo && (setItems([]), setError(e.message || "No se pudieron cargar los trámites.")));
    return () => { vivo = false; };
  }, []);

  const actualizar = (nuevo) => setItems((prev) => prev.map((x) => (x.tipo === nuevo.tipo ? { ...x, ...nuevo, campos: x.campos, pasos: x.pasos } : x)));

  return (
    <section className="bg-white border-2 border-stone-300 rounded-2xl shadow-sm p-5 space-y-3">
      <div>
        <h3 className="text-lg font-black text-stone-900">Trámites y conexiones</h3>
        <p className="text-sm font-semibold text-stone-600">Completá estos datos una sola vez y nosotros nos encargamos del resto. Nunca te pedimos claves.</p>
      </div>
      {error && <div className="bg-red-50 border border-red-300 text-red-800 rounded-lg p-3 text-sm font-bold">{error}</div>}
      {items === null ? (
        <div className="flex items-center gap-2 text-stone-500 font-bold"><Loader2 className="w-4 h-4 animate-spin" /> Cargando...</div>
      ) : (
        items.map((t) => <Tramite key={t.tipo} t={t} onGuardado={actualizar} />)
      )}
    </section>
  );
}
