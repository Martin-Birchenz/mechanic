import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  consultarEstadoBasico,
  consultarDetallePorPatente,
  consultarDetallePorToken,
} from "../../api/portalPublico";
import { apiFetch } from "../../api/client";
import VerificarDetalle from "../../components/public/VerificarDetalle";
import logoFischer from "../../assets/clientes/fischer-logo.png";
import { aplicarIdentidadPestana } from "../../lib/identidad-pestana";
import {
  Search,
  MapPin,
  Clock,
  Phone,
  MessageCircle,
  AlertCircle,
  Wrench,
  Droplets,
  BatteryCharging,
  Bike,
  Tractor,
  Check,
  Thermometer,
  Cog,
} from "lucide-react";
// Tipografías incluidas en el proyecto: no dependen de internet ni de Google.
import "@fontsource/big-shoulders-display/latin-700";
import "@fontsource/big-shoulders-display/latin-800";
import "@fontsource/big-shoulders-display/latin-900";
import "@fontsource/ibm-plex-sans/latin-400";
import "@fontsource/ibm-plex-sans/latin-500";
import "@fontsource/ibm-plex-sans/latin-600";
import "@fontsource/ibm-plex-sans/latin-700";
import "@fontsource/ibm-plex-mono/latin-500";
import "@fontsource/ibm-plex-mono/latin-700";

// ---------------------------------------------------------------------------
// Portal público a medida de Mecánica Fischer (Maciá, Entre Ríos).
// Se activa cuando el slug del taller contiene "fischer" (ver PublicTracker.jsx).
// El teléfono, la dirección y los horarios salen de "Mi Taller" (lo que cargue el dueño);
// acá solo hay textos que no cambian.
//
// Con demo={true} (ruta /clientes/portal-fischer) funciona sin servidor, con datos de
// ejemplo: sirve para mostrarlo aunque no haya internet o el servidor esté dormido.
// ---------------------------------------------------------------------------

const NOMBRE = "Mecánica Fischer";
const SLUG_POR_DEFECTO = "mecanica-fischer";
const NEGRO = "#141414";
const ROJO = "#d61f26";

const ESTADOS_ORDEN = [
  { key: "INGRESADO", label: "Recibido" },
  { key: "EN_DIAGNOSTICO", label: "Diagnóstico" },
  { key: "ESPERANDO_REPUESTO", label: "Repuestos" },
  { key: "EN_REPARACION", label: "En taller" },
  { key: "LISTO", label: "Listo" },
];

// Luces del tablero: cada una explica qué significa y qué conviene hacer.
const LUCES = [
  { id: "aceite", nombre: "Presión de aceite", color: "#d61f26", icono: Droplets, titulo: "Baja presión de aceite", texto: "El motor no se está lubricando como debería. Conviene detener el auto en un lugar seguro y consultarnos antes de seguir andando." },
  { id: "bateria", nombre: "Batería", color: "#d61f26", icono: BatteryCharging, titulo: "Problema en el sistema de carga", texto: "La batería no se está cargando. Puede ser el alternador, la correa o la propia batería. Si se descarga, el auto no vuelve a arrancar." },
  { id: "motor", nombre: "Motor", color: "#e8a317", icono: Cog, titulo: "Falla del motor", texto: "El auto detectó una falla en el motor o en la inyección. Si la luz titila, evitá exigirlo y traelo a revisar." },
  { id: "frenos", nombre: "Frenos", color: "#d61f26", icono: AlertCircle, titulo: "Problema en el sistema de frenos", texto: "Puede ser el freno de mano puesto, poco líquido o desgaste. Con los frenos no se espera: pedí turno cuanto antes." },
  { id: "abs", nombre: "ABS", color: "#e8a317", texto2: "ABS", titulo: "Falla del ABS", texto: "El auto frena, pero sin el sistema antibloqueo. Conviene revisarlo para que responda bien en una frenada fuerte." },
  { id: "temperatura", nombre: "Temperatura", color: "#d61f26", icono: Thermometer, titulo: "Sobrecalentamiento", texto: "El motor se está recalentando. Apagalo en un lugar seguro y no abras la tapa del radiador en caliente. Después, traelo a revisar." },
];

const SERVICIOS = [
  {
    icono: Wrench,
    titulo: "Mecánica general",
    detalle: "Diagnóstico y reparación de autos y camionetas.",
  },
  {
    icono: Droplets,
    titulo: "Service y cambio de aceite",
    detalle: "Aceite, filtros y control de niveles. Queda anotado para el próximo.",
  },
  {
    icono: BatteryCharging,
    titulo: "Baterías y repuestos",
    detalle: "Baterías, escobillas, filtros y lubricantes en el mostrador.",
  },
  {
    icono: Bike,
    titulo: "Motos",
    detalle: "Service y filtros para tu moto.",
  },
  {
    icono: Tractor,
    titulo: "Maquinaria del campo",
    detalle: "Grasas y lubricantes para la maquinaria agrícola.",
  },
];

const FRANJAS = ["Mañana", "Tarde", "Me da igual"];

// --- Datos de ejemplo para el modo demo ------------------------------------

const DEMO_TALLER = {
  nombre: NOMBRE,
  telefono: "3435 00-0000",
  direccion: "Maciá, Entre Ríos",
  horarios: "Lunes a viernes, de mañana y de tarde",
};

const demoResultado = (completo) => ({
  completo,
  historialToken: null,
  vehiculo: { patente: "AG482FM", marca: "Toyota", modelo: "Hilux 3.0", foto_url: null },
  orden: {
    id: 1042,
    estado: "EN_REPARACION",
    falla_declarada: "Ruido en el tren delantero y cambio de aceite",
    fecha_ingreso: null,
    fecha_entrega: null,
    trabajos: completo
      ? [
          { cantidad: 1, descripcion: "Cambio de aceite y filtros", subtotal: 62000 },
          { cantidad: 2, descripcion: "Extremos de dirección", subtotal: 78000 },
          { cantidad: 1, descripcion: "Mano de obra tren delantero", subtotal: 45000 },
        ]
      : [],
    fotos: [],
    total: 185000,
    total_pagado: 50000,
    saldo_pendiente: 135000,
  },
});

const API_DEMO = {
  async estado(_slug, patente) {
    await new Promise((r) => setTimeout(r, 400));
    if (patente !== "AG482FM") {
      throw new Error(`No encontramos una orden activa o reciente para la patente ${patente}.`);
    }
    return demoResultado(false);
  },
  async detalle(_slug, _patente, ultimos4) {
    await new Promise((r) => setTimeout(r, 400));
    if (ultimos4 !== "1122") throw new Error("Los datos no coinciden.");
    return demoResultado(true);
  },
  async taller() {
    return DEMO_TALLER;
  },
};

const API_REAL = {
  estado: consultarEstadoBasico,
  detalle: consultarDetallePorPatente,
  async taller(slug) {
    const res = await apiFetch(`/public/${encodeURIComponent(slug)}`);
    return res.data;
  },
};

// Teléfono del taller -> número para wa.me (código de país 54 + 9 para celulares).
function numeroWhatsApp(telefono) {
  let d = String(telefono || "").replace(/\D/g, "");
  if (!d) return "";
  if (d.startsWith("549")) return d;
  if (d.startsWith("54")) return `549${d.slice(2)}`;
  d = d.replace(/^0+/, "").replace(/^(\d{2,4})15/, "$1");
  return `549${d}`;
}

// --- Piezas del diseño ------------------------------------------------------

// Franja de bandera a cuadros: el detalle que sale del logo.
function Cuadros({ alto = 12 }) {
  return (
    <div
      aria-hidden="true"
      style={{
        height: alto,
        backgroundImage: `repeating-conic-gradient(${NEGRO} 0% 25%, #ffffff 0% 50%)`,
        backgroundSize: `${alto}px ${alto}px`,
      }}
    />
  );
}

function PatenteCampo({ valor, onChange, disabled }) {
  return (
    <label className="block w-full max-w-[420px]">
      <span className="sr-only">Patente de tu vehículo</span>
      <span className="flex flex-col overflow-hidden rounded-md border-[3px] border-[#141414] bg-white shadow-lg">
        <span
          className="bg-[#1d4f9c] px-3 py-[2px] text-center text-[10px] font-bold tracking-[0.3em] text-white"
          style={{ fontFamily: "'IBM Plex Mono', monospace" }}
        >
          ARGENTINA
        </span>
        <input
          type="text"
          value={valor}
          onChange={(e) => onChange(e.target.value.toUpperCase())}
          disabled={disabled}
          maxLength={9}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          placeholder="AB123CD"
          style={{ fontFamily: "'IBM Plex Mono', monospace" }}
          className="w-full bg-white px-3 py-3 text-center text-[32px] font-bold uppercase tracking-[0.1em] text-[#141414] outline-none placeholder:text-[#141414]/25 sm:text-[40px]"
        />
      </span>
    </label>
  );
}

export default function TallerFischer({ demo = false }) {
  const { slug, token } = useParams();
  const activeSlug = (slug || SLUG_POR_DEFECTO).trim().toLowerCase();
  const api = demo ? API_DEMO : API_REAL;

  const [taller, setTaller] = useState(null);
  const [patente, setPatente] = useState("");
  const [buscando, setBuscando] = useState(false);
  const [resultado, setResultado] = useState(null);
  const [error, setError] = useState(null);

  const [turno, setTurno] = useState({ cliente: "", patente: "", franja: FRANJAS[0], detalle: "" });
  const [avisoTurno, setAvisoTurno] = useState(null);
  const refResultado = useRef(null);
  const [luzId, setLuzId] = useState(null);
  const luz = LUCES.find((l) => l.id === luzId) || null;

  useEffect(() => aplicarIdentidadPestana({ titulo: NOMBRE, icono: logoFischer }), []);

  // Al llegar el resultado, la pantalla baja sola hasta él (importa en el celular).
  useEffect(() => {
    if (resultado) refResultado.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [resultado?.orden?.estado, resultado?.completo]); // eslint-disable-line react-hooks/exhaustive-deps

  // Datos de contacto del taller (los carga el dueño en "Mi Taller").
  useEffect(() => {
    let cancelado = false;
    api
      .taller(activeSlug)
      .then((t) => {
        if (!cancelado) setTaller(t);
      })
      .catch(() => {});
    return () => {
      cancelado = true;
    };
  }, [activeSlug, api]);

  const whatsapp = numeroWhatsApp(taller?.telefono);
  const telefono = taller?.telefono || "";

  const consultar = async (e) => {
    e.preventDefault();
    const limpia = patente.trim().toUpperCase().replace(/\s+/g, "");
    if (!limpia) return;
    setBuscando(true);
    setError(null);
    setResultado(null);
    try {
      setResultado(await api.estado(activeSlug, limpia));
    } catch (err) {
      setError(err.message || `No encontramos una orden activa o reciente para la patente ${limpia}.`);
    } finally {
      setBuscando(false);
    }
  };

  // Link único de la orden (/p/:slug/seguimiento/:token): abre el detalle completo directo.
  useEffect(() => {
    if (!token || demo) return undefined;
    let cancelado = false;
    (async () => {
      setBuscando(true);
      setError(null);
      setResultado(null);
      try {
        const detalle = await consultarDetallePorToken(activeSlug, token);
        if (!cancelado) {
          setResultado(detalle);
          setPatente(detalle.vehiculo.patente || "");
        }
      } catch (err) {
        if (!cancelado) {
          setError(err.message || "Link inválido o vencido. Pedile al taller que te envíe uno nuevo.");
        }
      } finally {
        if (!cancelado) setBuscando(false);
      }
    })();
    return () => {
      cancelado = true;
    };
  }, [activeSlug, token, demo]);

  const pedirTurno = (e) => {
    e.preventDefault();
    if (!turno.cliente.trim() || !turno.patente.trim()) {
      setAvisoTurno("Completá tu nombre y la patente.");
      return;
    }
    if (!whatsapp) {
      setAvisoTurno("Todavía no tenemos un WhatsApp cargado. Llamanos por teléfono.");
      return;
    }
    const pat = turno.patente.trim().toUpperCase().replace(/\s+/g, "");
    const texto = [
      `Hola ${NOMBRE}, soy ${turno.cliente.trim()}.`,
      `Quiero pedir turno para la patente ${pat}.`,
      `Prefiero de: ${turno.franja}`,
      turno.detalle.trim() ? `Detalle: ${turno.detalle.trim()}` : "",
    ]
      .filter(Boolean)
      .join("\n");
    setAvisoTurno("Se abrió WhatsApp con tu mensaje. Solo falta enviarlo.");
    window.open(`https://wa.me/${whatsapp}?text=${encodeURIComponent(texto)}`, "_blank", "noopener,noreferrer");
  };

  const estadoIndex = resultado ? ESTADOS_ORDEN.findIndex((x) => x.key === resultado.orden.estado) : -1;

  return (
    <div
      style={{ fontFamily: "'IBM Plex Sans', system-ui, sans-serif" }}
      className="min-h-screen bg-[#eeeff1] text-[#141414]"
    >
      <style>{`
        .fx-display { font-family: 'Big Shoulders Display', 'Arial Narrow', sans-serif; }
        .fx-mono { font-family: 'IBM Plex Mono', monospace; }
        .fx-foco:focus-visible { outline: 3px solid ${ROJO}; outline-offset: 2px; }
      `}</style>

      {/* Encabezado */}
      <header className="sticky top-0 z-30 bg-white shadow-sm">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
          <a href="#inicio" className="fx-foco flex items-center" aria-label={NOMBRE}>
            <img src={logoFischer} alt={NOMBRE} className="h-10 w-auto sm:h-11" />
          </a>
          <div className="flex items-center gap-2">
            <a
              href="#turno"
              className="fx-foco rounded-md bg-[#d61f26] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#b5181e]"
            >
              Pedir turno
            </a>
            <Link
              to="/login"
              className="fx-foco hidden rounded-md px-3 py-2.5 text-sm font-semibold text-[#141414]/70 transition hover:bg-[#eeeff1] sm:inline-flex"
            >
              Acceso taller
            </Link>
          </div>
        </div>
        <Cuadros alto={10} />
      </header>

      {/* Consulta de patente */}
      <section id="inicio" className="bg-[#141414] text-white">
        <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-16">
          <h1 className="fx-display max-w-3xl text-[44px] font-black uppercase leading-[0.95] tracking-tight sm:text-[72px]">
            Mirá cómo va tu vehículo, sin llamar al taller
          </h1>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-white/75 sm:text-lg">
            Escribí la patente y te mostramos en qué etapa está el trabajo.
          </p>

          <form onSubmit={consultar} className="mt-8 flex flex-col items-start gap-4 sm:flex-row sm:items-end">
            <PatenteCampo valor={patente} onChange={setPatente} disabled={buscando} />
            <button
              type="submit"
              disabled={buscando}
              className="fx-foco inline-flex items-center gap-2 rounded-md bg-[#d61f26] px-6 py-4 text-base font-bold text-white transition hover:bg-[#b5181e] disabled:opacity-50"
            >
              <Search className="h-5 w-5" aria-hidden="true" />
              {buscando ? "Buscando..." : "Ver estado"}
            </button>
          </form>

          {error && (
            <div
              role="alert"
              className="mt-5 flex max-w-xl items-start gap-2 rounded-md border border-[#d61f26] bg-[#d61f26]/15 px-4 py-3 text-sm font-medium text-white"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
          {demo && (
            <p className="mt-5 text-sm text-white/50">
              Modo de muestra: probá con la patente AG482FM. Para ver el detalle, los últimos 4 dígitos son 1122.
            </p>
          )}
        </div>
        <Cuadros alto={10} />
      </section>

      <main className="mx-auto max-w-6xl space-y-14 px-4 py-12 sm:px-6">
        {/* Resultado */}
        {resultado && (
          <section ref={refResultado} aria-live="polite" className="scroll-mt-20 overflow-hidden rounded-xl border-2 border-[#141414] bg-white shadow-lg">
            <div className="flex flex-wrap items-center justify-between gap-4 bg-[#141414] px-5 py-4 text-white">
              <div className="flex items-center gap-4">
                <span className="fx-mono rounded bg-white px-3 py-1 text-base font-bold tracking-wider text-[#141414]">
                  {resultado.vehiculo.patente}
                </span>
                <div>
                  <h2 className="fx-display text-2xl font-extrabold uppercase leading-none">
                    {resultado.vehiculo.marca} {resultado.vehiculo.modelo}
                  </h2>
                  {resultado.orden.id && (
                    <span className="text-sm text-white/60">Orden {resultado.orden.id}</span>
                  )}
                </div>
              </div>
              <span className="inline-flex items-center gap-2 rounded bg-[#d61f26] px-3 py-1.5 text-sm font-bold">
                <Check className="h-4 w-4" aria-hidden="true" />
                {ESTADOS_ORDEN[estadoIndex]?.label || resultado.orden.estado.replace(/_/g, " ").toLowerCase()}
              </span>
            </div>

            <div className="space-y-6 p-5 sm:p-6">
              {resultado.vehiculo.foto_url && (
                <div className="flex h-60 w-full items-center justify-center overflow-hidden rounded-lg bg-[#141414] sm:h-72">
                  <img
                    src={resultado.vehiculo.foto_url}
                    alt={`${resultado.vehiculo.marca} ${resultado.vehiculo.modelo}`}
                    className="h-full w-full object-contain"
                  />
                </div>
              )}

              {resultado.orden.estado !== "ENTREGADO" && estadoIndex >= 0 && (
                <ol className="grid grid-cols-5 gap-2" aria-label="Etapas de la reparación">
                  {ESTADOS_ORDEN.map((paso, i) => {
                    const hecho = i <= estadoIndex;
                    return (
                      <li key={paso.key} className="space-y-2">
                        <div className={`h-2.5 rounded-sm ${hecho ? "bg-[#d61f26]" : "bg-[#141414]/12"}`} />
                        <span
                          className={`block text-center text-xs font-semibold sm:text-sm ${
                            hecho ? "text-[#141414]" : "text-[#141414]/40"
                          }`}
                        >
                          {paso.label}
                        </span>
                      </li>
                    );
                  })}
                </ol>
              )}

              {!resultado.completo && <VerificarDetalle tema="fischer" whatsapp={whatsapp} patente={resultado.vehiculo.patente} tallerNombre={taller?.nombre} />}

              {resultado.completo && (
                <div className="rounded-lg bg-[#eeeff1] p-4">
                  <span className="block text-sm font-semibold text-[#141414]/60">Trabajo solicitado</span>
                  <p className="mt-1 text-base font-medium">{resultado.orden.falla_declarada}</p>
                </div>
              )}

              {resultado.orden.trabajos?.length > 0 && (
                <div className="divide-y divide-[#141414]/10 rounded-lg border border-[#141414]/15">
                  {resultado.orden.trabajos.map((item, i) => (
                    <div key={i} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                      <span className="font-medium">
                        {item.cantidad} x {item.descripcion}
                      </span>
                      <span className="fx-mono font-bold">${Number(item.subtotal || 0).toLocaleString("es-AR")}</span>
                    </div>
                  ))}
                </div>
              )}

              {resultado.orden.fotos?.length > 0 && (
                <div>
                  <span className="mb-2 block text-sm font-semibold text-[#141414]/60">
                    Fotos del trabajo ({resultado.orden.fotos.length})
                  </span>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {resultado.orden.fotos.map((f, i) => (
                      <figure key={f.id || i} className="overflow-hidden rounded-lg border border-[#141414]/15">
                        <div className="flex h-48 items-center justify-center bg-[#141414]">
                          <img src={f.url} alt={f.etiqueta || `Foto ${i + 1}`} className="h-full w-full object-contain" />
                        </div>
                        {f.etiqueta && <figcaption className="bg-white px-3 py-2 text-sm font-medium">{f.etiqueta}</figcaption>}
                      </figure>
                    ))}
                  </div>
                </div>
              )}

              {resultado.completo && (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-lg bg-[#eeeff1] p-4">
                    <span className="block text-sm font-semibold text-[#141414]/60">Total</span>
                    <span className="fx-mono text-2xl font-bold">${resultado.orden.total.toLocaleString("es-AR")}</span>
                  </div>
                  <div className="rounded-lg bg-[#141414] p-4 text-white">
                    <span className="block text-sm font-semibold text-white/60">Saldo a pagar</span>
                    <span className="fx-mono text-2xl font-bold">
                      ${resultado.orden.saldo_pendiente.toLocaleString("es-AR")}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {/* Servicios */}
        <section aria-labelledby="servicios">
          <h2 id="servicios" className="fx-display text-4xl font-black uppercase leading-none sm:text-5xl">
            Qué hacemos
          </h2>
          <ul className="mt-6 divide-y divide-[#141414]/15 border-y border-[#141414]/15 bg-white">
            {SERVICIOS.map(({ icono: Icono, titulo, detalle }) => (
              <li key={titulo} className="flex items-start gap-4 px-4 py-4 sm:items-center sm:px-6">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-md bg-[#141414] text-white">
                  <Icono className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0 sm:flex sm:flex-1 sm:items-baseline sm:justify-between sm:gap-6">
                  <h3 className="text-lg font-bold">{titulo}</h3>
                  <p className="text-[15px] text-[#141414]/70 sm:max-w-md sm:text-right">{detalle}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        {/* Luces del tablero: se toca una luz y explica qué significa */}
        <section aria-labelledby="luces">
          <h2 id="luces" className="fx-display text-4xl font-black uppercase leading-none sm:text-5xl">
            ¿Se te prendió una luz?
          </h2>
          <p className="mt-3 max-w-xl text-base text-[#141414]/70">Tocá la luz que ves en tu tablero y te contamos qué significa.</p>
          <div className="mt-6 overflow-hidden rounded-xl border-2 border-[#141414] bg-[#141414] text-white shadow-lg">
            <div role="group" aria-label="Luces del tablero" className="grid grid-cols-3 gap-3 p-4 sm:grid-cols-6 sm:p-6">
              {LUCES.map((l) => {
                const Icono = l.icono;
                const activa = l.id === luzId;
                return (
                  <button
                    key={l.id}
                    type="button"
                    aria-pressed={activa}
                    onClick={() => setLuzId(activa ? null : l.id)}
                    className="fx-foco flex min-h-[96px] flex-col items-center justify-center gap-2 rounded-lg border-2 bg-black/40 px-2 py-3 text-center transition"
                    style={{ borderColor: activa ? l.color : "rgba(255,255,255,0.15)", boxShadow: activa ? `0 0 0 4px ${l.color}33, 0 0 24px ${l.color}66` : "none" }}
                  >
                    <span className="flex h-10 items-center justify-center" style={{ color: l.color, filter: activa ? `drop-shadow(0 0 6px ${l.color})` : "none" }}>
                      {Icono ? <Icono className="h-8 w-8" aria-hidden="true" /> : <span className="fx-display text-2xl font-black leading-none">{l.texto2}</span>}
                    </span>
                    <span className="text-xs font-semibold text-white/80">{l.nombre}</span>
                  </button>
                );
              })}
            </div>
            <div aria-live="polite" className="border-t border-white/15 bg-black/30 px-5 py-5 sm:px-6">
              {luz ? (
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="max-w-2xl">
                    <h3 className="fx-display text-2xl font-extrabold uppercase leading-none" style={{ color: luz.color }}>{luz.titulo}</h3>
                    <p className="mt-2 text-[15px] leading-relaxed text-white/85">{luz.texto}</p>
                    <p className="mt-2 text-xs text-white/50">Es una guía general: el diagnóstico real se hace en el taller.</p>
                  </div>
                  {whatsapp && (
                    <a
                      href={`https://wa.me/${whatsapp}?text=${encodeURIComponent(`Hola ${NOMBRE}, se me prendió la luz de "${luz.titulo}" en el tablero. ¿Me pueden dar un turno?`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="fx-foco inline-flex shrink-0 items-center justify-center gap-2 rounded-md bg-[#d61f26] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#b5181e]"
                    >
                      <MessageCircle className="h-4 w-4" aria-hidden="true" />
                      Consultar por esta luz
                    </a>
                  )}
                </div>
              ) : (
                <p className="text-sm text-white/60">Elegí una luz para ver qué significa.</p>
              )}
            </div>
          </div>
        </section>

        {/* Novedades: las imágenes que el taller sube desde Mi Taller */}
        {Array.isArray(taller?.novedades) && taller.novedades.length > 0 && (
          <section aria-labelledby="novedades">
            <h2 id="novedades" className="fx-display text-4xl font-black uppercase leading-none sm:text-5xl">
              Novedades
            </h2>
            <ul className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {taller.novedades.map((n) => (
                <li key={n.id} className="overflow-hidden border-2 border-[#141414] bg-white">
                  <img src={n.imagen_url} alt={n.titulo || "Novedad de Mecánica Fischer"} loading="lazy" className="block h-auto w-full" />
                  {n.titulo && <p className="px-4 py-3 text-[15px] font-bold">{n.titulo}</p>}
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Pedir turno */}
        <section id="turno" aria-labelledby="titulo-turno" className="grid gap-8 lg:grid-cols-[1fr_1.1fr]">
          <div>
            <h2 id="titulo-turno" className="fx-display text-4xl font-black uppercase leading-none sm:text-5xl">
              Pedí tu turno
            </h2>
            <p className="mt-4 max-w-md text-base leading-relaxed text-[#141414]/75">
              Completá los datos y se abre WhatsApp con el mensaje listo para enviarnos.
            </p>
            <ul className="mt-6 space-y-3 text-[15px]">
              {(taller?.direccion || demo) && (
                <li className="flex items-start gap-3">
                  <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-[#d61f26]" aria-hidden="true" />
                  <span>{taller?.direccion || "Maciá, Entre Ríos"}</span>
                </li>
              )}
              {taller?.horarios && (
                <li className="flex items-start gap-3">
                  <Clock className="mt-0.5 h-5 w-5 shrink-0 text-[#d61f26]" aria-hidden="true" />
                  <span>{taller.horarios}</span>
                </li>
              )}
              {telefono && (
                <li className="flex items-start gap-3">
                  <Phone className="mt-0.5 h-5 w-5 shrink-0 text-[#d61f26]" aria-hidden="true" />
                  <a href={`tel:${telefono.replace(/[^\d+]/g, "")}`} className="fx-foco font-semibold underline underline-offset-2">
                    {telefono}
                  </a>
                </li>
              )}
            </ul>
          </div>

          <form onSubmit={pedirTurno} className="space-y-4 rounded-xl bg-white p-5 shadow-md sm:p-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block">
                <span className="mb-1 block text-sm font-semibold">Tu nombre</span>
                <input
                  type="text"
                  value={turno.cliente}
                  onChange={(e) => setTurno({ ...turno, cliente: e.target.value })}
                  autoComplete="name"
                  className="fx-foco w-full rounded-md border-2 border-[#141414]/20 bg-white px-3 py-2.5 text-base outline-none focus:border-[#141414]"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-sm font-semibold">Patente</span>
                <input
                  type="text"
                  value={turno.patente}
                  onChange={(e) => setTurno({ ...turno, patente: e.target.value.toUpperCase() })}
                  maxLength={9}
                  autoCapitalize="characters"
                  autoComplete="off"
                  className="fx-foco fx-mono w-full rounded-md border-2 border-[#141414]/20 bg-white px-3 py-2.5 text-base font-bold uppercase tracking-wider outline-none focus:border-[#141414]"
                />
              </label>
            </div>
            <fieldset>
              <legend className="mb-1 text-sm font-semibold">¿Cuándo te queda mejor?</legend>
              <div className="flex flex-wrap gap-2">
                {FRANJAS.map((f) => (
                  <label
                    key={f}
                    className={`cursor-pointer rounded-md border-2 px-4 py-2 text-sm font-semibold transition ${
                      turno.franja === f
                        ? "border-[#141414] bg-[#141414] text-white"
                        : "border-[#141414]/20 bg-white hover:border-[#141414]/50"
                    }`}
                  >
                    <input
                      type="radio"
                      name="franja"
                      value={f}
                      checked={turno.franja === f}
                      onChange={() => setTurno({ ...turno, franja: f })}
                      className="sr-only"
                    />
                    {f}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="block">
              <span className="mb-1 block text-sm font-semibold">¿Qué necesitás? (opcional)</span>
              <textarea
                value={turno.detalle}
                onChange={(e) => setTurno({ ...turno, detalle: e.target.value })}
                rows={3}
                className="fx-foco w-full rounded-md border-2 border-[#141414]/20 bg-white px-3 py-2.5 text-base outline-none focus:border-[#141414]"
              />
            </label>
            <button
              type="submit"
              className="fx-foco inline-flex w-full items-center justify-center gap-2 rounded-md bg-[#d61f26] px-6 py-3.5 text-base font-bold text-white transition hover:bg-[#b5181e]"
            >
              <MessageCircle className="h-5 w-5" aria-hidden="true" />
              Enviar por WhatsApp
            </button>
            {avisoTurno && (
              <p role="status" className="text-sm font-medium text-[#141414]/75">
                {avisoTurno}
              </p>
            )}
          </form>
        </section>
      </main>

      <footer className="mt-4 bg-[#141414] text-white">
        <Cuadros alto={10} />
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 py-6 text-sm text-white/65 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>
            {NOMBRE}
            {taller?.direccion ? `, ${taller.direccion}` : ", Maciá, Entre Ríos"}
          </span>
          <span>Seguimiento con GestorCar</span>
        </div>
      </footer>
    </div>
  );
}
