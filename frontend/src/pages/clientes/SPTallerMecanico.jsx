import { useEffect, useMemo, useState } from "react";
import { MessageCircle, RotateCcw, Check, ArrowDown, Camera } from "lucide-react";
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
import fotoFox from "../../assets/sp/fox.webp";
import fotoRcz from "../../assets/sp/rcz.webp";

// ---------------------------------------------------------------------------
// Propuesta de GestorCar preparada para SP Taller Mecánico (Alem 170, Paraná).
// Página 100% autónoma: no llama al servidor ni carga nada externo, así funciona
// igual aunque el internet del lugar esté lento. Los vehículos y patentes son los
// de las fotos del taller; los importes y mensajes son ejemplos inventados.
//
// Para cambiar textos o el WhatsApp de contacto, editá las constantes de abajo.
// ---------------------------------------------------------------------------

const CONTACTO = {
  nombre: "Martín Birchenz",
  // Número con código de país y sin signos. Si lo dejás vacío, el botón no se muestra.
  whatsapp: "5493435611122",
};

const TALLER = "SP Taller Mecánico";
// WhatsApp del taller (el que usarían para avisar a sus clientes).
const WHATSAPP_TALLER = "+54 9 3434 808173";

const PASOS_ORDEN = [
  { clave: "recibido", corto: "Recibido", mensaje: "Recibimos su Volkswagen Fox (AA 417 BK). Ya lo estamos revisando." },
  { clave: "diagnostico", corto: "Scanner", mensaje: "Hicimos el diagnóstico con scanner de su Fox. En un rato le pasamos el presupuesto." },
  { clave: "repuesto", corto: "Repuestos", mensaje: "Su Fox espera el termostato nuevo. Puede ver cómo viene el trabajo desde este link." },
  { clave: "reparacion", corto: "En taller", mensaje: "Su Fox ya está en reparación. Le dejamos una foto del trabajo en su link." },
  { clave: "listo", corto: "Listo", mensaje: "Su Fox está listo para retirar. Saldo a pagar: $138.000. Los esperamos en Alem 170." },
];

const FILAS_DIA_A_DIA = [
  { hoy: "Llaman o escriben para preguntar si ya está el auto.", con: "Cada cliente tiene su link: ve en qué paso va su vehículo y las fotos del trabajo, sin llamar." },
  { hoy: "El presupuesto se arregla de palabra y después se discute qué se había dicho.", con: "El presupuesto queda por escrito, con repuestos y mano de obra, y se convierte en orden con un toque." },
  { hoy: "El resultado del scanner se anota en un papel que después se pierde.", con: "El diagnóstico queda en la ficha del vehículo, junto con lo que se hizo y cuándo." },
  { hoy: "Nadie se acuerda de cuándo le tocaba el cambio de aceite a cada cliente.", con: "El sistema muestra a quién le toca el próximo service, y se le avisa por WhatsApp con un toque." },
  { hoy: "Cuando un cliente vuelve, hay que buscar qué se le hizo la última vez.", con: "Cada vehículo tiene su historial completo, con lo que se le hizo y cuándo." },
];

const TRABAJOS = [
  { id: "diag", nombre: "Diagnóstico con scanner", precio: 25000, fijo: true },
  { id: "aceite", nombre: "Cambio de aceite y filtros", precio: 68000 },
  { id: "frenos", nombre: "Pastillas de freno delanteras", precio: 92000 },
  { id: "suspension", nombre: "Revisión de suspensión", precio: 30000 },
  { id: "amort", nombre: "Amortiguadores delanteros (par)", precio: 185000 },
];

const RECORDATORIOS_INICIALES = [
  { id: 1, vehiculo: "Peugeot RCZ", patente: "AC 902 TR", motivo: "cambio de aceite y filtros", km: "90.000 km", fecha: "esta semana" },
  { id: 2, vehiculo: "Volkswagen Fox", patente: "AA 417 BK", motivo: "cambio de líquido refrigerante", km: "120.000 km", fecha: "en 10 días" },
  { id: 3, vehiculo: "Fiat Palio", patente: "AB 123 CD", motivo: "cambio de aceite y filtros", km: "60.000 km", fecha: "en 3 semanas" },
];

const STOCK_INICIAL = [
  { id: "aceite", nombre: "Aceite 5W30 sintético, bidón de 4 litros", stock: 12, minimo: 5, max: 20 },
  { id: "filtros", nombre: "Filtros de aceite", stock: 18, minimo: 8, max: 30 },
  { id: "pastillas", nombre: "Pastillas de freno, juego delantero", stock: 6, minimo: 3, max: 14 },
  { id: "refrigerante", nombre: "Refrigerante, bidón de 5 litros", stock: 5, minimo: 3, max: 12 },
  { id: "amort", nombre: "Amortiguadores delanteros", stock: 4, minimo: 2, max: 10 },
];

const PASOS_ARRANQUE = [
  "Cargamos juntos los clientes y vehículos que ya tienen anotados.",
  "Cargamos el stock de aceites, filtros, pastillas y lo que usan todos los días.",
  "Durante unos días usan el sistema con trabajos reales y ajustamos lo que haga falta.",
];

const pesos = (n) => `$${Number(n).toLocaleString("es-AR")}`;

// --- Patente con el formato argentino (Mercosur) -----------------------------

function Patente({ valor, chica = false }) {
  return (
    <span
      className={`inline-flex flex-col overflow-hidden rounded-[5px] border-2 border-[#101826] bg-white text-[#101826] shadow-sm ${chica ? "min-w-[112px]" : "min-w-[128px]"}`}
      aria-label={`Patente ${valor}`}
    >
      <span className="bg-[#1d4f9c] px-2 py-[1px] text-center sp-mono text-[8px] font-bold tracking-[0.2em] text-white">ARGENTINA</span>
      <span className={`whitespace-nowrap px-2 text-center sp-mono font-bold tracking-[0.08em] ${chica ? "py-[1px] text-[16px]" : "py-[3px] text-[24px]"}`}>{valor}</span>
    </span>
  );
}

// --- Hero: la orden de trabajo, con lo que hace el taller y lo que recibe el cliente

function OrdenDemo() {
  const [paso, setPaso] = useState(1);
  const actual = PASOS_ORDEN[paso];
  const esUltimo = paso === PASOS_ORDEN.length - 1;
  const hayFoto = paso >= 3;

  return (
    <div className="relative rounded-[22px] bg-[#F4F7FC] p-5 text-[#0B1220] shadow-[0_24px_60px_-20px_rgba(31,111,255,0.55)] sm:p-6">
      <span aria-hidden="true" className="absolute -top-3 left-1/2 h-6 w-6 -translate-x-1/2 rounded-full border-[5px] border-[#1F6FFF] bg-[#070B14]" />
      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <div>
          <p className="sp-mono text-sm font-semibold text-[#55627a]">Orden de trabajo 2087</p>
          <h3 className="mt-1 sp-titulo text-[30px] font-extrabold leading-none">Volkswagen Fox</h3>
          <p className="mt-1 text-sm text-[#55627a]">Cambio de termostato y refrigerante</p>
        </div>
        <Patente valor="AA 417 BK" />
      </div>

      <div className="mt-6">
        <p className="text-sm font-semibold">Lo que ve el cliente en su link</p>
        <ol className="mt-3 grid grid-cols-5 gap-1.5" aria-label="Avance de la orden">
          {PASOS_ORDEN.map((p, i) => (
            <li key={p.clave} className="min-w-0">
              <span className={`block h-2 rounded-full transition-colors duration-500 motion-reduce:transition-none ${i <= paso ? "bg-[#1F6FFF]" : "bg-[#D3DBEA]"}`} />
              <span className={`mt-1.5 block truncate text-[11px] sm:text-xs ${i === paso ? "font-bold text-[#0B1220]" : "text-[#7a859b]"}`}>{p.corto}</span>
            </li>
          ))}
        </ol>
      </div>

      {hayFoto && (
        <figure className="sp-pop mt-4 flex items-center gap-3 rounded-2xl bg-white p-2 shadow-sm">
          <img src={fotoFox} alt="Foto del Volkswagen Fox en el elevador, con el capot abierto" className="h-20 w-16 rounded-xl object-cover" />
          <figcaption className="text-sm leading-snug">
            <span className="flex items-center gap-1.5 font-semibold"><Camera className="h-4 w-4 text-[#1F6FFF]" aria-hidden="true" /> Foto del trabajo</span>
            <span className="text-[#55627a]">El cliente la ve en su link, sin llamar.</span>
          </figcaption>
        </figure>
      )}

      <div className="mt-5 rounded-2xl bg-[#E2EAF8] p-3.5">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-[#2f4a7d]">
          <MessageCircle className="h-3.5 w-3.5" aria-hidden="true" />
          Mensaje que sale desde {WHATSAPP_TALLER}
        </p>
        <p key={actual.clave} className="sp-pop mt-2 rounded-xl rounded-tl-sm bg-white px-3.5 py-2.5 text-[15px] leading-snug shadow-sm">{actual.mensaje}</p>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-dashed border-[#bcc8de] pt-4">
        <p className="text-sm text-[#55627a]">En el taller, un toque:</p>
        {esUltimo ? (
          <button type="button" onClick={() => setPaso(0)} className="sp-btn-borde inline-flex items-center gap-2 rounded-full border-2 border-[#0B1220] px-4 py-2 text-sm font-bold text-[#0B1220] transition-colors hover:bg-[#0B1220] hover:text-white">
            <RotateCcw className="h-4 w-4" aria-hidden="true" /> Probar de nuevo
          </button>
        ) : (
          <button type="button" onClick={() => setPaso((p) => p + 1)} className="sp-btn-borde inline-flex items-center gap-2 rounded-full bg-[#0B1220] px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-[#1c2c4d]">
            Pasar a {PASOS_ORDEN[paso + 1].corto.toLowerCase()}
          </button>
        )}
      </div>
    </div>
  );
}

// --- Del scanner al presupuesto: se tocan los trabajos y el total se arma solo --

function Presupuesto() {
  const [elegidos, setElegidos] = useState(["diag", "frenos"]);
  const [enviado, setEnviado] = useState(false);
  const [aprobado, setAprobado] = useState(false);

  const lineas = TRABAJOS.filter((t) => elegidos.includes(t.id));
  const total = lineas.reduce((a, t) => a + t.precio, 0);

  const alternar = (id) => {
    setEnviado(false);
    setAprobado(false);
    setElegidos((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <div className="grid items-start gap-8 md:grid-cols-[0.8fr_1.2fr]">
      <img src={fotoRcz} alt="Peugeot RCZ gris en el taller" className="mx-auto w-full max-w-[300px] rounded-[18px] object-cover shadow-[0_20px_50px_-20px_rgba(11,18,32,0.6)]" />
      <div>
        <div className="flex flex-wrap items-center gap-3">
          <Patente valor="AC 902 TR" chica />
          <p className="font-semibold">Peugeot RCZ <span className="font-normal text-[#55627a]">· presupuesto</span></p>
        </div>
        <ul className="mt-5 divide-y divide-[#cfd8ea] border-y border-[#cfd8ea]">
          {TRABAJOS.map((t) => {
            const activo = elegidos.includes(t.id);
            return (
              <li key={t.id}>
                <label className={`flex cursor-pointer items-center justify-between gap-3 py-3 ${t.fijo ? "cursor-default" : ""}`}>
                  <span className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={activo}
                      disabled={t.fijo}
                      onChange={() => alternar(t.id)}
                      className="h-5 w-5 accent-[#1F6FFF]"
                    />
                    <span className="font-semibold">{t.nombre}</span>
                  </span>
                  <span className="sp-mono text-sm font-semibold">{pesos(t.precio)}</span>
                </label>
              </li>
            );
          })}
        </ul>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-lg">Total: <span className="sp-mono text-2xl font-bold" aria-live="polite">{pesos(total)}</span></p>
          <button
            type="button"
            onClick={() => setEnviado(true)}
            className="sp-btn inline-flex items-center gap-2 rounded-full bg-[#1F6FFF] px-4 py-2 text-sm font-bold text-white transition-colors hover:bg-[#3b82ff]"
          >
            <MessageCircle className="h-4 w-4" aria-hidden="true" /> Enviar por WhatsApp
          </button>
        </div>
        {enviado && (
          <div className="sp-pop mt-4 space-y-3">
            <p className="max-w-md rounded-xl rounded-tl-sm bg-white px-3.5 py-2.5 text-[15px] leading-snug shadow-sm">
              Hola, le escribimos de {TALLER}. Presupuesto para su Peugeot RCZ: {lineas.map((l) => l.nombre.toLowerCase()).join(", ")}. Total {pesos(total)}. ¿Lo aprobamos?
            </p>
            {aprobado ? (
              <p className="sp-pop inline-flex items-center gap-2 rounded-full bg-[#DCE8FF] px-4 py-2 text-sm font-bold text-[#1d4f9c]">
                <Check className="h-4 w-4" aria-hidden="true" /> Aprobado: ya es una orden de trabajo
              </p>
            ) : (
              <button type="button" onClick={() => setAprobado(true)} className="sp-btn-borde inline-flex items-center gap-2 rounded-full border-2 border-[#0B1220] px-4 py-2 text-sm font-bold text-[#0B1220] transition-colors hover:bg-[#0B1220] hover:text-white">
                El cliente dice que sí
              </button>
            )}
          </div>
        )}
        <p className="mt-3 text-sm text-[#55627a]">Importes de ejemplo. Tilde trabajos para ver cómo cambia el total.</p>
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
    <ul className="divide-y divide-[#26354f] border-y border-[#26354f]">
      {RECORDATORIOS_INICIALES.map((r) => {
        const yaAviso = avisados.includes(r.id);
        return (
          <li key={r.id} className="py-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-4">
                <Patente valor={r.patente} chica />
                <div className="min-w-0">
                  <p className="font-semibold">{r.vehiculo}</p>
                  <p className="text-sm text-[#9fb0cf]">Le toca el {r.motivo}, a los {r.km}. Fecha estimada: {r.fecha}.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => avisar(r)}
                disabled={yaAviso}
                className={`sp-btn inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm font-bold transition-colors ${yaAviso ? "bg-[#1b2a45] text-[#9fc2ff]" : "bg-[#1F6FFF] text-white hover:bg-[#3b82ff]"}`}
              >
                {yaAviso ? (<><Check className="h-4 w-4" aria-hidden="true" /> Avisado</>) : (<><MessageCircle className="h-4 w-4" aria-hidden="true" /> Avisar por WhatsApp</>)}
              </button>
            </div>
            {abierto === r.id && (
              <p className="sp-pop mt-3 max-w-xl rounded-xl rounded-tl-sm bg-white px-3.5 py-2.5 text-[15px] leading-snug text-[#0B1220] shadow-sm">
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
  const usar = (id) => setItems((prev) => prev.map((i) => (i.id === id ? { ...i, stock: Math.max(0, i.stock - 1) } : i)));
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
                <p className={`text-sm font-semibold ${bajo ? "text-[#C23B2E]" : "text-[#55627a]"}`} aria-live="polite">
                  {bajo ? `Quedan ${i.stock}, hay que reponer` : `Quedan ${i.stock}`}
                </p>
              </div>
              <div className="mt-2 flex items-center gap-3">
                <div className="relative h-3 flex-1 overflow-hidden rounded-full bg-[#D3DBEA]">
                  <span className={`absolute inset-y-0 left-0 rounded-full transition-all duration-500 motion-reduce:transition-none ${bajo ? "bg-[#C23B2E]" : "bg-[#1F6FFF]"}`} style={{ width: `${Math.min(100, (i.stock / i.max) * 100)}%` }} />
                  <span aria-hidden="true" className="absolute inset-y-0 w-[3px] bg-[#0B1220]" style={{ left: `${(i.minimo / i.max) * 100}%` }} />
                </div>
                <button type="button" onClick={() => usar(i.id)} disabled={i.stock === 0} className="sp-btn-borde shrink-0 rounded-full border-2 border-[#0B1220] px-3 py-1 text-sm font-bold text-[#0B1220] transition-colors hover:bg-[#0B1220] hover:text-white disabled:opacity-40">
                  Usar 1
                </button>
              </div>
            </li>
          );
        })}
      </ul>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm text-[#55627a]">
        <p>La marca oscura de cada barra es el mínimo que usted define. {bajos > 0 ? `Ahora hay ${bajos} para reponer.` : "Todo en orden."}</p>
        <button type="button" onClick={() => setItems(STOCK_INICIAL)} className="sp-btn-borde inline-flex items-center gap-1.5 font-semibold text-[#0B1220] underline underline-offset-4">
          <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" /> Volver al stock inicial
        </button>
      </div>
    </div>
  );
}

// --- Página -------------------------------------------------------------------

export default function SPTallerMecanico() {
  useEffect(() => {
    const titulo = document.title;
    document.title = `Propuesta para ${TALLER}`;
    // Página privada: que los buscadores no la indexen.
    const meta = document.createElement("meta");
    meta.name = "robots";
    meta.content = "noindex, nofollow";
    document.head.appendChild(meta);
    return () => { document.title = titulo; meta.remove(); };
  }, []);

  const linkContacto = useMemo(() => {
    if (!CONTACTO.whatsapp) return null;
    const texto = `Hola ${CONTACTO.nombre}, vi la propuesta de GestorCar para ${TALLER} y quiero seguir hablando.`;
    return `https://wa.me/${CONTACTO.whatsapp}?text=${encodeURIComponent(texto)}`;
  }, []);

  return (
    <div className="min-h-screen bg-[#E8EEF8] text-[#0B1220] antialiased" style={{ fontFamily: "'IBM Plex Sans', system-ui, -apple-system, 'Segoe UI', sans-serif" }}>
      <style>{`
        @keyframes sp-pop { from { opacity: 0; transform: translateY(6px) scale(.98); } to { opacity: 1; transform: none; } }
        .sp-pop { animation: sp-pop .28s ease-out; }
        @media (prefers-reduced-motion: reduce) { .sp-pop { animation: none; } html { scroll-behavior: auto; } }
        html { scroll-behavior: smooth; }
        .sp-mono { font-family: 'IBM Plex Mono', ui-monospace, Menlo, Consolas, monospace; }
        .sp-titulo { font-family: 'Big Shoulders Display', Impact, 'Arial Narrow', sans-serif; letter-spacing: 0.005em; }
        .sp-btn:focus-visible, .sp-btn-borde:focus-visible, a:focus-visible, input:focus-visible { outline: 2px solid #1F6FFF; outline-offset: 2px; }
      `}</style>

      <header className="bg-[#070B14] text-white">
        <div className="mx-auto max-w-6xl px-4 pb-16 pt-8 sm:px-6 lg:pb-24">
          <div className="flex items-center justify-between gap-4">
            <p className="sp-titulo text-2xl font-extrabold">Gestor<span className="text-[#4d93ff]">Car</span></p>
            <p className="text-sm text-[#9fb0cf]">Propuesta para {TALLER}</p>
          </div>
          <div className="mt-12 grid items-center gap-12 lg:mt-16 lg:grid-cols-[1.05fr_0.95fr]">
            <div>
              <h1 className="sp-titulo text-[56px] font-black leading-[0.92] sm:text-[84px]">Diagnóstico preciso, y el cliente siempre informado.</h1>
              <p className="mt-6 max-w-lg text-lg leading-relaxed text-[#c6d2e8]">
                {TALLER} promete soluciones confiables. GestorCar le suma lo que falta para mostrarlo: cada vehículo con su orden, su presupuesto, su historial y un link de seguimiento que el cliente abre desde el celular.
              </p>
              <a href="#probar" className="mt-8 inline-flex items-center gap-2 rounded-full bg-[#1F6FFF] px-6 py-3 text-base font-bold text-white transition-colors hover:bg-[#3b82ff] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
                Pruebe una orden <ArrowDown className="h-4 w-4" aria-hidden="true" />
              </a>
            </div>
            <div id="probar" className="scroll-mt-6">
              <OrdenDemo />
              <p className="mt-3 text-center text-sm text-[#9fb0cf]">Ejemplo con un Fox como el de sus fotos. Toque el botón para avanzar la orden.</p>
            </div>
          </div>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-24">
          <h2 className="sp-titulo max-w-2xl text-[40px] font-extrabold leading-[0.98] sm:text-[56px]">Del scanner al presupuesto, sin papeles</h2>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-[#3b4a66]">Después del diagnóstico, arma el presupuesto tocando los trabajos. Le llega al cliente por WhatsApp y, cuando dice que sí, se convierte en orden.</p>
          <div className="mt-10"><Presupuesto /></div>
        </section>

        <section className="bg-[#F4F7FC]">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-24">
            <h2 className="sp-titulo max-w-2xl text-[40px] font-extrabold leading-[0.98] sm:text-[56px]">Lo que cambia en un día de taller</h2>
            <div className="mt-10 divide-y divide-[#cfd8ea] border-y border-[#cfd8ea]">
              {FILAS_DIA_A_DIA.map((f) => (
                <div key={f.hoy} className="grid gap-2 py-6 md:grid-cols-2 md:gap-12">
                  <p className="text-[#55627a]">{f.hoy}</p>
                  <p className="font-semibold leading-snug">{f.con}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="bg-[#070B14] text-white">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16 lg:py-24">
            <div>
              <h2 className="sp-titulo text-[40px] font-extrabold leading-[0.98] sm:text-[56px]">Cada cambio de aceite es una visita que vuelve</h2>
              <p className="mt-5 max-w-md text-lg leading-relaxed text-[#c6d2e8]">Con el kilometraje y la fecha cargados, el sistema le muestra a quién le toca y le deja avisarle por WhatsApp con un toque.</p>
            </div>
            <div>
              <Recordatorios />
              <p className="mt-3 text-sm text-[#9fb0cf]">Ejemplo. Toque Avisar para ver el mensaje.</p>
            </div>
          </div>
        </section>

        <section className="mx-auto grid max-w-6xl gap-10 px-4 py-16 sm:px-6 lg:grid-cols-[1.2fr_0.8fr] lg:gap-16 lg:py-24">
          <div className="order-2 lg:order-1"><Stock /></div>
          <div className="order-1 lg:order-2">
            <h2 className="sp-titulo text-[40px] font-extrabold leading-[0.98] sm:text-[56px]">Aceites, filtros y frenos, siempre contados</h2>
            <p className="mt-5 max-w-md text-lg leading-relaxed text-[#3b4a66]">Lo que se usa en cada orden descuenta del stock. Cada producto tiene su mínimo: cuando se llega, aparece marcado para reponer.</p>
          </div>
        </section>

        <section className="bg-[#070B14] text-white">
          <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-20">
            <h2 className="sp-titulo max-w-2xl text-[40px] font-extrabold leading-[0.98] sm:text-[56px]">Y además, todo lo de gestionar un taller</h2>
            <ul className="mt-10 grid gap-x-12 gap-y-6 text-lg sm:grid-cols-2">
              {[
                ["Fotos de cada trabajo", "en la orden, para mostrarle al cliente lo que se hizo."],
                ["Caja diaria", "con lo cobrado, los gastos y el movimiento por billetera."],
                ["Historial de movimientos", "para saber quién cambió qué y cuándo."],
                ["Cada empleado con su acceso", "el mecánico no ve la caja ni las finanzas."],
                ["Compras y proveedores", "con cuenta corriente."],
                ["Libreta de historial del vehículo", "que el cliente puede abrir desde su celular."],
              ].map(([titulo, detalle]) => (
                <li key={titulo} className="border-l-4 border-[#1F6FFF] pl-4">
                  <span className="font-bold">{titulo}</span> <span className="text-[#aebcd8]">{detalle}</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-16 sm:px-6 lg:py-24">
          <h2 className="sp-titulo max-w-2xl text-[40px] font-extrabold leading-[0.98] sm:text-[56px]">Así sería empezar</h2>
          <ol className="mt-10 grid gap-8 md:grid-cols-3">
            {PASOS_ARRANQUE.map((texto, i) => (
              <li key={texto} className="flex gap-4">
                <span className="sp-titulo flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#1F6FFF] text-3xl font-black text-white">{i + 1}</span>
                <p className="pt-1 text-lg leading-snug">{texto}</p>
              </li>
            ))}
          </ol>
          <div className="mt-14 flex flex-wrap items-center justify-between gap-6 rounded-[22px] bg-[#070B14] p-7 text-white sm:p-9">
            <div className="max-w-xl">
              <p className="sp-titulo text-[34px] font-extrabold leading-none sm:text-[44px]">Lo probamos con su taller</p>
              <p className="mt-3 text-[#aebcd8]">Si le gustó lo que vio, el próximo paso es usarlo con una orden real de {TALLER}.</p>
            </div>
            {linkContacto && (
              <a href={linkContacto} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-full bg-[#1F6FFF] px-6 py-3 text-base font-bold text-white transition-colors hover:bg-[#3b82ff] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
                <MessageCircle className="h-5 w-5" aria-hidden="true" /> Hablar con {CONTACTO.nombre.split(" ")[0]}
              </a>
            )}
          </div>
        </section>
      </main>

      <footer className="border-t border-[#cfd8ea] px-4 py-8 text-center text-sm text-[#55627a]">
        Propuesta de GestorCar preparada para {TALLER}, Alem 170, Paraná. Las fotos son de su taller (con las patentes tapadas); las patentes, importes y mensajes de los ejemplos son inventados.
      </footer>
    </div>
  );
}
