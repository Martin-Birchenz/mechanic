import { useState } from "react";
import { Link } from "react-router-dom";
import {
  Wrench,
  ClipboardList,
  FileText,
  DollarSign,
  Package,
  CalendarClock,
  Globe,
  Bot,
  MessageCircle,
  CheckCircle2,
  ArrowRight,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Send,
  LayoutGrid,
  ScanSearch,
} from "lucide-react";

import { EMAIL_CONTACTO } from "../../lib/contacto";

const WHATSAPP_NUM = "5491176850348";
const WHATSAPP_DISPLAY = "+54 9 11 7685-0348";
const IG_USUARIO = "@birchenz_martin_";
const MARCA_DEV = "MB Software";

const buildWaLink = (texto) =>
  `https://wa.me/${WHATSAPP_NUM}?text=${encodeURIComponent(texto)}`;

const PROBLEMAS = [
  {
    titulo: "Llamadas constantes para saber cómo viene el auto",
    detalle:
      "Cada cliente tiene un portal por patente y aviso por WhatsApp al pasar a Listo, reduciendo interrupciones en el taller.",
  },
  {
    titulo: "Presupuestos que quedan en el aire o se cobran tarde",
    detalle:
      "Cotizá mano de obra y repuestos estimados sin tocar el stock y pasalos a Orden de Trabajo en un clic cuando aprueben.",
  },
  {
    titulo: "Señas, gastos y vencimientos anotados en papeles sueltos",
    detalle:
      "Registrá señas, cobros y egresos en la caja diaria y agendá próximos services con recordatorio listo para enviar.",
  },
];

const FUNCIONALIDADES = [
  {
    icon: ClipboardList,
    nombre: "Tablero de Órdenes de Trabajo",
    desc: "Seguimiento por estados desde el ingreso hasta la entrega, con mano de obra, repuestos, señas y saldo pendiente.",
    beneficio:
      "Sabés al instante qué auto está en cada etapa y cuánto falta cobrar.",
  },
  {
    icon: FileText,
    nombre: "Presupuestos Previos en 1 Clic",
    desc: "Armá presupuestos con validez en días, imprimilos o mandalos por WhatsApp y convertilos a O.T. al aprobarse.",
    beneficio:
      "Cero reescritura de datos cuando el cliente confirma el arreglo.",
  },
  {
    icon: DollarSign,
    nombre: "Caja Diaria, Señas y Métricas",
    desc: "Control de ingresos del día, efectivo en caja, egresos operativos y balance neto mensual del taller.",
    beneficio:
      "Claridad real entre lo que entra, lo que se gasta y lo que queda.",
  },
  {
    icon: Package,
    nombre: "Stock de Repuestos y Fichas de Autos",
    desc: "Inventario con alertas de stock mínimo, historial clínico por patente, PDF limpio y enlace público de historial.",
    beneficio:
      "Evitá quedarte sin insumos clave y entregá historial ordenado al cliente.",
  },
  {
    icon: CalendarClock,
    nombre: "Próximo Service y Portal Público",
    desc: "Agenda de mantenimientos futuros con aviso por WhatsApp y página pública configurada por el taller.",
    beneficio:
      "Fidelizá clientes y mostrá horarios, ubicación y servicios en un link.",
  },
  {
    icon: Bot,
    nombre: "Chatbot IA en WhatsApp (Opcional)",
    desc: "Asistente conversacional conectado al WhatsApp del taller para responder consultas frecuentes y estados por patente.",
    beneficio: "Atención continua sin frenar el trabajo de los mecánicos.",
  },
];

const FAQS = [
  {
    q: "¿Cómo funciona?",
    a: "Cada taller opera en su propio espacio en la nube desde navegador en PC o celular, con tablero de órdenes, presupuestos, caja, stock, recordatorios y portal público por patente.",
  },
  {
    q: "¿Qué necesito para comenzar?",
    a: "Solo conexión a internet, un dispositivo (celular, tablet o computadora) y los datos básicos de tu taller para configurar el panel y el portal.",
  },
  {
    q: "¿Puedo acceder desde el celular?",
    a: "Sí. Las vistas de administración, caja, presupuestos, órdenes y portal público están adaptadas para usarse desde el teléfono en el día a día.",
  },
  {
    q: "¿Cómo se implementa?",
    a: "Creamos el entorno de tu taller, configuramos datos y servicios iniciales, y te acompañamos en la puesta en marcha para que empieces a cargar autos sin fricciones.",
  },
  {
    q: "¿Qué soporte ofrecen?",
    a: "Soporte directo por WhatsApp y correo con MB Software para resolver dudas, incidencias de uso y ajustes de configuración del taller.",
  },
  {
    q: "¿Cuánto cuesta?",
    a: "Varía según el tamaño del taller, la implementación inicial y si sumás adicionales como Chatbot IA en WhatsApp, dominio propio o módulos a medida. Se cotiza de forma clara antes de arrancar.",
  },
  {
    q: "¿Puedo solicitar una demostración?",
    a: "Sí. Podés pedir una demo guiada por WhatsApp o desde el formulario de esta página para ver el sistema en funcionamiento.",
  },
];

export default function LandingComercial() {
  const [form, setForm] = useState({
    nombre: "",
    taller: "",
    ciudad: "",
    mensaje: "",
  });
  const [enviadoMsg, setEnviadoMsg] = useState(null);

  const handleFormSubmit = (e) => {
    e.preventDefault();
    if (!form.nombre.trim() || !form.taller.trim()) {
      setEnviadoMsg({
        ok: false,
        texto: "Completá al menos tu nombre y el nombre del taller.",
      });
      return;
    }

    const textoWa = [
      `Hola Martín, soy ${form.nombre.trim()} del taller "${form.taller.trim()}"${
        form.ciudad.trim() ? ` (${form.ciudad.trim()})` : ""
      }.`,
      "Quisiera solicitar una demostración de GestoCar.",
      form.mensaje.trim() ? `Consulta: ${form.mensaje.trim()}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    setEnviadoMsg({
      ok: true,
      texto:
        "Listo: preparamos tu solicitud en WhatsApp. Si no se abrió automáticamente, usá el botón directo.",
    });
    window.open(buildWaLink(textoWa), "_blank", "noopener,noreferrer");
  };

  return (
    <div className="min-h-screen bg-stone-200 text-stone-900 selection:bg-amber-500 selection:text-stone-950">
      {/* Navbar superior comercial */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b-2 border-stone-300">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <Link to="/promo" className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 bg-amber-500 border-2 border-stone-900 rounded-xl flex items-center justify-center shadow-xs shrink-0">
              <Wrench className="w-5 h-5 text-stone-950" />
            </div>
            <div className="truncate">
              <span className="font-black text-stone-900 tracking-tight text-base block leading-none">
                Gestor<span className="text-amber-600">Car</span>
              </span>
              <span className="text-[11px] font-bold text-stone-500 block">
                {MARCA_DEV}
              </span>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-6 text-xs font-extrabold uppercase tracking-wider text-stone-700">
            <a href="#funciones" className="hover:text-amber-700 transition">
              Funciones
            </a>
            <a href="#demo" className="hover:text-amber-700 transition">
              Vista previa
            </a>
            <a href="#modalidades" className="hover:text-amber-700 transition">
              Modalidades
            </a>
            <a href="#faq" className="hover:text-amber-700 transition">
              Preguntas
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <Link
              to="/login"
              className="hidden sm:inline-flex items-center px-3.5 py-2 rounded-xl border-2 border-stone-300 bg-stone-100 hover:bg-stone-200 text-xs font-extrabold text-stone-900 transition"
            >
              Ingresar
            </Link>
            <a
              href="#contacto-demo"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-extrabold transition shadow-xs"
            >
              Solicitar una demostración
            </a>
          </div>
        </div>
      </header>

      <main>
        {/* A. Hero principal */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pt-10 pb-14">
          <div className="bg-white border-2 border-stone-300 rounded-2xl p-6 sm:p-10 shadow-xl grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
            <div className="lg:col-span-7 space-y-5">
              <div className="inline-flex items-center gap-2 bg-amber-100 border border-amber-400 text-stone-900 px-3 py-1 rounded-full text-xs font-extrabold">
                <Sparkles className="w-3.5 h-3.5 text-amber-700" />
                Software de gestión para talleres mecánicos
              </div>

              <h1 className="text-3xl sm:text-5xl font-black text-stone-900 tracking-tight leading-[1.08]">
                Ordená tu taller, presupuestos y caja desde un solo lugar
              </h1>

              <p className="text-base sm:text-lg font-semibold text-stone-600 leading-relaxed">
                Dejá atrás los papeles sueltos y las consultas repetidas por
                teléfono: controlá órdenes de trabajo, señas, stock y próximos
                services, y dale a cada cliente seguimiento por patente.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <a
                  href="#contacto-demo"
                  className="inline-flex items-center gap-2 bg-stone-900 hover:bg-stone-800 text-white font-extrabold text-sm px-6 py-3.5 rounded-xl transition shadow-md"
                >
                  Solicitar una demostración
                  <ArrowRight className="w-4 h-4" />
                </a>
                <a
                  href="#demo"
                  className="inline-flex items-center gap-2 bg-amber-500 hover:bg-amber-400 border-2 border-stone-900 text-stone-950 font-extrabold text-sm px-5 py-3 rounded-xl transition"
                >
                  Ver cómo funciona
                </a>
              </div>
            </div>

            {/* Mockup realista del panel */}
            <div className="lg:col-span-5">
              <div className="bg-stone-100 border-2 border-stone-300 rounded-2xl p-4 shadow-inner space-y-3">
                <div className="flex items-center justify-between border-b border-stone-300 pb-2.5">
                  <span className="text-xs font-black uppercase tracking-wider text-stone-700">
                    Tablero del Taller · Hoy
                  </span>
                  <span className="text-[11px] font-extrabold bg-amber-500 border border-stone-900 text-stone-950 px-2.5 py-0.5 rounded-md">
                    Multi-taller
                  </span>
                </div>

                <div className="bg-white border-2 border-stone-300 rounded-xl p-3.5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-xs font-black bg-stone-900 text-white px-2.5 py-0.5 rounded">
                      AB318CD
                    </span>
                    <span className="text-[11px] font-extrabold text-amber-800 bg-amber-100 px-2 py-0.5 rounded">
                      En reparación
                    </span>
                  </div>
                  <p className="text-xs font-extrabold text-stone-900">
                    Service completo + pastillas delanteras
                  </p>
                  <div className="flex justify-between text-[11px] font-bold text-stone-600 pt-1 border-t border-stone-100">
                    <span>Seña cobrada</span>
                    <span className="font-mono text-stone-900">
                      Saldo al día
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="bg-white border-2 border-stone-300 rounded-xl p-3">
                    <span className="text-[10px] font-extrabold uppercase text-stone-500 block">
                      Presupuestos
                    </span>
                    <span className="text-xs font-black text-stone-900">
                      1 clic a Orden
                    </span>
                  </div>
                  <div className="bg-white border-2 border-stone-300 rounded-xl p-3">
                    <span className="text-[10px] font-extrabold uppercase text-stone-500 block">
                      Portal Cliente
                    </span>
                    <span className="text-xs font-black text-stone-900">
                      Estado por patente
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* B. Problema y solución */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pb-14">
          <div className="mb-6">
            <h2 className="text-2xl sm:text-3xl font-black text-stone-900 tracking-tight">
              Problemas reales del taller, resueltos en el día a día
            </h2>
            <p className="text-sm sm:text-base font-semibold text-stone-600 mt-1">
              Pensado para el ritmo de trabajo de un taller mecánico.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {PROBLEMAS.map((item) => (
              <div
                key={item.titulo}
                className="bg-white border-2 border-stone-300 rounded-2xl p-6 shadow-sm flex flex-col justify-between"
              >
                <div>
                  <div className="w-10 h-10 bg-amber-500 border-2 border-stone-900 rounded-xl flex items-center justify-center mb-4">
                    <CheckCircle2 className="w-5 h-5 text-stone-950" />
                  </div>
                  <h3 className="text-base font-black text-stone-900 mb-2">
                    {item.titulo}
                  </h3>
                  <p className="text-sm font-medium text-stone-600 leading-relaxed">
                    {item.detalle}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* C. Vista previa del sistema (Tablero de trabajos y Detalle de un trabajo) */}
        <section id="demo" className="max-w-6xl mx-auto px-4 sm:px-6 pb-14">
          <div className="bg-white border-2 border-stone-300 rounded-2xl p-6 sm:p-8 shadow-sm space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-2xl font-black text-stone-900 tracking-tight">
                  Así se ve el trabajo diario en el sistema
                </h2>
                <p className="text-sm font-semibold text-stone-600 mt-1">
                  Tablero operativo de órdenes en curso y ficha detallada de un
                  trabajo con cobros y seguimiento.
                </p>
              </div>
              <a
                href={buildWaLink(
                  "Hola Martín, quiero ver una demostración en vivo de GestoCar para mi taller.",
                )}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 bg-stone-900 hover:bg-stone-800 text-white text-xs font-extrabold px-4 py-2.5 rounded-xl self-start sm:self-auto"
              >
                <MessageCircle className="w-4 h-4 text-amber-400" />
                Pedir demo por WhatsApp
              </a>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Vista 1: Tablero de trabajos */}
              <div className="bg-stone-100 border-2 border-stone-300 rounded-2xl overflow-hidden flex flex-col">
                <div className="bg-stone-900 text-white px-4 py-2.5 flex items-center justify-between text-xs">
                  <span className="font-black flex items-center gap-1.5">
                    <LayoutGrid className="w-4 h-4 text-amber-400" />
                    Tablero de trabajos
                  </span>
                  <span className="bg-amber-500 text-stone-950 font-black px-2 py-0.5 rounded text-[10px]">
                    VISTA OPERATIVA
                  </span>
                </div>

                <div className="p-4 space-y-2.5 text-xs">
                  <div className="bg-white border border-stone-300 rounded-xl p-3 flex items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-black bg-stone-900 text-white px-2 py-0.5 rounded">
                          AE412KL
                        </span>
                        <span className="font-extrabold text-stone-900">
                          Cronos 1.3
                        </span>
                      </div>
                      <p className="text-stone-600 font-medium mt-1">
                        Cambio correa + bomba de agua
                      </p>
                    </div>
                    <span className="bg-blue-100 text-blue-900 border border-blue-300 font-extrabold px-2.5 py-1 rounded-lg whitespace-nowrap">
                      En reparación
                    </span>
                  </div>

                  <div className="bg-white border border-stone-300 rounded-xl p-3 flex items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-black bg-stone-900 text-white px-2 py-0.5 rounded">
                          AD809MP
                        </span>
                        <span className="font-extrabold text-stone-900">
                          Hilux SRV
                        </span>
                      </div>
                      <p className="text-stone-600 font-medium mt-1">
                        Service 10.000 km + filtros
                      </p>
                    </div>
                    <span className="bg-emerald-100 text-emerald-900 border border-emerald-300 font-extrabold px-2.5 py-1 rounded-lg whitespace-nowrap">
                      Listo
                    </span>
                  </div>

                  <div className="bg-white border border-stone-300 rounded-xl p-3 flex items-center justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-black bg-stone-900 text-white px-2 py-0.5 rounded">
                          AC551RT
                        </span>
                        <span className="font-extrabold text-stone-900">
                          Gol Trend
                        </span>
                      </div>
                      <p className="text-stone-600 font-medium mt-1">
                        Tren delantero y pastillas
                      </p>
                    </div>
                    <span className="bg-amber-100 text-amber-950 border border-amber-300 font-extrabold px-2.5 py-1 rounded-lg whitespace-nowrap">
                      Presupuesto
                    </span>
                  </div>
                </div>

                <div className="px-4 pb-4 mt-auto">
                  <p className="text-xs font-medium text-stone-600">
                    Estados claros, patente visible y control rápido de cada
                    unidad en el taller.
                  </p>
                </div>
              </div>

              {/* Vista 2: Detalle de un trabajo */}
              <div className="bg-stone-100 border-2 border-stone-300 rounded-2xl overflow-hidden flex flex-col">
                <div className="bg-stone-900 text-white px-4 py-2.5 flex items-center justify-between text-xs">
                  <span className="font-black flex items-center gap-1.5">
                    <ScanSearch className="w-4 h-4 text-amber-400" />
                    Detalle de un trabajo · O.T. #104
                  </span>
                  <span className="font-mono bg-white text-stone-900 font-black px-2 py-0.5 rounded text-[11px]">
                    AE412KL
                  </span>
                </div>

                <div className="p-4 space-y-3 text-xs">
                  <div className="bg-white border border-stone-300 rounded-xl p-3 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="font-black text-stone-900">
                        Cliente: Diego Albornoz
                      </span>
                      <span className="font-extrabold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded">
                        En reparación
                      </span>
                    </div>
                    <p className="text-stone-600 font-medium">
                      Falla / pedido: Ruido en distribución y control general.
                    </p>
                  </div>

                  <div className="bg-white border border-stone-300 rounded-xl p-3 divide-y divide-stone-100">
                    <div className="pb-2 flex justify-between font-bold text-stone-800">
                      <span>1x Kit distribución + 1x Bomba agua</span>
                      <span className="font-mono">$145.000</span>
                    </div>
                    <div className="pt-2 flex justify-between font-bold text-stone-800">
                      <span>Mano de obra mecánica</span>
                      <span className="font-mono">$85.000</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="bg-white border border-stone-300 rounded-xl p-2.5">
                      <span className="text-[10px] font-extrabold uppercase text-stone-500 block">
                        Seña / Pagado
                      </span>
                      <span className="font-mono font-black text-sm text-stone-900">
                        $100.000
                      </span>
                    </div>
                    <div className="bg-stone-900 text-white rounded-xl p-2.5">
                      <span className="text-[10px] font-extrabold uppercase text-amber-400 block">
                        Saldo pendiente
                      </span>
                      <span className="font-mono font-black text-sm">
                        $130.000
                      </span>
                    </div>
                  </div>
                </div>

                <div className="px-4 pb-4 mt-auto">
                  <p className="text-xs font-medium text-stone-600">
                    Detalle de repuestos y mano de obra, pagos registrados,
                    comprobante y seguimiento por patente.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* D y E. Funcionalidades principales y beneficios */}
        <section
          id="funciones"
          className="max-w-6xl mx-auto px-4 sm:px-6 pb-14 space-y-8"
        >
          <div>
            <h2 className="text-2xl sm:text-3xl font-black text-stone-900 tracking-tight">
              Funcionalidades principales
            </h2>
            <p className="text-sm sm:text-base font-semibold text-stone-600 mt-1">
              Herramientas concretas para el trabajo diario y el control del
              negocio.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {FUNCIONALIDADES.map((f) => {
              const Icon = f.icon;
              return (
                <div
                  key={f.nombre}
                  className="bg-white border-2 border-stone-300 rounded-2xl p-6 shadow-sm flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-2.5">
                    <div className="w-11 h-11 bg-amber-500 border-2 border-stone-900 rounded-xl flex items-center justify-center">
                      <Icon className="w-5 h-5 text-stone-950" />
                    </div>
                    <h3 className="text-base font-black text-stone-900">
                      {f.nombre}
                    </h3>
                    <p className="text-sm font-medium text-stone-600 leading-relaxed">
                      {f.desc}
                    </p>
                  </div>
                  <div className="bg-stone-100 border border-stone-300 rounded-xl p-3 text-xs font-extrabold text-stone-800">
                    Beneficio: {f.beneficio}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Beneficios clave */}
          <div className="bg-white border-2 border-stone-300 rounded-2xl p-6 sm:p-8 shadow-sm">
            <h3 className="text-lg font-black text-stone-900 mb-4">
              Lo que ganás usando GestoCar
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs sm:text-sm font-bold text-stone-800">
              {[
                "Ahorro de tiempo en consultas",
                "Mayor organización del taller",
                "Control de operaciones y caja",
                "Reducción de errores de cobro",
                "Información centralizada en la nube",
              ].map((b) => (
                <div
                  key={b}
                  className="bg-stone-100 border border-stone-300 rounded-xl p-3.5 flex items-start gap-2"
                >
                  <CheckCircle2 className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>{b}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* F y G. Experiencia visual, multi-tenant y personalización */}
        <section
          id="modalidades"
          className="max-w-6xl mx-auto px-4 sm:px-6 pb-14 space-y-6"
        >
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border-2 border-stone-300 rounded-2xl p-6 shadow-sm space-y-3">
              <div className="flex items-center gap-2.5">
                <Smartphone className="w-5 h-5 text-amber-600" />
                <h3 className="text-lg font-black text-stone-900">
                  Experiencia en escritorio y celular
                </h3>
              </div>
              <p className="text-sm font-medium text-stone-600 leading-relaxed">
                Accedé al panel administrativo, presupuestos, caja y fichas de
                vehículos desde la oficina o desde el celular al lado del auto.
                Cada taller tiene su espacio independiente y su propio portal
                público configurable con sus datos, horarios y servicios.
              </p>
            </div>

            <div className="bg-white border-2 border-stone-300 rounded-2xl p-6 shadow-sm space-y-3">
              <div className="flex items-center gap-2.5">
                <Globe className="w-5 h-5 text-amber-600" />
                <h3 className="text-lg font-black text-stone-900">
                  Modalidades y adicionales a medida
                </h3>
              </div>
              <p className="text-sm font-medium text-stone-600 leading-relaxed">
                Además de la plataforma base multi-taller, podés sumar
                <strong>
                  {" "}
                  Chatbot con Inteligencia Artificial en WhatsApp
                </strong>
                , dominio web propio, ajustes de flujos o módulos personalizados
                según cómo trabaje tu negocio.
              </p>
            </div>
          </div>
        </section>

        {/* H. Preguntas frecuentes */}
        <section id="faq" className="max-w-6xl mx-auto px-4 sm:px-6 pb-14">
          <div className="bg-white border-2 border-stone-300 rounded-2xl p-6 sm:p-8 shadow-sm">
            <h2 className="text-2xl font-black text-stone-900 tracking-tight mb-6">
              Preguntas frecuentes
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {FAQS.map((item) => (
                <div
                  key={item.q}
                  className="bg-stone-100 border border-stone-300 rounded-xl p-4 space-y-1.5"
                >
                  <h3 className="text-sm font-black text-stone-900">
                    {item.q}
                  </h3>
                  <p className="text-xs sm:text-sm font-medium text-stone-700 leading-relaxed">
                    {item.a}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* I. CTA final + Formulario de contacto */}
        <section
          id="contacto-demo"
          className="max-w-6xl mx-auto px-4 sm:px-6 pb-16"
        >
          <div className="bg-white border-2 border-stone-300 rounded-2xl p-6 sm:p-8 shadow-xl grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-6 space-y-4">
              <div className="w-12 h-12 bg-amber-500 border-2 border-stone-900 rounded-2xl flex items-center justify-center">
                <ShieldCheck className="w-6 h-6 text-stone-950" />
              </div>
              <h2 className="text-2xl sm:text-3xl font-black text-stone-900 tracking-tight">
                Probá GestoCar con una demostración práctica
              </h2>
              <p className="text-sm sm:text-base font-semibold text-stone-600 leading-relaxed">
                Coordinamos una muestra rápida para revisar cómo se adapta a tu
                taller, responder tus dudas y armar una propuesta clara.
              </p>

              <div className="pt-2 flex flex-wrap gap-3">
                <a
                  href={buildWaLink(
                    "Hola Martín, quiero solicitar una demostración de GestoCar.",
                  )}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 bg-stone-900 hover:bg-stone-800 text-white font-extrabold text-sm px-5 py-3 rounded-xl transition"
                >
                  <MessageCircle className="w-4 h-4 text-amber-400" />
                  Escribir por WhatsApp ({WHATSAPP_DISPLAY})
                </a>
              </div>
            </div>

            <form
              onSubmit={handleFormSubmit}
              className="lg:col-span-6 bg-stone-100 border-2 border-stone-300 rounded-2xl p-5 space-y-3.5"
            >
              <h3 className="text-sm font-black uppercase tracking-wider text-stone-800">
                Solicitar una demostración
              </h3>

              {enviadoMsg && (
                <div
                  className={`p-3 rounded-xl text-xs font-extrabold border ${
                    enviadoMsg.ok
                      ? "bg-amber-100 border-amber-400 text-stone-900"
                      : "bg-red-100 border-red-400 text-red-900"
                  }`}
                >
                  {enviadoMsg.texto}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-extrabold uppercase text-stone-700 mb-1">
                    Tu nombre *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.nombre}
                    onChange={(e) =>
                      setForm({ ...form, nombre: e.target.value })
                    }
                    placeholder="Ej: Martín"
                    className="w-full bg-white border-2 border-stone-300 rounded-xl px-3 py-2 text-sm font-semibold focus:outline-none focus:border-amber-600"
                  />
                </div>
                <div>
                  <label className="block text-xs font-extrabold uppercase text-stone-700 mb-1">
                    Nombre del taller *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.taller}
                    onChange={(e) =>
                      setForm({ ...form, taller: e.target.value })
                    }
                    placeholder="Ej: Mecánica del Centro"
                    className="w-full bg-white border-2 border-stone-300 rounded-xl px-3 py-2 text-sm font-semibold focus:outline-none focus:border-amber-600"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-extrabold uppercase text-stone-700 mb-1">
                  Localidad / Provincia
                </label>
                <input
                  type="text"
                  value={form.ciudad}
                  onChange={(e) => setForm({ ...form, ciudad: e.target.value })}
                  placeholder="Ej: Nogoyá, Entre Ríos"
                  className="w-full bg-white border-2 border-stone-300 rounded-xl px-3 py-2 text-sm font-semibold focus:outline-none focus:border-amber-600"
                />
              </div>

              <div>
                <label className="block text-xs font-extrabold uppercase text-stone-700 mb-1">
                  ¿Qué te gustaría ver o consultar?
                </label>
                <textarea
                  rows={3}
                  value={form.mensaje}
                  onChange={(e) =>
                    setForm({ ...form, mensaje: e.target.value })
                  }
                  placeholder="Presupuestos, caja diaria, portal por patente, chatbot IA en WhatsApp..."
                  className="w-full bg-white border-2 border-stone-300 rounded-xl px-3 py-2 text-sm font-semibold focus:outline-none focus:border-amber-600"
                />
              </div>

              <button
                type="submit"
                className="w-full bg-stone-900 hover:bg-stone-800 text-white font-extrabold text-sm py-3 rounded-xl transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                Enviar solicitud por WhatsApp
              </button>
            </form>
          </div>
        </section>
      </main>

      {/* J. Footer */}
      <footer className="bg-stone-900 text-stone-300 border-t-2 border-stone-800 py-8 px-4 sm:px-6">
        <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs">
          <div className="space-y-1">
            <p className="font-black text-white text-sm">
              {MARCA_DEV} · GestoCar
            </p>
            <p className="text-stone-400">
              {EMAIL_CONTACTO} · WhatsApp: {WHATSAPP_DISPLAY} · Instagram:{" "}
              {IG_USUARIO}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4 font-bold">
            <a
              href="https://mbsoftware.com.ar"
              target="_blank"
              rel="noreferrer"
              className="hover:text-amber-400 transition"
            >
              mbsoftware.com.ar
            </a>
            <Link to="/login" className="hover:text-amber-400 transition">
              Acceso al sistema
            </Link>
            <Link to="/terminos" className="hover:text-amber-400 transition">
              Términos
            </Link>
            <Link to="/privacidad" className="hover:text-amber-400 transition">
              Privacidad
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
