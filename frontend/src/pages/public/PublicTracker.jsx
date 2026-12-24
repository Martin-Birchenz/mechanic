import { useState, useEffect } from "react";
import { useParams, useSearchParams, Link } from "react-router-dom";
import { apiFetch } from "../../api/client";
import {
  consultarEstadoBasico,
  consultarDetallePorToken,
} from "../../api/portalPublico";
import VerificarDetalle from "../../components/public/VerificarDetalle";
import TallerLitoral from "../clientes/TallerLitoral";
import TallerFischer from "../clientes/TallerFischer";
import TallerOzono from "../clientes/TallerOzono";
import SPTallerMecanico from "../clientes/SPTallerMecanico";
import { paginaEfectiva } from "../../lib/paginasTaller";
import {
  Wrench,
  Search,
  MapPin,
  Clock,
  Phone,
  CheckCircle2,
  Car,
  ShieldCheck,
  MessageCircle,
  MessageSquare,
  ExternalLink,
  AlertCircle,
  Sparkles,
  FileText,
  HelpCircle,
  History,
} from "lucide-react";
import Cargando from "../../components/Cargando";

const ESTADOS_ORDEN = [
  { key: "INGRESADO", label: "Recibido" },
  { key: "EN_DIAGNOSTICO", label: "Diagnóstico" },
  { key: "ESPERANDO_REPUESTO", label: "Repuestos" },
  { key: "EN_REPARACION", label: "En Taller" },
  { key: "LISTO", label: "Listo" },
];

// Algunos talleres tienen una página a medida; el resto usa el portal genérico.
// El superadmin elige cuál; si no eligió, se decide por el nombre (paginaPorSlug).
// Están separados en componentes para que los hooks se llamen siempre en el mismo orden.
export default function PublicTracker() {
  const { slug, token } = useParams();
  const [elegida, setElegida] = useState(undefined); // undefined = todavía consultando

  useEffect(() => {
    let vigente = true;
    apiFetch(`/public/${slug}`)
      .then((res) => vigente && setElegida(res?.data?.pagina || null))
      .catch(() => vigente && setElegida(null));
    return () => { vigente = false; };
  }, [slug]);

  if (elegida === undefined) return <div className="min-h-screen bg-stone-100" aria-busy="true" />;
  const medida = paginaEfectiva(slug, elegida);
  // Ozono tiene portada a medida; los links de seguimiento con token usan el portal genérico.
  if (medida === "ozono") return token ? <PortalGenerico /> : <TallerOzono />;
  if (medida === "fischer") return <TallerFischer />;
  if (medida === "litoral") return <TallerLitoral />;
  if (medida === "sp") return token ? <PortalGenerico /> : <SPTallerMecanico />;
  return <PortalGenerico />;
}

function PortalGenerico() {
  const { slug, token } = useParams();
  const [searchParams] = useSearchParams();

  const [taller, setTaller] = useState(null);
  const [loadingTaller, setLoadingTaller] = useState(true);
  const [errorTaller, setErrorTaller] = useState(null);

  const [patente, setPatente] = useState(() =>
    (searchParams.get("patente") || "").toUpperCase(),
  );
  const [buscando, setBuscando] = useState(false);
  const [resultado, setResultado] = useState(null);
  const [errorBusqueda, setErrorBusqueda] = useState(null);

  const [chatOpen, setChatOpen] = useState(false);
  const [chatMessage, setChatMessage] = useState("");
  const [chatHistory, setChatHistory] = useState([
    {
      from: "bot",
      text: "¡Hola! Soy el asistente virtual del taller. Escribí tu patente (ej: AA123BB) y te digo al instante cómo viene tu auto.",
    },
  ]);
  const [botLoading, setBotLoading] = useState(false);

  useEffect(() => {
    const cargarTaller = async () => {
      setLoadingTaller(true);
      setErrorTaller(null);
      try {
        const res = await apiFetch(`/public/${slug}`);
        const dataTaller = res.data;
        if (
          dataTaller &&
          dataTaller.tiene_portal_publico !== undefined &&
          !dataTaller.tiene_portal_publico
        ) {
          setTaller(null);
          setErrorTaller(
            "El portal público de este taller se encuentra desactivado temporalmente.",
          );
          return;
        }
        setTaller(dataTaller);
      } catch (err) {
        setErrorTaller(
          err.message || "Este taller no existe o no tiene el portal activo.",
        );
      } finally {
        setLoadingTaller(false);
      }
    };
    if (slug) cargarTaller();
  }, [slug]);

  const consultaHabilitada =
    taller?.consulta_patente_habilitada === undefined
      ? true
      : Boolean(taller.consulta_patente_habilitada);

  const handleBuscarPatente = async (e) => {
    e.preventDefault();
    if (!consultaHabilitada) {
      setErrorBusqueda(
        "La consulta online por patente está deshabilitada en este taller.",
      );
      return;
    }

    const cleanPatente = patente.trim().toUpperCase().replace(/\s+/g, "");
    if (!cleanPatente) return;

    setBuscando(true);
    setErrorBusqueda(null);
    setResultado(null);

    try {
      setResultado(await consultarEstadoBasico(slug, cleanPatente));
    } catch (err) {
      setErrorBusqueda(
        err.message ||
          "No encontramos una orden activa o reciente para esa patente en este taller.",
      );
    } finally {
      setBuscando(false);
    }
  };

  // Link único de la orden (/p/:slug/seguimiento/:token): carga el detalle completo directo.
  useEffect(() => {
    if (!token) return undefined;
    let cancelado = false;
    const cargarPorLink = async () => {
      setBuscando(true);
      setErrorBusqueda(null);
      setResultado(null);
      try {
        const detalle = await consultarDetallePorToken(slug, token);
        if (!cancelado) {
          setResultado(detalle);
          setPatente(detalle.vehiculo.patente || "");
        }
      } catch (err) {
        if (!cancelado) {
          setErrorBusqueda(
            err.message ||
              "Link inválido o vencido. Pedile al taller que te envíe uno nuevo.",
          );
        }
      } finally {
        if (!cancelado) setBuscando(false);
      }
    };
    cargarPorLink();
    return () => {
      cancelado = true;
    };
  }, [slug, token]);

  const handleSendChat = async (e) => {
    e.preventDefault();
    if (!chatMessage.trim() || botLoading) return;

    const userText = chatMessage;
    setChatMessage("");
    setChatHistory((prev) => [...prev, { from: "user", text: userText }]);
    setBotLoading(true);

    try {
      const res = await apiFetch(`/public/${slug}/whatsapp-webhook`, {
        method: "POST",
        body: JSON.stringify({
          telefono: "3435000000",
          mensaje: userText,
        }),
      });
      setChatHistory((prev) => [
        ...prev,
        { from: "bot", text: res.data.reply },
      ]);
    } catch {
      setChatHistory((prev) => [
        ...prev,
        {
          from: "bot",
          text: "No pude consultar esa patente ahora. Verificá que esté bien escrita e intentá nuevamente.",
        },
      ]);
    } finally {
      setBotLoading(false);
    }
  };

  const formatTelefonoWa = (tel) => {
    if (!tel) return null;
    const digits = tel.replace(/\D/g, "");
    if (!digits) return null;
    return digits.startsWith("54") ? digits : `549${digits}`;
  };

  if (loadingTaller) {
    return (
      <div
        style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
        className="min-h-screen bg-stone-200 flex items-center justify-center p-6"
      >
        <div className="text-center space-y-2.5">
          <div className="w-11 h-11 rounded-xl bg-amber-500 border-2 border-stone-900 text-stone-950 flex items-center justify-center mx-auto animate-pulse">
            <Wrench className="w-5 h-5" />
          </div>
          <p className="text-xs font-extrabold text-stone-700">
            <Cargando texto="Cargando portal del taller..." />
          </p>
        </div>
      </div>
    );
  }

  if (errorTaller || !taller) {
    return (
      <div
        style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
        className="min-h-screen bg-stone-200 flex items-center justify-center p-6"
      >
        <div className="max-w-md w-full bg-white border-2 border-stone-300 rounded-2xl p-6 text-center shadow-xs">
          <AlertCircle className="w-10 h-10 text-red-600 mx-auto mb-2.5" />
          <h1 className="text-lg font-black text-stone-900 mb-1">
            Portal no disponible
          </h1>
          <p className="text-xs font-semibold text-stone-600">{errorTaller}</p>
        </div>
      </div>
    );
  }

  const waNumber = formatTelefonoWa(taller.telefono);
  const waTurnoUrl = waNumber
    ? `https://wa.me/${waNumber}?text=${encodeURIComponent(
        `Hola ${taller.nombre}, quisiera consultar por un turno para mi vehículo.`,
      )}`
    : null;

  const mapsUrl = taller.direccion
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
        taller.direccion,
      )}`
    : null;

  const serviciosLista = taller.descripcion_servicios
    ? taller.descripcion_servicios
        .split(/\n|,|•|-/)
        .map((s) => s.trim())
        .filter((s) => s.length > 2)
    : [
        "Service completo de aceite y filtros",
        "Diagnóstico computarizado y escaneo",
        "Frenos, tren delantero y suspensión",
        "Distribución, embrague y mecánica general",
      ];

  const estadoIndex = resultado
    ? ESTADOS_ORDEN.findIndex((e) => e.key === resultado.orden.estado)
    : -1;

  return (
    <div
      style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
      className="min-h-screen bg-stone-200 text-stone-900 flex flex-col"
    >
      <header className="bg-white border-b-2 border-stone-300">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {taller.logo_url ? (
              <img
                src={taller.logo_url}
                alt={taller.nombre}
                className="w-11 h-11 rounded-xl object-contain border border-stone-300 bg-white p-1"
              />
            ) : (
              <div className="w-11 h-11 rounded-xl bg-amber-500 border-2 border-stone-900 text-stone-950 flex items-center justify-center font-black shadow-xs">
                <Wrench className="w-5 h-5" />
              </div>
            )}
            <div>
              <h1 className="text-lg sm:text-xl font-black tracking-tight text-stone-900 leading-tight">
                {taller.nombre}
              </h1>
              <span className="text-xs text-stone-600 font-bold">
                Portal Oficial de Atención y Seguimiento
                {taller.cuit ? ` · CUIT ${taller.cuit}` : ""}
              </span>
            </div>
          </div>

          {waTurnoUrl && (
            <a
              href={waTurnoUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 bg-stone-900 hover:bg-stone-800 text-white font-extrabold text-xs px-4 py-2.5 rounded-xl transition-colors shadow-xs"
            >
              <MessageCircle className="w-4 h-4 text-amber-400" />
              Pedir Turno por WhatsApp
            </a>
          )}
        </div>
      </header>

      <section className="bg-stone-100 border-b-2 border-stone-300 py-8 px-4 sm:px-6">
        <div className="max-w-3xl mx-auto text-center">
          <span className="inline-flex items-center gap-1.5 bg-amber-100 border border-amber-400 text-stone-900 text-xs font-extrabold px-3 py-1 rounded-full mb-3">
            <Sparkles className="w-3.5 h-3.5 text-amber-700" />
            Seguimiento en Tiempo Real
          </span>
          <h2 className="text-2xl sm:text-3xl font-black tracking-tight text-stone-900 leading-tight mb-2">
            Consultá el estado de tu vehículo al instante
          </h2>
          <p className="text-xs sm:text-sm text-stone-600 font-semibold max-w-xl mx-auto mb-6 leading-relaxed">
            Ingresá la patente de tu auto para ver en qué etapa se encuentra el
            trabajo. Para ver repuestos, fotos y saldo, usá el link que te
            envió el taller o verificá con los últimos 4 dígitos de tu celular.
          </p>

          {consultaHabilitada ? (
            <form
              onSubmit={handleBuscarPatente}
              className="max-w-xl mx-auto bg-white border-2 border-stone-300 p-1.5 rounded-2xl shadow-md flex flex-col sm:flex-row gap-2"
            >
              <div className="relative flex-1 flex items-center">
                <Car className="w-5 h-5 text-stone-400 ml-3 flex-shrink-0" />
                <input
                  type="text"
                  value={patente}
                  onChange={(e) => setPatente(e.target.value.toUpperCase())}
                  placeholder="INGRESÁ TU PATENTE (EJ: AA123BB)"
                  style={{ fontFamily: "'JetBrains Mono', monospace" }}
                  className="w-full px-3 py-2.5 text-sm sm:text-base font-extrabold tracking-widest text-stone-900 placeholder:text-stone-400 placeholder:font-sans placeholder:text-xs placeholder:tracking-normal outline-none uppercase"
                />
              </div>
              <button
                type="submit"
                disabled={buscando}
                className="bg-stone-900 hover:bg-stone-800 disabled:opacity-60 text-white font-extrabold text-xs sm:text-sm px-5 py-3 rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <Search className="w-4 h-4 text-amber-400" />
                {buscando ? "Buscando..." : "Consultar Estado"}
              </button>
            </form>
          ) : (
            <div className="max-w-xl mx-auto bg-white border border-stone-300 rounded-xl p-4 text-xs font-bold text-stone-700">
              La consulta online por patente está desactivada en este portal.
              Podés escribirnos directamente por WhatsApp.
            </div>
          )}

          {errorBusqueda && (
            <div className="max-w-xl mx-auto mt-3.5 bg-red-100 border border-red-400 text-red-900 font-bold px-4 py-2.5 rounded-xl text-xs flex items-center justify-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{errorBusqueda}</span>
            </div>
          )}
        </div>
      </section>

      {resultado && (
        <section className="max-w-3xl mx-auto w-full px-4 sm:px-6 mt-6 mb-2">
          <div className="bg-white border-2 border-stone-300 rounded-2xl shadow-md overflow-hidden">
            <div className="bg-stone-900 text-white px-5 py-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span
                    style={{ fontFamily: "'JetBrains Mono', monospace" }}
                    className="bg-amber-500 border border-stone-950 text-stone-950 font-black text-xs px-2.5 py-0.5 rounded-lg tracking-wider"
                  >
                    {resultado.vehiculo.patente}
                  </span>
                  {resultado.orden.id && (
                    <span className="text-xs font-bold text-stone-400">
                      Orden #{resultado.orden.id}
                    </span>
                  )}
                </div>
                <h3 className="text-base sm:text-lg font-black text-white">
                  {resultado.vehiculo.marca} {resultado.vehiculo.modelo}
                </h3>
              </div>

              <div className="text-left sm:text-right">
                <span className="text-[10px] uppercase tracking-wider text-stone-400 block font-bold">
                  Estado Actual
                </span>
                <span className="inline-flex items-center gap-1.5 bg-amber-500/20 border border-amber-400/40 text-amber-300 font-extrabold text-xs px-3 py-1 rounded-lg mt-0.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {resultado.orden.estado.replace(/_/g, " ")}
                </span>
              </div>
            </div>

            <div className="p-5 space-y-4 text-xs sm:text-sm">
              {resultado.vehiculo.foto_url && (
                <div className="w-full h-56 sm:h-64 rounded-xl overflow-hidden border-2 border-stone-800 bg-stone-900 flex items-center justify-center">
                  <img
                    src={resultado.vehiculo.foto_url}
                    alt={`${resultado.vehiculo.marca} ${resultado.vehiculo.modelo} (${resultado.vehiculo.patente})`}
                    className="w-full h-full object-contain"
                  />
                </div>
              )}

              {resultado.orden.estado !== "ENTREGADO" && estadoIndex >= 0 && (
                <div>
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-stone-500 block mb-2">
                    Progreso de la reparación
                  </span>
                  <div className="grid grid-cols-5 gap-1.5">
                    {ESTADOS_ORDEN.map((step, idx) => {
                      const completado = idx <= estadoIndex;
                      return (
                        <div key={step.key} className="space-y-1">
                          <div
                            className={`h-2 rounded-full transition-all ${
                              completado ? "bg-amber-500" : "bg-stone-200"
                            }`}
                          />
                          <span
                            className={`block text-[10px] sm:text-xs font-bold text-center ${
                              completado ? "text-stone-900" : "text-stone-400"
                            }`}
                          >
                            {step.label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {!resultado.completo && (
                <VerificarDetalle
                  whatsapp={waNumber}
                  patente={resultado.vehiculo.patente}
                  tallerNombre={taller.nombre}
                />
              )}

              {resultado.completo && (
              <div className="bg-stone-100 border border-stone-300 rounded-xl p-3.5">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-stone-600 flex items-center gap-1.5 mb-1">
                  <FileText className="w-3.5 h-3.5 text-amber-700" />
                  Trabajo Solicitado
                </span>
                <p className="font-semibold text-stone-800 leading-relaxed">
                  {resultado.orden.falla_declarada}
                </p>
              </div>
              )}

              {resultado.orden.trabajos?.length > 0 && (
                <div>
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-stone-600 block mb-2">
                    Detalle de Repuestos e Insumos
                  </span>
                  <div className="border border-stone-300 rounded-xl divide-y divide-stone-200">
                    {resultado.orden.trabajos.map((item, i) => (
                      <div
                        key={i}
                        className="px-3.5 py-2 flex items-center justify-between text-xs sm:text-sm"
                      >
                        <span className="font-semibold text-stone-800">
                          {item.cantidad}x {item.descripcion}
                        </span>
                        <span
                          style={{ fontFamily: "'JetBrains Mono', monospace" }}
                          className="font-bold text-stone-900"
                        >
                          ${Number(item.subtotal || 0).toLocaleString("es-AR")}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {resultado.orden.fotos?.length > 0 && (
                <div>
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-stone-600 block mb-2">
                    Fotos del Trabajo ({resultado.orden.fotos.length})
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {resultado.orden.fotos.map((f, idx) => (
                      <div
                        key={f.id || idx}
                        className="border border-stone-300 rounded-xl overflow-hidden bg-stone-50 flex flex-col"
                      >
                        <div className="w-full h-44 sm:h-48 bg-stone-900 flex items-center justify-center">
                          <img
                            src={f.url}
                            alt={f.etiqueta || `Foto ${idx + 1}`}
                            className="w-full h-full object-contain"
                          />
                        </div>
                        {f.etiqueta && (
                          <p className="text-xs font-bold text-stone-800 px-3 py-2 bg-white border-t border-stone-200">
                            {f.etiqueta}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {resultado.completo && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-stone-100 border border-stone-300 rounded-xl p-3">
                  <span className="text-[10px] font-extrabold uppercase text-stone-600 block">
                    Total del Trabajo
                  </span>
                  <span
                    style={{ fontFamily: "'JetBrains Mono', monospace" }}
                    className="text-base font-black text-stone-900"
                  >
                    ${resultado.orden.total.toLocaleString("es-AR")}
                  </span>
                </div>
                <div className="bg-amber-100 border border-amber-400 rounded-xl p-3">
                  <span className="text-[10px] font-extrabold uppercase text-stone-800 block">
                    Saldo Pendiente
                  </span>
                  <span
                    style={{ fontFamily: "'JetBrains Mono', monospace" }}
                    className="text-base font-black text-stone-950"
                  >
                    ${resultado.orden.saldo_pendiente.toLocaleString("es-AR")}
                  </span>
                </div>
              </div>
              )}

              <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
                {resultado.historialToken ? (
                <Link
                  to={`/p/${slug}/historial/${resultado.historialToken}`}
                  className="inline-flex items-center gap-1.5 bg-stone-100 hover:bg-stone-200 border border-stone-300 text-stone-900 font-extrabold text-xs px-4 py-2.5 rounded-xl transition-colors"
                >
                  <History className="w-4 h-4 text-amber-700" />
                  Ver Libreta de Historial
                </Link>
                ) : (
                  <span />
                )}

                {waNumber && (
                  <a
                    href={`https://wa.me/${waNumber}?text=${encodeURIComponent(
                      `Hola ${taller.nombre}, te consulto por mi ${resultado.vehiculo.marca} ${resultado.vehiculo.modelo} (Patente ${resultado.vehiculo.patente}${resultado.orden.id ? ` - Orden #${resultado.orden.id}` : ""}).`,
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 bg-stone-900 hover:bg-stone-800 text-white font-extrabold text-xs px-4 py-2.5 rounded-xl transition-colors"
                  >
                    <MessageCircle className="w-4 h-4 text-amber-400" />
                    Consultar por WhatsApp
                  </a>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      <main className="max-w-5xl mx-auto w-full px-4 sm:px-6 py-8 space-y-6 flex-1">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white border-2 border-stone-300 rounded-2xl p-4 shadow-xs">
            <div className="w-9 h-9 rounded-xl bg-amber-500 border-2 border-stone-900 text-stone-950 flex items-center justify-center mb-2.5">
              <MapPin className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-black text-stone-900 mb-0.5">
              Dónde Estamos
            </h3>
            <p className="text-xs sm:text-sm font-medium text-stone-600 mb-2">
              {taller.direccion || "Consultanos nuestra dirección por WhatsApp"}
            </p>
            {mapsUrl && (
              <a
                href={mapsUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-extrabold text-amber-700 hover:text-amber-800"
              >
                Abrir en Google Maps <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>

          <div className="bg-white border-2 border-stone-300 rounded-2xl p-4 shadow-xs">
            <div className="w-9 h-9 rounded-xl bg-amber-500 border-2 border-stone-900 text-stone-950 flex items-center justify-center mb-2.5">
              <Clock className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-black text-stone-900 mb-0.5">
              Horarios de Atención
            </h3>
            <p className="text-xs sm:text-sm font-medium text-stone-600 leading-relaxed">
              {taller.horarios ||
                "Lunes a Viernes de 8:00 a 12:30 y 15:30 a 19:30 hs."}
            </p>
          </div>

          <div className="bg-white border-2 border-stone-300 rounded-2xl p-4 shadow-xs">
            <div className="w-9 h-9 rounded-xl bg-amber-500 border-2 border-stone-900 text-stone-950 flex items-center justify-center mb-2.5">
              <Phone className="w-4 h-4" />
            </div>
            <h3 className="text-sm font-black text-stone-900 mb-0.5">
              Turnos y Presupuestos
            </h3>
            <p className="text-xs sm:text-sm font-medium text-stone-600 mb-2">
              {taller.telefono || "Atención directa con el taller"}
            </p>
            {waTurnoUrl && (
              <a
                href={waTurnoUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-extrabold text-amber-700 hover:text-amber-800"
              >
                Escribir por WhatsApp <ExternalLink className="w-3.5 h-3.5" />
              </a>
            )}
          </div>
        </div>

        {Array.isArray(taller.novedades) && taller.novedades.length > 0 && (
          <section aria-label="Novedades" className="space-y-3">
            <h2 className="text-base sm:text-lg font-black text-stone-900">Novedades</h2>
            <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {taller.novedades.map((n) => (
                <li key={n.id} className="bg-white border-2 border-stone-300 rounded-2xl overflow-hidden shadow-xs">
                  <img src={n.imagen_url} alt={n.titulo || "Novedad del taller"} loading="lazy" className="w-full h-auto object-cover" />
                  {n.titulo && <p className="px-3 py-2 text-sm font-bold text-stone-800">{n.titulo}</p>}
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-white border-2 border-stone-300 rounded-2xl p-5 shadow-xs">
            <div className="flex items-center gap-2 mb-3.5">
              <ShieldCheck className="w-5 h-5 text-amber-700" />
              <h3 className="text-sm sm:text-base font-black text-stone-900">
                Servicios y Especialidades
              </h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {serviciosLista.map((srv, index) => (
                <div
                  key={index}
                  className="flex items-start gap-2 bg-stone-100 border border-stone-300 rounded-xl p-2.5"
                >
                  <CheckCircle2 className="w-4 h-4 text-amber-700 flex-shrink-0 mt-0.5" />
                  <span className="text-xs font-bold text-stone-800">
                    {srv}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border-2 border-stone-300 rounded-2xl p-5 shadow-xs">
            <div className="flex items-center gap-2 mb-3.5">
              <HelpCircle className="w-5 h-5 text-amber-700" />
              <h3 className="text-sm sm:text-base font-black text-stone-900">
                Preguntas Frecuentes
              </h3>
            </div>
            <div className="space-y-3 text-xs sm:text-sm">
              <div>
                <h4 className="font-extrabold text-stone-900">
                  ¿Cómo sé cuándo está listo mi vehículo?
                </h4>
                <p className="text-xs font-medium text-stone-600 mt-0.5">
                  Podés consultar tu patente en esta misma página las 24 hs o
                  recibir nuestro aviso directo por WhatsApp apenas finalice el
                  trabajo.
                </p>
              </div>
              <div className="border-t border-stone-200 pt-2.5">
                <h4 className="font-extrabold text-stone-900">
                  ¿Se realizan presupuestos previos?
                </h4>
                <p className="text-xs font-medium text-stone-600 mt-0.5">
                  Sí, revisamos la falla, detallamos mano de obra y repuestos en
                  tu orden digital y avanzamos con tu confirmación.
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="bg-stone-900 text-stone-400 py-5 px-4 text-center text-xs border-t-2 border-stone-800">
        <p className="font-bold text-stone-200">
          {taller.nombre} · Todos los derechos reservados
        </p>
        <p className="mt-1 text-stone-400">
          Gestión y seguimiento digital impulsado por{" "}
          <span className="text-amber-400 font-extrabold">GestoCar</span>
        </p>
      </footer>

      <div className="fixed bottom-5 right-5 z-50">
        {chatOpen ? (
          <div className="bg-white border-2 border-stone-300 rounded-2xl shadow-2xl w-80 sm:w-96 flex flex-col overflow-hidden mb-2">
            <div className="bg-stone-900 p-3.5 text-white flex justify-between items-center">
              <div>
                <h4 className="font-black text-sm leading-tight">
                  Asistente Virtual del Taller
                </h4>
                <span className="text-[11px] text-amber-300 flex items-center gap-1 mt-0.5 font-bold">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
                  En línea las 24 hs
                </span>
              </div>
              <button
                type="button"
                onClick={() => setChatOpen(false)}
                className="text-stone-300 hover:text-white text-sm font-bold px-2 py-1 cursor-pointer"
              >
                ✕
              </button>
            </div>

            <div className="p-3.5 h-60 overflow-y-auto space-y-2.5 bg-stone-100 text-xs font-medium">
              {chatHistory.map((msg, i) => (
                <div
                  key={i}
                  className={`p-3 rounded-xl max-w-[85%] leading-relaxed whitespace-pre-line ${
                    msg.from === "bot"
                      ? "bg-white border border-stone-300 text-stone-800 mr-auto"
                      : "bg-stone-900 text-white ml-auto"
                  }`}
                >
                  {msg.text}
                </div>
              ))}
              {botLoading && (
                <div className="bg-white border border-stone-300 text-stone-600 p-2.5 rounded-xl text-xs w-28">
                  Consultando...
                </div>
              )}
            </div>

            <form
              onSubmit={handleSendChat}
              className="p-2 border-t border-stone-200 bg-white flex gap-2"
            >
              <input
                type="text"
                value={chatMessage}
                onChange={(e) => setChatMessage(e.target.value)}
                placeholder="Escribí tu patente..."
                className="flex-1 bg-stone-100 border border-stone-300 rounded-xl px-3 py-2 text-xs font-bold text-stone-900 outline-none focus:border-amber-600"
              />
              <button
                type="submit"
                disabled={botLoading}
                className="bg-stone-900 hover:bg-stone-800 text-white px-3.5 py-2 rounded-xl text-xs font-extrabold cursor-pointer"
              >
                Enviar
              </button>
            </form>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setChatOpen(true)}
            className="bg-stone-900 hover:bg-stone-800 text-white border-2 border-amber-500 font-extrabold px-4 py-3 rounded-full shadow-lg flex items-center gap-2 transition-transform hover:scale-105 cursor-pointer"
            title="Consultar por Asistente Virtual"
          >
            <MessageSquare className="w-4 h-4 text-amber-400" />
            <span className="text-xs">Consultar Estado</span>
          </button>
        )}
      </div>
    </div>
  );
}
