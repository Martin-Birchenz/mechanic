import { useState } from "react";
import { Lock, ShieldCheck, AlertCircle } from "lucide-react";

// Pide los últimos 4 dígitos del celular registrado en el taller para mostrar el
// detalle completo (repuestos, fotos, total y saldo). `onVerificar` recibe los
// dígitos y debe devolver una promesa que falle si no coinciden.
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

export default function VerificarDetalle({ onVerificar, tema = "ambar" }) {
  const t = TEMAS[tema] || TEMAS.ambar;
  const [digitos, setDigitos] = useState("");
  const [verificando, setVerificando] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!/^\d{4}$/.test(digitos)) {
      setError("Ingresá los últimos 4 dígitos de tu celular.");
      return;
    }
    setVerificando(true);
    setError(null);
    try {
      await onVerificar(digitos);
      // Si salió bien, el padre reemplaza el resultado y este componente desaparece.
    } catch (err) {
      setError(err.message || "No pudimos verificar los datos.");
      setVerificando(false);
    }
  };

  return (
    <div className={`${t.caja} rounded-xl p-3.5`}>
      <span
        className={`text-[11px] font-extrabold uppercase tracking-wider ${t.titulo} flex items-center gap-1.5 mb-1`}
      >
        <Lock className={`w-3.5 h-3.5 ${t.icono}`} />
        Detalle del trabajo, fotos y saldo
      </span>
      <p className={`text-xs font-semibold ${t.texto} leading-relaxed mb-3`}>
        Por seguridad, para ver el detalle ingresá los últimos 4 dígitos del
        celular que dejaste en el taller. También podés usar el link de
        seguimiento que te enviaron por WhatsApp.
      </p>

      <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          inputMode="numeric"
          autoComplete="off"
          maxLength={4}
          value={digitos}
          onChange={(e) => setDigitos(e.target.value.replace(/\D/g, ""))}
          placeholder="Últimos 4 dígitos"
          aria-label="Últimos 4 dígitos de tu celular"
          style={{ fontFamily: "'JetBrains Mono', monospace" }}
          className={`flex-1 bg-white border-2 ${t.input} rounded-xl px-3 py-2.5 text-sm font-extrabold tracking-widest placeholder:font-sans placeholder:text-xs placeholder:tracking-normal outline-none`}
        />
        <button
          type="submit"
          disabled={verificando}
          className={`${t.boton} disabled:opacity-60 text-white font-extrabold text-xs px-4 py-2.5 rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer`}
        >
          <ShieldCheck className={`w-4 h-4 ${t.iconoBoton}`} />
          {verificando ? "Verificando..." : "Ver detalle"}
        </button>
      </form>

      {error && (
        <div className="mt-2.5 bg-red-100 border border-red-400 text-red-900 font-bold px-3 py-2 rounded-lg text-xs flex items-start gap-2">
          <AlertCircle className="w-4 h-4 flex-shrink-0 mt-px" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
