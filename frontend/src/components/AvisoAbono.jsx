import { useEffect, useState } from "react";
import { AlertCircle, X } from "lucide-react";
import { apiFetch } from "../api/client";
import { fechaCorta, dinero } from "../lib/imprimir";

// Aviso discreto (abajo a la derecha) cuando el abono del sistema está por vencer o vencido.
// Solo avisa: nunca bloquea nada. Lo ve solo el administrador del taller.
export default function AvisoAbono({ user }) {
  const [abono, setAbono] = useState(null);
  const [oculto, setOculto] = useState(false);
  const [meses, setMeses] = useState(1);
  const [yendo, setYendo] = useState(false);
  const [fallo, setFallo] = useState("");
  const esAdminTaller = user?.rol === "ADMIN";

  useEffect(() => {
    if (!esAdminTaller) return;
    let vivo = true;
    apiFetch("/gestion/mi-abono")
      .then((r) => { if (vivo) setAbono(r?.data || null); })
      .catch(() => {});
    return () => { vivo = false; };
  }, [esAdminTaller]);

  if (!esAdminTaller || oculto || !abono || !["POR_VENCER", "VENCIDO"].includes(abono.estado)) return null;
  const vencido = abono.estado === "VENCIDO";
  const dias = Math.abs(abono.dias);
  const texto = vencido
    ? `El abono del sistema venció el ${fechaCorta(abono.vence)} (hace ${dias} ${dias === 1 ? "día" : "días"}).`
    : abono.dias === 0
      ? "El abono del sistema vence hoy."
      : `El abono del sistema vence el ${fechaCorta(abono.vence)} (en ${dias} ${dias === 1 ? "día" : "días"}).`;

  const pagar = async () => {
    setFallo(""); setYendo(true);
    try {
      const r = await apiFetch("/gestion/mi-abono/pagar", { method: "POST", body: JSON.stringify({ meses }) });
      window.location.href = r.data.url;
    } catch (e) { setFallo(e.message); setYendo(false); }
  };

  return (
    <div role="status" className={`fixed bottom-4 right-4 z-30 max-w-xs rounded-xl border-2 shadow-lg p-3 flex gap-2 items-start text-sm font-bold ${vencido ? "bg-red-50 border-red-300 text-red-900" : "bg-amber-50 border-amber-300 text-amber-900"}`}>
      <AlertCircle className="w-5 h-5 shrink-0" />
      <div className="flex-1">
        <p>{texto}</p>
        <p className="text-xs font-semibold mt-1">El sistema sigue funcionando normal.{abono.mp_disponible ? " Podés pagarlo ahora con Mercado Pago:" : " Coordiná el pago con MB Software."}</p>
        {abono.mp_disponible && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <select aria-label="Meses a pagar" value={meses} onChange={(e) => setMeses(Number(e.target.value))} className="border border-current/30 rounded-lg px-2 py-1.5 text-xs font-bold bg-white text-stone-900">
              {[1, 2, 3, 6, 12].map((m) => <option key={m} value={m}>{m} {m === 1 ? "mes" : "meses"} · {dinero(abono.monto * m)}</option>)}
            </select>
            <button type="button" onClick={pagar} disabled={yendo} className="bg-stone-900 text-amber-400 font-black text-xs rounded-lg px-3 py-1.5 disabled:opacity-60 cursor-pointer">{yendo ? "Abriendo…" : "Pagar con Mercado Pago"}</button>
          </div>
        )}
        {fallo && <p role="alert" className="text-xs font-extrabold mt-1">{fallo}</p>}
      </div>
      <button type="button" onClick={() => setOculto(true)} aria-label="Cerrar aviso" className="cursor-pointer"><X className="w-4 h-4" /></button>
    </div>
  );
}
