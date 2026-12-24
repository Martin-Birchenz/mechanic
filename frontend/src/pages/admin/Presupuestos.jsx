import { useState, useEffect, useMemo, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { apiFetch } from "../../api/client";
import { useAuth } from "../../context/AuthContext";
import AdminNavbar from "../../components/AdminNavbar";
import AvisoCodigo from "../../components/AvisoCodigo";
import SelectorPaquete from "../../components/SelectorPaquete";
import { filaDesdeItemPaquete } from "../../lib/paquetes";
import { htmlLineasIva } from "../../lib/imprimir";
import {
  FileText,
  Plus,
  MessageCircle,
  Printer,
  CheckCircle2,
  XCircle,
  ArrowRightCircle,
  Search,
  Trash2,
  X,
  AlertCircle,
  Barcode,
} from "lucide-react";
import Cargando from "../../components/Cargando";

const ITEM_PRESUPUESTO_VACIO = {
  stock_item_id: null,
  codigo: "",
  tipo: "",
  stock_disponible: null,
  descripcion: "",
  cantidad: 1,
  precio_unitario: "",
};

function extraerCodigosItem(item) {
  const rawAlt =
    item?.codigos_alternativos ??
    item?.codigo_barras ??
    item?.codigos_barra ??
    "";
  const alternativos = Array.isArray(rawAlt)
    ? rawAlt
    : String(rawAlt).split(/[,\n;|]+/);
  return Array.from(
    new Set(
      [item?.codigo, ...alternativos]
        .map((c) => String(c || "").trim())
        .filter(Boolean),
    ),
  );
}

export default function Presupuestos() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [presupuestos, setPresupuestos] = useState([]);
  const [vehiculos, setVehiculos] = useState([]);
  const [catalogoStock, setCatalogoStock] = useState([]);
  const [filaActivaSugerencias, setFilaActivaSugerencias] = useState(null);
  const [tallerInfo, setTallerInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notif, setNotif] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);

  // Filtros y búsqueda de alta densidad
  const [filtroEstado, setFiltroEstado] = useState("TODOS");
  const [busquedaLista, setBusquedaLista] = useState("");

  // Modal Nuevo Presupuesto
  const [modalOpen, setModalOpen] = useState(false);
  const [busquedaAuto, setBusquedaAuto] = useState("");
  const [mostrarLista, setMostrarLista] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const vehiculoDropdownRef = useRef(null);
  const sugerenciasDropdownRef = useRef(null);

  const [form, setForm] = useState({
    vehiculo_id: "",
    falla_declarada: "",
    observaciones: "",
    validez_dias: 15,
    total_mano_obra: "",
  });

  const [items, setItems] = useState([{ ...ITEM_PRESUPUESTO_VACIO }]);

  const recargarCatalogoStock = async () => {
    try {
      const res = await apiFetch("/gestion/stock");
      setCatalogoStock(res.data || []);
    } catch {
      /* se deja el catálogo como estaba */
    }
  };

  const cargarTodo = async () => {
    try {
      setLoading(true);
      const [resPres, resVeh, resTaller, resStock] = await Promise.allSettled([
        apiFetch("/presupuestos"),
        apiFetch("/gestion/vehiculos-lista"),
        apiFetch("/gestion/mi-taller"),
        apiFetch("/gestion/stock"),
      ]);

      if (resPres.status === "fulfilled") {
        setPresupuestos(resPres.value.data || []);
      } else {
        throw resPres.reason;
      }

      if (resVeh.status === "fulfilled") {
        setVehiculos(resVeh.value.data || []);
      }

      if (resTaller.status === "fulfilled" && resTaller.value?.data) {
        setTallerInfo(resTaller.value.data);
      }

      if (resStock.status === "fulfilled") {
        setCatalogoStock(resStock.value.data || []);
      }
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    cargarTodo();
  }, []);

  useEffect(() => {
    if (!mostrarLista) return;
    const handleClickOutside = (e) => {
      if (
        vehiculoDropdownRef.current &&
        !vehiculoDropdownRef.current.contains(e.target)
      ) {
        setMostrarLista(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [mostrarLista]);

  useEffect(() => {
    if (filaActivaSugerencias === null) return;
    const handleClickOutside = (e) => {
      if (
        sugerenciasDropdownRef.current &&
        !sugerenciasDropdownRef.current.contains(e.target)
      ) {
        setFilaActivaSugerencias(null);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [filaActivaSugerencias]);

  const mostrarAviso = (texto) => {
    setNotif(texto);
    setTimeout(() => setNotif(null), 4000);
  };

  const vehiculosFiltrados = useMemo(() => {
    const q = busquedaAuto.trim().toLowerCase();
    if (!q) return vehiculos.slice(0, 8);
    return vehiculos
      .filter(
        (v) =>
          v.patente?.toLowerCase().includes(q) ||
          v.cliente_nombre?.toLowerCase().includes(q) ||
          v.marca?.toLowerCase().includes(q),
      )
      .slice(0, 10);
  }, [vehiculos, busquedaAuto]);

  const presupuestosFiltrados = useMemo(() => {
    const q = busquedaLista.trim().toLowerCase();
    return presupuestos.filter((p) => {
      if (filtroEstado !== "TODOS" && p.estado !== filtroEstado) return false;
      if (!q) return true;
      return (
        String(p.id || "").includes(q) ||
        String(p.patente || "")
          .toLowerCase()
          .includes(q) ||
        String(p.cliente_nombre || "")
          .toLowerCase()
          .includes(q) ||
        String(p.marca || "")
          .toLowerCase()
          .includes(q) ||
        String(p.modelo || "")
          .toLowerCase()
          .includes(q) ||
        String(p.falla_declarada || "")
          .toLowerCase()
          .includes(q)
      );
    });
  }, [presupuestos, filtroEstado, busquedaLista]);

  const aplicarItemCatalogo = (index, itemCatalogo) => {
    const copy = [...items];
    const tipo = (itemCatalogo.tipo || "REPUESTO").toUpperCase();
    const esServicio = tipo === "MANO_DE_OBRA";
    const codigos = extraerCodigosItem(itemCatalogo);

    copy[index] = {
      ...copy[index],
      stock_item_id: itemCatalogo.id,
      codigo: itemCatalogo.codigo || codigos[0] || "",
      tipo,
      stock_disponible: esServicio
        ? null
        : Number(itemCatalogo.stock_actual ?? 0),
      descripcion: itemCatalogo.marca
        ? `${itemCatalogo.nombre} (${itemCatalogo.marca})`
        : itemCatalogo.nombre,
      precio_unitario: String(Number(itemCatalogo.precio_venta || 0)),
    };
    setItems(copy);
    setFilaActivaSugerencias(null);
  };

  const agregarPaquete = (paquete) => {
    const nuevas = paquete.items.map((it) => filaDesdeItemPaquete(it));
    const sinVacias = items.filter((r) => String(r.descripcion || "").trim() !== "");
    setItems([...sinVacias, ...nuevas]);
  };

  const handleCambioItem = (index, field, value) => {
    const copy = [...items];
    const nextRow = { ...copy[index], [field]: value };

    if (field === "descripcion") {
      nextRow.stock_item_id = null;
      nextRow.stock_disponible = null;
      setFilaActivaSugerencias(index);
    }

    if (field === "codigo") {
      const target = String(value || "")
        .trim()
        .toLowerCase();
      const match = catalogoStock.find((it) =>
        extraerCodigosItem(it).some((c) => c.toLowerCase() === target),
      );
      if (match) {
        copy[index] = nextRow;
        setItems(copy);
        aplicarItemCatalogo(index, match);
        return;
      }
      nextRow.stock_item_id = null;
      nextRow.stock_disponible = null;
    }

    copy[index] = nextRow;
    setItems(copy);
  };

  const handleKeyDownCodigo = (e, index) => {
    if (e.key !== "Enter") return;
    const raw = String(items[index]?.codigo || "")
      .trim()
      .toLowerCase();
    if (!raw) return;

    const match = catalogoStock.find((it) =>
      extraerCodigosItem(it).some((c) => c.toLowerCase() === raw),
    );
    if (match) {
      e.preventDefault();
      aplicarItemCatalogo(index, match);
    }
  };

  const obtenerSugerenciasFila = (it) => {
    const q = String(it.descripcion || "")
      .trim()
      .toLowerCase();
    if (!q) return catalogoStock.slice(0, 6);
    return catalogoStock
      .filter((cat) => {
        const cods = extraerCodigosItem(cat).join(" ").toLowerCase();
        return (
          String(cat.nombre || "")
            .toLowerCase()
            .includes(q) ||
          String(cat.marca || "")
            .toLowerCase()
            .includes(q) ||
          cods.includes(q)
        );
      })
      .slice(0, 6);
  };

  const totalRepuestos = items.reduce(
    (acc, it) =>
      acc + (Number(it.cantidad) || 0) * (Number(it.precio_unitario) || 0),
    0,
  );
  const totalPresupuesto = (Number(form.total_mano_obra) || 0) + totalRepuestos;

  const montoPendiente = presupuestos
    .filter((p) => p.estado === "PENDIENTE")
    .reduce((acc, p) => acc + Number(p.total_final || 0), 0);
  const montoAprobado = presupuestos
    .filter((p) => p.estado === "APROBADO")
    .reduce((acc, p) => acc + Number(p.total_final || 0), 0);

  const handleCrear = async (e) => {
    e.preventDefault();
    if (!form.vehiculo_id) {
      setErrorMsg("Seleccioná un vehículo de la lista.");
      return;
    }
    try {
      setSubmitting(true);
      setErrorMsg(null);
      const itemsLimpios = items
        .filter((it) => String(it.descripcion || "").trim() !== "")
        .map((it) => ({
          stock_item_id: it.stock_item_id || undefined,
          codigo: String(it.codigo || "").trim() || undefined,
          descripcion: String(it.descripcion || "").trim(),
          cantidad: Number(it.cantidad) || 1,
          precio_unitario: Number(it.precio_unitario) || 0,
        }));

      await apiFetch("/presupuestos", {
        method: "POST",
        body: JSON.stringify({ ...form, items: itemsLimpios }),
      });
      setModalOpen(false);
      setBusquedaAuto("");
      setMostrarLista(false);
      setFilaActivaSugerencias(null);
      setForm({
        vehiculo_id: "",
        falla_declarada: "",
        observaciones: "",
        validez_dias: 15,
        total_mano_obra: "",
      });
      setItems([{ ...ITEM_PRESUPUESTO_VACIO }]);
      mostrarAviso(
        "Presupuesto guardado. Ya podés enviarlo por WhatsApp o imprimirlo.",
      );
      cargarTodo();
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleConvertirAOrden = async (pres) => {
    try {
      setErrorMsg(null);
      const res = await apiFetch(`/presupuestos/${pres.id}/convertir`, {
        method: "POST",
      });
      mostrarAviso(res.message || "Convertido a Orden de Trabajo");
      setTimeout(() => navigate("/admin/ordenes"), 1200);
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleRechazar = async (id) => {
    try {
      await apiFetch(`/presupuestos/${id}/rechazar`, { method: "PATCH" });
      cargarTodo();
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const esAdmin = user?.rol === "ADMIN" || user?.rol === "SUPERADMIN";

  // Pide (o crea) el link único del presupuesto para que el cliente lo vea y responda.
  const pedirLinkPresupuesto = async (p, metodo = "POST", sufijo = "") => {
    const res = await apiFetch(
      `/presupuestos/${p.id}/link-publico${sufijo}`,
      { method: metodo },
    );
    return `${window.location.origin}${res.data.ruta}`;
  };

  const copiarLink = async (p) => {
    try {
      const link = await pedirLinkPresupuesto(p);
      try {
        await navigator.clipboard.writeText(link);
        setNotif("Link del presupuesto copiado.");
        setTimeout(() => setNotif(null), 4000);
      } catch {
        window.prompt("Copiá este link:", link);
      }
    } catch (err) {
      setErrorMsg(err.message || "No se pudo obtener el link del presupuesto.");
    }
  };

  // Genera un link nuevo: el anterior deja de funcionar.
  const regenerarLink = async (p) => {
    const seguro = window.confirm(
      "Se va a generar un link nuevo y el anterior va a dejar de funcionar.\n\nSi ya se lo mandaste al cliente, tenés que enviarle el nuevo. ¿Continuar?",
    );
    if (!seguro) return;
    try {
      const link = await pedirLinkPresupuesto(p, "POST", "/regenerar");
      try {
        await navigator.clipboard.writeText(link);
        setNotif("Link nuevo generado y copiado. El anterior ya no funciona.");
        setTimeout(() => setNotif(null), 4000);
      } catch {
        window.prompt("Link nuevo (copialo):", link);
      }
    } catch (err) {
      setErrorMsg(err.message || "No se pudo generar el link nuevo.");
    }
  };

  const anularLink = async (p) => {
    const seguro = window.confirm(
      "El link actual va a dejar de funcionar y el cliente ya no va a poder ver ni responder el presupuesto con él. ¿Anularlo?",
    );
    if (!seguro) return;
    try {
      await apiFetch(`/presupuestos/${p.id}/link-publico`, { method: "DELETE" });
      setNotif("Link anulado. El cliente ya no puede entrar con él.");
      setTimeout(() => setNotif(null), 4000);
    } catch (err) {
      setErrorMsg(err.message || "No se pudo anular el link.");
    }
  };

  const enviarPresupuestoWhatsApp = async (p) => {
    const tel = String(p.cliente_telefono || "").replace(/\D/g, "");
    const telAR = tel.startsWith("54") ? tel : `549${tel}`;
    const taller = tallerInfo?.nombre || user?.taller_nombre || "el taller";

    // Se abre la pestaña ya, con el clic, para que el navegador no la bloquee
    // mientras se pide el link del presupuesto.
    const ventana = window.open("about:blank", "_blank");

    const detalleItems =
      p.items?.length > 0
        ? p.items
            .map(
              (it) =>
                `• ${it.cantidad}x ${it.descripcion}: $${Number(it.subtotal).toLocaleString("es-AR")}`,
            )
            .join("\n")
        : "• Sin repuestos detallados";

    const notaExtra = tallerInfo?.mensaje_presupuesto_wa
      ? `\n\n_${tallerInfo.mensaje_presupuesto_wa}_`
      : "";

    let cierre = "¿Confirmás para que avancemos con el trabajo?";
    if (p.estado === "PENDIENTE") {
      try {
        const link = await pedirLinkPresupuesto(p);
        cierre = `Mirá el presupuesto y aceptalo desde acá: ${link}`;
      } catch {
        // Sin link, el mensaje igual se manda.
      }
    }

    const msg = `Hola ${p.cliente_nombre}, te pasamos el presupuesto desde *${taller}* para tu *${p.marca} ${p.modelo} (${p.patente})*:\n\n*Trabajo:* ${p.falla_declarada}\n\n*Repuestos estimados:*\n${detalleItems}\n\n*Mano de obra:* $${Number(p.total_mano_obra).toLocaleString("es-AR")}\n*TOTAL ESTIMADO:* $${Number(p.total_final).toLocaleString("es-AR")}\n_(Validez: ${p.validez_dias} días)_${notaExtra}\n\n${cierre}`;

    const url = `https://wa.me/${telAR}?text=${encodeURIComponent(msg)}`;
    if (ventana) {
      ventana.location.href = url;
    } else {
      window.open(url, "_blank");
    }
  };

  const imprimirPresupuestoPDF = (p) => {
    const taller =
      tallerInfo?.nombre || user?.taller_nombre || "GestoCar Taller Mecánico";
    const cuit = tallerInfo?.cuit ? `CUIT: ${tallerInfo.cuit}` : "";
    const condicionIva = tallerInfo?.condicion_iva
      ? String(tallerInfo.condicion_iva).replace(/_/g, " ")
      : "";
    const direccion = tallerInfo?.direccion || "";
    const telefono = tallerInfo?.telefono || "";
    const logoHtml = tallerInfo?.logo_url
      ? `<img src="${tallerInfo.logo_url}" alt="${taller}" style="max-height:50px; max-width:130px; object-fit:contain; margin-bottom:5px; display:block;" />`
      : "";

    const win = window.open("", "_blank", "width=800,height=900");
    if (!win) return;

    const filasItems = (p.items || [])
      .map(
        (it) => `
        <tr>
          <td style="padding:7px 8px; border-bottom:1px solid #ddd;">
            ${it.codigo ? `<strong style="font-family:monospace; margin-right:5px;">[${it.codigo}]</strong>` : ""}
            ${it.descripcion}
          </td>
          <td style="padding:7px 8px; border-bottom:1px solid #ddd; text-align:center;">${it.cantidad}</td>
          <td style="padding:7px 8px; border-bottom:1px solid #ddd; text-align:right;">$${Number(it.precio_unitario).toLocaleString("es-AR")}</td>
          <td style="padding:7px 8px; border-bottom:1px solid #ddd; text-align:right; font-weight:bold;">$${Number(it.subtotal).toLocaleString("es-AR")}</td>
        </tr>`,
      )
      .join("");

    win.document.write(`
      <html>
        <head>
          <title>Presupuesto #${p.id} - ${p.patente}</title>
          <style>
            @page { size: A4; margin: 14mm; }
            body { font-family: Arial, sans-serif; color: #111; margin: 0; font-size: 13px; }
            .top { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #111; padding-bottom: 10px; margin-bottom: 16px; }
            .patente { font-size: 18px; font-weight: bold; border: 2px solid #111; padding: 3px 10px; letter-spacing: 2px; display: inline-block; margin-top: 4px; }
            table { width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 12px; }
            th { background: #f3f4f6; text-align: left; padding: 7px 8px; border-bottom: 2px solid #111; }
            .totales { text-align: right; margin-top: 12px; font-size: 14px; }
            .final { font-size: 18px; font-weight: bold; margin-top: 6px; }
            @media print { button { display: none; } }
          </style>
        </head>
        <body>
          <div class="top">
            <div>
              ${logoHtml}
              <h2 style="margin:0; font-size:18px;">${taller}</h2>
              <p style="margin:3px 0 0; font-size:11px; color:#4b5563;">
                ${[cuit, condicionIva, direccion, telefono].filter(Boolean).join(" · ")}
              </p>
              <p style="margin:3px 0 0; font-size:11px; font-weight:bold; color:#374151;">PRESUPUESTO PREVIO DE REPARACIÓN</p>
            </div>
            <div style="text-align:right;">
              <div style="font-weight:bold;">Presupuesto #${p.id}</div>
              <div class="patente">${p.patente}</div>
            </div>
          </div>
          <p><strong>Cliente:</strong> ${p.cliente_nombre} (${p.cliente_telefono || "-"})</p>
          <p><strong>Vehículo:</strong> ${p.marca} ${p.modelo}</p>
          <p><strong>Trabajo presupuestado:</strong> ${p.falla_declarada}</p>

          <table>
            <thead>
              <tr>
                <th>Repuesto / Insumo</th>
                <th style="text-align:center;">Cant.</th>
                <th style="text-align:right;">Unitario</th>
                <th style="text-align:right;">Subtotal</th>
              </tr>
            </thead>
            <tbody>
              ${filasItems || '<tr><td colspan="4" style="padding:8px; color:#666;">Sin repuestos detallados</td></tr>'}
            </tbody>
          </table>

          <div class="totales">
            <div>Repuestos estimados: <strong>$${Number(p.total_repuestos).toLocaleString("es-AR")}</strong></div>
            <div>Mano de obra: <strong>$${Number(p.total_mano_obra).toLocaleString("es-AR")}</strong></div>
            ${htmlLineasIva(p.total_final, tallerInfo?.condicion_iva, "iva")}
            <div class="final">TOTAL PRESUPUESTADO: $${Number(p.total_final).toLocaleString("es-AR")}</div>
            <p style="font-size:11px; color:#555;">Validez del presupuesto: ${p.validez_dias} días corridos.</p>
          </div>
          <script>window.onload = () => window.print();</script>
        </body>
      </html>
    `);
    win.document.close();
  };

  return (
    <div className="min-h-screen bg-stone-100 text-stone-900 pb-10">
      <AdminNavbar />

      <main className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 space-y-4">
        {notif && (
          <div className="bg-emerald-100 border-l-4 border-emerald-600 text-emerald-900 px-4 py-2.5 rounded-r-lg flex items-center justify-between text-xs font-extrabold shadow-xs">
            <span>{notif}</span>
            <CheckCircle2 className="w-4 h-4 shrink-0" />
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
                Presupuestos Previos
              </h2>
              <p className="text-xs text-stone-600 font-medium">
                Cotizá con catálogo o carga manual sin descontar stock, enviá
                por WhatsApp o A4 y convertí a O.T.
              </p>
            </div>

            <button
              onClick={() => setModalOpen(true)}
              className="bg-amber-600 hover:bg-amber-500 text-white font-extrabold text-xs px-4 py-2.5 rounded-lg flex items-center gap-1.5 shadow-xs self-start sm:self-auto cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              NUEVO PRESUPUESTO
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <div className="bg-stone-100 border border-stone-200 rounded-lg px-3 py-2">
              <span className="text-[10px] font-extrabold uppercase text-stone-500 block">
                Total presupuestos
              </span>
              <span className="font-mono font-black text-sm text-stone-900">
                {presupuestos.length}
              </span>
            </div>
            <div className="bg-stone-100 border border-stone-200 rounded-lg px-3 py-2">
              <span className="text-[10px] font-extrabold uppercase text-stone-500 block">
                Pendientes
              </span>
              <span className="font-mono font-black text-sm text-amber-900">
                {presupuestos.filter((p) => p.estado === "PENDIENTE").length}
              </span>
            </div>
            <div className="bg-stone-100 border border-stone-200 rounded-lg px-3 py-2">
              <span className="text-[10px] font-extrabold uppercase text-stone-500 block">
                Monto pendiente
              </span>
              <span className="font-mono font-black text-sm text-stone-900">
                ${montoPendiente.toLocaleString("es-AR")}
              </span>
            </div>
            <div className="bg-stone-100 border border-stone-200 rounded-lg px-3 py-2">
              <span className="text-[10px] font-extrabold uppercase text-stone-500 block">
                Monto aprobado
              </span>
              <span className="font-mono font-black text-sm text-emerald-800">
                ${montoAprobado.toLocaleString("es-AR")}
              </span>
            </div>
          </div>
        </div>

        <div className="bg-white border border-stone-300 rounded-xl p-3 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: "TODOS", label: `Todos (${presupuestos.length})` },
              {
                id: "PENDIENTE",
                label: `Pendientes (${presupuestos.filter((p) => p.estado === "PENDIENTE").length})`,
              },
              {
                id: "APROBADO",
                label: `Aprobados (${presupuestos.filter((p) => p.estado === "APROBADO").length})`,
              },
              {
                id: "RECHAZADO",
                label: `Rechazados (${presupuestos.filter((p) => p.estado === "RECHAZADO").length})`,
              },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFiltroEstado(tab.id)}
                className={`px-3 py-1.5 rounded-lg font-extrabold border transition cursor-pointer ${
                  filtroEstado === tab.id
                    ? "bg-stone-900 text-white border-stone-900"
                    : "bg-stone-50 text-stone-700 border-stone-300 hover:bg-stone-100"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative sm:w-64">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-2" />
            <input
              type="text"
              value={busquedaLista}
              onChange={(e) => setBusquedaLista(e.target.value)}
              placeholder="Buscar patente, cliente o trabajo..."
              className="w-full bg-stone-50 border border-stone-300 rounded-lg pl-8 pr-3 py-1.5 font-semibold text-stone-900 focus:outline-none focus:border-stone-900"
            />
          </div>
        </div>

        {loading ? (
          <p className="font-bold text-stone-600 py-8 text-center text-xs">
            <Cargando texto="Cargando presupuestos..." />
          </p>
        ) : presupuestosFiltrados.length === 0 ? (
          <div className="bg-white border-2 border-dashed border-stone-300 rounded-xl p-10 text-center">
            <FileText className="w-10 h-10 text-stone-400 mx-auto mb-2" />
            <h3 className="text-sm font-black text-stone-900">
              Sin presupuestos en esta vista
            </h3>
            <p className="text-xs text-stone-600 mt-1">
              Creá una cotización sin descontar stock ni abrir orden hasta que
              el cliente te dé el OK.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {presupuestosFiltrados.map((p) => (
              <div
                key={p.id}
                className="bg-white border border-stone-300 rounded-xl p-4 flex flex-col justify-between shadow-xs"
              >
                <div>
                  <div className="flex justify-between items-center mb-2">
                    <span className="text-[11px] font-extrabold bg-stone-200 text-stone-800 px-2 py-0.5 rounded">
                      Presup. #{p.id}
                    </span>
                    <span className="font-mono font-black text-xs bg-stone-900 text-white px-2.5 py-0.5 rounded">
                      {p.patente}
                    </span>
                  </div>

                  <div className="flex items-center justify-between mb-0.5">
                    <h3 className="text-sm font-extrabold text-stone-900">
                      {p.marca} {p.modelo}
                    </h3>
                    <span
                      className={`text-[10px] font-black px-2 py-0.5 rounded uppercase ${
                        p.estado === "APROBADO"
                          ? "bg-emerald-100 text-emerald-800"
                          : p.estado === "RECHAZADO"
                            ? "bg-red-100 text-red-800"
                            : "bg-amber-100 text-amber-900"
                      }`}
                    >
                      {p.estado}
                    </span>
                  </div>
                  <p className="text-xs font-semibold text-stone-600 mb-2.5">
                    {p.cliente_nombre} · {p.cliente_telefono}
                  </p>

                  <div className="bg-stone-100 p-2.5 rounded-lg border border-stone-200 mb-3">
                    <p className="text-xs text-stone-800 font-medium line-clamp-2">
                      {p.falla_declarada}
                    </p>
                  </div>
                </div>

                <div className="border-t border-stone-200 pt-2.5 space-y-2.5 text-xs">
                  <div className="flex justify-between items-center">
                    <span className="text-[11px] font-bold text-stone-500 uppercase">
                      Total Cotizado:
                    </span>
                    <span className="font-mono text-base font-black text-stone-900">
                      ${Number(p.total_final).toLocaleString("es-AR")}
                    </span>
                  </div>

                  {p.estado === "PENDIENTE" && p.respuesta_cliente && (
                    <div
                      className={`rounded-lg border px-2.5 py-2 text-[11px] font-extrabold ${
                        p.respuesta_cliente === "ACEPTADO"
                          ? "border-emerald-300 bg-emerald-50 text-emerald-900"
                          : "border-red-300 bg-red-50 text-red-900"
                      }`}
                    >
                      {p.respuesta_cliente === "ACEPTADO"
                        ? "El cliente aceptó este presupuesto desde el link."
                        : "El cliente no quiere avanzar con este presupuesto."}
                      {p.respuesta_comentario && (
                        <span className="mt-0.5 block font-semibold">
                          Comentario: {p.respuesta_comentario}
                        </span>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => enviarPresupuestoWhatsApp(p)}
                      className="bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs py-2 px-2.5 rounded-lg flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      WhatsApp
                    </button>
                    <button
                      type="button"
                      onClick={() => imprimirPresupuestoPDF(p)}
                      className="bg-stone-800 hover:bg-stone-700 text-white font-bold text-xs py-2 px-2.5 rounded-lg flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      A4 / PDF
                    </button>
                  </div>

                  {p.estado === "PENDIENTE" && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-bold">
                      <button
                        type="button"
                        onClick={() => copiarLink(p)}
                        className="text-stone-700 underline underline-offset-2 hover:text-stone-950 cursor-pointer"
                      >
                        Copiar link para el cliente
                      </button>
                      {esAdmin && (
                        <>
                          <button
                            type="button"
                            onClick={() => regenerarLink(p)}
                            className="text-stone-500 underline underline-offset-2 hover:text-stone-900 cursor-pointer"
                          >
                            Link nuevo
                          </button>
                          <button
                            type="button"
                            onClick={() => anularLink(p)}
                            className="text-red-700 underline underline-offset-2 hover:text-red-900 cursor-pointer"
                          >
                            Anular link
                          </button>
                        </>
                      )}
                    </div>
                  )}

                  {p.estado === "PENDIENTE" && (
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleConvertirAOrden(p)}
                        className="flex-1 bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs py-2 px-2.5 rounded-lg flex items-center justify-center gap-1 cursor-pointer"
                      >
                        <ArrowRightCircle className="w-3.5 h-3.5" />
                        Aprobar → O.T.
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRechazar(p.id)}
                        className="bg-stone-200 hover:bg-red-100 text-stone-700 hover:text-red-700 px-2.5 rounded-lg cursor-pointer"
                        title="Marcar como rechazado"
                      >
                        <XCircle className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  {p.estado === "APROBADO" && p.orden_generada_id && (
                    <div className="text-center text-[11px] font-extrabold text-emerald-700 bg-emerald-50 py-1.5 rounded-lg border border-emerald-200">
                      Convertido a Orden #{p.orden_generada_id}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Modal Nuevo Presupuesto */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border-2 border-stone-300 rounded-2xl max-w-2xl w-full p-5 my-8 shadow-2xl relative">
            <button
              onClick={() => setModalOpen(false)}
              className="absolute right-4 top-4 text-stone-500 hover:text-stone-900 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <h3 className="text-base font-black text-stone-900 mb-3">
              Armar Presupuesto Previo
            </h3>

            <form onSubmit={handleCrear} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div
                  className="sm:col-span-2 relative"
                  ref={vehiculoDropdownRef}
                >
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Vehículo (Patente o Cliente) *
                  </label>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      placeholder="Buscar patente o dueño..."
                      value={busquedaAuto}
                      onFocus={() => setMostrarLista(true)}
                      onChange={(e) => {
                        setBusquedaAuto(e.target.value);
                        setForm({ ...form, vehiculo_id: "" });
                        setMostrarLista(true);
                      }}
                      className="w-full border border-stone-300 rounded-lg pl-8 pr-3 py-2 font-semibold"
                    />
                  </div>
                  {mostrarLista && (
                    <div className="absolute z-20 mt-1 w-full bg-white border border-stone-300 rounded-xl shadow-xl max-h-48 overflow-y-auto">
                      {vehiculosFiltrados.map((v) => (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => {
                            setForm({ ...form, vehiculo_id: v.id });
                            setBusquedaAuto(
                              `${v.patente} — ${v.marca} ${v.modelo}`,
                            );
                            setMostrarLista(false);
                          }}
                          className="w-full text-left px-3 py-2 hover:bg-amber-50 border-b border-stone-100 flex justify-between text-xs cursor-pointer"
                        >
                          <span>
                            <strong>{v.patente}</strong> · {v.marca} {v.modelo}{" "}
                            ({v.cliente_nombre})
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Validez (días)
                  </label>
                  <input
                    type="number"
                    value={form.validez_dias}
                    onChange={(e) =>
                      setForm({ ...form, validez_dias: e.target.value })
                    }
                    className="w-full border border-stone-300 rounded-lg px-3 py-2 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-extrabold text-stone-700 mb-1">
                  Detalle del Trabajo a Cotizar *
                </label>
                <textarea
                  required
                  rows={2}
                  placeholder="Ej: Cambio de kit de distribución + bomba de agua"
                  value={form.falla_declarada}
                  onChange={(e) =>
                    setForm({ ...form, falla_declarada: e.target.value })
                  }
                  className="w-full border border-stone-300 rounded-lg px-3 py-2"
                />
              </div>

              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <span className="font-extrabold text-stone-700">
                    Repuestos Estimados (Catálogo o Manual)
                  </span>
                  <SelectorPaquete onElegir={agregarPaquete} className="mr-2" />
                  <button
                    type="button"
                    onClick={() =>
                      setItems([...items, { ...ITEM_PRESUPUESTO_VACIO }])
                    }
                    className="text-[11px] bg-stone-200 hover:bg-stone-300 px-2.5 py-1 rounded-lg font-bold cursor-pointer"
                  >
                    + Agregar Repuesto
                  </button>
                </div>
                <div className="space-y-2">
                  {items.map((it, idx) => {
                    const estaActiva = filaActivaSugerencias === idx;
                    const sugerencias = estaActiva
                      ? obtenerSugerenciasFila(it)
                      : [];

                    return (
                      <div
                        key={idx}
                        ref={estaActiva ? sugerenciasDropdownRef : null}
                        className="bg-stone-50 border border-stone-200 rounded-lg p-2 space-y-1"
                      >
                        <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                          <div className="relative sm:w-32 shrink-0">
                            <Barcode className="w-3.5 h-3.5 text-stone-400 absolute left-2 top-1/2 -translate-y-1/2" />
                            <input
                              type="text"
                              placeholder="Código / Barras"
                              value={it.codigo}
                              onChange={(e) =>
                                handleCambioItem(idx, "codigo", e.target.value)
                              }
                              onKeyDown={(e) => handleKeyDownCodigo(e, idx)}
                              className="w-full bg-white border border-stone-300 rounded-lg pl-7 pr-2 py-1.5 text-xs font-mono font-bold"
                            />
                          </div>

                          <div className="relative flex-1">
                            <input
                              type="text"
                              placeholder="Buscar en catálogo o escribir repuesto manual..."
                              value={it.descripcion}
                              onFocus={() => setFilaActivaSugerencias(idx)}
                              onChange={(e) =>
                                handleCambioItem(
                                  idx,
                                  "descripcion",
                                  e.target.value,
                                )
                              }
                              className="w-full bg-white border border-stone-300 rounded-lg px-2.5 py-1.5 text-xs"
                            />

                            {sugerencias.length > 0 && (
                              <div className="absolute z-30 mt-1 w-full bg-white border-2 border-stone-300 rounded-lg shadow-xl max-h-44 overflow-y-auto">
                                {sugerencias.map((cat) => {
                                  const esServ =
                                    (cat.tipo || "").toUpperCase() ===
                                    "MANO_DE_OBRA";
                                  return (
                                    <button
                                      key={cat.id}
                                      type="button"
                                      onClick={() =>
                                        aplicarItemCatalogo(idx, cat)
                                      }
                                      className="w-full text-left px-3 py-2 hover:bg-amber-50 border-b border-stone-100 last:border-b-0 flex items-center justify-between gap-2 text-xs cursor-pointer"
                                    >
                                      <div className="min-w-0">
                                        <div className="font-bold text-stone-900 truncate">
                                          {cat.codigo ? `[${cat.codigo}] ` : ""}
                                          {cat.nombre}
                                        </div>
                                        <div className="text-[10px] text-stone-500">
                                          {cat.marca || cat.tipo || "Catálogo"}{" "}
                                          ·{" "}
                                          {esServ
                                            ? "Servicio"
                                            : `Stock: ${cat.stock_actual ?? 0}`}
                                        </div>
                                      </div>
                                      <span className="font-mono font-black text-stone-900 shrink-0">
                                        $
                                        {Number(
                                          cat.precio_venta || 0,
                                        ).toLocaleString("es-AR")}
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>

                          <div className="flex gap-2 items-center justify-end">
                            <input
                              type="number"
                              min={0.001}
                              step="any"
                              placeholder="Cant"
                              value={it.cantidad}
                              onChange={(e) =>
                                handleCambioItem(
                                  idx,
                                  "cantidad",
                                  e.target.value,
                                )
                              }
                              className="w-20 bg-white border border-stone-300 rounded-lg px-2 py-1.5 text-xs text-center font-mono"
                            />
                            <input
                              type="number"
                              placeholder="Precio $"
                              value={it.precio_unitario}
                              onChange={(e) =>
                                handleCambioItem(
                                  idx,
                                  "precio_unitario",
                                  e.target.value,
                                )
                              }
                              className="w-28 bg-white border border-stone-300 rounded-lg px-2.5 py-1.5 text-xs text-right font-mono"
                            />
                            {items.length > 1 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setItems(items.filter((_, i) => i !== idx))
                                }
                                className="text-stone-400 hover:text-red-600 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            )}
                          </div>
                        </div>

                        <AvisoCodigo
                          codigo={it.codigo}
                          items={catalogoStock}
                          onAsociado={(item) => {
                            setCatalogoStock((prev) => prev.map((x) => (x.id === item.id ? item : x)));
                            aplicarItemCatalogo(idx, item);
                          }}
                          onRecargar={recargarCatalogoStock}
                        />

                        {it.stock_disponible !== null && (
                          <div className="px-1 text-[10px] font-bold text-stone-600">
                            Stock disponible: {it.stock_disponible} u. (no se
                            descuenta hasta aprobar/convertir)
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block font-extrabold text-stone-700 mb-1">
                  Mano de Obra ($)
                </label>
                <input
                  type="number"
                  placeholder="0"
                  value={form.total_mano_obra}
                  onChange={(e) =>
                    setForm({ ...form, total_mano_obra: e.target.value })
                  }
                  className="w-full border border-stone-300 rounded-lg px-3 py-2 font-mono font-bold"
                />
              </div>

              <div className="bg-stone-100 p-3.5 rounded-xl border border-stone-200 flex justify-between items-center">
                <span className="font-bold text-stone-700">
                  Total Presupuesto:
                </span>
                <span className="text-xl font-black font-mono text-stone-900">
                  ${totalPresupuesto.toLocaleString("es-AR")}
                </span>
              </div>

              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-stone-300 font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="bg-amber-600 hover:bg-amber-500 text-white font-extrabold px-5 py-2 rounded-lg cursor-pointer"
                >
                  {submitting ? "Guardando..." : "Guardar Presupuesto"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
