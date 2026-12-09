import { useEffect, useMemo, useState } from "react";
import { MessageCircle, RotateCcw, Check, ArrowDown } from "lucide-react";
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
// Propuesta de GestorCar preparada para Mecánica Fischer (Maciá, Entre Ríos).
// Es una página 100% autónoma: no llama al servidor ni carga imágenes externas,
// así funciona igual aunque el internet del lugar esté lento. Todos los datos de
// los ejemplos (clientes, patentes, importes) son inventados.
//
// Para cambiar textos o el WhatsApp de contacto, editá las constantes de abajo.
// ---------------------------------------------------------------------------

const CONTACTO = {
  nombre: "Martín Birchenz",
  // Número con código de país y sin signos. Ejemplo: "5493435123456".
  // Si lo dejás vacío, el botón de contacto no se muestra.
  whatsapp: "5493435611122",
};

const TALLER = "Mecánica Fischer";

const PASOS_ORDEN = [
  {
    clave: "recibido",
    corto: "Recibido",
    mensaje:
      "Recibimos su Toyota Hilux (AG 482 FM). Ya la estamos revisando.",
  },
  {
    clave: "diagnostico",
    corto: "Diagnóstico",
    mensaje:
      "Estamos haciendo el diagnóstico de su Hilux. Apenas tengamos el presupuesto, se lo pasamos.",
  },
  {
    clave: "repuesto",
    corto: "Repuestos",
    mensaje:
      "Su Hilux espera un repuesto. Puede ver cómo viene el trabajo desde este link.",
  },
  {
    clave: "reparacion",
    corto: "En taller",
    mensaje:
      "Su Hilux ya está en reparación. Cuando termine, le avisamos por acá.",
  },
  {
    clave: "listo",
    corto: "Listo",
    mensaje:
      "Su Hilux está lista para retirar. Saldo a pagar: $185.000. Los esperamos.",
  },
];

const FILAS_DIA_A_DIA = [
  {
    hoy: "Llaman por teléfono para preguntar si ya está la camioneta.",
    con: "Cada cliente tiene su link: ve en qué paso va su vehículo y las fotos del trabajo, sin llamar.",
  },
  {
    hoy: "El presupuesto se arregla de palabra y después se discute qué se había dicho.",
    con: "El presupuesto queda por escrito, con repuestos y mano de obra, y se convierte en orden con un toque.",
  },
  {
    hoy: "Los repuestos usados en cada arreglo se anotan en un cuaderno o se olvidan.",
    con: "Cada orden lleva sus repuestos y el stock baja solo cuando se usan.",
  },
  {
    hoy: "Nadie se acuerda de cuándo le tocaba el cambio de aceite a cada cliente.",
    con: "El sistema muestra a quién le toca el próximo service, y se le avisa por WhatsApp con un toque.",
  },
  {
    hoy: "Cuando un cliente vuelve, hay que buscar qué se le hizo la última vez.",
    con: "Cada vehículo tiene su historial completo, con lo que se le hizo y cuándo.",
  },
];

const RECORDATORIOS_INICIALES = [
  { id: 1, vehiculo: "Volkswagen Gol Trend", patente: "AB 123 CD", motivo: "cambio de aceite y filtros", km: "120.000 km", fecha: "esta semana" },
  { id: 2, vehiculo: "Toyota Hilux 3.0", patente: "AG 482 FM", motivo: "cambio de aceite y filtro de gasoil", km: "85.000 km", fecha: "en 10 días" },
  { id: 3, vehiculo: "Honda XR 150", patente: "A 417 KWM", motivo: "cambio de aceite", km: "6.000 km", fecha: "en 3 semanas" },
];

const STOCK_INICIAL = [
  { id: "bat", nombre: "Baterías 12V 65Ah", stock: 6, minimo: 3, max: 12 },
  { id: "aceite", nombre: "Aceite 15W40, bidón de 5 litros", stock: 14, minimo: 6, max: 24 },
  { id: "escobillas", nombre: "Escobillas limpiaparabrisas", stock: 9, minimo: 4, max: 16 },
  { id: "agro", nombre: "Grasa para maquinaria agrícola", stock: 4, minimo: 4, max: 12 },
  { id: "moto", nombre: "Filtros de aceite para moto", stock: 8, minimo: 3, max: 12 },
];

const PASOS_ARRANQUE = [
  "Cargamos juntos los clientes y vehículos que ya tienen anotados.",
  "Cargamos el stock de baterías, aceites, filtros y lo que venden en el mostrador.",
  "Durante unos días usan el sistema con trabajos reales y ajustamos lo que haga falta.",
];

// --- Pieza reutilizable: patente con el formato argentino (Mercosur) ----------

function Patente({ valor, chica = false }) {
  return (
    <span
      className={`inline-flex flex-col overflow-hidden rounded-[5px] border-2 border-[#1b1b1b] bg-white text-[#1b1b1b] shadow-sm ${
        chica ? "min-w-[112px]" : "min-w-[128px]"
      }`}
      aria-label={`Patente ${valor}`}
    >
      <span className="bg-[#1d4f9c] px-2 py-[1px] text-center fx-mono text-[8px] font-bold tracking-[0.2em] text-white">
        ARGENTINA
      </span>
      <span
        className={`whitespace-nowrap px-2 text-center fx-mono font-bold tracking-[0.08em] ${
          chica ? "py-[1px] text-[16px]" : "py-[3px] text-[24px]"
        }`}
      >
        {valor}
      </span>
    </span>
  );
}

// --- Hero: la orden de trabajo, con lo que ve el taller y lo que recibe el cliente

function OrdenDemo() {
  const [paso, setPaso] = useState(1);
  const actual = PASOS_ORDEN[paso];
  const esUltimo = paso === PASOS_ORDEN.length - 1;

  return (
    <div className="relative">
      {/* Etiqueta de orden colgada, como las que van en la llave del auto */}
      <div className="relative rounded-[22px] bg-[#F7F8F4] p-5 text-[#10291C] shadow-[0_24px_60px_-20px_rgba(16,41,28,0.55)] sm:p-6">
        <span
          aria-hidden="true"
          className="absolute -top-3 left-1/2 h-6 w-6 -translate-x-1/2 rounded-full border-[5px] border-[#E7A11A] bg-[#10291C]"
        />
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div>
            <p className="fx-mono text-sm font-semibold text-[#5B665F]">
              Orden de trabajo 1042
            </p>
            <h3 className="mt-1 fx-titulo text-[30px] font-extrabold leading-none">
              Toyota Hilux 3.0
            </h3>
            <p className="mt-1 text-sm text-[#5B665F]">Armado de motor</p>
          </div>
          <Patente valor="AG 482 FM" />
        </div>

        {/* Lo que ve el cliente */}
        <div className="mt-6">
          <p className="text-sm font-semibold">Lo que ve el cliente en su link</p>
          <ol className="mt-3 grid grid-cols-5 gap-1.5" aria-label="Avance de la orden">
            {PASOS_ORDEN.map((p, i) => (
              <li key={p.clave} className="min-w-0">
                <span
                  className={`block h-2 rounded-full transition-colors duration-500 motion-reduce:transition-none ${
                    i <= paso ? "bg-[#E7A11A]" : "bg-[#D5DAD1]"
                  }`}
                />
                <span
                  className={`mt-1.5 block truncate text-[11px] sm:text-xs ${
                    i === paso ? "font-bold text-[#10291C]" : "text-[#7a857e]"
                  }`}
                >
                  {p.corto}
                </span>
              </li>
            ))}
          </ol>
        </div>

        {/* Mensaje de WhatsApp */}
        <div className="mt-5 rounded-2xl bg-[#E4EBDD] p-3.5">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-[#3d5a47]">
            <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
            Mensaje que sale por WhatsApp
          </p>
          <p
            key={actual.clave}
            className="fx-pop mt-2 rounded-xl rounded-tl-sm bg-white px-3.5 py-2.5 text-[15px] leading-snug shadow-sm"
          >
            {actual.mensaje}
          </p>
        </div>

        {/* Lo que hace el taller */}
        <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-dashed border-[#c3cbbf] pt-4">
          <p className="text-sm text-[#5B665F]">En el taller, un toque:</p>
          {esUltimo ? (
            <button
              type="button"
              onClick={() => setPaso(0)}
              className="inline-flex items-center gap-2 rounded-full border-2 border-[#10291C] px-4 py-2 text-sm font-bold text-[#10291C] transition-colors hover:bg-[#10291C] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E7A11A]"
            >
              <RotateCcw className="h-4 w-4" aria-hidden="true" />
              Probar de nuevo
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setPaso((p) => p + 1)}
              className="inline-flex items-center gap-2 rounded-full bg-[#10291C] px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-[#1b4630] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E7A11A]"
            >
              Pasar a {PASOS_ORDEN[paso + 1].corto.toLowerCase()}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// --- Service: a quién le toca el próximo cambio de aceite ----------------------

function Recordatorios() {
  const [avisados, setAvisados] = useState([]);
  const [abierto, setAbierto] = useState(null);

  const avisar = (r) => {
    setAbierto(r.id);
    setAvisados((prev) => (prev.includes(r.id) ? prev : [...prev, r.id]));
  };

  return (
    <ul className="divide-y divide-[#c9d0c5] border-y border-[#c9d0c5]">
      {RECORDATORIOS_INICIALES.map((r) => {
        const yaAviso = avisados.includes(r.id);
        return (
          <li key={r.id} className="py-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-4">
                <Patente valor={r.patente} chica />
                <div className="min-w-0">
                  <p className="font-semibold">{r.vehiculo}</p>
                  <p className="text-sm text-[#5B665F]">
                    Le toca el {r.motivo}, a los {r.km}. Fecha estimada: {r.fecha}.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => avisar(r)}
                disabled={yaAviso}
                className={`inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-bold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E7A11A] ${
                  yaAviso
                    ? "bg-[#E4EBDD] text-[#3d5a47]"
                    : "bg-[#10291C] text-white hover:bg-[#1b4630]"
                }`}
              >
                {yaAviso ? (
                  <>
                    <Check className="h-4 w-4" aria-hidden="true" /> Avisado
                  </>
                ) : (
                  <>
                    <MessageCircle className="h-4 w-4" aria-hidden="true" /> Avisar por WhatsApp
                  </>
                )}
              </button>
            </div>
            {abierto === r.id && (
              <p className="fx-pop mt-3 max-w-xl rounded-xl rounded-tl-sm bg-white px-3.5 py-2.5 text-[15px] leading-snug shadow-sm">
                Hola, le escribimos de {TALLER}. A su {r.vehiculo} le toca el {r.motivo}. ¿Le reservamos un turno?
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );
}

// --- Stock: nivel como varilla de aceite, con marca de mínimo ------------------

function Stock() {
  const [items, setItems] = useState(STOCK_INICIAL);

  const vender = (id) =>
    setItems((prev) =>
      prev.map((i) => (i.id === id ? { ...i, stock: Math.max(0, i.stock - 1) } : i)),
    );
  const reponer = () => setItems(STOCK_INICIAL);

  const bajos = items.filter((i) => i.stock <= i.minimo).length;

  return (
    <div>
      <ul className="space-y-5">
        {items.map((i) => {
          const bajo = i.stock <= i.minimo;
          return (
            <li key={i.id}>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-semibold">{i.nombre}</p>
                <p
                  className={`text-sm font-semibold ${bajo ? "text-[#C23B2E]" : "text-[#5B665F]"}`}
                  aria-live="polite"
                >
                  {bajo ? `Quedan ${i.stock}, hay que reponer` : `Quedan ${i.stock}`}
                </p>
              </div>
              <div className="mt-2 flex items-center gap-3">
                <div className="relative h-3 flex-1 overflow-hidden rounded-full bg-[#D5DAD1]">
                  <span
                    className={`absolute inset-y-0 left-0 rounded-full transition-all duration-500 motion-reduce:transition-none ${
                      bajo ? "bg-[#C23B2E]" : "bg-[#E7A11A]"
                    }`}
                    style={{ width: `${Math.min(100, (i.stock / i.max) * 100)}%` }}
                  />
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-0 w-[3px] bg-[#10291C]"
                    style={{ left: `${(i.minimo / i.max) * 100}%` }}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => vender(i.id)}
                  disabled={i.stock === 0}
                  className="shrink-0 rounded-full border-2 border-[#10291C] px-3 py-1 text-sm font-bold text-[#10291C] transition-colors hover:bg-[#10291C] hover:text-white disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E7A11A]"
                >
                  Vender 1
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm text-[#5B665F]">
        <p>
          La marca oscura de cada barra es el mínimo que usted define.{" "}
          {bajos > 0 ? `Ahora hay ${bajos} para reponer.` : "Todo en orden."}
        </p>
        <button
          type="button"
          onClick={reponer}
          className="inline-flex items-center gap-1.5 font-semibold text-[#10291C] underline underline-offset-4 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E7A11A]"
        >
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
          Volver al stock inicial
        </button>
      </div>
    </div>
  );
}

// --- Página -------------------------------------------------------------------

export default function MecanicaFischer() {
  useEffect(() => {
    const titulo = document.title;
    document.title = `Propuesta para ${TALLER}`;

    // Página privada: que los buscadores no la indexen.
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex, nofollow";
    document.head.appendChild(meta);

    return () => {
      document.title = titulo;
      meta.remove();
    };
  }, []);

  const linkContacto = useMemo(() => {
    if (!CONTACTO.whatsapp) return null;
    const texto = `Hola ${CONTACTO.nombre}, vi la propuesta de GestorCar para ${TALLER} y quiero seguir hablando.`;
    return `https://wa.me/${CONTACTO.whatsapp}?text=${encodeURIComponent(texto)}`;
  }, []);

  return (
    <div
      className="min-h-screen bg-[#E9ECE6] text-[#10291C] antialiased"
      style={{ fontFamily: "'IBM Plex Sans', system-ui, -apple-system, 'Segoe UI', sans-serif" }}
    >
      <style>{`
        @keyframes fx-pop { from { opacity: 0; transform: translateY(6px) scale(.98); } to { opacity: 1; transform: none; } }
        .fx-pop { animation: fx-pop .28s ease-out; }
        @media (prefers-reduced-motion: reduce) { .fx-pop { animation: none; } html { scroll-behavior: auto; } }
        html { scroll-behavior: smooth; }
        .fx-mono { font-family: 'IBM Plex Mono', ui-monospace, Menlo, Consolas, monospace; }
        .fx-titulo { font-family: 'Big Shoulders Display', Impact, 'Arial Narrow', sans-serif; letter-spacing: 0.005em; }
      `}</style>

      {/* Hero */}
      <header className="bg-[#10291C] text-white">
        <div className="mx-auto max-w-6xl px-4 pb-16 pt-8 sm:px-6 lg:pb-24">
          <div className="flex items-center justify-between gap-4">
            <p className="fx-titulo text-2xl font-extrabold">
              Gestor<span className="text-[#E7A11A]">Car</span>
            </p>
            <p className="text-sm text-[#b9c8bd]">Propuesta para {TALLER}</p>
          </div>

          <div className="mt-12 grid items-center gap-12 lg:mt-16 lg:grid-cols-[1.05fr_0.95fr]">
            <div>
              <h1 className="fx-titulo text-[56px] font-black leading-[0.92] sm:text-[84px]">
                Que su cliente sepa cómo va el auto sin tener que llamar.
              </h1>
              <p className="mt-6 max-w-lg text-lg leading-relaxed text-[#d3ddd5]">
                {TALLER} ya trabaja ordenado. GestorCar le suma lo que falta: cada vehículo con su
                orden, su historial y su link de seguimiento, y el stock del mostrador al día.
              </p>
              <a
                href="#probar"
                className="mt-8 inline-flex items-center gap-2 rounded-full bg-[#E7A11A] px-6 py-3 text-base font-bold text-[#10291C] transition-colors hover:bg-[#f2b53e] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                Pruebe una orden
                <ArrowDown className="h-4 w-4" aria-hidden="true" />
              </a>
            </div>

            <div id="probar" className="scroll-mt-6">
              <OrdenDemo />
              <p className="mt-3 text-center text-sm text-[#b9c8bd]">
                Ejemplo con datos inventados. Toque el botón para avanzar la orden.
              </p>
            </div>
          </div>
        </div>
      </header>

      <main>
        {/* Día a día */}
        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-24">
          <h2 className="fx-titulo max-w-2xl text-[40px] font-extrabold leading-[0.98] sm:text-[56px]">
            Lo que cambia en un día de taller
          </h2>
          <div className="mt-10 divide-y divide-[#c9d0c5] border-y border-[#c9d0c5]">
            {FILAS_DIA_A_DIA.map((f) => (
              <div key={f.hoy} className="grid gap-2 py-6 md:grid-cols-2 md:gap-12">
                <p className="text-[#5B665F]">{f.hoy}</p>
                <p className="font-semibold leading-snug">{f.con}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Lubricentro */}
        <section className="bg-[#F7F8F4]">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16 lg:py-24">
            <div>
              <h2 className="fx-titulo text-[40px] font-extrabold leading-[0.98] sm:text-[56px]">
                El lubricentro vuelve a llenarse solo
              </h2>
              <p className="mt-5 max-w-md text-lg leading-relaxed text-[#3b4a41]">
                Cada cambio de aceite que hace hoy es una visita que se repite. Con el kilometraje y
                la fecha cargados, el sistema le muestra a quién le toca y le deja avisarle por
                WhatsApp con un toque.
              </p>
            </div>
            <div>
              <Recordatorios />
              <p className="mt-3 text-sm text-[#5B665F]">
                Ejemplo con datos inventados. Toque Avisar para ver el mensaje.
              </p>
            </div>
          </div>
        </section>

        {/* Stock */}
        <section className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[1.2fr_0.8fr] lg:gap-16 lg:py-24">
          <div className="order-2 lg:order-1">
            <Stock />
          </div>
          <div className="order-1 lg:order-2">
            <h2 className="fx-titulo text-[40px] font-extrabold leading-[0.98] sm:text-[56px]">
              Baterías, aceites y agro, siempre contados
            </h2>
            <p className="mt-5 max-w-md text-lg leading-relaxed text-[#3b4a41]">
              Lo que vende en el mostrador y lo que usa en el taller descuenta del mismo stock. Cada
              producto tiene su mínimo: cuando se llega, aparece marcado para reponer.
            </p>
          </div>
        </section>

        {/* Además */}
        <section className="bg-[#10291C] text-white">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-20">
            <h2 className="fx-titulo max-w-2xl text-[40px] font-extrabold leading-[0.98] sm:text-[56px]">
              Y además, todo lo de gestionar un taller
            </h2>
            <ul className="mt-10 grid gap-x-12 gap-y-6 text-lg sm:grid-cols-2">
              {[
                ["Fotos de cada trabajo", "en la orden, para mostrarle al cliente lo que se hizo."],
                ["Caja diaria", "con lo cobrado, los gastos y el movimiento por billetera."],
                ["Historial de movimientos", "para saber quién cambió qué y cuándo."],
                ["Cada empleado con su acceso", "el mecánico no ve la caja ni las finanzas."],
                ["Compras y proveedores", "con cuenta corriente."],
                ["Libreta de historial del vehículo", "que el cliente puede abrir desde su celular."],
              ].map(([titulo, detalle]) => (
                <li key={titulo} className="border-l-4 border-[#E7A11A] pl-4">
                  <span className="font-bold">{titulo}</span>{" "}
                  <span className="text-[#c4d1c8]">{detalle}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Cómo empezar */}
        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-24">
          <h2 className="fx-titulo max-w-2xl text-[40px] font-extrabold leading-[0.98] sm:text-[56px]">
            Así sería empezar
          </h2>
          <ol className="mt-10 grid gap-8 md:grid-cols-3">
            {PASOS_ARRANQUE.map((texto, i) => (
              <li key={texto} className="flex gap-4">
                <span className="fx-titulo flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#E7A11A] text-3xl font-black text-[#10291C]">
                  {i + 1}
                </span>
                <p className="pt-1 text-lg leading-snug">{texto}</p>
              </li>
            ))}
          </ol>

          <div className="mt-14 flex flex-wrap items-center justify-between gap-6 rounded-[22px] bg-[#10291C] p-7 text-white sm:p-9">
            <div className="max-w-xl">
              <p className="fx-titulo text-[34px] font-extrabold leading-none sm:text-[44px]">
                Lo probamos con su taller
              </p>
              <p className="mt-3 text-[#c4d1c8]">
                Si le gustó lo que vio, el próximo paso es usarlo con una orden real de {TALLER}.
              </p>
            </div>
            {linkContacto && (
              <a
                href={linkContacto}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 rounded-full bg-[#E7A11A] px-6 py-3 text-base font-bold text-[#10291C] transition-colors hover:bg-[#f2b53e] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                <MessageCircle className="h-5 w-5" aria-hidden="true" />
                Hablar con {CONTACTO.nombre.split(" ")[0]}
              </a>
            )}
          </div>
        </section>
      </main>

      <footer className="border-t border-[#c9d0c5] px-4 py-8 text-center text-sm text-[#5B665F]">
        Propuesta de GestorCar preparada para {TALLER}, Maciá, Entre Ríos. Los datos de los ejemplos
        son inventados.
      </footer>
    </div>
  );
}
