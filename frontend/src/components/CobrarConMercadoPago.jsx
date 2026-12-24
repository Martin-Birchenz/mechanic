import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { apiFetch } from "../api/client";

const boton = "px-3 py-2 rounded-lg font-extrabold text-xs cursor-pointer disabled:opacity-50";

// Link de pago por el saldo de la orden, con el Mercado Pago del taller.
export default function CobrarConMercadoPago({ orden, tallerNombre, onAcreditado }) {
  const [estado, setEstado] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [msg, setMsg] = useState(null);
  const ruta = `/ordenes/${orden.id}/cobro-mp`;

  // Al abrir la orden también se pregunta si el link ya se pagó.
  useEffect(() => {
    let vivo = true;
    apiFetch(ruta)
      .then((r) => { if (vivo) { setEstado(r.data); if (r.data.acreditado) onAcreditado(); } })
      .catch(() => {}); // es un extra: si falla, la orden se usa igual
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo al abrir la orden
  }, [ruta]);

  if (!estado?.disponible) return null;

  const pedir = async (fn) => {
    setOcupado(true);
    setMsg(null);
    try { await fn(); } catch (e) { setMsg(e.message || "No se pudo completar."); } finally { setOcupado(false); }
  };
  const crear = () => pedir(async () => {
    const r = await apiFetch(ruta, { method: "POST" });
    setEstado((e) => ({ ...e, link: r.data }));
  });
  const verificar = () => pedir(async () => {
    const r = await apiFetch(ruta);
    if (r.data.acreditado) onAcreditado();
    else setMsg("Todavía no figura el pago.");
  });
  const copiar = () => pedir(async () => {
    await navigator.clipboard.writeText(estado.link.url);
    setMsg("Link copiado.");
  });

  const pesos = (n) => `$${Number(n).toLocaleString("es-AR")}`;
  const tel = String(orden.cliente_telefono || "").replace(/\D/g, "");
  const texto = estado.link && `Hola ${orden.cliente_nombre}, te paso el link para pagar ${pesos(estado.link.monto)} de tu ${orden.marca} ${orden.modelo} en ${tallerNombre || "el taller"}: ${estado.link.url}`;

  return (
    <div className="bg-sky-50 border border-sky-200 rounded-xl p-3 space-y-2">
      <span className="font-black text-sky-950 uppercase text-[11px]">Cobrar con Mercado Pago</span>
      {!estado.conectado ? (
        <p className="text-xs font-semibold text-stone-700"><Link to="/admin/mi-taller#mercadopago" className="font-extrabold underline">Conectá tu Mercado Pago</Link> y mandale al cliente un link para pagar.</p>
      ) : !estado.link ? (
        <button type="button" disabled={ocupado} onClick={crear} className={`${boton} w-full text-sm bg-sky-700 hover:bg-sky-800 text-white`}>
          {ocupado ? "Creando..." : `Crear link de pago por ${pesos(orden.saldo_pendiente)}`}
        </button>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {tel && <a href={`https://wa.me/${tel.startsWith("54") ? tel : `549${tel}`}?text=${encodeURIComponent(texto)}`} target="_blank" rel="noreferrer" className={`${boton} bg-emerald-700 text-white`}>Enviar por WhatsApp</a>}
            <button type="button" onClick={copiar} className={`${boton} bg-white border border-stone-300`}>Copiar link</button>
            <button type="button" disabled={ocupado} onClick={verificar} className={`${boton} bg-white border border-stone-300`}>¿Ya pagó?</button>
          </div>
          <p className="text-[11px] font-semibold text-stone-600">Link por {pesos(estado.link.monto)}, vale 7 días. Cuando pague, el cobro se anota solo.</p>
        </>
      )}
      {msg && <p role="status" className="text-xs font-bold text-stone-800">{msg}</p>}
    </div>
  );
}
