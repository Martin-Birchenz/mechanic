import { useState } from "react";
import { apiFetch } from "../api/client";
import { dinero } from "../lib/imprimir";

// Elegir cuántos meses y pasar a pagar con Mercado Pago. Se usa en el aviso y en "Mi abono".
export default function PagarConMercadoPago({ monto }) {
  const [meses, setMeses] = useState(1);
  const [yendo, setYendo] = useState(false);
  const [fallo, setFallo] = useState("");

  const pagar = async () => {
    setFallo(""); setYendo(true);
    try {
      const r = await apiFetch("/gestion/mi-abono/pagar", { method: "POST", body: JSON.stringify({ meses }) });
      window.location.href = r.data.url;
    } catch (e) { setFallo(e.message); setYendo(false); }
  };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Meses a pagar" value={meses} onChange={(e) => setMeses(Number(e.target.value))} className="border border-current/30 rounded-lg px-2 py-1.5 text-xs font-bold bg-white text-stone-900">
          {[1, 2, 3, 6, 12].map((m) => <option key={m} value={m}>{m} {m === 1 ? "mes" : "meses"} · {dinero(monto * m)}</option>)}
        </select>
        <button type="button" onClick={pagar} disabled={yendo} className="bg-stone-900 text-amber-400 font-black text-xs rounded-lg px-3 py-1.5 disabled:opacity-60 cursor-pointer">{yendo ? "Abriendo…" : "Pagar con Mercado Pago"}</button>
      </div>
      {fallo && <p role="alert" className="text-xs font-extrabold mt-1">{fallo}</p>}
    </div>
  );
}
