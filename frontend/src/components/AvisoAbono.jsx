import { useEffect, useState } from "react";
import { AlertCircle, X } from "lucide-react";
import { apiFetch } from "../api/client";
import { fechaCorta } from "../lib/imprimir";
import PagarConMercadoPago from "./PagarConMercadoPago";

// Aviso discreto (abajo a la derecha) cuando el abono del sistema está por vencer o vencido.
// Solo avisa: nunca bloquea nada. Lo ve solo el administrador del taller.
export default function AvisoAbono({ user }) {
  const [abono, setAbono] = useState(null);
  const [oculto, setOculto] = useState(false);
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

  return (
    <div role="status" className={`fixed bottom-4 right-4 z-30 max-w-xs rounded-xl border-2 shadow-lg p-3 flex gap-2 items-start text-sm font-bold ${vencido ? "bg-red-50 border-red-300 text-red-900" : "bg-amber-50 border-amber-300 text-amber-900"}`}>
      <AlertCircle className="w-5 h-5 shrink-0" />
      <div className="flex-1">
        <p>{texto}</p>
        <p className="text-xs font-semibold mt-1">El sistema sigue funcionando normal.{abono.mp_disponible ? " Podés pagarlo ahora con Mercado Pago:" : " Coordiná el pago con MB Software."}</p>
        {abono.mp_disponible && <div className="mt-2"><PagarConMercadoPago monto={abono.monto} /></div>}
      </div>
      <button type="button" onClick={() => setOculto(true)} aria-label="Cerrar aviso" className="cursor-pointer"><X className="w-4 h-4" /></button>
    </div>
  );
}
