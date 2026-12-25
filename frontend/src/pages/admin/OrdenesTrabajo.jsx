import { useState, useEffect, useMemo, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import { descargarArchivo, apiFetch } from "../../api/client";
import { useAuth } from "../../context/AuthContext";
import AdminNavbar from "../../components/AdminNavbar";
import EditarOTModal from "../../components/EditarOTModal";
import CobrarConMercadoPago from "../../components/CobrarConMercadoPago";
import PrimerosPasos from "../../components/PrimerosPasos";
import ProximoServiceModal from "../../components/ProximoServiceModal";
import MecanicoDeLaOrden from "../../components/MecanicoDeLaOrden";
import { abrirImpresion, htmlRecibo, htmlLineasIva, dinero } from "../../lib/imprimir";
import { desglosarIva, discriminaIva, ALICUOTA_IVA } from "../../lib/iva";
import {
  Plus,
  CheckCircle,
  Car,
  RefreshCw,
  MessageCircle,
  Printer,
  History,
  AlertCircle,
  Camera,
  Search,
  X,
  Upload,
  Barcode,
  Wrench,
  FileCheck2,
  Download,
  Link2,
} from "lucide-react";
import Cargando from "../../components/Cargando";

const ESTADOS = [
  { value: "INGRESADO", label: "1. Ingresado" },
  { value: "EN_DIAGNOSTICO", label: "2. En Diagnóstico" },
  { value: "ESPERANDO_REPUESTO", label: "3. Esperando Repuesto" },
  { value: "EN_REPARACION", label: "4. En Reparación" },
  { value: "LISTO", label: "5. LISTO PARA RETIRAR" },
  { value: "ENTREGADO", label: "6. Entregado" },
];

// Paso siguiente con un toque (desde "esperando repuesto" se vuelve a reparación).
const SIGUIENTE_ESTADO = {
  INGRESADO: "EN_DIAGNOSTICO",
  EN_DIAGNOSTICO: "EN_REPARACION",
  ESPERANDO_REPUESTO: "EN_REPARACION",
  EN_REPARACION: "LISTO",
  LISTO: "ENTREGADO",
};
const etiquetaEstado = (v) => ESTADOS.find((e) => e.value === v)?.label.replace(/^\d\.\s*/, "") || v;

const BADGE_ESTADO = {
  INGRESADO: "bg-stone-200 text-stone-800 border-stone-300",
  EN_DIAGNOSTICO: "bg-amber-100 text-amber-900 border-amber-300",
  ESPERANDO_REPUESTO: "bg-orange-100 text-orange-900 border-orange-300",
  EN_REPARACION: "bg-blue-100 text-blue-900 border-blue-300",
  LISTO: "bg-emerald-100 text-emerald-900 border-emerald-400",
  ENTREGADO: "bg-stone-100 text-stone-500 border-stone-300",
};

function normalizarFotos(ot) {
  if (Array.isArray(ot?.fotos)) return ot.fotos;
  if (typeof ot?.fotos === "string") {
    try {
      const parsed = JSON.parse(ot.fotos);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

function normalizarRepuestos(ot) {
  const raw = ot?.repuestos ?? ot?.trabajos_realizados ?? [];
  if (Array.isArray(raw)) return raw;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }
  return [];
}

// ARCA informa el vencimiento del CAE como AAAAMMDD.
const fmtVtoCae = (v) => {
  const t = String(v || "").replace(/\D/g, "");
  return t.length === 8 ? `${t.slice(6, 8)}/${t.slice(4, 6)}/${t.slice(0, 4)}` : v || "-";
};

const plata = (n) => `${Number(n) < 0 ? "-" : ""}${dinero(Math.abs(Math.round(Number(n) || 0)))}`;

// Plata que ya corresponde cobrar: el trabajo está terminado y queda saldo.
const debeOrden = (o) => (o.estado === "LISTO" || o.estado === "ENTREGADO") && Number(o.saldo_pendiente) > 0.009;

export default function OrdenesTrabajo() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [ordenes, setOrdenes] = useState([]);
  const [tallerInfo, setTallerInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notif, setNotif] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);

  // Alta densidad: búsqueda, escaneo por código, filtro y vista compacta
  const [filtro, setFiltro] = useState("ACTIVOS");
  const [busqueda, setBusqueda] = useState("");
  const [modoEscaneo, setModoEscaneo] = useState(true);
  // En el celular arranca en tarjetas (la tabla no entra en una pantalla chica).
  const [vistaCompacta, setVistaCompacta] = useState(
    () => typeof window === "undefined" || window.matchMedia("(min-width: 768px)").matches,
  );
  const inputBusquedaRef = useRef(null);

  // Modal de detalle / repuestos / ARCA de la orden
  const [detalleOT, setDetalleOT] = useState(null);
  const [editandoOT, setEditandoOT] = useState(false);
  const [entregada, setEntregada] = useState(null); // orden recién entregada: se propone el próximo service
  const [cbteTipo, setCbteTipo] = useState(11); // 11: Factura C | 6: Factura B | 1: Factura A
  const [docTipo, setDocTipo] = useState(99); // 99: Cons. Final | 80: CUIT | 96: DNI
  const [docNro, setDocNro] = useState("0");
  const [emitiendoArca, setEmitiendoArca] = useState(false);
  const [comprobanteArca, setComprobanteArca] = useState(null);
  const [bajandoPdf, setBajandoPdf] = useState(false);
  const [errorPdf, setErrorPdf] = useState(null);

  const handleDescargarFactura = async () => {
    if (!comprobanteArca?.id) return;
    setBajandoPdf(true);
    setErrorPdf(null);
    try {
      await descargarArchivo(
        `/gestion/comprobantes/${comprobanteArca.id}/pdf`,
        `Factura ${comprobanteArca.numero || comprobanteArca.cbte_nro}.pdf`,
      );
    } catch (e) {
      setErrorPdf(e.message);
    } finally {
      setBajandoPdf(false);
    }
  };

  // Cobro de la orden abierta en el detalle
  const [cobroMonto, setCobroMonto] = useState("");
  const [cobroMetodo, setCobroMetodo] = useState("EFECTIVO");
  const [cobroNotas, setCobroNotas] = useState("");
  const [cobrando, setCobrando] = useState(false);
  const [ultimoCobro, setUltimoCobro] = useState(null);

  // Modal de fotos por orden
  const [fotoModalOT, setFotoModalOT] = useState(null);
  const [fotoUrl, setFotoUrl] = useState("");
  const [archivoFoto, setArchivoFoto] = useState(null);
  const [fotoEtiqueta, setFotoEtiqueta] = useState("");
  const [guardandoFoto, setGuardandoFoto] = useState(false);

  const loadOrdenes = async () => {
    try {
      setLoading(true);
      setErrorMsg(null);
      const [resOrdenes, resTaller] = await Promise.allSettled([
        apiFetch("/ordenes"),
        apiFetch("/gestion/mi-taller"),
      ]);

      if (resOrdenes.status === "fulfilled") {
        setOrdenes(resOrdenes.value.data || []);
      } else {
        throw resOrdenes.reason;
      }

      if (resTaller.status === "fulfilled" && resTaller.value?.data) {
        setTallerInfo(resTaller.value.data);
      }
    } catch (err) {
      setErrorMsg(err.message || "Error al cargar las órdenes del taller");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOrdenes();
  }, []);

  const mostrarAviso = (texto) => {
    setNotif(texto);
    setTimeout(() => setNotif(null), 4000);
  };

  const esAdmin = user?.rol === "ADMIN" || user?.rol === "SUPERADMIN";

  // Ganancia del mes para la portada. Si falla, el tablero funciona igual y no se muestra.
  const [gananciaMes, setGananciaMes] = useState(null);
  useEffect(() => {
    if (!esAdmin) return undefined;
    let vivo = true;
    const hoy = new Date();
    apiFetch(`/gestion/estadisticas?mes=${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, "0")}`)
      .then((r) => vivo && setGananciaMes(r.data || null))
      .catch(() => {});
    return () => { vivo = false; };
  }, [esAdmin]);

  // Copia el link de seguimiento de la orden (se crea la primera vez que se pide).
  const copiarLinkSeguimiento = async (ordenId) => {
    try {
      const res = await apiFetch(`/ordenes/${ordenId}/link-publico`, {
        method: "POST",
      });
      const link = `${window.location.origin}${res.data.ruta}`;
      try {
        await navigator.clipboard.writeText(link);
        mostrarAviso("Link de seguimiento copiado.");
      } catch {
        window.prompt("Copiá este link:", link);
      }
    } catch (err) {
      setErrorMsg(err.message || "No se pudo obtener el link de seguimiento.");
    }
  };

  // Genera un link nuevo: el anterior (por ejemplo, el que el cliente compartió) deja de funcionar.
  const regenerarLinkSeguimiento = async (ordenId) => {
    const seguro = window.confirm(
      "Se va a generar un link nuevo y el anterior va a dejar de funcionar.\n\nSi ya se lo mandaste al cliente, tenés que enviarle el nuevo. ¿Continuar?",
    );
    if (!seguro) return;
    try {
      const res = await apiFetch(`/ordenes/${ordenId}/link-publico/regenerar`, {
        method: "POST",
      });
      const link = `${window.location.origin}${res.data.ruta}`;
      try {
        await navigator.clipboard.writeText(link);
        mostrarAviso("Link nuevo generado y copiado. El anterior ya no funciona.");
      } catch {
        window.prompt("Link nuevo (copialo):", link);
      }
    } catch (err) {
      setErrorMsg(err.message || "No se pudo generar el link nuevo.");
    }
  };

  // Anula el link sin crear otro: nadie puede entrar hasta que se pida uno nuevo.
  const anularLinkSeguimiento = async (ordenId) => {
    const seguro = window.confirm(
      "El link actual va a dejar de funcionar y el cliente ya no va a poder seguir su auto con él. ¿Anularlo?",
    );
    if (!seguro) return;
    try {
      await apiFetch(`/ordenes/${ordenId}/link-publico`, { method: "DELETE" });
      mostrarAviso("Link anulado. El cliente ya no puede entrar con él.");
    } catch (err) {
      setErrorMsg(err.message || "No se pudo anular el link.");
    }
  };

  const abrirDetalleOT = async (ot) => {
    setDetalleOT(ot);
    // El monto sugerido para cobrar es el saldo pendiente de la orden que se abre.
    const saldoInicial = Number(ot?.saldo_pendiente || 0);
    setCobroMonto(saldoInicial > 0 ? String(saldoInicial) : "");
    setCobroNotas("");
    setUltimoCobro(null);
    setComprobanteArca(ot?.comprobante_arca || null);
    setCbteTipo(11);
    setDocTipo(99);
    setDocNro("0");
    try {
      const res = await apiFetch(`/ordenes/${ot.id}`);
      if (res?.data) {
        const completa = { ...ot, ...res.data };
        setDetalleOT(completa);
        if (res.data.comprobante_arca) {
          setComprobanteArca(res.data.comprobante_arca);
        }
        setOrdenes((prev) =>
          prev.map((item) => (item.id === ot.id ? completa : item)),
        );
      }
    } catch {
      // Mantiene datos cargados
    }
  };

  // Se puede emitir si el taller tiene certificado de ARCA o si el servidor está en modo de prueba.
  // Mientras no se cargaron los datos del taller no se bloquea nada (el servidor igual valida).
  const arcaDisponible = Boolean(
    tallerInfo?.arca_configurado || tallerInfo?.arca_simulacion,
  );
  const arcaBloqueada = Boolean(tallerInfo) && !arcaDisponible;

  const handleRegistrarCobro = async (e) => {
    e.preventDefault();
    if (!detalleOT || cobrando) return;
    const saldo = Number(detalleOT.saldo_pendiente || 0);
    const monto = Number(String(cobroMonto).replace(",", "."));
    if (!(monto > 0)) {
      setErrorMsg("Ingresá un monto mayor a 0 para registrar el cobro.");
      return;
    }
    if (monto > saldo + 0.009) {
      setErrorMsg(`El monto supera el saldo pendiente (${dinero(saldo)}).`);
      return;
    }
    try {
      setCobrando(true);
      setErrorMsg(null);
      const res = await apiFetch(`/ordenes/${detalleOT.id}/pagos`, {
        method: "POST",
        body: JSON.stringify({
          monto,
          metodo_pago: cobroMetodo,
          notas: cobroNotas.trim() || null,
        }),
      });
      const r = res.data || {};
      const nuevoSaldo = Number(r.saldoPendiente ?? saldo - monto);
      const nuevoPagado = Number(r.totalPagado ?? 0);
      const actualizar = (o) =>
        o.id === detalleOT.id
          ? { ...o, saldo_pendiente: nuevoSaldo, total_pagado: nuevoPagado }
          : o;
      setDetalleOT((prev) => (prev ? actualizar(prev) : prev));
      setOrdenes((prev) => prev.map(actualizar));
      setUltimoCobro({
        pagoId: r.pagoId,
        monto,
        metodo: cobroMetodo,
        notas: cobroNotas.trim(),
        totalPagado: nuevoPagado,
        saldoPendiente: nuevoSaldo,
        fecha: new Date(),
      });
      setCobroMonto(nuevoSaldo > 0 ? String(nuevoSaldo) : "");
      setCobroNotas("");
      mostrarAviso("Cobro registrado. Ya figura en Caja.");
    } catch (err) {
      setErrorMsg("No se pudo registrar el cobro: " + err.message);
    } finally {
      setCobrando(false);
    }
  };

  const imprimirRecibo = () => {
    if (!detalleOT || !ultimoCobro) return;
    const ok = abrirImpresion(
      `Recibo de cobro ${ultimoCobro.pagoId || ""}`,
      htmlRecibo({
        taller: tallerInfo?.nombre || user?.taller_nombre || "",
        orden: detalleOT,
        cobro: ultimoCobro,
        condicionIva: tallerInfo?.condicion_iva,
      }),
    );
    if (!ok) setErrorMsg("El navegador bloqueó la ventana de impresión. Permitila e intentá de nuevo.");
  };

  const handleFacturarArca = async () => {
    if (!detalleOT) return;
    try {
      setEmitiendoArca(true);
      setErrorMsg(null);

      const res = await apiFetch(`/ordenes/${detalleOT.id}/facturar-arca`, {
        method: "POST",
        body: JSON.stringify({
          cbte_tipo: cbteTipo,
          doc_tipo: docTipo,
          doc_nro: docNro.trim() || "0",
          importe_total: Number(detalleOT.total_final || 0),
        }),
      });

      const comp = res?.data || null;
      setComprobanteArca(comp);
      setDetalleOT((prev) =>
        prev ? { ...prev, comprobante_arca: comp } : prev,
      );
      setOrdenes((prev) =>
        prev.map((o) =>
          o.id === detalleOT.id ? { ...o, comprobante_arca: comp } : o,
        ),
      );
      mostrarAviso(
        res?.message || `Comprobante emitido para O.T. #${detalleOT.id}`,
      );
    } catch (err) {
      setErrorMsg("No se pudo emitir el comprobante ARCA: " + err.message);
    } finally {
      setEmitiendoArca(false);
    }
  };

  // Si el auto ya tiene un recordatorio a futuro no se vuelve a preguntar.
  const proponerProximoService = async (orden) => {
    try {
      const { data } = await apiFetch("/gestion/recordatorios");
      const yaTiene = (data || []).some((r) => r.patente === orden.patente && !r.contactado && new Date(r.fecha_recordatorio) > new Date());
      if (yaTiene) return;
    } catch {
      // Sin la lista se pregunta igual.
    }
    setEntregada(orden);
  };

  const handleCambiarEstado = async (ordenId, nuevoEstado) => {
    try {
      setErrorMsg(null);
      const resEstado = await apiFetch(`/ordenes/${ordenId}/estado`, {
        method: "PATCH",
        body: JSON.stringify({ estado: nuevoEstado }),
      });

      const ordenActualizada = ordenes.find((o) => o.id === ordenId);

      setOrdenes((prev) =>
        prev.map((o) => (o.id === ordenId ? { ...o, estado: nuevoEstado } : o)),
      );

      if (nuevoEstado === "LISTO" && resEstado?.data?.notificacionEnviada) {
        mostrarAviso(
          `¡Vehículo listo! Ya le avisamos por WhatsApp a ${ordenActualizada?.cliente_nombre || "el cliente"}.`,
        );
      } else if (nuevoEstado === "LISTO" && ordenActualizada) {
        mostrarAviso(
          `¡Vehículo listo! Abriendo WhatsApp para avisar a ${ordenActualizada.cliente_nombre}...`,
        );
        abrirWhatsAppCliente({ ...ordenActualizada, estado: "LISTO" });
      } else {
        mostrarAviso(
          `Orden #${ordenId} actualizada a "${nuevoEstado.replace(/_/g, " ")}"`,
        );
        if (nuevoEstado === "ENTREGADO" && ordenActualizada) proponerProximoService(ordenActualizada);
      }
    } catch (err) {
      setErrorMsg("No se pudo actualizar el estado: " + err.message);
    }
  };

  const abrirModalFotos = async (ot) => {
    setFotoUrl("");
    setArchivoFoto(null);
    setFotoEtiqueta("");
    setFotoModalOT(ot);
    try {
      const res = await apiFetch(`/ordenes/${ot.id}`);
      if (res?.data) {
        setFotoModalOT(res.data);
        setOrdenes((prev) =>
          prev.map((item) =>
            item.id === ot.id ? { ...item, ...res.data } : item,
          ),
        );
      }
    } catch {
      // Si falla el detalle, mantiene lo ya cargado
    }
  };

  const handleArchivoFoto = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setArchivoFoto(file);
    setFotoUrl(file.name);
    e.target.value = "";
  };

  const handleGuardarFoto = async (e) => {
    e.preventDefault();
    if (!fotoModalOT || (!archivoFoto && !fotoUrl.trim())) return;

    try {
      setGuardandoFoto(true);
      setErrorMsg(null);

      let nuevas = [];
      if (archivoFoto) {
        const fd = new FormData();
        fd.append("fotos", archivoFoto);
        if (fotoEtiqueta.trim()) {
          fd.append("etiqueta", fotoEtiqueta.trim());
        }

        const res = await apiFetch(`/ordenes/${fotoModalOT.id}/fotos`, {
          method: "POST",
          body: fd,
        });
        nuevas = res?.data || [];
      } else {
        const res = await apiFetch(`/ordenes/${fotoModalOT.id}/fotos`, {
          method: "POST",
          body: JSON.stringify({
            fotos: [
              {
                url: fotoUrl.trim(),
                etiqueta: fotoEtiqueta.trim() || null,
              },
            ],
          }),
        });
        nuevas = res?.data || [
          { url: fotoUrl.trim(), etiqueta: fotoEtiqueta.trim() || null },
        ];
      }

      const fotosActuales = normalizarFotos(fotoModalOT);
      const fotosCombinadas = [...fotosActuales, ...nuevas];

      setFotoModalOT((prev) => ({ ...prev, fotos: fotosCombinadas }));
      setOrdenes((prev) =>
        prev.map((o) =>
          o.id === fotoModalOT.id ? { ...o, fotos: fotosCombinadas } : o,
        ),
      );
      setFotoUrl("");
      setArchivoFoto(null);
      setFotoEtiqueta("");
      mostrarAviso(`Foto agregada a la O.T. #${fotoModalOT.id}`);
    } catch (err) {
      setErrorMsg("No se pudo agregar la foto: " + err.message);
    } finally {
      setGuardandoFoto(false);
    }
  };

  const abrirWhatsAppCliente = async (ot) => {
    const telLimpio = String(ot.cliente_telefono || "").replace(/\D/g, "");
    const telefonoAR = telLimpio.startsWith("54")
      ? telLimpio
      : `549${telLimpio}`;
    const tallerNombre =
      tallerInfo?.nombre || user?.taller_nombre || "el taller";

    const texto =
      ot.estado === "LISTO"
        ? `Hola ${ot.cliente_nombre}, te avisamos desde ${tallerNombre} que tu ${ot.marca} ${ot.modelo} (${ot.patente}) ya está LISTO para retirar. Total: $${Number(ot.total_final).toLocaleString("es-AR")} (Saldo pendiente: $${Number(ot.saldo_pendiente).toLocaleString("es-AR")}).`
        : `Hola ${ot.cliente_nombre}, te escribimos desde ${tallerNombre} por tu ${ot.marca} ${ot.modelo} (${ot.patente}). Estado actual: ${ot.estado.replace(/_/g, " ")}.`;

    // Se abre la pestaña ya, con el clic, para que el navegador no la bloquee
    // mientras se pide el link de seguimiento.
    const ventana = window.open("about:blank", "_blank");

    let textoFinal = texto;
    try {
      const res = await apiFetch(`/ordenes/${ot.id}/link-publico`, {
        method: "POST",
      });
      textoFinal = `${texto}\n\nSeguí tu auto desde este link: ${window.location.origin}${res.data.ruta}`;
    } catch {
      // Sin link, el mensaje igual se manda.
    }

    const url = `https://wa.me/${telefonoAR}?text=${encodeURIComponent(textoFinal)}`;
    if (ventana) {
      ventana.location.href = url;
    } else {
      window.open(url, "_blank");
    }
  };

  const imprimirOrdenPDF = async (otBase) => {
    let ot = otBase;
    try {
      const res = await apiFetch(`/ordenes/${otBase.id}`);
      if (res?.data) ot = { ...otBase, ...res.data };
    } catch {
      // Usa datos disponibles
    }

    const tallerNombre =
      tallerInfo?.nombre || user?.taller_nombre || "GestoCar Taller Mecánico";
    const cuit = tallerInfo?.cuit ? `CUIT: ${tallerInfo.cuit}` : "";
    const direccion = tallerInfo?.direccion || "";
    const telefono = tallerInfo?.telefono || "";
    const logoHtml = tallerInfo?.logo_url
      ? `<img src="${tallerInfo.logo_url}" alt="${tallerNombre}" style="max-height:54px; max-width:140px; object-fit:contain; margin-bottom:6px; display:block;" />`
      : "";

    const repuestos = normalizarRepuestos(ot);
    const fotos = normalizarFotos(ot);
    const manoObra = Number(ot.total_mano_obra || 0);
    const totalRepuestos = Number(ot.total_repuestos || 0);
    const compArca = ot.comprobante_arca || null;

    const arcaHtml = compArca
      ? compArca.simulado
        ? `<div style="margin-top:8px; padding:6px 10px; border:2px solid #b91c1c; border-radius:6px; font-size:11px; background:#fef2f2; color:#7f1d1d;">
             <strong>COMPROBANTE DE PRUEBA — SIN VALIDEZ FISCAL</strong> · N° ${compArca.numero || compArca.cbte_nro}
           </div>`
        : `<div style="margin-top:8px; padding:6px 10px; border:1px dashed #374151; border-radius:6px; font-size:11px; background:#f9fafb;">
             <strong>Comprobante ARCA #${String(compArca.pto_vta || 1).padStart(4, "0")}-${String(compArca.cbte_nro || 0).padStart(8, "0")}</strong> (Tipo ${compArca.cbte_tipo}) · CAE: <strong>${compArca.cae}</strong> · Vto: ${compArca.cae_vto}
           </div>`
      : "";

    const filasItems = repuestos
      .map(
        (r) => `
          <tr>
            <td style="padding:6px 8px; border-bottom:1px solid #e5e7eb;">
              ${r.codigo ? `<strong style="font-family:monospace; margin-right:6px;">[${r.codigo}]</strong>` : ""}
              ${r.descripcion || r.nombre || ""}
            </td>
            <td style="padding:6px 8px; border-bottom:1px solid #e5e7eb; text-align:center;">${Number(r.cantidad || 1)}</td>
            <td style="padding:6px 8px; border-bottom:1px solid #e5e7eb; text-align:right;">$${Number(r.precio_unitario || 0).toLocaleString("es-AR")}</td>
            <td style="padding:6px 8px; border-bottom:1px solid #e5e7eb; text-align:right; font-weight:bold;">$${Number(r.subtotal || 0).toLocaleString("es-AR")}</td>
          </tr>
        `,
      )
      .join("");

    const hojaFotosHtml =
      fotos.length > 0
        ? `
          <div style="page-break-before: always; padding-top: 10px;">
            <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:2px solid #111; padding-bottom:8px; margin-bottom:14px;">
              <div>
                <h3 style="margin:0; font-size:16px;">Hoja de Registro Fotográfico del Trabajo</h3>
                <p style="margin:2px 0 0; font-size:12px; color:#555;">${tallerNombre} · O.T. #${ot.id} · Patente ${ot.patente}</p>
              </div>
              <span style="font-size:12px; font-weight:bold;">${fotos.length} foto(s)</span>
            </div>
            <div style="display:grid; grid-template-columns: repeat(2, 1fr); gap:12px;">
              ${fotos
                .map(
                  (f, idx) => `
                <div style="border:1px solid #d1d5db; border-radius:8px; padding:8px; background:#fafafa;">
                  <img src="${f.url}" alt="Foto ${idx + 1}" style="width:100%; height:210px; object-fit:cover; border-radius:6px; display:block;" />
                  <p style="margin:6px 0 0; font-size:12px; font-weight:bold; color:#111;">
                    ${f.etiqueta ? f.etiqueta : `Registro #${idx + 1}`}
                  </p>
                </div>
              `,
                )
                .join("")}
            </div>
          </div>
        `
        : "";

    const ventana = window.open("", "_blank", "width=850,height=960");
    if (!ventana) return;

    ventana.document.write(`
      <html>
        <head>
          <title>Comprobante O.T. #${ot.id} - ${ot.patente}</title>
          <style>
            @page { size: A4; margin: 14mm; }
            body { font-family: Arial, sans-serif; color: #111; margin: 0; padding: 0; font-size: 13px; }
            .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #111; padding-bottom: 10px; margin-bottom: 14px; }
            .patente { font-size: 18px; font-weight: bold; border: 2px solid #111; padding: 3px 10px; letter-spacing: 2px; display: inline-block; margin-top: 4px; }
            .grid-info { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; border: 1px solid #d1d5db; border-radius: 8px; padding: 10px 12px; margin-bottom: 12px; background: #f9fafb; }
            .box { border: 1px solid #d1d5db; border-radius: 8px; padding: 10px 12px; margin-bottom: 12px; }
            table { width: 100%; border-collapse: collapse; margin-top: 6px; font-size: 12px; }
            th { background: #f3f4f6; text-align: left; padding: 6px 8px; border-bottom: 2px solid #111; }
            .resumen { margin-top: 10px; border-top: 2px solid #111; padding-top: 8px; }
            .row { display: flex; justify-content: space-between; margin-bottom: 4px; }
            .total { font-size: 15px; font-weight: bold; }
            @media print { button { display: none; } }
          </style>
        </head>
        <body>
          <div class="header">
            <div>
              ${logoHtml}
              <h2 style="margin:0; font-size:18px;">${tallerNombre}</h2>
              <p style="margin:3px 0 0; font-size:11px; color:#4b5563;">
                ${[cuit, direccion, telefono].filter(Boolean).join(" · ")}
              </p>
              ${arcaHtml}
            </div>
            <div style="text-align:right;">
              <div style="font-weight:bold; font-size:14px;">COMPROBANTE O.T. #${ot.id}</div>
              <div class="patente">${ot.patente}</div>
            </div>
          </div>

          <div class="grid-info">
            <div><strong>Cliente:</strong> ${ot.cliente_nombre || "-"}</div>
            <div><strong>Teléfono:</strong> ${ot.cliente_telefono || "-"}</div>
            <div><strong>Vehículo:</strong> ${ot.marca || ""} ${ot.modelo || ""}</div>
            <div><strong>Estado:</strong> ${String(ot.estado || "").replace(/_/g, " ")}</div>
          </div>

          <div class="box">
            <strong>Trabajo / Falla declarada:</strong>
            <p style="margin:6px 0 0; line-height:1.45;">${ot.falla_declarada || "Sin observaciones"}</p>
          </div>

          <div class="box">
            <strong>Detalle de Repuestos y Trabajos</strong>
            <table>
              <thead>
                <tr>
                  <th>Concepto</th>
                  <th style="text-align:center;">Cant.</th>
                  <th style="text-align:right;">Unitario</th>
                  <th style="text-align:right;">Subtotal</th>
                </tr>
              </thead>
              <tbody>
                ${
                  filasItems ||
                  `<tr><td colspan="4" style="padding:8px; color:#6b7280;">Sin repuestos cargados en detalle</td></tr>`
                }
              </tbody>
            </table>

            <div class="resumen">
              ${
                manoObra > 0
                  ? `<div class="row"><span>Mano de obra:</span> <strong>$${manoObra.toLocaleString("es-AR")}</strong></div>`
                  : ""
              }
              ${
                totalRepuestos > 0
                  ? `<div class="row"><span>Subtotal repuestos:</span> <strong>$${totalRepuestos.toLocaleString("es-AR")}</strong></div>`
                  : ""
              }
              ${htmlLineasIva(ot.total_final, tallerInfo?.condicion_iva, "row")}
              <div class="row"><span>Total del trabajo:</span> <strong>$${Number(ot.total_final || 0).toLocaleString("es-AR")}</strong></div>
              <div class="row total"><span>SALDO PENDIENTE:</span> <span>$${Number(ot.saldo_pendiente || 0).toLocaleString("es-AR")}</span></div>
            </div>
          </div>

          <p style="font-size:10px; color:#6b7280; text-align:center; margin-top:16px;">
            Emitido por GestoCar · Conserve este comprobante para el retiro de su unidad.
          </p>

          ${hojaFotosHtml}

          <script>window.onload = () => { window.print(); };</script>
        </body>
      </html>
    `);
    ventana.document.close();
  };

  const ordenesFiltradas = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return ordenes.filter((o) => {
      if (filtro === "ACTIVOS" && o.estado === "ENTREGADO") return false;
      if (filtro === "LISTOS" && o.estado !== "LISTO") return false;
      if (filtro === "DEBEN" && !debeOrden(o)) return false;
      if (!q) return true;

      const textoRepuestos = normalizarRepuestos(o)
        .map((r) =>
          [r.codigo, r.codigos_alternativos, r.descripcion, r.nombre]
            .filter(Boolean)
            .join(" "),
        )
        .join(" ")
        .toLowerCase();

      return (
        String(o.id || "").includes(q) ||
        String(o.patente || "")
          .toLowerCase()
          .includes(q) ||
        String(o.cliente_nombre || "")
          .toLowerCase()
          .includes(q) ||
        String(o.marca || "")
          .toLowerCase()
          .includes(q) ||
        String(o.modelo || "")
          .toLowerCase()
          .includes(q) ||
        String(o.falla_declarada || "")
          .toLowerCase()
          .includes(q) ||
        textoRepuestos.includes(q)
      );
    });
  }, [ordenes, filtro, busqueda]);

  const handleKeyDownBusqueda = (e) => {
    if (e.key !== "Enter" || !modoEscaneo) return;
    const raw = busqueda.trim().toLowerCase();
    if (!raw) return;

    const matchOrden = ordenes.find((o) => {
      if (String(o.patente || "").toLowerCase() === raw) return true;
      return normalizarRepuestos(o).some((r) => {
        const cods = [r.codigo, r.codigos_alternativos]
          .filter(Boolean)
          .join(",")
          .toLowerCase()
          .split(/[,\s;|]+/)
          .filter(Boolean);
        return cods.includes(raw);
      });
    });

    if (matchOrden) {
      e.preventDefault();
      abrirDetalleOT(matchOrden);
      setTimeout(() => inputBusquedaRef.current?.focus(), 50);
    }
  };

  const totalDeuda = ordenes.filter(debeOrden).reduce((acc, o) => acc + Number(o.saldo_pendiente), 0);

  // Taller nuevo: en vez de un tablero en cero, qué hacer para arrancar.
  if (esAdmin && !loading && !errorMsg && ordenes.length === 0 && tallerInfo) {
    return (
      <div className="min-h-screen bg-stone-100 text-stone-900 pb-36">
        <AdminNavbar />
        <main className="max-w-xl mx-auto px-3 sm:px-6 py-6">
          <PrimerosPasos taller={tallerInfo} onGuardado={(d) => setTallerInfo((t) => ({ ...t, ...d }))} />
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-stone-100 text-stone-900 pb-10">
      <AdminNavbar />

      <main className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 space-y-4">
        {notif && (
          <div className="bg-emerald-100 border-l-4 border-emerald-600 text-emerald-900 px-4 py-2.5 rounded-r-lg flex items-center justify-between text-xs font-extrabold shadow-xs">
            <span>{notif}</span>
            <CheckCircle className="w-4 h-4 shrink-0" />
          </div>
        )}

        {errorMsg && (
          <div className="bg-red-100 border-l-4 border-red-600 text-red-900 px-4 py-2.5 rounded-r-lg flex items-center gap-2 text-xs font-extrabold shadow-xs">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="bg-white border border-stone-300 rounded-xl p-4 shadow-xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-black text-stone-900 tracking-tight">
                Autos del taller
              </h2>
              <p className="text-xs text-stone-600 font-medium">
                Tocá un número para ver esos autos.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={loadOrdenes}
                className="p-2.5 rounded-lg bg-stone-100 border border-stone-300 text-stone-700 hover:bg-stone-200 transition cursor-pointer"
                title="Actualizar tablero"
              >
                <RefreshCw className="w-4 h-4" />
              </button>

              <button
                onClick={() => navigate("/admin/mostrador")}
                className="bg-amber-600 hover:bg-amber-500 text-white font-extrabold text-xs px-4 py-2.5 rounded-lg transition flex items-center gap-1.5 shadow-xs cursor-pointer"
              >
                <Plus className="w-4 h-4" /> RECIBIR AUTO
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            {[
              { titulo: "En el taller", valor: ordenes.filter((o) => o.estado !== "ENTREGADO").length, ayuda: "autos sin entregar", ir: () => setFiltro("ACTIVOS") },
              { titulo: "Listos para retirar", valor: ordenes.filter((o) => o.estado === "LISTO").length, ayuda: "avisale al cliente", ir: () => setFiltro("LISTOS") },
              { titulo: "Te deben", valor: dinero(totalDeuda), ayuda: "de autos listos o entregados", ir: () => setFiltro("DEBEN") },
              ...(gananciaMes ? [{ titulo: "Ganancia del mes", valor: plata(gananciaMes.ganancia_bruta), ayuda: `antes de gastos · neta ${plata(gananciaMes.ganancia_neta)}`, ir: () => navigate("/admin/estadisticas") }] : []),
            ].map((t) => (
              <button key={t.titulo} type="button" onClick={t.ir} className="text-left bg-stone-100 hover:bg-amber-50 border border-stone-200 rounded-lg px-3 py-2.5 cursor-pointer">
                <span className="text-xs font-extrabold text-stone-600 block">{t.titulo}</span>
                <span className="font-black text-xl text-stone-900 block">{t.valor}</span>
                <span className="text-[11px] font-semibold text-stone-500 block">{t.ayuda}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="bg-white border border-stone-300 rounded-xl p-3 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            {[
              {
                id: "ACTIVOS",
                label: `En Taller (${ordenes.filter((o) => o.estado !== "ENTREGADO").length})`,
              },
              {
                id: "LISTOS",
                label: `Listos (${ordenes.filter((o) => o.estado === "LISTO").length})`,
              },
              { id: "DEBEN", label: `Te deben (${ordenes.filter(debeOrden).length})` },
              { id: "TODOS", label: `Todas (${ordenes.length})` },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setFiltro(tab.id)}
                className={`px-3 py-1.5 rounded-lg font-extrabold border transition cursor-pointer ${
                  filtro === tab.id
                    ? "bg-stone-900 text-white border-stone-900"
                    : "bg-stone-50 text-stone-700 border-stone-300 hover:bg-stone-100"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[210px] sm:w-64">
              <input
                ref={inputBusquedaRef}
                type="text"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                onKeyDown={handleKeyDownBusqueda}
                placeholder="Patente, cliente, código o falla..."
                className="w-full bg-stone-50 border border-stone-300 rounded-lg pl-8 pr-3 py-1.5 font-semibold text-stone-900 focus:outline-none focus:border-stone-900"
              />
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-2" />
            </div>

            <button
              type="button"
              onClick={() => setModoEscaneo((v) => !v)}
              title="Al escanear código de repuesto o patente exacta y pulsar Enter, abre el detalle de la O.T."
              className={`px-2.5 py-1.5 rounded-lg font-extrabold border inline-flex items-center gap-1 transition cursor-pointer ${
                modoEscaneo
                  ? "bg-stone-900 text-amber-400 border-stone-900"
                  : "bg-stone-50 text-stone-600 border-stone-300 hover:bg-stone-100"
              }`}
            >
              <Barcode className="w-3.5 h-3.5" />
              <span>
                {modoEscaneo ? "Lector activado" : "Lector apagado"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setVistaCompacta((v) => !v)}
              className="px-3 py-1.5 rounded-lg border border-stone-300 bg-stone-50 hover:bg-stone-100 font-extrabold text-stone-800 cursor-pointer"
            >
              {vistaCompacta ? "Ver tarjetas" : "Ver lista"}
            </button>
          </div>
        </div>

        {loading ? (
          <div className="text-center py-10 text-xs font-bold text-stone-600">
            <Cargando texto="Cargando órdenes en taller..." />
          </div>
        ) : ordenesFiltradas.length === 0 ? (
          <div className="text-center py-12 bg-white rounded-xl border-2 border-dashed border-stone-300 p-6">
            <Car className="w-10 h-10 text-stone-400 mx-auto mb-2" />
            <h3 className="text-stone-900 font-extrabold text-sm">
              No hay vehículos en esta vista
            </h3>
            <p className="text-xs text-stone-600 mt-1">
              Tocá "Recibir auto" para ingresar uno, o cambiá el filtro.
            </p>
          </div>
        ) : vistaCompacta ? (
          <div className="bg-white border border-stone-300 rounded-xl shadow-xs overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-stone-200 text-stone-800 text-[11px] uppercase font-black border-b border-stone-300">
                  <th className="py-2.5 px-3">O.T. / Patente</th>
                  <th className="py-2.5 px-3">Vehículo y Cliente</th>
                  <th className="py-2.5 px-3">Trabajo / Falla</th>
                  <th className="py-2.5 px-3 text-right">Total</th>
                  <th className="py-2.5 px-3 text-right">Saldo</th>
                  <th className="py-2.5 px-3">Estado</th>
                  <th className="py-2.5 px-3 text-right">Acciones</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200">
                {ordenesFiltradas.map((ot) => {
                  const cantFotos = normalizarFotos(ot).length;
                  const cantItems = normalizarRepuestos(ot).length;
                  return (
                    <tr key={ot.id} className="hover:bg-stone-50">
                      <td className="py-2 px-3 whitespace-nowrap">
                        <span className="font-mono font-bold text-stone-500 mr-1.5">
                          #{ot.id}
                        </span>
                        <span className="font-mono font-black bg-stone-900 text-white px-2 py-0.5 rounded text-[11px]">
                          {ot.patente}
                        </span>
                      </td>
                      <td className="py-2 px-3">
                        <div className="font-extrabold text-stone-900">
                          {ot.marca} {ot.modelo}
                        </div>
                        <div className="text-[11px] text-stone-600">
                          {ot.cliente_nombre}{" "}
                          {ot.cliente_telefono
                            ? `· ${ot.cliente_telefono}`
                            : ""}
                        </div>
                      </td>
                      <td className="py-2 px-3 max-w-xs">
                        <p className="font-medium text-stone-800 line-clamp-1">
                          {ot.falla_declarada || "-"}
                        </p>
                      </td>
                      <td className="py-2 px-3 text-right font-mono font-bold text-stone-900 whitespace-nowrap">
                        ${Number(ot.total_final || 0).toLocaleString("es-AR")}
                      </td>
                      <td className="py-2 px-3 text-right whitespace-nowrap">
                        <span
                          className={`font-mono font-extrabold px-2 py-0.5 rounded text-[11px] ${
                            Number(ot.saldo_pendiente) > 0
                              ? "bg-amber-100 text-amber-900"
                              : "bg-emerald-100 text-emerald-800"
                          }`}
                        >
                          $
                          {Number(ot.saldo_pendiente || 0).toLocaleString(
                            "es-AR",
                          )}
                        </span>
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        <select
                          value={ot.estado}
                          onChange={(e) =>
                            handleCambiarEstado(ot.id, e.target.value)
                          }
                          className={`border rounded-lg px-2 py-1 text-[11px] font-extrabold outline-none cursor-pointer ${
                            BADGE_ESTADO[ot.estado] ||
                            "bg-stone-100 border-stone-300"
                          }`}
                        >
                          {ESTADOS.map((est) => (
                            <option key={est.value} value={est.value}>
                              {est.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-2 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => abrirDetalleOT(ot)}
                            className="bg-stone-100 hover:bg-stone-200 text-stone-900 border border-stone-300 font-bold text-[11px] px-2 py-1 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                            title="Repuestos, detalle y facturación ARCA"
                          >
                            <Wrench className="w-3.5 h-3.5" />
                            <span>{cantItems > 0 ? cantItems : "Det."}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => abrirModalFotos(ot)}
                            className="bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 font-bold text-[11px] px-2 py-1 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                            title="Fotos de la orden"
                          >
                            <Camera className="w-3.5 h-3.5" />
                            <span>{cantFotos > 0 ? cantFotos : "Fotos"}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => abrirWhatsAppCliente(ot)}
                            className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] px-2 py-1 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                            title="WhatsApp al cliente"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => imprimirOrdenPDF(ot)}
                            className="bg-stone-800 hover:bg-stone-700 text-white font-bold text-[11px] px-2 py-1 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                            title="Comprobante A4 + hoja de fotos"
                          >
                            <Printer className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              navigate(`/admin/clientes?patente=${ot.patente}`)
                            }
                            className="bg-stone-200 hover:bg-stone-300 text-stone-900 font-bold text-[11px] px-2 py-1 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                            title="Historial del vehículo"
                          >
                            <History className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {ordenesFiltradas.map((ot) => {
              const cantFotos = normalizarFotos(ot).length;
              return (
                <div
                  key={ot.id}
                  className="bg-white border border-stone-300 rounded-xl p-4 flex flex-col justify-between shadow-xs"
                >
                  <div>
                    <div className="flex justify-between items-center mb-2">
                      <span className="text-xs font-extrabold text-stone-700 bg-stone-200 px-2 py-0.5 rounded">
                        O.T. #{ot.id}
                      </span>
                      <span className="text-xs font-mono font-black tracking-wider bg-stone-900 text-white px-2.5 py-0.5 rounded">
                        {ot.patente}
                      </span>
                    </div>

                    <h3 className="text-base font-extrabold text-stone-900">
                      {ot.marca} {ot.modelo}
                    </h3>
                    <p className="text-xs text-stone-600 mb-2.5">
                      {ot.cliente_nombre} · {ot.cliente_telefono}
                    </p>

                    <div className="bg-stone-100 p-2.5 rounded-lg border border-stone-200 mb-3">
                      <p className="text-xs text-stone-800 font-medium line-clamp-2">
                        {ot.falla_declarada}
                      </p>
                    </div>
                  </div>

                  <div className="border-t border-stone-200 pt-2.5 space-y-2 text-xs">
                    <div className="flex justify-between">
                      <span className="text-stone-600 font-semibold">
                        Total:
                      </span>
                      <span className="font-mono font-black text-stone-900">
                        ${Number(ot.total_final || 0).toLocaleString("es-AR")}
                      </span>
                    </div>

                    <div className="flex justify-between">
                      <span className="text-stone-600 font-semibold">
                        Saldo:
                      </span>
                      <span
                        className={`font-mono font-extrabold px-2 py-0.5 rounded ${
                          Number(ot.saldo_pendiente) > 0
                            ? "bg-amber-100 text-amber-900"
                            : "bg-emerald-100 text-emerald-800"
                        }`}
                      >
                        $
                        {Number(ot.saldo_pendiente || 0).toLocaleString(
                          "es-AR",
                        )}
                      </span>
                    </div>

                    {SIGUIENTE_ESTADO[ot.estado] && (
                      <button
                        type="button"
                        onClick={() =>
                          handleCambiarEstado(ot.id, SIGUIENTE_ESTADO[ot.estado])
                        }
                        className="w-full mb-2 rounded-lg bg-stone-900 text-white px-3 py-3 text-sm font-black cursor-pointer active:scale-[0.98]"
                      >
                        Pasar a: {etiquetaEstado(SIGUIENTE_ESTADO[ot.estado])} →
                      </button>
                    )}
                    <select
                      aria-label="Estado de la orden"
                      value={ot.estado}
                      onChange={(e) =>
                        handleCambiarEstado(ot.id, e.target.value)
                      }
                      className={`w-full border rounded-lg px-2.5 py-2.5 text-sm font-extrabold outline-none cursor-pointer ${
                        BADGE_ESTADO[ot.estado] ||
                        "bg-stone-100 border-stone-300"
                      }`}
                    >
                      {ESTADOS.map((est) => (
                        <option key={est.value} value={est.value}>
                          {est.label}
                        </option>
                      ))}
                    </select>

                    <div className="grid grid-cols-5 gap-1 pt-1">
                      <button
                        type="button"
                        onClick={() => abrirDetalleOT(ot)}
                        className="bg-stone-100 hover:bg-stone-200 text-stone-900 border border-stone-300 font-bold text-xs py-2 rounded-lg flex items-center justify-center cursor-pointer"
                        title="Detalle / Repuestos / ARCA"
                      >
                        <Wrench className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => abrirModalFotos(ot)}
                        className="bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 font-bold text-xs py-2 rounded-lg flex items-center justify-center gap-0.5 cursor-pointer"
                        title="Fotos de la O.T."
                      >
                        <Camera className="w-3.5 h-3.5" />
                        <span>{cantFotos || ""}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => abrirWhatsAppCliente(ot)}
                        className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs py-2 rounded-lg flex items-center justify-center cursor-pointer"
                        title="WhatsApp"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => imprimirOrdenPDF(ot)}
                        className="bg-stone-800 hover:bg-stone-700 text-white font-bold text-xs py-2 rounded-lg flex items-center justify-center cursor-pointer"
                        title="Comprobante A4"
                      >
                        <Printer className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          navigate(`/admin/clientes?patente=${ot.patente}`)
                        }
                        className="bg-stone-200 hover:bg-stone-300 text-stone-900 font-bold text-xs py-2 rounded-lg flex items-center justify-center cursor-pointer"
                        title="Historial"
                      >
                        <History className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>

      {/* Modal de Detalle, Repuestos y Facturación ARCA */}
      {detalleOT && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white border-2 border-stone-300 rounded-2xl max-w-xl w-full p-5 shadow-2xl relative space-y-4 max-h-[90vh] overflow-y-auto text-xs">
            <button
              onClick={() => setDetalleOT(null)}
              className="absolute right-4 top-4 text-stone-500 hover:text-stone-900 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div>
              <span className="font-mono font-black bg-stone-900 text-white px-2 py-0.5 rounded text-[11px]">
                O.T. #{detalleOT.id} · {detalleOT.patente}
              </span>
              <h3 className="text-base font-black text-stone-900 mt-1.5">
                {detalleOT.marca} {detalleOT.modelo} —{" "}
                {detalleOT.cliente_nombre}
              </h3>
              <p className="text-stone-600 mt-0.5">
                {detalleOT.falla_declarada || "Sin falla declarada"}
              </p>
              {comprobanteArca ? (
                <p className="mt-1.5 text-[11px] font-bold text-stone-500">Orden facturada: no se puede editar. {esAdmin && <Link to="/admin/facturas" className="underline text-stone-900">Anular la factura para corregirla</Link>}</p>
              ) : (
                <button type="button" onClick={() => setEditandoOT(true)} className="mt-2 text-[11px] font-black border border-stone-300 hover:border-stone-900 rounded-lg px-3 py-1.5 cursor-pointer">
                  Editar orden
                </button>
              )}
              {esAdmin && <MecanicoDeLaOrden key={detalleOT.id} ordenId={detalleOT.id} valorInicial={detalleOT.empleado_id} onAviso={mostrarAviso} onError={setErrorMsg} />}
            </div>

            <div className="border border-stone-200 rounded-xl overflow-hidden">
              <div className="bg-stone-100 px-3 py-2 font-black text-stone-800 border-b border-stone-200">
                Repuestos / Trabajos cargados
              </div>
              {normalizarRepuestos(detalleOT).length === 0 ? (
                <div className="p-4 text-center text-stone-500 font-semibold">
                  No hay ítems detallados en esta orden.
                </div>
              ) : (
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-stone-50 border-b border-stone-200 text-[10px] uppercase text-stone-600">
                      <th className="py-2 px-3">Código</th>
                      <th className="py-2 px-3">Concepto</th>
                      <th className="py-2 px-3 text-center">Cant.</th>
                      <th className="py-2 px-3 text-right">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {normalizarRepuestos(detalleOT).map((r, idx) => (
                      <tr key={r.id || idx}>
                        <td className="py-2 px-3 font-mono font-bold text-stone-700">
                          {r.codigo || "-"}
                        </td>
                        <td className="py-2 px-3 font-semibold text-stone-900">
                          {r.descripcion || r.nombre || "-"}
                        </td>
                        <td className="py-2 px-3 text-center font-mono">
                          {Number(r.cantidad || 1)}
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-bold">
                          ${Number(r.subtotal || 0).toLocaleString("es-AR")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            <div className="flex justify-between items-center pt-2 border-t border-stone-200 font-mono">
              <span>
                Total:{" "}
                <strong className="text-stone-900">
                  ${Number(detalleOT.total_final || 0).toLocaleString("es-AR")}
                </strong>
              </span>
              <span>
                Saldo:{" "}
                <strong className="text-amber-900">
                  $
                  {Number(detalleOT.saldo_pendiente || 0).toLocaleString(
                    "es-AR",
                  )}
                </strong>
              </span>
            </div>

            {discriminaIva(tallerInfo?.condicion_iva) && (() => {
              const iva = desglosarIva(detalleOT.total_final);
              return (
                <p className="text-[11px] font-semibold text-stone-600 font-mono">
                  Neto ${iva.neto.toLocaleString("es-AR")} + IVA {ALICUOTA_IVA}% ${iva.iva.toLocaleString("es-AR")} (los precios incluyen IVA)
                </p>
              );
            })()}

            {/* Registrar cobro */}
            {esAdmin && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 space-y-2">
                <span className="font-black text-emerald-950 uppercase text-[11px]">
                  Registrar cobro
                </span>
                {Number(detalleOT.saldo_pendiente || 0) > 0 ? (
                  <form onSubmit={handleRegistrarCobro} className="grid grid-cols-2 gap-2">
                    <label className="text-[11px] font-bold text-stone-700">
                      Monto ($)
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        inputMode="decimal"
                        value={cobroMonto}
                        onChange={(e) => setCobroMonto(e.target.value)}
                        className="mt-1 w-full border border-stone-300 rounded-lg px-2 py-1.5 text-sm font-mono bg-white"
                      />
                    </label>
                    <label className="text-[11px] font-bold text-stone-700">
                      Medio de pago
                      <select
                        value={cobroMetodo}
                        onChange={(e) => setCobroMetodo(e.target.value)}
                        className="mt-1 w-full border border-stone-300 rounded-lg px-2 py-1.5 text-sm bg-white"
                      >
                        <option value="EFECTIVO">Efectivo</option>
                        <option value="TRANSFERENCIA">Transferencia</option>
                        <option value="TARJETA">Tarjeta</option>
                        <option value="MERCADO_PAGO">Mercado Pago</option>
                      </select>
                    </label>
                    <label className="col-span-2 text-[11px] font-bold text-stone-700">
                      Detalle (opcional)
                      <input
                        type="text"
                        maxLength={150}
                        value={cobroNotas}
                        onChange={(e) => setCobroNotas(e.target.value)}
                        placeholder="Ej: saldo final, pago parcial"
                        className="mt-1 w-full border border-stone-300 rounded-lg px-2 py-1.5 text-sm bg-white"
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={cobrando}
                      className="col-span-2 bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white font-extrabold text-sm px-3 py-2 rounded-lg cursor-pointer"
                    >
                      {cobrando ? "Registrando..." : "Registrar cobro"}
                    </button>
                  </form>
                ) : (
                  <p className="text-xs font-bold text-emerald-900">
                    Esta orden está saldada.
                  </p>
                )}
                {ultimoCobro && (
                  <div className="flex items-center justify-between gap-2 bg-white border border-emerald-200 rounded-lg px-3 py-2">
                    <span className="text-xs font-bold text-emerald-900">
                      Cobrado {dinero(ultimoCobro.monto)}. Saldo: {dinero(ultimoCobro.saldoPendiente)}.
                    </span>
                    <button
                      type="button"
                      onClick={imprimirRecibo}
                      className="bg-stone-900 hover:bg-stone-700 text-white font-extrabold text-xs px-3 py-1.5 rounded-lg cursor-pointer"
                    >
                      Imprimir recibo
                    </button>
                  </div>
                )}
              </div>
            )}

            {esAdmin && Number(detalleOT.saldo_pendiente || 0) > 0 && (
              <CobrarConMercadoPago key={`${detalleOT.id}-${detalleOT.saldo_pendiente}`} orden={detalleOT} tallerNombre={tallerInfo?.nombre} onAcreditado={() => abrirDetalleOT(detalleOT)} />
            )}

            {/* Link de seguimiento para el cliente */}
            <div className="bg-stone-50 border border-stone-200 rounded-xl p-3 space-y-2">
              <span className="font-black text-stone-800 uppercase text-[11px] flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5 text-stone-600" />
                Link de seguimiento del cliente
              </span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => copiarLinkSeguimiento(detalleOT.id)}
                  className="bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 font-extrabold text-xs px-3 py-1.5 rounded-lg cursor-pointer"
                >
                  Copiar link
                </button>
                {esAdmin && (
                  <>
                    <button
                      type="button"
                      onClick={() => regenerarLinkSeguimiento(detalleOT.id)}
                      title="Genera un link nuevo; el anterior deja de funcionar"
                      className="bg-white hover:bg-stone-100 text-stone-800 border border-stone-300 font-extrabold text-xs px-3 py-1.5 rounded-lg cursor-pointer"
                    >
                      Link nuevo
                    </button>
                    <button
                      type="button"
                      onClick={() => anularLinkSeguimiento(detalleOT.id)}
                      title="Anula el link actual sin crear otro"
                      className="bg-white hover:bg-red-50 text-red-800 border border-red-300 font-extrabold text-xs px-3 py-1.5 rounded-lg cursor-pointer"
                    >
                      Anular link
                    </button>
                  </>
                )}
              </div>
              <p className="text-[11px] text-stone-500 font-medium">
                Si el cliente compartió el link por error, generá uno nuevo: el anterior deja de funcionar.
              </p>
            </div>

            {/* Bloque Facturación Electrónica ARCA */}
            <div className="bg-amber-50/80 border border-amber-200 rounded-xl p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-black text-amber-950 uppercase text-[11px] flex items-center gap-1.5">
                  <FileCheck2 className="w-3.5 h-3.5 text-amber-700" />
                  Facturación Electrónica ARCA
                </span>
                <span className="font-mono text-[10px] text-amber-800 font-bold">
                  Importe: $
                  {Number(detalleOT.total_final || 0).toLocaleString("es-AR")}
                </span>
              </div>

              {arcaBloqueada && !comprobanteArca && (
                <div className="bg-white border border-amber-300 text-amber-950 rounded-lg px-3 py-2 text-[11px] font-bold leading-relaxed">
                  Este taller todavía no tiene un certificado de ARCA cargado,
                  por eso por ahora no se pueden emitir comprobantes fiscales
                  desde acá.
                </div>
              )}

              {tallerInfo?.arca_simulacion && !comprobanteArca && (
                <div className="bg-red-50 border border-red-300 text-red-900 rounded-lg px-3 py-2 text-[11px] font-black leading-relaxed">
                  MODO DE PRUEBA: los comprobantes que se emitan NO tienen
                  validez fiscal.
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div>
                  <label className="block font-bold text-stone-700 mb-1">
                    Comprobante
                  </label>
                  <select
                    value={cbteTipo}
                    onChange={(e) => setCbteTipo(Number(e.target.value))}
                    className="w-full bg-white border border-stone-300 rounded-lg px-2 py-1.5 font-bold"
                  >
                    <option value={11}>Factura C (11)</option>
                    <option value={6}>Factura B (6)</option>
                    <option value={1}>Factura A (1)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-stone-700 mb-1">
                    Documento
                  </label>
                  <select
                    value={docTipo}
                    onChange={(e) => setDocTipo(Number(e.target.value))}
                    className="w-full bg-white border border-stone-300 rounded-lg px-2 py-1.5 font-bold"
                  >
                    <option value={99}>Cons. Final (99)</option>
                    <option value={80}>CUIT (80)</option>
                    <option value={96}>DNI (96)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-stone-700 mb-1">
                    Nro. Doc.
                  </label>
                  <input
                    type="text"
                    value={docNro}
                    onChange={(e) => setDocNro(e.target.value)}
                    placeholder="0"
                    className="w-full bg-white border border-stone-300 rounded-lg px-2.5 py-1.5 font-mono"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  disabled={
                    emitiendoArca ||
                    arcaBloqueada ||
                    Boolean(comprobanteArca) ||
                    Number(detalleOT.total_final || 0) <= 0
                  }
                  onClick={handleFacturarArca}
                  className="bg-stone-900 hover:bg-stone-800 disabled:opacity-50 text-white font-extrabold px-3.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <FileCheck2 className="w-3.5 h-3.5 text-amber-400" />
                  <span>
                    {emitiendoArca
                      ? "Emitiendo..."
                      : comprobanteArca
                        ? "Esta orden ya tiene comprobante"
                        : tallerInfo?.arca_simulacion
                          ? "Emitir comprobante DE PRUEBA"
                          : "Emitir Comprobante ARCA"}
                  </span>
                </button>
              </div>

              {comprobanteArca &&
                (comprobanteArca.simulado ? (
                  <div className="bg-red-50 border-2 border-red-400 text-red-950 rounded-lg px-3 py-2 text-[11px] space-y-0.5">
                    <p className="font-black uppercase">
                      Comprobante de prueba — sin validez fiscal
                    </p>
                    <p className="font-mono">
                      N° {comprobanteArca.numero || comprobanteArca.cbte_nro} ·
                      CAE: {comprobanteArca.cae} · Vto: {fmtVtoCae(comprobanteArca.cae_vto)}
                    </p>
                    <p className="font-bold">
                      No se lo entregues al cliente como si fuera una factura.
                    </p>
                  </div>
                ) : (
                  <div className="bg-emerald-100 border border-emerald-300 text-emerald-950 rounded-lg px-3 py-2 font-mono text-[11px]">
                    <strong>
                      Comprobante {comprobanteArca.numero || comprobanteArca.cbte_nro}
                    </strong>{" "}
                    · CAE: <strong>{comprobanteArca.cae}</strong> · Vto:{" "}
                    {fmtVtoCae(comprobanteArca.cae_vto)}
                  </div>
                ))}

              {comprobanteArca && (
                <div className="space-y-1">
                  <button
                    type="button"
                    onClick={handleDescargarFactura}
                    disabled={bajandoPdf}
                    className="bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-stone-950 font-extrabold px-3.5 py-1.5 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{bajandoPdf ? "Generando PDF..." : "Descargar factura en PDF"}</span>
                  </button>
                  {errorPdf && (
                    <p className="text-[11px] font-bold text-red-700">{errorPdf}</p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal de Fotos de la Orden de Trabajo */}
      {fotoModalOT && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white border-2 border-stone-300 rounded-2xl max-w-2xl w-full p-5 shadow-2xl relative space-y-4 max-h-[90vh] overflow-y-auto">
            <button
              onClick={() => setFotoModalOT(null)}
              className="absolute right-4 top-4 text-stone-500 hover:text-stone-900 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <div>
              <h3 className="text-base font-black text-stone-900">
                Fotos de la Orden #{fotoModalOT.id} · {fotoModalOT.patente}
              </h3>
              <p className="text-xs text-stone-600">
                {fotoModalOT.marca} {fotoModalOT.modelo} —{" "}
                {fotoModalOT.cliente_nombre}
              </p>
            </div>

            <form
              onSubmit={handleGuardarFoto}
              className="bg-stone-100 border border-stone-300 rounded-xl p-3.5 space-y-2.5 text-xs"
            >
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  value={fotoUrl}
                  onChange={(e) => {
                    setArchivoFoto(null);
                    setFotoUrl(e.target.value);
                  }}
                  placeholder="Pegá URL de imagen o elegí archivo"
                  className="sm:col-span-2 bg-white border border-stone-300 rounded-lg px-3 py-2 font-medium"
                />
                <input
                  type="text"
                  value={fotoEtiqueta}
                  onChange={(e) => setFotoEtiqueta(e.target.value)}
                  placeholder="Etiqueta (ej. Frenos)"
                  className="bg-white border border-stone-300 rounded-lg px-3 py-2 font-medium"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="inline-flex items-center gap-1.5 bg-white hover:bg-stone-50 border border-stone-300 px-3 py-1.5 rounded-lg font-bold text-stone-800 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>
                    {archivoFoto ? archivoFoto.name : "Seleccionar foto"}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={guardandoFoto}
                    onChange={handleArchivoFoto}
                    className="hidden"
                  />
                </label>

                <button
                  type="submit"
                  disabled={guardandoFoto || (!archivoFoto && !fotoUrl.trim())}
                  className="bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white font-extrabold px-4 py-1.5 rounded-lg cursor-pointer"
                >
                  {guardandoFoto ? "Guardando..." : "Agregar foto"}
                </button>
              </div>
            </form>

            {normalizarFotos(fotoModalOT).length === 0 ? (
              <div className="text-center py-8 border border-dashed border-stone-300 rounded-xl text-xs text-stone-500 font-semibold">
                Esta orden todavía no tiene fotos cargadas.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {normalizarFotos(fotoModalOT).map((f, idx) => (
                  <div
                    key={f.id || idx}
                    className="border border-stone-200 rounded-xl p-2 bg-stone-50 space-y-1.5"
                  >
                    <img
                      src={f.url}
                      alt={f.etiqueta || `Foto ${idx + 1}`}
                      className="w-full h-44 object-cover rounded-lg bg-stone-200"
                    />
                    <p className="text-xs font-bold text-stone-800 px-1">
                      {f.etiqueta || `Foto #${idx + 1}`}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {entregada && (
        <ProximoServiceModal
          orden={entregada}
          onClose={() => setEntregada(null)}
          onGuardado={(fecha) => {
            setEntregada(null);
            mostrarAviso(`Recordatorio guardado para el ${fecha.split("-").reverse().join("/")}.`);
          }}
        />
      )}

      {editandoOT && detalleOT && (
        <EditarOTModal
          key={detalleOT.id}
          orden={detalleOT}
          onClose={() => setEditandoOT(false)}
          onGuardada={async () => {
            setEditandoOT(false);
            await loadOrdenes();
            await abrirDetalleOT(detalleOT);
          }}
        />
      )}
    </div>
  );
}
