import { Lock, MessageCircle } from "lucide-react";

// El detalle (repuestos, fotos, total y saldo) se ve SOLO con el link personal que el
// taller manda por WhatsApp. Acá el cliente puede pedirlo con un toque.
const TEMAS = {
  ambar: {
    caja: "bg-amber-50 border border-amber-300",
    titulo: "text-stone-700",
    icono: "text-amber-700",
    texto: "text-stone-700",
    input:
      "border-stone-300 focus:border-stone-900 text-stone-900 placeholder:text-stone-400",
    boton: "bg-stone-900 hover:bg-stone-800",
    iconoBoton: "text-amber-400",
  },
  fischer: {
    caja: "bg-[#eeeff1] border border-[#141414]/15",
    titulo: "text-[#d61f26]",
    icono: "text-[#d61f26]",
    texto: "text-[#141414]/80",
    input:
      "border-[#141414]/25 focus:border-[#141414] text-[#141414] placeholder:text-[#141414]/40",
    boton: "bg-[#d61f26] hover:bg-[#b5181e]",
    iconoBoton: "text-white",
  },
  azul: {
    caja: "bg-[#f4f7fb] border border-[#0b1d36]/15",
    titulo: "text-[#1e3a8a]",
    icono: "text-[#1e3a8a]",
    texto: "text-slate-700",
    input:
      "border-slate-300 focus:border-[#0b1d36] text-[#0b1d36] placeholder:text-slate-400",
    boton: "bg-[#0b1d36] hover:bg-[#132f57]",
    iconoBoton: "text-sky-300",
  },
};

export default function VerificarDetalle({
  tema = "ambar",
  whatsapp = "",
  patente = "",
  tallerNombre = "",
}) {
  const t = TEMAS[tema] || TEMAS.ambar;
  const texto = `Hola${tallerNombre ? ` ${tallerNombre}` : ""}, soy el dueño del vehículo ${patente}. ¿Me pasan el link de seguimiento?`;
  const url = whatsapp
    ? `https://wa.me/${whatsapp}?text=${encodeURIComponent(texto)}`
    : null;

  return (
    <div className={`${t.caja} rounded-xl p-3.5`}>
      <span
        className={`text-[11px] font-extrabold uppercase tracking-wider ${t.titulo} flex items-center gap-1.5 mb-1`}
      >
        <Lock className={`w-3.5 h-3.5 ${t.icono}`} />
        Detalle del trabajo, fotos y saldo
      </span>
      <p className={`text-xs font-semibold ${t.texto} leading-relaxed mb-3`}>
        Por seguridad, el detalle se ve solo con el link personal que te manda
        el taller por WhatsApp. Si todavía no lo recibiste, pedilo y te lo
        enviamos.
      </p>
      {url && (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className={`${t.boton} text-white font-extrabold text-xs px-4 py-2.5 rounded-xl transition-colors inline-flex items-center justify-center gap-2`}
        >
          <MessageCircle className={`w-4 h-4 ${t.iconoBoton}`} />
          Pedir mi link por WhatsApp
        </a>
      )}
    </div>
  );
}
