import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { apiFetch } from "../api/client";

// El taller conecta su propia cuenta: autoriza en la página de Mercado Pago y vuelve acá.
export default function ConectarMercadoPago() {
  const { hash, search } = useLocation();
  const vuelta = new URLSearchParams(search).get("mp");
  const [estado, setEstado] = useState(null);
  const [ocupado, setOcupado] = useState(false);
  const [error, setError] = useState(vuelta === "error" ? "No se pudo conectar. Probá de nuevo." : null);
  const seccion = useRef(null);

  useEffect(() => {
    apiFetch("/gestion/mercadopago").then((r) => setEstado(r.data)).catch(() => {}); // si falla, la sección no se muestra
  }, []);
  const visible = Boolean(estado?.disponible);
  useEffect(() => {
    if (visible && hash === "#mercadopago") seccion.current?.scrollIntoView();
  }, [visible, hash]);

  if (!visible) return null;

  const pedir = async (fn) => {
    setOcupado(true);
    setError(null);
    try { await fn(); } catch (e) { setError(e.message || "No se pudo completar."); } finally { setOcupado(false); }
  };
  const conectar = () => pedir(async () => {
    const r = await apiFetch("/gestion/mercadopago/conectar", { method: "POST" });
    window.location.assign(r.data.url);
  });
  const desconectar = () => {
    if (!window.confirm("Los links de pago que ya mandaste siguen funcionando, pero esos cobros no se van a anotar solos. ¿Desconectar?")) return;
    pedir(async () => {
      await apiFetch("/gestion/mercadopago", { method: "DELETE" });
      setEstado((e) => ({ ...e, conectado: false }));
    });
  };

  return (
    <section ref={seccion} className="mt-6 scroll-mt-20 bg-white border-2 border-stone-300 rounded-2xl p-4 space-y-3">
      <h2 className="text-xl font-black text-stone-900">Mercado Pago</h2>
      {error && <p role="alert" className="text-sm font-bold text-red-700">{error}</p>}
      {estado.conectado ? (
        <>
          <p className="text-sm font-bold text-emerald-800">Conectado. Ya podés mandar links de pago desde cada orden.</p>
          <button type="button" disabled={ocupado} onClick={desconectar} className="px-4 py-2 rounded-lg border border-stone-300 text-sm font-extrabold cursor-pointer disabled:opacity-50">Desconectar</button>
        </>
      ) : (
        <>
          <p className="text-sm font-semibold text-stone-600">Mandale a tu cliente un link para pagar. La plata entra directo a tu cuenta y el cobro se anota solo en la orden. Mercado Pago cobra su comisión de siempre.</p>
          <button type="button" disabled={ocupado} onClick={conectar} className="px-5 py-3 rounded-lg bg-stone-900 text-amber-400 font-black cursor-pointer disabled:opacity-50">{ocupado ? "Abriendo..." : "Conectar mi Mercado Pago"}</button>
        </>
      )}
    </section>
  );
}
