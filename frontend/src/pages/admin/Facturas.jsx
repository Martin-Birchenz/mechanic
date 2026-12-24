import { useCallback, useEffect, useState } from "react";
import { Download, FileSpreadsheet, FileText } from "lucide-react";
import AdminNavbar from "../../components/AdminNavbar";
import { apiFetch, descargarArchivo } from "../../api/client";
import Cargando from "../../components/Cargando";

const LETRA = { 1: "A", 6: "B", 11: "C", 3: "A", 8: "B", 13: "C" };
const DOC = { 80: "CUIT", 86: "CUIL", 96: "DNI", 99: "" };
const mesActual = () => new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 7);
const fecha = (ymd) => String(ymd || "").split("-").reverse().join("/");
const pesos = (n) => Number(n || 0).toLocaleString("es-AR", { style: "currency", currency: "ARS" });
const nombre = (c) => `${c.es_nota ? "Nota de crédito" : "Factura"} ${LETRA[c.cbte_tipo] || ""}`;
// Las notas de crédito restan.
const signo = (c) => (c.es_nota ? -1 : 1);
const sumar = (filas, campo) => Math.round(filas.reduce((a, c) => a + signo(c) * c[campo], 0) * 100) / 100;

async function bajarPlanilla(filas, mes) {
  const XLSX = await import("@e965/xlsx");
  const hoja = XLSX.utils.aoa_to_sheet([
    ["Fecha", "Comprobante", "Punto de venta", "Número", "Documento", "N° documento", "Cliente", "Neto", "IVA", "Total", "CAE", "Vto. CAE"],
    ...filas.map((c) => [
      fecha(c.fecha), nombre(c), c.pto_vta, Number(c.cbte_nro), DOC[c.doc_tipo] ?? "", Number(c.doc_tipo) === 99 ? "" : String(c.doc_nro),
      c.cliente || "Consumidor final", signo(c) * c.importe_neto, signo(c) * c.importe_iva, signo(c) * c.importe_total, String(c.cae), String(c.cae_vto || ""),
    ]),
    ["", "", "", "", "", "", "TOTAL", sumar(filas, "importe_neto"), sumar(filas, "importe_iva"), sumar(filas, "importe_total")],
  ]);
  hoja["!cols"] = [11, 18, 14, 10, 11, 14, 28, 14, 14, 14, 17, 11].map((wch) => ({ wch }));
  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, hoja, mes);
  XLSX.writeFile(libro, `Facturas ${mes}.xlsx`);
}

// Todo lo facturado con ARCA en el mes: PDF, nota de crédito y planilla para el contador.
export default function Facturas() {
  const [mes, setMes] = useState(mesActual);
  const [filas, setFilas] = useState(null);
  const [msg, setMsg] = useState(null);
  const [anulando, setAnulando] = useState(null);

  const cargar = useCallback(
    () => apiFetch(`/gestion/comprobantes?mes=${mes}`)
      .then((r) => setFilas(r.data || []))
      .catch((e) => { setFilas([]); setMsg({ ok: false, texto: e.message || "No se pudieron cargar las facturas." }); }),
    [mes],
  );
  useEffect(() => { cargar(); }, [cargar]);

  const reales = (filas || []).filter((c) => !c.prueba);

  const intentar = async (accion) => {
    setMsg(null);
    try { await accion(); } catch (e) { setMsg({ ok: false, texto: e.message || "No se pudo completar." }); }
  };

  const anular = (c) => {
    if (!window.confirm(`Vas a anular la ${nombre(c)} ${c.numero} por ${pesos(c.importe_total)} con una nota de crédito.\n\nNo se puede deshacer. Si ya la cobraste, el cobro no cambia: la devolución se registra aparte.`)) return;
    setAnulando(c.id);
    intentar(async () => {
      const r = await apiFetch(`/gestion/comprobantes/${c.id}/nota-credito`, { method: "POST" });
      setMsg({ ok: true, texto: `Nota de crédito ${r.data.numero} emitida. ${c.orden_id ? `La orden #${c.orden_id}` : "La venta"} ya se puede corregir y facturar de nuevo.` });
      await cargar();
    }).finally(() => setAnulando(null));
  };

  return (
    <div className="min-h-screen bg-stone-100 text-stone-900 pb-36">
      <AdminNavbar />
      <main className="max-w-5xl mx-auto px-3 sm:px-6 py-4 space-y-4">
        <div className="bg-white border border-stone-300 rounded-xl p-4 space-y-3">
          <div>
            <h2 className="text-xl font-black">Facturas</h2>
            <p className="text-sm font-semibold text-stone-600">Lo que facturaste con ARCA, mes por mes. Se emiten desde cada orden o venta.</p>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="text-xs font-bold text-stone-700">
              Mes
              <input type="month" value={mes} max={mesActual()} onChange={(e) => { if (e.target.value) { setFilas(null); setMes(e.target.value); } }} className="block mt-1 border border-stone-300 rounded-lg px-3 py-2 text-base font-semibold" />
            </label>
            <button type="button" disabled={!reales.length} onClick={() => intentar(() => bajarPlanilla(reales, mes))} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-stone-900 text-white font-extrabold text-sm disabled:opacity-50 cursor-pointer">
              <FileSpreadsheet className="w-4 h-4 text-amber-400" /> Planilla para el contador
            </button>
          </div>
          {reales.length > 0 && (
            <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
              {[["Neto", "importe_neto"], ["IVA", "importe_iva"], ["Total facturado", "importe_total"]].map(([t, k]) => (
                <div key={k} className="flex gap-2"><dt className="font-bold text-stone-500">{t}</dt><dd className="font-black">{pesos(sumar(reales, k))}</dd></div>
              ))}
            </dl>
          )}
        </div>

        {msg && <p role={msg.ok ? "status" : "alert"} className={`rounded-lg border p-3 text-sm font-bold ${msg.ok ? "bg-emerald-50 border-emerald-300 text-emerald-900" : "bg-red-50 border-red-300 text-red-800"}`}>{msg.texto}</p>}

        {filas === null ? (
          <p className="p-6 text-center font-bold text-stone-500"><Cargando /></p>
        ) : filas.length === 0 ? (
          <div className="border-2 border-dashed border-stone-300 rounded-xl p-8 text-center">
            <FileText className="w-8 h-8 mx-auto text-stone-400" />
            <p className="mt-2 font-bold text-stone-600">No hay facturas en este mes.</p>
          </div>
        ) : (
          <ul className="space-y-2">
            {filas.map((c) => (
              <li key={c.id} className="bg-white border border-stone-300 rounded-xl p-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                <div className="flex-1 min-w-52">
                  <div className="flex flex-wrap items-center gap-2 font-black">
                    {nombre(c)} <span className="font-mono text-sm">{c.numero}</span>
                    {c.anulada && <span className="text-xs px-2 py-0.5 rounded bg-stone-200 text-stone-700">Anulada</span>}
                    {c.prueba && <span className="text-xs px-2 py-0.5 rounded bg-red-100 text-red-800">De prueba</span>}
                  </div>
                  <div className="text-xs font-semibold text-stone-600">
                    {fecha(c.fecha)} · {c.cliente || "Consumidor final"} · {c.orden_id ? `Orden #${c.orden_id}` : "Venta de mostrador"}
                  </div>
                </div>
                <div className={`font-black ${c.anulada ? "line-through text-stone-400" : ""}`}>{pesos(signo(c) * c.importe_total)}</div>
                <div className="flex gap-2">
                  <button type="button" onClick={() => intentar(() => descargarArchivo(`/gestion/comprobantes/${c.id}/pdf`, `${nombre(c)} ${c.numero}.pdf`))} className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-300 font-extrabold text-xs hover:bg-stone-100 cursor-pointer">
                    <Download className="w-3.5 h-3.5" /> PDF
                  </button>
                  {c.puede_anular && (
                    <button type="button" disabled={anulando !== null} onClick={() => anular(c)} className="px-3 py-2 rounded-lg border border-red-300 text-red-800 font-extrabold text-xs hover:bg-red-50 disabled:opacity-50 cursor-pointer">
                      {anulando === c.id ? "Anulando..." : "Anular"}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
