import { useState } from "react";
import { Link } from "react-router-dom";
import { apiFetch, descargarArchivo } from "../api/client";
import { FileCheck2, Download, X } from "lucide-react";

const pesos = (n) => `$${Number(n || 0).toLocaleString("es-AR", { maximumFractionDigits: 2 })}`;

// Factura electrónica (ARCA) de una venta de mostrador.
export default function FacturarVentaModal({ venta, tallerInfo, onCerrar, onEmitido }) {
  const [cbteTipo, setCbteTipo] = useState(""); // "" = automático según la condición del taller
  const [docTipo, setDocTipo] = useState(99);
  const [docNro, setDocNro] = useState("");
  const [emitiendo, setEmitiendo] = useState(false);
  const [error, setError] = useState(null);
  const [comprobante, setComprobante] = useState(venta.comprobante_arca || null);
  const [bajando, setBajando] = useState(false);

  const bloqueada = Boolean(tallerInfo) && !(tallerInfo.arca_configurado || tallerInfo.arca_simulacion);
  const necesitaDoc = Number(docTipo) !== 99;
  const falta = necesitaDoc && !docNro.replace(/\D/g, "");

  const emitir = async () => {
    setEmitiendo(true);
    setError(null);
    try {
      const res = await apiFetch(`/gestion/ventas-mostrador/${venta.id}/facturar-arca`, {
        method: "POST",
        body: JSON.stringify({
          ...(cbteTipo ? { cbte_tipo: Number(cbteTipo) } : {}),
          doc_tipo: Number(docTipo),
          doc_nro: docNro.trim() || "0",
        }),
      });
      setComprobante(res.data);
      onEmitido(res.data);
    } catch (e) {
      setError(e.message || "No se pudo emitir el comprobante.");
    } finally {
      setEmitiendo(false);
    }
  };

  const bajarPdf = async () => {
    setBajando(true);
    setError(null);
    try {
      await descargarArchivo(`/gestion/comprobantes/${comprobante.id}/pdf`, `Factura ${comprobante.numero || comprobante.cbte_nro}.pdf`);
    } catch (e) {
      setError(e.message || "No se pudo descargar el PDF.");
    } finally {
      setBajando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" role="dialog" aria-label="Facturar venta">
      <div className="bg-white rounded-xl border border-stone-300 shadow-2xl w-full max-w-md p-4 space-y-3 text-xs">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-black flex items-center gap-1.5"><FileCheck2 className="w-4 h-4 text-amber-700" /> Facturar venta de mostrador</h2>
            <p className="font-semibold text-stone-600">{venta.descripcion} · {pesos(venta.total)}</p>
          </div>
          <button type="button" onClick={onCerrar} aria-label="Cerrar" className="p-1 text-stone-500 hover:text-stone-900 cursor-pointer"><X className="w-4 h-4" /></button>
        </div>

        {bloqueada && !comprobante && (
          <p className="bg-amber-50 border border-amber-300 text-amber-950 rounded-lg px-3 py-2 font-bold">Este taller todavía no tiene el certificado de ARCA cargado, por eso no se pueden emitir comprobantes fiscales.</p>
        )}
        {tallerInfo?.arca_simulacion && !comprobante && (
          <p className="bg-red-50 border border-red-300 text-red-900 rounded-lg px-3 py-2 font-black">MODO DE PRUEBA: el comprobante NO tiene validez fiscal.</p>
        )}
        {error && <p role="alert" className="bg-red-50 border border-red-300 text-red-800 rounded-lg px-3 py-2 font-bold">{error}</p>}

        {!comprobante ? (
          <>
            <div className="grid grid-cols-2 gap-2">
              <label className="font-bold text-stone-700">Comprobante
                <select aria-label="Tipo de comprobante" value={cbteTipo} onChange={(e) => setCbteTipo(e.target.value)} className="mt-0.5 w-full bg-white border border-stone-300 rounded-lg px-2 py-1.5 font-bold">
                  <option value="">Automático (según tu condición)</option>
                  <option value="11">Factura C</option>
                  <option value="6">Factura B</option>
                  <option value="1">Factura A</option>
                </select>
              </label>
              <label className="font-bold text-stone-700">Cliente
                <select aria-label="Documento del cliente" value={docTipo} onChange={(e) => setDocTipo(Number(e.target.value))} className="mt-0.5 w-full bg-white border border-stone-300 rounded-lg px-2 py-1.5 font-bold">
                  <option value={99}>Consumidor final</option>
                  <option value={96}>Con DNI</option>
                  <option value={80}>Con CUIT</option>
                </select>
              </label>
            </div>
            {necesitaDoc && (
              <label className="block font-bold text-stone-700">{Number(docTipo) === 80 ? "CUIT del cliente" : "DNI del cliente"}
                <input aria-label="Número de documento" inputMode="numeric" value={docNro} onChange={(e) => setDocNro(e.target.value)} className="mt-0.5 w-full bg-white border border-stone-300 rounded-lg px-2.5 py-1.5 font-mono" />
              </label>
            )}
            <button type="button" onClick={emitir} disabled={emitiendo || bloqueada || falta} className="w-full bg-stone-900 hover:bg-stone-800 disabled:opacity-50 text-white font-extrabold px-3.5 py-2 rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:cursor-not-allowed">
              <FileCheck2 className="w-3.5 h-3.5 text-amber-400" />
              {emitiendo ? "Emitiendo..." : tallerInfo?.arca_simulacion ? "Emitir comprobante DE PRUEBA" : "Emitir factura"}
            </button>
          </>
        ) : (
          <div className="space-y-2">
            <p className={`rounded-lg px-3 py-2 font-mono ${comprobante.simulado ? "bg-red-50 border border-red-300 text-red-950" : "bg-emerald-100 border border-emerald-300 text-emerald-950"}`}>
              {comprobante.simulado && <strong className="block font-sans uppercase">Comprobante de prueba: sin validez fiscal</strong>}
              <strong>Comprobante {comprobante.numero || comprobante.cbte_nro}</strong> · CAE {comprobante.cae}
            </p>
            <button type="button" onClick={bajarPdf} disabled={bajando} className="w-full bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-stone-950 font-extrabold px-3.5 py-2 rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer">
              <Download className="w-3.5 h-3.5" /> {bajando ? "Generando PDF..." : "Descargar factura en PDF"}
            </button>
            <Link to="/admin/facturas" className="block text-center font-bold underline text-stone-700">¿Hay un error? Anulala en Facturas</Link>
          </div>
        )}
      </div>
    </div>
  );
}
