import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  FileText,
  MessageCircle,
  Package,
  Receipt,
  Send,
  ShieldCheck,
  Sparkles,
  Users,
  Wallet,
  Wrench,
} from "lucide-react";

import { EMAIL_CONTACTO } from "../../lib/contacto";

const WHATSAPP_NUM = "5491176850348";
const WHATSAPP_DISPLAY = "+54 9 11 7685-0348";
const IG_USUARIO = "mb_software_";
const MARCA_DEV = "MB Software";

const buildWaLink = (texto) =>
  `https://wa.me/${WHATSAPP_NUM}?text=${encodeURIComponent(texto)}`;

const PROBLEMAS = [
  {
    titulo: "“¿Ya está mi auto?” diez veces por día",
    detalle:
      "Cada cliente mira el estado de su auto desde el celular con un enlace. Y cuando está listo, el mensaje de WhatsApp ya sale escrito.",
  },
  {
    titulo: "Presupuestos que quedan en el aire",
    detalle:
      "Se lo mandás por WhatsApp, el cliente lo acepta desde el celular y con un toque lo pasás a trabajo. Sin escribir nada dos veces.",
  },
  {
    titulo: "Trabajás todo el mes y no sabés cuánto quedó",
    detalle:
      "Caja del día, gastos, lo que te deben y la ganancia del mes después de repuestos y gastos fijos.",
  },
];

const PASOS = [
  ["Recibís el auto", "Ponés la patente y qué le pasa. Si ya vino antes, aparecen el dueño y su historial."],
  ["Presupuestás", "Mano de obra y repuestos con tus precios. El cliente responde desde su celular."],
  ["Lo trabajás", "Cargás repuestos y fotos, y el stock se descuenta solo."],
  ["Cobrás", "Efectivo, transferencia, tarjeta o Mercado Pago, con seña y saldo a la vista."],
  ["Facturás", "Factura electrónica de ARCA desde la misma orden."],
  ["Vuelve", "Queda agendado el próximo service para avisarle a tiempo."],
];

const PANTALLAS = [
  { id: "tablero", titulo: "Autos del taller", texto: "Qué auto está en cada etapa, cuáles están listos y quién te debe." },
  { id: "presupuestos", titulo: "Presupuestos", texto: "Los que esperan respuesta y los que el cliente ya aceptó." },
  { id: "stock", titulo: "Stock", texto: "Qué falta reponer, códigos de barras y el aceite del tambor en litros." },
  { id: "caja", titulo: "Caja", texto: "Lo que entró y salió hoy, separado en efectivo, banco y Mercado Pago." },
  { id: "estadisticas", titulo: "Ganancias", texto: "Lo vendido, lo gastado y lo que quedó en el mes." },
];

const FUNCIONALIDADES = [
  {
    icon: ClipboardList,
    nombre: "Trabajos y fichas",
    items: ["Órdenes por estado, con fotos", "Historial completo por patente", "Comprobante en PDF", "Mecánico a cargo de cada trabajo"],
  },
  {
    icon: FileText,
    nombre: "Presupuestos",
    items: ["Aceptados desde el celular del cliente", "Paquetes de trabajos frecuentes", "Pasan a orden con un toque"],
  },
  {
    icon: Receipt,
    nombre: "Facturación ARCA",
    items: ["Factura electrónica con CAE", "Notas de crédito", "Planilla del mes para el contador"],
  },
  {
    icon: Wallet,
    nombre: "Caja y cobros",
    items: ["Caja diaria con arqueo", "Cobro con tu Mercado Pago", "Cuentas corrientes de clientes", "Gastos fijos y ganancia real"],
  },
  {
    icon: Package,
    nombre: "Stock y proveedores",
    items: ["Código de barras y etiquetas", "Aviso de lo que falta reponer", "Comparación de precios entre proveedores", "Aceites y gases por litro o kilo"],
  },
  {
    icon: Users,
    nombre: "Tu equipo",
    items: ["Usuarios para administración y mecánicos", "Adelantos, premios y comisiones", "Registro de quién hizo cada cambio"],
  },
];

const FAQS = [
  {
    q: "¿Tengo que instalar algo?",
    a: "No. Se usa desde el navegador en la computadora, la tablet o el celular. En el teléfono lo podés agregar a la pantalla de inicio como una app.",
  },
  {
    q: "No me llevo bien con la computadora, ¿es difícil?",
    a: "Para empezar alcanza con la patente y qué le pasa al auto. Cada pantalla tiene un botón “Paso a paso” que explica qué hacer, y hay un asistente para preguntarle.",
  },
  {
    q: "Tengo mis datos en Excel, ¿los puedo pasar?",
    a: "Sí. Clientes, proveedores, stock y listas de precios se importan desde una planilla. Te acompañamos en la primera carga.",
  },
  {
    q: "¿Qué necesito para facturar con ARCA?",
    a: "Tu CUIT con clave fiscal, un punto de venta para factura electrónica y autorizar a MB Software desde la página de ARCA. El sistema te guía paso a paso.",
  },
  {
    q: "¿Otros talleres pueden ver mis datos?",
    a: "No. Cada taller tiene su propio espacio y sus propios usuarios. Los mecánicos no entran a la caja ni a la facturación.",
  },
  {
    q: "¿Cuánto cuesta?",
    a: "Depende del tamaño del taller y de lo que quieras sumar. Te pasamos el precio claro antes de empezar.",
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
  const [pantalla, setPantalla] = useState(PANTALLAS[0]);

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
          <Link to="/" className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 bg-amber-500 border-2 border-stone-900 rounded-xl flex items-center justify-center shadow-xs shrink-0">
              <Wrench className="w-5 h-5 text-stone-950" />
            </div>
            <div className="truncate">
              <span className="font-black text-stone-900 tracking-tight text-base block leading-none">
                Gesto<span className="text-amber-600">Car</span>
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
              Cómo se ve
            </a>
            <a href="#faq" className="hover:text-amber-700 transition">
              Preguntas
            </a>
          </nav>

          <div className="flex items-center gap-2">
            <Link
              to="/login"
              className="inline-flex items-center px-3 sm:px-3.5 py-2 rounded-xl border-2 border-stone-300 bg-stone-100 hover:bg-stone-200 text-xs font-extrabold text-stone-900 transition"
            >
              Ingresar
            </Link>
            <a
              href="#contacto-demo"
              className="inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-extrabold transition shadow-xs"
            >
              Pedir demo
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
                Para talleres mecánicos
              </div>

              <h1 className="text-3xl sm:text-5xl font-black text-stone-900 tracking-tight leading-[1.08]">
                Tu taller ordenado, desde que entra el auto hasta que cobrás
              </h1>

              <p className="text-base sm:text-lg font-semibold text-stone-600 leading-relaxed">
                Trabajos, presupuestos, stock, caja y factura electrónica en un
                solo lugar. Desde la oficina o desde el celular, al lado del
                auto.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <a
                  href="#contacto-demo"
                  className="inline-flex items-center gap-2 bg-stone-900 hover:bg-stone-800 text-white font-extrabold text-sm px-6 py-3.5 rounded-xl transition shadow-md"
                >
                  Pedir una demostración
                  <ArrowRight className="w-4 h-4" />
                </a>
                <a
                  href="#demo"
                  className="inline-flex items-center gap-2 bg-amber-500 hover:bg-amber-400 border-2 border-stone-900 text-stone-950 font-extrabold text-sm px-5 py-3 rounded-xl transition"
                >
                  Ver cómo es
                </a>
              </div>
            </div>

            <div className="lg:col-span-5 relative">
              <img
                src="/landing/tablero.webp"
                alt="Pantalla de GestoCar con los autos del taller, su estado y el saldo de cada uno"
                width="1360"
                height="850"
                className="w-full rounded-xl border-2 border-stone-300 shadow-lg"
              />
              <img
                src="/landing/recibir-celular.webp"
                alt="Pantalla para recibir un auto desde el celular"
                width="390"
                height="844"
                className="hidden sm:block absolute -bottom-6 -left-4 w-28 rounded-xl border-4 border-stone-900 shadow-xl"
              />
            </div>
          </div>
        </section>

        {/* B. Problema y solución */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pb-14">
          <div className="mb-6">
            <h2 className="text-2xl sm:text-3xl font-black text-stone-900 tracking-tight">
              Lo que se termina
            </h2>
            <p className="text-sm sm:text-base font-semibold text-stone-600 mt-1">
              Los tres problemas de todos los días en un taller.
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

        {/* C. Recorrido de un auto */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 pb-14">
          <h2 className="text-2xl sm:text-3xl font-black text-stone-900 tracking-tight mb-6">
            Un auto, de punta a punta
          </h2>
          <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {PASOS.map(([titulo, detalle], i) => (
              <li
                key={titulo}
                className="bg-white border-2 border-stone-300 rounded-2xl p-5 flex gap-4"
              >
                <span className="w-9 h-9 shrink-0 rounded-full bg-amber-500 border-2 border-stone-900 text-stone-950 font-black flex items-center justify-center">
                  {i + 1}
                </span>
                <div>
                  <h3 className="text-base font-black text-stone-900">
                    {titulo}
                  </h3>
                  <p className="text-sm font-medium text-stone-600 leading-relaxed mt-1">
                    {detalle}
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* D. Pantallas reales */}
        <section id="demo" className="max-w-6xl mx-auto px-4 sm:px-6 pb-14">
          <div className="bg-white border-2 border-stone-300 rounded-2xl p-5 sm:p-8 shadow-sm">
            <h2 className="text-2xl sm:text-3xl font-black text-stone-900 tracking-tight">
              Así se ve
            </h2>
            <div className="flex flex-wrap gap-2 mt-4">
              {PANTALLAS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={pantalla.id === p.id}
                  onClick={() => setPantalla(p)}
                  className={`px-3.5 py-2 rounded-xl border-2 text-sm font-extrabold cursor-pointer transition ${
                    pantalla.id === p.id
                      ? "bg-stone-900 border-stone-900 text-white"
                      : "bg-stone-100 border-stone-300 text-stone-800 hover:bg-stone-200"
                  }`}
                >
                  {p.titulo}
                </button>
              ))}
            </div>
            <p className="text-sm sm:text-base font-semibold text-stone-600 mt-4">
              {pantalla.texto}
            </p>
            <img
              key={pantalla.id}
              src={`/landing/${pantalla.id}.webp`}
              alt={`Pantalla ${pantalla.titulo} de GestoCar`}
              width="1360"
              height="850"
              loading="lazy"
              className="mt-4 w-full rounded-xl border-2 border-stone-300"
            />
            <p className="text-xs font-semibold text-stone-500 mt-2">
              Pantallas reales del sistema con datos de ejemplo.
            </p>
          </div>
        </section>

        {/* E. Qué incluye */}
        <section
          id="funciones"
          className="max-w-6xl mx-auto px-4 sm:px-6 pb-14"
        >
          <h2 className="text-2xl sm:text-3xl font-black text-stone-900 tracking-tight mb-6">
            Qué incluye
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {FUNCIONALIDADES.map(({ icon: Icon, nombre, items }) => (
              <div
                key={nombre}
                className="bg-white border-2 border-stone-300 rounded-2xl p-6 shadow-sm"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-amber-500 border-2 border-stone-900 rounded-xl flex items-center justify-center shrink-0">
                    <Icon className="w-5 h-5 text-stone-950" />
                  </div>
                  <h3 className="text-base font-black text-stone-900">
                    {nombre}
                  </h3>
                </div>
                <ul className="mt-4 space-y-2 text-sm font-semibold text-stone-700">
                  {items.map((it) => (
                    <li key={it} className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      {it}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <p className="mt-5 flex items-start gap-2 text-sm font-semibold text-stone-700">
            <CalendarClock className="w-5 h-5 text-amber-600 shrink-0" />
            También: recordatorios de service, calendario y una página web de tu
            taller con horarios y servicios.
          </p>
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
                  placeholder="Presupuestos, caja, factura electrónica..."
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
              <a
                href={`https://www.instagram.com/${IG_USUARIO}/`}
                target="_blank"
                rel="noreferrer"
                className="hover:text-white"
              >
                @{IG_USUARIO}
              </a>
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
