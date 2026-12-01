import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Wrench,
  Search,
  MapPin,
  Clock,
  Phone,
  MessageCircle,
  ShieldCheck,
  Gauge,
  Calendar,
  Send,
  ArrowUpRight,
} from "lucide-react";

const TALLER = {
  nombre: "Taller Integral del Litoral",
  dueno: "Diego Albornoz",
  slug: "taller-integral-litoral",
  direccion: "Bv. Sarmiento 640, Nogoyá, Entre Ríos",
  horarios: "Lun a Vie 8:00 a 12:30 y 15:30 a 19:30",
  telefonoDisplay: "3435 478-920",
  whatsappNum: "5493435478920",
};

const SERVICIOS_PUNTUALES = [
  {
    titulo: "Service integral y fluidos",
    detalle:
      "Cambio de aceite, filtros, control de niveles y revisión preventiva por kilometraje.",
  },
  {
    titulo: "Frenos, tren delantero y suspensión",
    detalle:
      "Pastillas, discos, amortiguadores, rótulas y revisión de ruidos o vibraciones.",
  },
  {
    titulo: "Diagnóstico y puesta a punto",
    detalle:
      "Escaneo, detección de fallas, correas y preparación del vehículo antes de viajar.",
  },
];

export default function TallerLitoral() {
  const [patenteConsulta, setPatenteConsulta] = useState("");
  const [turno, setTurno] = useState({
    cliente: "",
    patente: "",
    servicio: "Service integral y fluidos",
    franja: "Mañana (8:00 a 12:30)",
    notas: "",
  });
  const [avisoTurno, setAvisoTurno] = useState(null);

  const handleConsultarPatente = (e) => {
    e.preventDefault();
    const limpia = patenteConsulta.trim().toUpperCase().replace(/\s+/g, "");
    if (!limpia) return;
    window.open(
      `/p/${TALLER.slug}?patente=${encodeURIComponent(limpia)}`,
      "_blank",
      "noopener,noreferrer",
    );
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

  return (
    <div className="min-h-screen bg-stone-200 text-stone-900">
      {/* Encabezado del taller */}
      <header className="bg-white border-b-2 border-stone-300 sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 bg-amber-500 border-2 border-stone-900 rounded-xl flex items-center justify-center shrink-0">
              <Wrench className="w-5 h-5 text-stone-950" />
            </div>
            <div className="truncate">
              <span className="font-black text-stone-900 text-base block leading-none truncate">
                {TALLER.nombre}
              </span>
              <span className="text-[11px] font-bold text-stone-500 block">
                Portal a medida · {TALLER.dueno}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <a
              href="#pedir-turno"
              className="bg-stone-900 hover:bg-stone-800 text-white text-xs font-extrabold px-4 py-2 rounded-xl transition"
            >
              Pedir turno
            </a>
            <Link
              to="/login"
              className="hidden sm:inline-flex items-center px-3 py-2 rounded-xl border-2 border-stone-300 bg-stone-100 hover:bg-stone-200 text-xs font-extrabold text-stone-800 transition"
            >
              Panel
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-8 space-y-8">
        {/* Hero + Consulta de patente */}
        <section className="bg-white border-2 border-stone-300 rounded-2xl p-6 sm:p-8 shadow-xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-7 space-y-4">
            <div className="inline-flex items-center gap-2 bg-amber-100 border border-amber-400 text-stone-900 px-3 py-1 rounded-full text-xs font-extrabold">
              <ShieldCheck className="w-3.5 h-3.5 text-amber-700" />
              Atención personalizada y seguimiento por patente
            </div>

            <h1 className="text-3xl sm:text-4xl font-black text-stone-900 tracking-tight leading-tight">
              Mecánica clara, presupuesto ordenado y aviso cuando tu auto está
              listo
            </h1>

            <p className="text-sm sm:text-base font-semibold text-stone-600 leading-relaxed">
              Consultá el estado de tu vehículo con la patente o reservá un
              turno directo con el taller en {TALLER.direccion}.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 text-xs font-bold text-stone-700">
              <div className="bg-stone-100 border border-stone-300 rounded-xl p-3 flex items-center gap-2">
                <Clock className="w-4 h-4 text-amber-600 shrink-0" />
                <span>{TALLER.horarios}</span>
              </div>
              <div className="bg-stone-100 border border-stone-300 rounded-xl p-3 flex items-center gap-2">
                <Phone className="w-4 h-4 text-amber-600 shrink-0" />
                <span>WhatsApp: {TALLER.telefonoDisplay}</span>
              </div>
            </div>
          </div>

          {/* Buscador de patente pedido a medida */}
          <div className="lg:col-span-5 bg-stone-100 border-2 border-stone-300 rounded-2xl p-5 space-y-4">
            <div className="flex items-center gap-2">
              <Gauge className="w-5 h-5 text-amber-600" />
              <h2 className="text-base font-black text-stone-900">
                ¿Cómo viene tu vehículo?
              </h2>
            </div>
            <p className="text-xs font-semibold text-stone-600">
              Ingresá la patente para abrir el seguimiento del taller.
            </p>

            <form onSubmit={handleConsultarPatente} className="space-y-3">
              <div className="relative">
                <input
                  type="text"
                  value={patenteConsulta}
                  onChange={(e) =>
                    setPatenteConsulta(e.target.value.toUpperCase())
                  }
                  placeholder="Ej: AB318CD"
                  maxLength={10}
                  className="w-full bg-white border-2 border-stone-300 rounded-xl px-4 py-3 pl-11 text-sm font-mono font-black uppercase focus:outline-none focus:border-amber-600"
                />
                <Search className="w-4 h-4 text-stone-500 absolute left-4 top-3.5" />
              </div>
              <button
                type="submit"
                className="w-full bg-stone-900 hover:bg-stone-800 text-white font-extrabold text-xs sm:text-sm py-3 rounded-xl transition flex items-center justify-center gap-2 cursor-pointer"
              >
                Consultar patente
                <ArrowUpRight className="w-4 h-4 text-amber-400" />
              </button>
            </form>
          </div>
        </section>

        {/* Servicios pedidos a medida */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {SERVICIOS_PUNTUALES.map((s) => (
            <div
              key={s.titulo}
              className="bg-white border-2 border-stone-300 rounded-2xl p-6 shadow-sm space-y-2.5"
            >
              <div className="w-10 h-10 bg-amber-500 border-2 border-stone-900 rounded-xl flex items-center justify-center">
                <Wrench className="w-5 h-5 text-stone-950" />
              </div>
              <h2 className="text-base font-black text-stone-900">
                {s.titulo}
              </h2>
              <p className="text-xs sm:text-sm font-medium text-stone-600 leading-relaxed">
                {s.detalle}
              </p>
            </div>
          ))}
        </section>

        {/* Pedido de turno a medida */}
        <section
          id="pedir-turno"
          className="bg-white border-2 border-stone-300 rounded-2xl p-6 sm:p-8 shadow-xl grid grid-cols-1 lg:grid-cols-12 gap-8"
        >
          <div className="lg:col-span-5 space-y-4">
            <div className="w-11 h-11 bg-amber-500 border-2 border-stone-900 rounded-xl flex items-center justify-center">
              <Calendar className="w-5 h-5 text-stone-950" />
            </div>
            <h2 className="text-2xl font-black text-stone-900 tracking-tight">
              Reservá tu turno por WhatsApp
            </h2>
            <p className="text-sm font-semibold text-stone-600 leading-relaxed">
              Completá los datos del auto y el horario que te quede cómodo para
              coordinar el ingreso al taller.
            </p>
            <div className="bg-stone-100 border border-stone-300 rounded-xl p-4 text-xs font-bold text-stone-700 space-y-1.5">
              <p className="flex items-center gap-2 text-stone-900 font-black">
                <MapPin className="w-4 h-4 text-amber-600 shrink-0" />
                {TALLER.direccion}
              </p>
              <p>{TALLER.horarios}</p>
            </div>
          </div>

          <form
            onSubmit={handlePedirTurno}
            className="lg:col-span-7 bg-stone-100 border-2 border-stone-300 rounded-2xl p-5 space-y-3.5 text-sm"
          >
            {avisoTurno && (
              <div className="bg-amber-100 border border-amber-400 text-stone-900 px-3.5 py-2.5 rounded-xl text-xs font-extrabold">
                {avisoTurno}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-extrabold uppercase text-stone-700 mb-1">
                  Tu nombre *
                </label>
                <input
                  type="text"
                  required
                  value={turno.cliente}
                  onChange={(e) =>
                    setTurno({ ...turno, cliente: e.target.value })
                  }
                  placeholder="Ej: Lucas Fernández"
                  className="w-full bg-white border-2 border-stone-300 rounded-xl px-3.5 py-2 font-semibold focus:outline-none focus:border-amber-600"
                />
              </div>
              <div>
                <label className="block text-xs font-extrabold uppercase text-stone-700 mb-1">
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
                  className="w-full bg-white border-2 border-stone-300 rounded-xl px-3.5 py-2 font-mono font-bold uppercase focus:outline-none focus:border-amber-600"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-extrabold uppercase text-stone-700 mb-1">
                  Servicio
                </label>
                <select
                  value={turno.servicio}
                  onChange={(e) =>
                    setTurno({ ...turno, servicio: e.target.value })
                  }
                  className="w-full bg-white border-2 border-stone-300 rounded-xl px-3.5 py-2 font-bold focus:outline-none focus:border-amber-600"
                >
                  {SERVICIOS_PUNTUALES.map((s) => (
                    <option key={s.titulo} value={s.titulo}>
                      {s.titulo}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-extrabold uppercase text-stone-700 mb-1">
                  Franja horaria
                </label>
                <select
                  value={turno.franja}
                  onChange={(e) =>
                    setTurno({ ...turno, franja: e.target.value })
                  }
                  className="w-full bg-white border-2 border-stone-300 rounded-xl px-3.5 py-2 font-bold focus:outline-none focus:border-amber-600"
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
              <label className="block text-xs font-extrabold uppercase text-stone-700 mb-1">
                Observaciones del vehículo
              </label>
              <textarea
                rows={2}
                value={turno.notas}
                onChange={(e) => setTurno({ ...turno, notas: e.target.value })}
                placeholder="Ej: hace ruido adelante al doblar o toca cambio de aceite..."
                className="w-full bg-white border-2 border-stone-300 rounded-xl px-3.5 py-2 font-semibold focus:outline-none focus:border-amber-600"
              />
            </div>

            <button
              type="submit"
              className="w-full bg-stone-900 hover:bg-stone-800 text-white font-extrabold text-sm py-3 rounded-xl transition flex items-center justify-center gap-2 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              Enviar pedido de turno por WhatsApp
            </button>
          </form>
        </section>
      </main>

      <footer className="bg-stone-900 text-stone-300 border-t-2 border-stone-800 py-6 px-4 sm:px-6 text-xs">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div>
            <span className="font-black text-white">{TALLER.nombre}</span> ·{" "}
            {TALLER.direccion}
          </div>
          <a
            href={`https://wa.me/${TALLER.whatsappNum}`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-amber-400 hover:underline font-extrabold"
          >
            <MessageCircle className="w-4 h-4" />
            WhatsApp {TALLER.telefonoDisplay}
          </a>
        </div>
      </footer>
    </div>
  );
}
