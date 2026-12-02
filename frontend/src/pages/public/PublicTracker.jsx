import { useState, useEffect } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { apiFetch } from "../../api/client";
import TallerLitoral from "../clientes/TallerLitoral";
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
} from "lucide-react";

const ESTADOS_ORDEN = [
  { key: "INGRESADO", label: "Recibido" },
  { key: "EN_DIAGNOSTICO", label: "Diagnóstico" },
  { key: "ESPERANDO_REPUESTO", label: "Repuestos" },
  { key: "EN_REPARACION", label: "En Taller" },
  { key: "LISTO", label: "Listo" },
];

function resolverPaginaMedida(slug) {
  if (!slug) return null;
  const s = slug.toLowerCase();
  if (s.includes("litoral") || s.includes("diego")) {
    return TallerLitoral;
  }
  return null;
}

export default function PublicTracker() {
  const { slug } = useParams();
  const [searchParams] = useSearchParams();

  const PaginaEspecializada = resolverPaginaMedida(slug);
  if (PaginaEspecializada) {
    return <PaginaEspecializada />;
  }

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
        setTaller(res.data);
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

  const handleBuscarPatente = async (e) => {
    e.preventDefault();
    const cleanPatente = patente.trim().toUpperCase().replace(/\s+/g, "");
    if (!cleanPatente) return;

    setBuscando(true);
    setErrorBusqueda(null);
    setResultado(null);

    try {
      const res = await apiFetch(`/public/${slug}/patente/${cleanPatente}`);
      const raw = res.data || {};
      const vehiculo = raw.vehiculo || {
        patente: raw.patente || cleanPatente,
        marca: raw.marca || "",
        modelo: raw.modelo || "",
      };
      const ordenObj = raw.orden || raw;

      setResultado({
        vehiculo,
        orden: {
          id: ordenObj.id || ordenObj.orden_id,
          estado: ordenObj.estado || "INGRESADO",
          falla_declarada: ordenObj.falla_declarada || "En revisión técnica",
          trabajos: ordenObj.trabajos || ordenObj.trabajos_realizados || [],
          total: Number(ordenObj.total ?? ordenObj.total_final ?? 0),
          total_pagado: Number(ordenObj.total_pagado ?? 0),
          saldo_pendiente: Number(ordenObj.saldo_pendiente ?? 0),
        },
      });
    } catch (err) {
      setErrorBusqueda(
        err.message ||
          "No encontramos una orden activa o reciente para esa patente en este taller.",
      );
    } finally {
      setBuscando(false);
    }
  };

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
        <div className="text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-amber-500 border-2 border-stone-900 text-stone-950 flex items-center justify-center mx-auto animate-pulse">
            <Wrench className="w-6 h-6" />
          </div>
          <p className="text-sm font-bold text-stone-700">
            Cargando portal del taller...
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
        <div className="max-w-md w-full bg-white border-2 border-stone-300 rounded-2xl p-8 text-center shadow-sm">
          <AlertCircle className="w-12 h-12 text-red-600 mx-auto mb-3" />
          <h1 className="text-xl font-black text-stone-900 mb-2">
            Portal no disponible
          </h1>
          <p className="text-sm font-semibold text-stone-600">{errorTaller}</p>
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
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {taller.logo_url ? (
              <img
                src={taller.logo_url}
                alt={taller.nombre}
                className="w-11 h-11 rounded-xl object-cover border-2 border-stone-900 bg-white"
              />
            ) : (
              <div className="w-11 h-11 rounded-xl bg-amber-500 border-2 border-stone-900 text-stone-950 flex items-center justify-center font-black shadow-xs">
                <Wrench className="w-6 h-6" />
              </div>
            )}
            <div>
              <h1 className="text-lg sm:text-xl font-black tracking-tight text-stone-900 leading-tight">
                {taller.nombre}
              </h1>
              <span className="text-xs text-stone-600 font-bold">
                Portal Oficial de Atención y Seguimiento
              </span>
            </div>
          </div>

          {waTurnoUrl && (
            <a
              href={waTurnoUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 bg-stone-900 hover:bg-stone-800 text-white font-extrabold text-xs sm:text-sm px-4 py-2.5 rounded-xl transition-colors shadow-xs"
            >
              <MessageCircle className="w-4 h-4 text-amber-400" />
              Pedir Turno por WhatsApp
            </a>
          )}
        </div>
      </header>

      <section className="bg-stone-100 border-b-2 border-stone-300 pt-10 pb-14 px-4 sm:px-6">
        <div className="max-w-3xl mx-auto text-center">
          <span className="inline-flex items-center gap-1.5 bg-amber-100 border border-amber-400 text-stone-900 text-xs font-extrabold px-3 py-1 rounded-full mb-4">
            <Sparkles className="w-3.5 h-3.5 text-amber-700" />
            Seguimiento en Tiempo Real
          </span>
          <h2 className="text-2xl sm:text-4xl font-black tracking-tight text-stone-900 leading-tight mb-3">
            Consultá el estado de tu vehículo al instante
          </h2>
          <p className="text-sm sm:text-base text-stone-600 font-semibold max-w-xl mx-auto mb-8 leading-relaxed">
            Ingresá la patente de tu auto para ver en qué etapa se encuentra el
            trabajo, el detalle de repuestos y el presupuesto actualizado.
          </p>

          <form
            onSubmit={handleBuscarPatente}
            className="max-w-xl mx-auto bg-white border-2 border-stone-300 p-2 rounded-2xl shadow-lg flex flex-col sm:flex-row gap-2"
          >
            <div className="relative flex-1 flex items-center">
              <Car className="w-5 h-5 text-stone-400 ml-3.5 flex-shrink-0" />
              <input
                type="text"
                value={patente}
                onChange={(e) => setPatente(e.target.value.toUpperCase())}
                placeholder="INGRESÁ TU PATENTE (EJ: AA123BB)"
                style={{ fontFamily: "'JetBrains Mono', monospace" }}
                className="w-full px-3 py-3 text-base sm:text-lg font-extrabold tracking-widest text-stone-900 placeholder:text-stone-400 placeholder:font-sans placeholder:text-xs placeholder:tracking-normal outline-none uppercase"
              />
            </div>
            <button
              type="submit"
              disabled={buscando}
              className="bg-stone-900 hover:bg-stone-800 disabled:opacity-60 text-white font-extrabold text-sm px-6 py-3.5 rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <Search className="w-4 h-4 text-amber-400" />
              {buscando ? "Buscando..." : "Consultar Estado"}
            </button>
          </form>

          {errorBusqueda && (
            <div className="max-w-xl mx-auto mt-4 bg-red-100 border border-red-400 text-red-900 font-bold px-4 py-3 rounded-xl text-xs sm:text-sm flex items-center justify-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{errorBusqueda}</span>
            </div>
          )}
        </div>
      </section>

      {resultado && (
        <section className="max-w-3xl mx-auto w-full px-4 sm:px-6 mt-8 mb-6">
          <div className="bg-white border-2 border-stone-300 rounded-2xl shadow-lg overflow-hidden">
            <div className="bg-stone-900 text-white px-6 py-5 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2.5 mb-1">
                  <span
                    style={{ fontFamily: "'JetBrains Mono', monospace" }}
                    className="bg-amber-500 border border-stone-950 text-stone-950 font-black text-sm px-3 py-1 rounded-lg tracking-wider"
                  >
                    {resultado.vehiculo.patente}
                  </span>
                  <span className="text-xs font-bold text-stone-400">
                    Orden #{resultado.orden.id}
                  </span>
                </div>
                <h3 className="text-lg sm:text-xl font-black text-white">
                  {resultado.vehiculo.marca} {resultado.vehiculo.modelo}
                </h3>
              </div>

              <div className="text-left sm:text-right">
                <span className="text-[11px] uppercase tracking-wider text-stone-400 block font-bold">
                  Estado Actual
                </span>
                <span className="inline-flex items-center gap-1.5 bg-amber-500/20 border border-amber-400/40 text-amber-300 font-extrabold text-xs px-3 py-1.5 rounded-lg mt-1">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {resultado.orden.estado.replace(/_/g, " ")}
                </span>
              </div>
            </div>

            <div className="p-6 space-y-6">
              {resultado.orden.estado !== "ENTREGADO" && estadoIndex >= 0 && (
                <div>
                  <span className="text-xs font-extrabold uppercase tracking-wider text-stone-500 block mb-3">
                    Progreso de la reparación
                  </span>
                  <div className="grid grid-cols-5 gap-1.5">
                    {ESTADOS_ORDEN.map((step, idx) => {
                      const completado = idx <= estadoIndex;
                      return (
                        <div key={step.key} className="space-y-1.5">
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

              <div className="bg-stone-100 border border-stone-300 rounded-xl p-4">
                <span className="text-xs font-extrabold uppercase tracking-wider text-stone-600 flex items-center gap-1.5 mb-1">
                  <FileText className="w-3.5 h-3.5 text-amber-700" />
                  Trabajo Solicitado
                </span>
                <p className="text-sm font-semibold text-stone-800 leading-relaxed">
                  {resultado.orden.falla_declarada}
                </p>
              </div>

              {resultado.orden.trabajos?.length > 0 && (
                <div>
                  <span className="text-xs font-extrabold uppercase tracking-wider text-stone-600 block mb-2.5">
                    Detalle de Repuestos e Insumos
                  </span>
                  <div className="border border-stone-300 rounded-xl divide-y divide-stone-200">
                    {resultado.orden.trabajos.map((item, i) => (
                      <div
                        key={i}
                        className="px-4 py-2.5 flex items-center justify-between text-xs sm:text-sm"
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                <div className="bg-stone-100 border border-stone-300 rounded-xl p-3.5">
                  <span className="text-[11px] font-extrabold uppercase text-stone-600 block">
                    Total del Trabajo
                  </span>
                  <span
                    style={{ fontFamily: "'JetBrains Mono', monospace" }}
                    className="text-lg font-black text-stone-900"
                  >
                    ${resultado.orden.total.toLocaleString("es-AR")}
                  </span>
                </div>
                <div className="bg-amber-100 border border-amber-400 rounded-xl p-3.5">
                  <span className="text-[11px] font-extrabold uppercase text-stone-800 block">
                    Saldo Pendiente
                  </span>
                  <span
                    style={{ fontFamily: "'JetBrains Mono', monospace" }}
                    className="text-lg font-black text-stone-950"
                  >
                    ${resultado.orden.saldo_pendiente.toLocaleString("es-AR")}
                  </span>
                </div>
              </div>

              {waNumber && (
                <div className="pt-2 flex justify-end">
                  <a
                    href={`https://wa.me/${waNumber}?text=${encodeURIComponent(
                      `Hola ${taller.nombre}, te consulto por mi ${resultado.vehiculo.marca} ${resultado.vehiculo.modelo} (Patente ${resultado.vehiculo.patente} - Orden #${resultado.orden.id}).`,
                    )}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 bg-stone-900 hover:bg-stone-800 text-white font-extrabold text-xs sm:text-sm px-5 py-3 rounded-xl transition-colors"
                  >
                    <MessageCircle className="w-4 h-4 text-amber-400" />
                    Consultar sobre esta orden por WhatsApp
                  </a>
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      <main className="max-w-5xl mx-auto w-full px-4 sm:px-6 py-10 space-y-10 flex-1">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white border-2 border-stone-300 rounded-2xl p-5 shadow-xs">
            <div className="w-10 h-10 rounded-xl bg-amber-500 border-2 border-stone-900 text-stone-950 flex items-center justify-center mb-3">
              <MapPin className="w-5 h-5" />
            </div>
            <h3 className="text-sm font-black text-stone-900 mb-1">
              Dónde Estamos
            </h3>
            <p className="text-sm font-medium text-stone-600 mb-3">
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

          <div className="bg-white border-2 border-stone-300 rounded-2xl p-5 shadow-xs">
            <div className="w-10 h-10 rounded-xl bg-amber-500 border-2 border-stone-900 text-stone-950 flex items-center justify-center mb-3">
              <Clock className="w-5 h-5" />
            </div>
            <h3 className="text-sm font-black text-stone-900 mb-1">
              Horarios de Atención
            </h3>
            <p className="text-sm font-medium text-stone-600 leading-relaxed">
              {taller.horarios ||
                "Lunes a Viernes de 8:00 a 12:30 y 15:30 a 19:30 hs."}
            </p>
          </div>

          <div className="bg-white border-2 border-stone-300 rounded-2xl p-5 shadow-xs">
            <div className="w-10 h-10 rounded-xl bg-amber-500 border-2 border-stone-900 text-stone-950 flex items-center justify-center mb-3">
              <Phone className="w-5 h-5" />
            </div>
            <h3 className="text-sm font-black text-stone-900 mb-1">
              Turnos y Presupuestos
            </h3>
            <p className="text-sm font-medium text-stone-600 mb-3">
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

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-white border-2 border-stone-300 rounded-2xl p-6 shadow-xs">
            <div className="flex items-center gap-2.5 mb-4">
              <ShieldCheck className="w-5 h-5 text-amber-700" />
              <h3 className="text-base font-black text-stone-900">
                Servicios y Especialidades
              </h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {serviciosLista.map((srv, index) => (
                <div
                  key={index}
                  className="flex items-start gap-2.5 bg-stone-100 border border-stone-300 rounded-xl p-3"
                >
                  <CheckCircle2 className="w-4 h-4 text-amber-700 flex-shrink-0 mt-0.5" />
                  <span className="text-xs sm:text-sm font-bold text-stone-800">
                    {srv}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white border-2 border-stone-300 rounded-2xl p-6 shadow-xs">
            <div className="flex items-center gap-2.5 mb-4">
              <HelpCircle className="w-5 h-5 text-amber-700" />
              <h3 className="text-base font-black text-stone-900">
                Preguntas Frecuentes
              </h3>
            </div>
            <div className="space-y-3.5 text-sm">
              <div>
                <h4 className="font-extrabold text-stone-900">
                  ¿Cómo sé cuándo está listo mi vehículo?
                </h4>
                <p className="text-xs sm:text-sm font-medium text-stone-600 mt-0.5">
                  Podés consultar tu patente en esta misma página las 24 hs o
                  recibir nuestro aviso directo por WhatsApp apenas finalice el
                  trabajo.
                </p>
              </div>
              <div className="border-t border-stone-200 pt-3">
                <h4 className="font-extrabold text-stone-900">
                  ¿Se realizan presupuestos previos?
                </h4>
                <p className="text-xs sm:text-sm font-medium text-stone-600 mt-0.5">
                  Sí, revisamos la falla, detallamos mano de obra y repuestos en
                  tu orden digital y avanzamos con tu confirmación.
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>

      <footer className="bg-stone-900 text-stone-400 py-6 px-4 text-center text-xs border-t-2 border-stone-800">
        <p className="font-bold text-stone-200">
          {taller.nombre} · Todos los derechos reservados
        </p>
        <p className="mt-1 text-stone-400">
          Gestión y seguimiento digital impulsado por{" "}
          <span className="text-amber-400 font-extrabold">GestorCar</span>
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
            className="bg-stone-900 hover:bg-stone-800 text-white border-2 border-amber-500 font-extrabold px-4 py-3.5 rounded-full shadow-lg flex items-center gap-2 transition-transform hover:scale-105 cursor-pointer"
            title="Consultar por Asistente Virtual"
          >
            <MessageSquare className="w-5 h-5 text-amber-400" />
            <span className="text-xs">Consultar Estado</span>
          </button>
        )}
      </div>
    </div>
  );
}
