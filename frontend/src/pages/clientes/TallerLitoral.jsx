import { useState, useEffect } from "react";
import { Link, useParams } from "react-router-dom";
import {
  consultarEstadoBasico,
  consultarDetallePorPatente,
  consultarDetallePorToken,
} from "../../api/portalPublico";
import VerificarDetalle from "../../components/public/VerificarDetalle";
import {
  Anchor,
  Search,
  MapPin,
  Clock,
  Phone,
  MessageCircle,
  ShieldCheck,
  Gauge,
  Calendar,
  Send,
  Camera,
  CheckCircle2,
  AlertCircle,
  FileText,
} from "lucide-react";

const TALLER = {
  nombre: "Taller Integral del Litoral",
  lema: "Mecánica integral · Precisión y confianza",
  dueno: "Diego Albornoz",
  slug: "taller-integral-del-litoral",
  direccion: "Bv. Sarmiento 640, Nogoyá, Entre Ríos",
  horarios: "Lun a Vie 8:00 a 12:30 y 15:30 a 19:30",
  telefonoDisplay: "3435 478-920",
  whatsappNum: "5493435478920",
};

const ESTADOS_ORDEN = [
  { key: "INGRESADO", label: "Recibido" },
  { key: "EN_DIAGNOSTICO", label: "Diagnóstico" },
  { key: "ESPERANDO_REPUESTO", label: "Repuestos" },
  { key: "EN_REPARACION", label: "En Taller" },
  { key: "LISTO", label: "Listo" },
];

const SERVICIOS_PUNTUALES = [
  {
    codigo: "01",
    titulo: "Service integral y lubricentro",
    detalle:
      "Aceites sintéticos y semisintéticos, filtros originales, control de fluidos y planilla de kilometraje.",
  },
  {
    codigo: "02",
    titulo: "Frenos, tren delantero y suspensión",
    detalle:
      "Revisión completa de discos, pastillas, amortiguadores, extremos y bujes para andar firme en ciudad y ruta.",
  },
  {
    codigo: "03",
    titulo: "Diagnóstico, inyección y puesta a punto",
    detalle:
      "Escaneo electrónico, medición de parámetros, correas y control previo a viajes largos.",
  },
];

// Reemplazá `imagenUrl` por las fotos reales del taller de Diego cuando las tengas
const GALERIA_TALLER = [
  {
    titulo: "Boxes de trabajo y elevadores",
    epigrafe: "Bahías amplias para atención ordenada y segura",
    badge: "Box Principal",
    imagenUrl:
      "https://images.unsplash.com/photo-1619642751034-765dfdf7c58e?auto=format&fit=crop&w=900&q=80",
  },
  {
    titulo: "Diagnóstico y revisión de tren delantero",
    epigrafe: "Control detallado antes de presupuestar o cambiar piezas",
    badge: "Diagnóstico",
    imagenUrl:
      "https://images.unsplash.com/photo-1487754180451-c456f719a1fc?auto=format&fit=crop&w=900&q=80",
  },
  {
    titulo: "Service preventivo y entrega a tiempo",
    epigrafe: "Seguimiento por patente y aviso claro al finalizar",
    badge: "Entrega",
    imagenUrl:
      "https://images.unsplash.com/photo-1530046339160-ce3e530c7d2f?auto=format&fit=crop&w=900&q=80",
  },
];

export default function TallerLitoral() {
  const { slug, token } = useParams();
  const activeSlug = (slug || TALLER.slug).trim().toLowerCase();

  const [patenteConsulta, setPatenteConsulta] = useState("");
  const [buscandoPatente, setBuscandoPatente] = useState(false);
  const [resultadoPatente, setResultadoPatente] = useState(null);
  const [errorPatente, setErrorPatente] = useState(null);

  const [turno, setTurno] = useState({
    cliente: "",
    patente: "",
    servicio: "Service integral y lubricentro",
    franja: "Mañana (8:00 a 12:30)",
    notas: "",
  });
  const [avisoTurno, setAvisoTurno] = useState(null);

  const handleConsultarPatente = async (e) => {
    e.preventDefault();
    const limpia = patenteConsulta.trim().toUpperCase().replace(/\s+/g, "");
    if (!limpia) return;

    setBuscandoPatente(true);
    setErrorPatente(null);
    setResultadoPatente(null);

    try {
      setResultadoPatente(await consultarEstadoBasico(activeSlug, limpia));
    } catch (err) {
      setErrorPatente(
        err.message ||
          `No encontramos una orden activa o reciente para la patente ${limpia}.`,
      );
    } finally {
      setBuscandoPatente(false);
    }
  };

  // Link único de la orden (/p/:slug/seguimiento/:token): carga el detalle completo directo.
  useEffect(() => {
    if (!token) return undefined;
    let cancelado = false;
    const cargarPorLink = async () => {
      setBuscandoPatente(true);
      setErrorPatente(null);
      setResultadoPatente(null);
      try {
        const detalle = await consultarDetallePorToken(activeSlug, token);
        if (!cancelado) {
          setResultadoPatente(detalle);
          setPatenteConsulta(detalle.vehiculo.patente || "");
        }
      } catch (err) {
        if (!cancelado) {
          setErrorPatente(
            err.message ||
              "Link inválido o vencido. Pedile al taller que te envíe uno nuevo.",
          );
        }
      } finally {
        if (!cancelado) setBuscandoPatente(false);
      }
    };
    cargarPorLink();
    return () => {
      cancelado = true;
    };
  }, [activeSlug, token]);

  // Patente + últimos 4 dígitos del celular: pasa del estado básico al detalle completo.
  const handleVerificarDetalle = async (ultimos4) => {
    const detalle = await consultarDetallePorPatente(
      activeSlug,
      resultadoPatente.vehiculo.patente,
      ultimos4,
    );
    setResultadoPatente(detalle);
  };

  const handlePedirTurno = (e) => {
    e.preventDefault();
    if (!turno.cliente.trim() || !turno.patente.trim()) {
      setAvisoTurno("Completá tu nombre y la patente del vehículo.");
      return;
    }

    const pat = turno.patente.trim().toUpperCase().replace(/\s+/g, "");
    const texto = [
      `Hola ${TALLER.nombre}, soy ${turno.cliente.trim()}.`,
      `Quisiera pedir turno para la patente ${pat}.`,
      `Servicio: ${turno.servicio}`,
      `Preferencia horaria: ${turno.franja}`,
      turno.notas.trim() ? `Detalle: ${turno.notas.trim()}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    setAvisoTurno("Preparamos el mensaje de turno para enviar por WhatsApp.");
    window.open(
      `https://wa.me/${TALLER.whatsappNum}?text=${encodeURIComponent(texto)}`,
      "_blank",
      "noopener,noreferrer",
    );
  };

  const estadoIndex = resultadoPatente
    ? ESTADOS_ORDEN.findIndex(
        (item) => item.key === resultadoPatente.orden.estado,
      )
    : -1;

  return (
    <div
      style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
      className="min-h-screen bg-[#f4f7fb] text-[#0b1d36]"
    >
      {/* Encabezado Azul Marino + Blanco */}
      <header className="bg-[#0b1d36] text-white border-b-4 border-[#1e40af] sticky top-0 z-30 shadow-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-20 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="w-12 h-12 rounded-xl bg-white text-[#0b1d36] border-2 border-[#60a5fa] flex flex-col items-center justify-center shrink-0 shadow-sm">
              <Anchor className="w-5 h-5 text-[#0f294a]" strokeWidth={2.4} />
              <span className="text-[9px] font-black tracking-widest uppercase leading-none mt-0.5 text-[#1e3a8a]">
                TIL
              </span>
            </div>
            <div className="truncate">
              <span
                style={{ fontFamily: "'Fraunces', Georgia, serif" }}
                className="font-bold text-white text-lg sm:text-xl tracking-tight block leading-tight truncate"
              >
                {TALLER.nombre}
              </span>
              <span className="text-[11px] font-semibold text-sky-200 tracking-wide block truncate">
                {TALLER.lema} · {TALLER.dueno}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <a
              href="#pedir-turno"
              className="bg-white hover:bg-sky-50 text-[#0b1d36] font-bold text-xs sm:text-sm px-4 py-2.5 rounded-lg transition shadow-xs"
            >
              Reservar turno
            </a>
            <Link
              to="/login"
              className="hidden sm:inline-flex items-center px-3 py-2.5 rounded-lg border border-sky-300/40 text-sky-100 hover:bg-[#132d52] text-xs font-semibold transition"
            >
              Acceso taller
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-12">
        {/* Hero Azul Marino Profundo con Tarjeta Blanca de Patente */}
        <section className="bg-[#0b1d36] text-white rounded-2xl p-6 sm:p-10 shadow-xl border border-[#1d3b66] grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-5">
            <div className="inline-flex items-center gap-2 bg-white/10 border border-sky-300/30 text-sky-100 px-3.5 py-1 rounded-full text-xs font-semibold tracking-wide">
              <ShieldCheck className="w-4 h-4 text-sky-300" />
              Portal exclusivo de {TALLER.nombre}
            </div>

            <h1
              style={{ fontFamily: "'Fraunces', Georgia, serif" }}
              className="text-3xl sm:text-5xl font-bold text-white leading-[1.12] tracking-tight"
            >
              Tu auto en buenas manos, con trato directo y estado al día
            </h1>

            <p className="text-sm sm:text-base text-sky-100/90 leading-relaxed max-w-xl">
              Consultá cómo viene la reparación con tu patente o coordiná un
              turno en {TALLER.direccion}. Trabajamos con presupuestos claros y
              aviso antes de retirar.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 text-xs text-sky-100">
              <div className="bg-[#11294d] border border-sky-300/20 rounded-xl p-3.5 flex items-center gap-2.5">
                <Clock className="w-4 h-4 text-sky-300 shrink-0" />
                <span>{TALLER.horarios}</span>
              </div>
              <div className="bg-[#11294d] border border-sky-300/20 rounded-xl p-3.5 flex items-center gap-2.5">
                <Phone className="w-4 h-4 text-sky-300 shrink-0" />
                <span>WhatsApp: {TALLER.telefonoDisplay}</span>
              </div>
            </div>
          </div>

          {/* Buscador por patente en blanco sobre azul */}
          <div className="lg:col-span-5 bg-white text-[#0b1d36] rounded-2xl p-6 shadow-2xl border-2 border-sky-200 space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-lg bg-[#0b1d36] text-white flex items-center justify-center">
                <Gauge className="w-5 h-5" />
              </div>
              <div>
                <h2
                  style={{ fontFamily: "'Fraunces', Georgia, serif" }}
                  className="text-lg font-bold text-[#0b1d36] leading-tight"
                >
                  Seguimiento por patente
                </h2>
                <p className="text-xs text-slate-600">
                  Verificá el avance de tu vehículo
                </p>
              </div>
            </div>

            <form onSubmit={handleConsultarPatente} className="space-y-3">
              <div className="relative">
                <input
                  type="text"
                  value={patenteConsulta}
                  onChange={(e) =>
                    setPatenteConsulta(e.target.value.toUpperCase())
                  }
                  placeholder="EJ: AE412KL"
                  maxLength={10}
                  style={{ fontFamily: "'JetBrains Mono', monospace" }}
                  className="w-full bg-[#f4f7fb] border-2 border-[#0b1d36]/25 rounded-xl px-4 py-3 pl-11 text-sm font-bold uppercase text-[#0b1d36] focus:outline-none focus:border-[#0b1d36]"
                />
                <Search className="w-4 h-4 text-[#0b1d36]/60 absolute left-4 top-3.5" />
              </div>
              <button
                type="submit"
                disabled={buscandoPatente}
                className="w-full bg-[#0b1d36] hover:bg-[#132f57] disabled:opacity-60 text-white font-bold text-sm py-3 rounded-xl transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <Search className="w-4 h-4 text-sky-300" />
                {buscandoPatente
                  ? "Consultando..."
                  : "Consultar estado del auto"}
              </button>
            </form>

            {errorPatente && (
              <div className="bg-red-50 border border-red-300 text-red-900 rounded-xl p-3 text-xs font-semibold flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                <span>{errorPatente}</span>
              </div>
            )}
          </div>
        </section>

        {/* Resultado de la patente consultada */}
        {resultadoPatente && (
          <section className="bg-white border-2 border-[#0b1d36]/20 rounded-2xl overflow-hidden shadow-lg">
            <div className="bg-[#0b1d36] text-white px-6 py-4 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <span
                  style={{ fontFamily: "'JetBrains Mono', monospace" }}
                  className="bg-white text-[#0b1d36] font-extrabold text-sm px-3 py-1 rounded-lg tracking-wider"
                >
                  {resultadoPatente.vehiculo.patente}
                </span>
                <div>
                  <h3
                    style={{ fontFamily: "'Fraunces', Georgia, serif" }}
                    className="text-lg font-bold text-white"
                  >
                    {resultadoPatente.vehiculo.marca}{" "}
                    {resultadoPatente.vehiculo.modelo}
                  </h3>
                  {resultadoPatente.orden.id && (
                    <span className="text-xs text-sky-200">
                      Orden #{resultadoPatente.orden.id}
                    </span>
                  )}
                </div>
              </div>

              <span className="inline-flex items-center gap-1.5 bg-sky-400/20 border border-sky-300/40 text-sky-100 font-bold text-xs px-3 py-1.5 rounded-lg">
                <CheckCircle2 className="w-4 h-4 text-sky-300" />
                {resultadoPatente.orden.estado.replace(/_/g, " ")}
              </span>
            </div>

            <div className="p-6 space-y-5">
              {resultadoPatente.vehiculo.foto_url && (
                <div className="w-full h-60 sm:h-72 rounded-xl overflow-hidden border-2 border-[#0b1d36] bg-[#0b1d36] flex items-center justify-center">
                  <img
                    src={resultadoPatente.vehiculo.foto_url}
                    alt={`${resultadoPatente.vehiculo.marca} ${resultadoPatente.vehiculo.modelo} (${resultadoPatente.vehiculo.patente})`}
                    className="w-full h-full object-contain"
                  />
                </div>
              )}

              {resultadoPatente.orden.estado !== "ENTREGADO" &&
                estadoIndex >= 0 && (
                  <div>
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-500 block mb-2.5">
                      Etapa de la reparación
                    </span>
                    <div className="grid grid-cols-5 gap-2">
                      {ESTADOS_ORDEN.map((step, idx) => {
                        const activa = idx <= estadoIndex;
                        return (
                          <div key={step.key} className="space-y-1.5">
                            <div
                              className={`h-2 rounded-full ${
                                activa ? "bg-[#0b1d36]" : "bg-slate-200"
                              }`}
                            />
                            <span
                              className={`block text-[11px] font-bold text-center ${
                                activa ? "text-[#0b1d36]" : "text-slate-400"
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

              {!resultadoPatente.completo && (
                <VerificarDetalle
                  tema="azul"
                  onVerificar={handleVerificarDetalle}
                />
              )}

              {resultadoPatente.completo && (
              <div className="bg-[#f4f7fb] border border-[#0b1d36]/15 rounded-xl p-4">
                <span className="text-xs font-bold uppercase tracking-wider text-[#1e3a8a] flex items-center gap-1.5 mb-1">
                  <FileText className="w-4 h-4" />
                  Trabajo solicitado
                </span>
                <p className="text-sm font-semibold text-[#0b1d36]">
                  {resultadoPatente.orden.falla_declarada}
                </p>
              </div>
              )}

              {resultadoPatente.orden.trabajos?.length > 0 && (
                <div className="border border-slate-200 rounded-xl divide-y divide-slate-100">
                  {resultadoPatente.orden.trabajos.map((item, idx) => (
                    <div
                      key={idx}
                      className="px-4 py-2.5 flex items-center justify-between text-xs sm:text-sm"
                    >
                      <span className="font-semibold text-slate-800">
                        {item.cantidad}x {item.descripcion}
                      </span>
                      <span
                        style={{ fontFamily: "'JetBrains Mono', monospace" }}
                        className="font-bold text-[#0b1d36]"
                      >
                        ${Number(item.subtotal || 0).toLocaleString("es-AR")}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {resultadoPatente.orden.fotos?.length > 0 && (
                <div>
                  <span className="text-xs font-bold uppercase tracking-wider text-[#1e3a8a] block mb-2">
                    Fotos del trabajo ({resultadoPatente.orden.fotos.length})
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {resultadoPatente.orden.fotos.map((f, idx) => (
                      <div
                        key={f.id || idx}
                        className="border border-[#0b1d36]/15 rounded-xl overflow-hidden bg-[#f4f7fb] flex flex-col"
                      >
                        <div className="w-full h-48 sm:h-52 bg-[#0b1d36] flex items-center justify-center">
                          <img
                            src={f.url}
                            alt={f.etiqueta || `Foto ${idx + 1}`}
                            className="w-full h-full object-contain"
                          />
                        </div>
                        {f.etiqueta && (
                          <p className="text-xs font-bold text-[#0b1d36] px-3 py-2 bg-white border-t border-[#0b1d36]/10">
                            {f.etiqueta}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {resultadoPatente.completo && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="bg-[#f4f7fb] border border-[#0b1d36]/15 rounded-xl p-3.5">
                  <span className="text-[11px] font-bold uppercase text-slate-500 block">
                    Total estimado
                  </span>
                  <span
                    style={{ fontFamily: "'JetBrains Mono', monospace" }}
                    className="text-lg font-extrabold text-[#0b1d36]"
                  >
                    ${resultadoPatente.orden.total.toLocaleString("es-AR")}
                  </span>
                </div>
                <div className="bg-[#0b1d36] text-white rounded-xl p-3.5">
                  <span className="text-[11px] font-bold uppercase text-sky-200 block">
                    Saldo pendiente
                  </span>
                  <span
                    style={{ fontFamily: "'JetBrains Mono', monospace" }}
                    className="text-lg font-extrabold text-white"
                  >
                    $
                    {resultadoPatente.orden.saldo_pendiente.toLocaleString(
                      "es-AR",
                    )}
                  </span>
                </div>
              </div>
              )}
            </div>
          </section>
        )}

        {/* Fotos del Taller (Galería Azul + Blanco) */}
        <section className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#1e3a8a]">
                <Camera className="w-4 h-4" />
                Nuestro espacio de trabajo
              </span>
              <h2
                style={{ fontFamily: "'Fraunces', Georgia, serif" }}
                className="text-2xl sm:text-3xl font-bold text-[#0b1d36] mt-0.5"
              >
                Fotos del taller
              </h2>
            </div>
            <p className="text-xs sm:text-sm text-slate-600">
              Instalaciones y puesta a punto en Nogoyá
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {GALERIA_TALLER.map((foto) => (
              <article
                key={foto.titulo}
                className="bg-white border border-[#0b1d36]/15 rounded-2xl overflow-hidden shadow-sm flex flex-col"
              >
                <div className="relative h-52 bg-[#0b1d36] overflow-hidden">
                  <img
                    src={foto.imagenUrl}
                    alt={foto.titulo}
                    className="w-full h-full object-cover"
                    loading="lazy"
                  />
                  <span className="absolute top-3 left-3 bg-[#0b1d36]/90 text-white border border-white/20 text-[11px] font-bold px-2.5 py-1 rounded-md">
                    {foto.badge}
                  </span>
                </div>
                <div className="p-4 space-y-1">
                  <h3
                    style={{ fontFamily: "'Fraunces', Georgia, serif" }}
                    className="font-bold text-base text-[#0b1d36]"
                  >
                    {foto.titulo}
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {foto.epigrafe}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* Servicios destacados */}
        <section className="space-y-5">
          <div>
            <h2
              style={{ fontFamily: "'Fraunces', Georgia, serif" }}
              className="text-2xl sm:text-3xl font-bold text-[#0b1d36]"
            >
              Servicios principales
            </h2>
            <p className="text-sm text-slate-600 mt-0.5">
              Trabajos que realizamos con frecuencia en el taller
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {SERVICIOS_PUNTUALES.map((s) => (
              <div
                key={s.codigo}
                className="bg-white border-t-4 border-[#0b1d36] border-x border-b border-slate-200 rounded-2xl p-6 shadow-xs space-y-3"
              >
                <span
                  style={{ fontFamily: "'JetBrains Mono', monospace" }}
                  className="inline-block text-xs font-bold text-[#0b1d36] bg-[#e8eef7] px-2.5 py-1 rounded-md"
                >
                  SERVICIO {s.codigo}
                </span>
                <h3
                  style={{ fontFamily: "'Fraunces', Georgia, serif" }}
                  className="text-lg font-bold text-[#0b1d36]"
                >
                  {s.titulo}
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  {s.detalle}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Reserva de turno por WhatsApp */}
        <section
          id="pedir-turno"
          className="bg-white border border-[#0b1d36]/15 rounded-2xl p-6 sm:p-8 shadow-md grid grid-cols-1 lg:grid-cols-12 gap-8"
        >
          <div className="lg:col-span-5 space-y-4">
            <div className="w-11 h-11 rounded-xl bg-[#0b1d36] text-white flex items-center justify-center">
              <Calendar className="w-5 h-5" />
            </div>
            <h2
              style={{ fontFamily: "'Fraunces', Georgia, serif" }}
              className="text-2xl sm:text-3xl font-bold text-[#0b1d36] leading-tight"
            >
              Pedí tu turno de forma rápida
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Dejá tus datos y qué necesita el auto; te armamos el mensaje listo
              para enviar al WhatsApp del taller.
            </p>

            <div className="bg-[#f4f7fb] border border-[#0b1d36]/15 rounded-xl p-4 space-y-2 text-xs text-[#0b1d36]">
              <p className="flex items-center gap-2 font-bold">
                <MapPin className="w-4 h-4 text-[#1e3a8a] shrink-0" />
                {TALLER.direccion}
              </p>
              <p className="flex items-center gap-2 font-semibold text-slate-700">
                <CheckCircle2 className="w-4 h-4 text-[#1e3a8a] shrink-0" />
                {TALLER.horarios}
              </p>
            </div>
          </div>

          <form
            onSubmit={handlePedirTurno}
            className="lg:col-span-7 bg-[#f4f7fb] border border-[#0b1d36]/15 rounded-2xl p-5 sm:p-6 space-y-4 text-sm"
          >
            {avisoTurno && (
              <div className="bg-[#0b1d36] text-white px-4 py-2.5 rounded-xl text-xs font-semibold">
                {avisoTurno}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#0b1d36] mb-1">
                  Nombre y apellido *
                </label>
                <input
                  type="text"
                  required
                  value={turno.cliente}
                  onChange={(e) =>
                    setTurno({ ...turno, cliente: e.target.value })
                  }
                  placeholder="Ej: Lucas Fernández"
                  className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-[#0b1d36] focus:outline-none focus:border-[#0b1d36]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#0b1d36] mb-1">
                  Patente *
                </label>
                <input
                  type="text"
                  required
                  value={turno.patente}
                  onChange={(e) =>
                    setTurno({
                      ...turno,
                      patente: e.target.value.toUpperCase(),
                    })
                  }
                  placeholder="Ej: AE412KL"
                  maxLength={10}
                  style={{ fontFamily: "'JetBrains Mono', monospace" }}
                  className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 font-bold uppercase text-[#0b1d36] focus:outline-none focus:border-[#0b1d36]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#0b1d36] mb-1">
                  Servicio
                </label>
                <select
                  value={turno.servicio}
                  onChange={(e) =>
                    setTurno({ ...turno, servicio: e.target.value })
                  }
                  className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 font-semibold text-[#0b1d36] focus:outline-none focus:border-[#0b1d36]"
                >
                  {SERVICIOS_PUNTUALES.map((s) => (
                    <option key={s.codigo} value={s.titulo}>
                      {s.titulo}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-[#0b1d36] mb-1">
                  Horario preferido
                </label>
                <select
                  value={turno.franja}
                  onChange={(e) =>
                    setTurno({ ...turno, franja: e.target.value })
                  }
                  className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 font-semibold text-[#0b1d36] focus:outline-none focus:border-[#0b1d36]"
                >
                  <option value="Mañana (8:00 a 12:30)">
                    Mañana (8:00 a 12:30)
                  </option>
                  <option value="Tarde (15:30 a 19:30)">
                    Tarde (15:30 a 19:30)
                  </option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[#0b1d36] mb-1">
                Comentario sobre el vehículo
              </label>
              <textarea
                rows={2}
                value={turno.notas}
                onChange={(e) => setTurno({ ...turno, notas: e.target.value })}
                placeholder="Ej: toca cambio de aceite y filtros, o ruido en suspensión delantera..."
                className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-[#0b1d36] focus:outline-none focus:border-[#0b1d36]"
              />
            </div>

            <button
              type="submit"
              className="w-full bg-[#0b1d36] hover:bg-[#132f57] text-white font-bold text-sm py-3.5 rounded-xl transition flex items-center justify-center gap-2 cursor-pointer"
            >
              <Send className="w-4 h-4 text-sky-300" />
              Enviar solicitud por WhatsApp
            </button>
          </form>
        </section>
      </main>

      {/* Pie en azul marino y blanco */}
      <footer className="bg-[#0b1d36] text-sky-100 border-t-4 border-[#1e40af] py-7 px-4 sm:px-6 text-xs">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <p
              style={{ fontFamily: "'Fraunces', Georgia, serif" }}
              className="font-bold text-white text-base"
            >
              {TALLER.nombre}
            </p>
            <p className="text-sky-200/80 mt-0.5">
              {TALLER.direccion} · {TALLER.horarios}
            </p>
          </div>
          <a
            href={`https://wa.me/${TALLER.whatsappNum}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-2 bg-white text-[#0b1d36] hover:bg-sky-50 font-bold px-4 py-2 rounded-lg transition"
          >
            <MessageCircle className="w-4 h-4" />
            {TALLER.telefonoDisplay}
          </a>
        </div>
      </footer>
    </div>
  );
}
