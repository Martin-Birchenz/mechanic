import { useState, useEffect, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import { apiFetch } from "../../api/client";
import { useAuth } from "../../context/AuthContext";
import AdminNavbar from "../../components/AdminNavbar";
import ClientesParecidos from "../../components/ClientesParecidos";
import CuentaCliente from "../../components/CuentaCliente";
import {
  Search,
  Car,
  User,
  Phone,
  Mail,
  Calendar,
  Gauge,
  History,
  Plus,
  AlertCircle,
  X,
  CheckCircle2,
  MessageCircle,
  Users,
  Link2,
  Printer,
  Upload,
  Pencil,
} from "lucide-react";
import Cargando from "../../components/Cargando";

function limpiarKilometros(valor) {
  if (typeof valor === "number") {
    return Number.isFinite(valor) ? Math.max(0, Math.round(valor)) : 0;
  }
  if (!valor) return 0;
  const sinFormato = String(valor)
    .trim()
    .replace(/\s+/g, "")
    .replace(/[.,]/g, "");
  const num = parseInt(sinFormato, 10);
  return Number.isNaN(num) ? 0 : Math.max(0, num);
}

function mensajeClaro(err, fallback) {
  const msg = String(err?.message || "");
  if (msg.includes("expected int") || msg.includes("Invalid input")) {
    return "Revisá los números ingresados (kilometraje, año o montos) y completá los campos obligatorios.";
  }
  return msg || fallback;
}

function normalizarTelAR(telefono) {
  const limpio = String(telefono || "").replace(/\D/g, "");
  if (!limpio) return "";
  if (limpio.startsWith("549")) return limpio;
  if (limpio.startsWith("54")) return `549${limpio.slice(2)}`;
  return `549${limpio}`;
}

const FORM_INICIAL = {
  cliente_id: "",
  nombre_completo: "",
  telefono: "",
  email: "",
  patente: "",
  marca: "",
  modelo: "",
  anio: new Date().getFullYear(),
  kilometraje: "",
};

export default function ClientesVehiculos() {
  const [searchParams] = useSearchParams();
  const patenteQuery = searchParams.get("patente");

  const [listaVehiculos, setListaVehiculos] = useState([]);
  const [loadingLista, setLoadingLista] = useState(true);
  const [filtroLista, setFiltroLista] = useState("");
  const [patenteInput, setPatenteInput] = useState(patenteQuery || "");
  const [ficha, setFicha] = useState(null);
  const [loadingFicha, setLoadingFicha] = useState(false);
  const [error, setError] = useState(null);
  const [copiadoOk, setCopiadoOk] = useState(false);
  const [avisoLink, setAvisoLink] = useState(null);
  const { user } = useAuth();
  const esAdmin = user?.rol === "ADMIN" || user?.rol === "SUPERADMIN";
  const [vistaTabla, setVistaTabla] = useState(false);

  // Modal Crear
  const [modalOpen, setModalOpen] = useState(false);
  const [formData, setFormData] = useState(FORM_INICIAL);
  const [archivoFoto, setArchivoFoto] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [modalError, setModalError] = useState(null);

  // Modal Editar
  const [editModalOpen, setEditModalOpen] = useState(false);
  const [editVehiculoId, setEditVehiculoId] = useState(null);
  const [editFormData, setEditFormData] = useState(FORM_INICIAL);
  const [editFotoActual, setEditFotoActual] = useState(null);
  const [editArchivoFoto, setEditArchivoFoto] = useState(null);
  const [editSubmitting, setEditSubmitting] = useState(false);
  const [editModalError, setEditModalError] = useState(null);

  const cargarTodosLosVehiculos = async () => {
    try {
      setLoadingLista(true);
      const res = await apiFetch("/gestion/vehiculos-lista");
      setListaVehiculos(res.data || []);
    } catch {
      setListaVehiculos([]);
    } finally {
      setLoadingLista(false);
    }
  };

  const buscarFicha = async (patenteTarget) => {
    const pat = String(patenteTarget || patenteInput)
      .trim()
      .toUpperCase()
      .replace(/\s+/g, "");
    if (!pat) return;

    try {
      setLoadingFicha(true);
      setError(null);
      setCopiadoOk(false);
      const res = await apiFetch(`/clientes-vehiculos/patente/${pat}`);
      setFicha(res.data);
      setPatenteInput(pat);
    } catch (err) {
      setError(mensajeClaro(err, "No se encontró el vehículo solicitado."));
      setFicha(null);
    } finally {
      setLoadingFicha(false);
    }
  };

  useEffect(() => {
    cargarTodosLosVehiculos();
    if (patenteQuery) {
      buscarFicha(patenteQuery);
    }
  }, [patenteQuery]);

  const vehiculosFiltrados = useMemo(() => {
    const q = filtroLista.trim().toLowerCase();
    if (!q) return listaVehiculos;
    return listaVehiculos.filter(
      (v) =>
        v.patente?.toLowerCase().includes(q) ||
        v.cliente_nombre?.toLowerCase().includes(q) ||
        v.marca?.toLowerCase().includes(q) ||
        v.modelo?.toLowerCase().includes(q),
    );
  }, [listaVehiculos, filtroLista]);

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    const texto = patenteInput.trim();
    if (!texto) return;
    setFiltroLista(texto);
    buscarFicha(texto);
  };

  const handleCopiarLinkHistorial = async () => {
    const vehiculoId = ficha?.vehiculo?.vehiculo_id;
    if (!vehiculoId) return;
    let link = null;
    try {
      // El link usa un código único del vehículo (no la patente), así que no se puede adivinar.
      const res = await apiFetch(
        `/clientes-vehiculos/${vehiculoId}/link-historial`,
        { method: "POST" },
      );
      link = `${window.location.origin}${res.data.ruta}`;
      await navigator.clipboard.writeText(link);
      setCopiadoOk(true);
      setTimeout(() => setCopiadoOk(false), 3000);
    } catch {
      if (link) {
        // Algunos navegadores bloquean copiar automáticamente: se muestra para copiar a mano.
        window.prompt("Copiá este enlace:", link);
      } else {
        setError("No se pudo generar el enlace del historial.");
      }
    }
  };

  const mostrarAvisoLink = (texto) => {
    setAvisoLink(texto);
    setTimeout(() => setAvisoLink(null), 5000);
  };

  // Genera un link nuevo y deja de funcionar el anterior (por ejemplo, si el cliente lo compartió).
  const handleRegenerarLinkHistorial = async () => {
    const vehiculoId = ficha?.vehiculo?.vehiculo_id;
    if (!vehiculoId) return;
    const seguro = window.confirm(
      "Se va a generar un link nuevo y el anterior va a dejar de funcionar.\n\nSi ya se lo mandaste al cliente, tenés que enviarle el nuevo. ¿Continuar?",
    );
    if (!seguro) return;
    try {
      const res = await apiFetch(
        `/clientes-vehiculos/${vehiculoId}/link-historial/regenerar`,
        { method: "POST" },
      );
      const link = `${window.location.origin}${res.data.ruta}`;
      try {
        await navigator.clipboard.writeText(link);
        mostrarAvisoLink(
          "Link nuevo generado y copiado. El anterior ya no funciona.",
        );
      } catch {
        window.prompt("Link nuevo (copialo):", link);
      }
    } catch (err) {
      setError(err.message || "No se pudo generar el link nuevo.");
    }
  };

  // Anula el link sin crear otro: nadie puede entrar hasta que se pida uno nuevo.
  const handleAnularLinkHistorial = async () => {
    const vehiculoId = ficha?.vehiculo?.vehiculo_id;
    if (!vehiculoId) return;
    const seguro = window.confirm(
      "El link actual va a dejar de funcionar y el cliente ya no va a poder ver el historial con él. ¿Anularlo?",
    );
    if (!seguro) return;
    try {
      await apiFetch(`/clientes-vehiculos/${vehiculoId}/link-historial`, {
        method: "DELETE",
      });
      mostrarAvisoLink("Link anulado. El cliente ya no puede entrar con él.");
    } catch (err) {
      setError(err.message || "No se pudo anular el link.");
    }
  };

  const handleCreateSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setModalError(null);

    try {
      const nuevaPatente = formData.patente
        .trim()
        .toUpperCase()
        .replace(/\s+/g, "");
      const anioNum = limpiarKilometros(formData.anio);
      const kmNum = limpiarKilometros(formData.kilometraje);

      if (archivoFoto) {
        const fd = new FormData();
        if (formData.cliente_id) fd.append("cliente_id", String(formData.cliente_id));
        fd.append("nombre_completo", formData.nombre_completo.trim());
        fd.append("telefono", formData.telefono.trim());
        if (formData.email.trim()) fd.append("email", formData.email.trim());
        fd.append("patente", nuevaPatente);
        fd.append("marca", formData.marca.trim());
        fd.append("modelo", formData.modelo.trim());
        if (anioNum) fd.append("anio", String(anioNum));
        fd.append("kilometraje", String(kmNum));
        fd.append("foto", archivoFoto);

        await apiFetch("/clientes-vehiculos", {
          method: "POST",
          body: fd,
        });
      } else {
        await apiFetch("/clientes-vehiculos", {
          method: "POST",
          body: JSON.stringify({
            cliente_id: formData.cliente_id || undefined,
            nombre_completo: formData.nombre_completo.trim(),
            telefono: formData.telefono.trim(),
            email: formData.email.trim() || undefined,
            patente: nuevaPatente,
            marca: formData.marca.trim(),
            modelo: formData.modelo.trim(),
            anio: anioNum || undefined,
            kilometraje: kmNum,
          }),
        });
      }

      setModalOpen(false);
      setArchivoFoto(null);
      await cargarTodosLosVehiculos();
      buscarFicha(nuevaPatente);
      setFormData(FORM_INICIAL);
    } catch (err) {
      setModalError(
        mensajeClaro(
          err,
          "Revisá los datos ingresados para registrar el vehículo.",
        ),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const abrirModalEdicion = () => {
    if (!ficha?.vehiculo) return;
    const v = ficha.vehiculo;
    setEditModalError(null);
    setEditArchivoFoto(null);
    setEditVehiculoId(v.vehiculo_id);
    setEditFotoActual(v.foto_url || null);
    setEditFormData({
      nombre_completo: v.cliente_nombre || "",
      telefono: v.cliente_telefono || "",
      email: v.cliente_email || "",
      patente: v.patente || "",
      marca: v.marca || "",
      modelo: v.modelo || "",
      anio: v.anio || new Date().getFullYear(),
      kilometraje: v.kilometraje ?? "",
    });
    setEditModalOpen(true);
  };

  const handleEditSubmit = async (e) => {
    e.preventDefault();
    if (!editVehiculoId) return;
    setEditSubmitting(true);
    setEditModalError(null);

    try {
      const patenteEditada = editFormData.patente
        .trim()
        .toUpperCase()
        .replace(/\s+/g, "");
      const anioNum = limpiarKilometros(editFormData.anio);
      const kmNum = limpiarKilometros(editFormData.kilometraje);

      if (editArchivoFoto) {
        const fd = new FormData();
        fd.append("nombre_completo", editFormData.nombre_completo.trim());
        fd.append("telefono", editFormData.telefono.trim());
        fd.append("email", editFormData.email.trim());
        fd.append("patente", patenteEditada);
        fd.append("marca", editFormData.marca.trim());
        fd.append("modelo", editFormData.modelo.trim());
        fd.append("anio", anioNum ? String(anioNum) : "");
        fd.append("kilometraje", String(kmNum));
        fd.append("foto", editArchivoFoto);

        await apiFetch(`/clientes-vehiculos/${editVehiculoId}`, {
          method: "PATCH",
          body: fd,
        });
      } else {
        await apiFetch(`/clientes-vehiculos/${editVehiculoId}`, {
          method: "PATCH",
          body: JSON.stringify({
            nombre_completo: editFormData.nombre_completo.trim(),
            telefono: editFormData.telefono.trim(),
            email: editFormData.email.trim() || null,
            patente: patenteEditada,
            marca: editFormData.marca.trim(),
            modelo: editFormData.modelo.trim(),
            anio: anioNum || null,
            kilometraje: kmNum,
          }),
        });
      }

      setEditModalOpen(false);
      setEditArchivoFoto(null);
      await cargarTodosLosVehiculos();
      await buscarFicha(patenteEditada);
    } catch (err) {
      setEditModalError(
        mensajeClaro(err, "No se pudieron guardar los cambios del vehículo."),
      );
    } finally {
      setEditSubmitting(false);
    }
  };

  const imprimirHistorialPDF = () => {
    if (!ficha?.vehiculo) return;

    const { vehiculo, historial = [] } = ficha;
    const win = window.open("", "_blank", "width=850,height=950");
    if (!win) return;

    const fechaEmision = new Date().toLocaleDateString("es-AR");

    const tarjetasHistorial =
      historial.length === 0
        ? `<p style="color:#555; font-size:14px; padding:16px 0;">Este vehículo todavía no tiene trabajos anteriores registrados.</p>`
        : historial
            .map((ot) => {
              const repuestosHtml =
                Array.isArray(ot.repuestos) && ot.repuestos.length > 0
                  ? `<div style="margin-top:10px; display:flex; flex-wrap:wrap; gap:6px;">
                    ${ot.repuestos
                      .map(
                        (rep) => `
                        <span style="background:#f8fafc; border:1px solid #cbd5e1; border-radius:6px; padding:4px 8px; font-size:12px; color:#1e293b;">
                          ${rep.descripcion} (x${rep.cantidad}) — <strong>$${Number(rep.subtotal || 0).toLocaleString("es-AR")}</strong>
                        </span>`,
                      )
                      .join("")}
                  </div>`
                  : "";

              return `
              <div class="ot-card">
                <div class="ot-header">
                  <div>
                    <strong>O.T. #${ot.ot_id}</strong>
                    <span style="color:#475569; margin-left:8px;">${new Date(ot.fecha_ingreso).toLocaleDateString("es-AR")}</span>
                    <span style="color:#475569; margin-left:8px;">• ${Number(ot.kilometraje_ingreso || 0).toLocaleString("es-AR")} km</span>
                  </div>
                  <div>
                    <span class="badge">${String(ot.estado || "").replace(/_/g, " ")}</span>
                    <strong style="margin-left:10px; font-size:15px;">$${Number(ot.total_final || 0).toLocaleString("es-AR")}</strong>
                  </div>
                </div>
                <p style="margin:8px 0 0; font-size:14px; color:#0f172a;">
                  <strong>Trabajo realizado:</strong> ${ot.falla_declarada || "-"}
                </p>
                ${repuestosHtml}
              </div>
            `;
            })
            .join("");

    win.document.write(`
    <!DOCTYPE html>
    <html lang="es">
      <head>
        <meta charset="utf-8" />
        <title>Historial ${vehiculo.patente} - GestoCar</title>
        <style>
          @page { size: A4; margin: 16mm; }
          * { box-sizing: border-box; }
          body {
            font-family: Arial, Helvetica, sans-serif;
            color: #0f172a;
            margin: 0;
            padding: 0;
            background: #fff;
          }
          .header {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            border-bottom: 3px solid #0f172a;
            padding-bottom: 14px;
            margin-bottom: 20px;
          }
          .title { margin: 0; font-size: 22px; font-weight: 800; }
          .subtitle { margin: 4px 0 0; font-size: 12px; color: #475569; }
          .patente-box {
            background: #0f172a;
            color: #fff;
            font-family: monospace;
            font-size: 20px;
            font-weight: 800;
            letter-spacing: 2px;
            padding: 6px 14px;
            border-radius: 6px;
            text-align: center;
          }
          .meta-grid {
            display: grid;
            grid-template-columns: 1fr 1fr;
            gap: 14px;
            margin-bottom: 22px;
          }
          .box {
            border: 1px solid #cbd5e1;
            border-radius: 8px;
            padding: 12px 14px;
            background: #f8fafc;
          }
          .box-title {
            font-size: 11px;
            font-weight: 700;
            text-transform: uppercase;
            color: #64748b;
            margin-bottom: 6px;
          }
          .section-title {
            font-size: 16px;
            font-weight: 800;
            margin: 0 0 12px;
            border-bottom: 1px solid #e2e8f0;
            padding-bottom: 6px;
          }
          .ot-card {
            border: 1px solid #cbd5e1;
            border-radius: 8px;
            padding: 12px 14px;
            margin-bottom: 12px;
            break-inside: avoid;
            page-break-inside: avoid;
          }
          .ot-header {
            display: flex;
            justify-content: space-between;
            align-items: center;
            border-bottom: 1px solid #e2e8f0;
            padding-bottom: 8px;
            font-size: 13px;
          }
          .badge {
            background: #e2e8f0;
            color: #1e293b;
            padding: 2px 8px;
            border-radius: 4px;
            font-size: 11px;
            font-weight: 700;
          }
        </style>
      </head>
      <body>
        <div class="header">
          <div>
            <h1 class="title">Historial de Mantenimiento del Vehículo</h1>
            <p class="subtitle">Emitido el ${fechaEmision} · GestoCar</p>
          </div>
          <div>
            <div class="patente-box">${vehiculo.patente}</div>
          </div>
        </div>

        <div class="meta-grid">
          <div class="box">
            <div class="box-title">Vehículo</div>
            <div style="font-size:16px; font-weight:800;">${vehiculo.marca} ${vehiculo.modelo}</div>
            <div style="font-size:13px; color:#334155; margin-top:4px;">
              Año: <strong>${vehiculo.anio || "-"}</strong> · Km: <strong>${Number(vehiculo.kilometraje || 0).toLocaleString("es-AR")} km</strong> · Visitas: <strong>${historial.length}</strong>
            </div>
          </div>
          <div class="box">
            <div class="box-title">Cliente</div>
            <div style="font-size:16px; font-weight:800;">${vehiculo.cliente_nombre || "-"}</div>
            <div style="font-size:13px; color:#334155; margin-top:4px;">
              Tel: <strong>${vehiculo.cliente_telefono || "-"}</strong>${vehiculo.cliente_email ? ` · ${vehiculo.cliente_email}` : ""}
            </div>
          </div>
        </div>

        <h2 class="section-title">Trabajos y Repuestos Registrados</h2>
        ${tarjetasHistorial}

        <script>
          window.onload = function () {
            window.print();
          };
        </script>
      </body>
    </html>
  `);
    win.document.close();
  };

  const clientesUnicos = useMemo(() => {
    const nombres = new Set(
      listaVehiculos
        .map((v) =>
          String(v.cliente_nombre || "")
            .trim()
            .toLowerCase(),
        )
        .filter(Boolean),
    );
    return nombres.size;
  }, [listaVehiculos]);

  const telFichaWA = ficha?.vehiculo?.cliente_telefono
    ? normalizarTelAR(ficha.vehiculo.cliente_telefono)
    : "";

  return (
    <div className="min-h-screen bg-stone-100 text-stone-900 pb-10">
      <AdminNavbar />

      <main className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 space-y-4">
        <div className="bg-white border border-stone-300 rounded-xl p-4 shadow-xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-black text-stone-900 tracking-tight">
                Clientes y Fichas de Vehículos
              </h2>
              <p className="text-xs text-stone-600 font-medium">
                Seleccioná un vehículo o buscá por patente para abrir historial,
                comprobante A4 o enlace público.
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                setModalError(null);
                setArchivoFoto(null);
                setModalOpen(true);
              }}
              className="bg-amber-600 hover:bg-amber-500 text-white font-extrabold text-xs px-4 py-2.5 rounded-lg transition flex items-center gap-1.5 self-start sm:self-auto shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              INGRESAR AUTO
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="bg-stone-100 border border-stone-200 rounded-lg px-3 py-2">
              <span className="text-[10px] font-extrabold uppercase text-stone-500 block">
                Vehículos registrados
              </span>
              <span className="font-mono font-black text-sm text-stone-900">
                {listaVehiculos.length}
              </span>
            </div>
            <div className="bg-stone-100 border border-stone-200 rounded-lg px-3 py-2">
              <span className="text-[10px] font-extrabold uppercase text-stone-500 block">
                Clientes
              </span>
              <span className="font-mono font-black text-sm text-stone-900">
                {clientesUnicos}
              </span>
            </div>
            <div className="bg-stone-100 border border-stone-200 rounded-lg px-3 py-2 col-span-2 sm:col-span-1">
              <span className="text-[10px] font-extrabold uppercase text-stone-500 block">
                Coincidencias filtro
              </span>
              <span className="font-mono font-black text-sm text-amber-900">
                {vehiculosFiltrados.length}
              </span>
            </div>
          </div>
        </div>

        {/* 1. Buscador */}
        <div className="bg-white border border-stone-300 rounded-xl p-3.5 shadow-xs text-xs">
          <form
            onSubmit={handleSearchSubmit}
            className="flex flex-col sm:flex-row gap-2.5"
          >
            <div className="relative flex-1">
              <input
                type="text"
                value={patenteInput}
                onChange={(e) => {
                  const val = e.target.value.toUpperCase();
                  setPatenteInput(val);
                  setFiltroLista(val);
                  if (!val.trim()) {
                    setFicha(null);
                    setError(null);
                  }
                }}
                placeholder="Filtrar por cliente, marca o escribí la patente (ej: AA123BB)..."
                className="w-full bg-stone-50 border border-stone-300 rounded-lg px-3.5 py-2 pl-9 text-xs font-bold text-stone-900 focus:outline-none focus:border-stone-900"
              />
              <Search className="w-4 h-4 text-stone-500 absolute left-3 top-2.5" />
            </div>
            <button
              type="submit"
              disabled={loadingFicha}
              className="bg-stone-900 hover:bg-stone-800 text-white font-extrabold px-5 py-2 rounded-lg transition text-xs cursor-pointer"
            >
              {loadingFicha ? "Buscando..." : "ABRIR FICHA"}
            </button>
          </form>

          {error && (
            <div className="mt-3 bg-red-100 border-l-4 border-red-600 text-red-900 px-3.5 py-2.5 rounded-r-lg flex items-center gap-2 text-xs font-bold">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {avisoLink && (
            <div className="mt-3 bg-emerald-100 border-l-4 border-emerald-600 text-emerald-900 px-3.5 py-2.5 rounded-r-lg flex items-center gap-2 text-xs font-bold">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{avisoLink}</span>
            </div>
          )}

          {copiadoOk && (
            <div className="mt-3 bg-emerald-100 border-l-4 border-emerald-600 text-emerald-900 px-3.5 py-2.5 rounded-r-lg flex items-center gap-2 text-xs font-bold">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Enlace público del historial copiado al portapapeles.</span>
            </div>
          )}
        </div>

        {/* 2. Grilla / tabla de clientes y vehículos */}
        <div className="bg-white border border-stone-300 rounded-xl p-4 shadow-xs text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="text-sm font-black text-stone-900 flex items-center gap-1.5">
              <Users className="w-4 h-4 text-amber-600" />
              Clientes y Vehículos ({vehiculosFiltrados.length})
            </h3>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setVistaTabla((v) => !v)}
                className="px-2.5 py-1 rounded-lg border border-stone-300 bg-stone-50 hover:bg-stone-100 font-extrabold text-[11px] text-stone-800 cursor-pointer"
              >
                {vistaTabla ? "Grilla" : "Tabla densa"}
              </button>
              {ficha && (
                <button
                  type="button"
                  onClick={() => {
                    setFicha(null);
                    setError(null);
                  }}
                  className="text-[11px] font-extrabold text-amber-700 hover:underline cursor-pointer"
                >
                  Cerrar ficha
                </button>
              )}
            </div>
          </div>

          {loadingLista ? (
            <p className="text-stone-500 py-4 font-bold">
              <Cargando texto="Cargando clientes..." />
            </p>
          ) : vehiculosFiltrados.length === 0 ? (
            <div className="text-center py-6 text-stone-500">
              No hay vehículos que coincidan con el filtro actual.
            </div>
          ) : vistaTabla ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-stone-200 text-stone-800 text-[11px] uppercase font-black border-b border-stone-300">
                    <th className="py-2 px-3">Patente</th>
                    <th className="py-2 px-3">Vehículo</th>
                    <th className="py-2 px-3">Cliente</th>
                    <th className="py-2 px-3">Teléfono</th>
                    <th className="py-2 px-3 text-right">Ficha</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200">
                  {vehiculosFiltrados.map((v) => (
                    <tr
                      key={v.id}
                      className={
                        ficha?.vehiculo?.patente === v.patente
                          ? "bg-amber-50/70"
                          : "hover:bg-stone-50"
                      }
                    >
                      <td className="py-2 px-3 font-mono font-black">
                        <span className="bg-stone-900 text-white px-2 py-0.5 rounded text-[11px]">
                          {v.patente}
                        </span>
                      </td>
                      <td className="py-2 px-3 font-extrabold text-stone-900">
                        {v.marca} {v.modelo}
                      </td>
                      <td className="py-2 px-3 font-semibold text-stone-700">
                        {v.cliente_nombre}
                      </td>
                      <td className="py-2 px-3 font-mono text-stone-600">
                        {v.telefono || "-"}
                      </td>
                      <td className="py-2 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => buscarFicha(v.patente)}
                          className="text-amber-800 hover:underline font-extrabold cursor-pointer"
                        >
                          Ver →
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {vehiculosFiltrados.map((v) => {
                const seleccionado = ficha?.vehiculo?.patente === v.patente;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => buscarFicha(v.patente)}
                    className={`text-left p-3 rounded-xl border transition flex items-center justify-between gap-2 cursor-pointer ${
                      seleccionado
                        ? "bg-amber-50 border-amber-500 shadow-xs"
                        : "bg-stone-50 border-stone-200 hover:border-stone-400"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 mb-0.5">
                        <span className="font-mono font-black text-[11px] bg-stone-900 text-white px-2 py-0.5 rounded">
                          {v.patente}
                        </span>
                        <span className="text-xs font-extrabold text-stone-900 truncate">
                          {v.marca} {v.modelo}
                        </span>
                      </div>
                      <p className="text-[11px] font-semibold text-stone-600 truncate">
                        {v.cliente_nombre} · {v.telefono}
                      </p>
                    </div>
                    <span className="text-[11px] font-extrabold text-amber-700 shrink-0">
                      Ver →
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* 3. Ficha del vehículo seleccionado */}
        {ficha && ficha.vehiculo && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
              <div className="md:col-span-2 bg-white border border-stone-300 rounded-xl p-4 shadow-xs">
                <div className="flex justify-between items-center mb-3">
                  <span className="text-[11px] font-extrabold uppercase text-amber-800 bg-amber-100 border border-amber-300 px-2.5 py-0.5 rounded">
                    Unidad #{ficha.vehiculo.vehiculo_numero ?? ficha.vehiculo.vehiculo_id}
                  </span>
                  <span className="text-sm font-mono font-black tracking-widest bg-stone-900 text-white px-3 py-0.5 rounded">
                    {ficha.vehiculo.patente}
                  </span>
                </div>

                {ficha.vehiculo.foto_url && (
                  <div className="mb-3.5 w-full h-56 sm:h-64 rounded-xl overflow-hidden border border-stone-800 bg-stone-900 flex items-center justify-center">
                    <img
                      key={ficha.vehiculo.foto_url}
                      src={ficha.vehiculo.foto_url}
                      alt={`${ficha.vehiculo.marca} ${ficha.vehiculo.modelo} (${ficha.vehiculo.patente})`}
                      className="w-full h-full object-contain"
                    />
                  </div>
                )}

                <h3 className="text-lg font-black text-stone-900 flex items-center gap-2">
                  <Car className="w-5 h-5 text-amber-600" />
                  {ficha.vehiculo.marca} {ficha.vehiculo.modelo}
                </h3>

                <div className="grid grid-cols-3 gap-2.5 mt-4">
                  <div className="bg-stone-100 p-2.5 rounded-lg border border-stone-200">
                    <span className="text-[10px] font-bold text-stone-500 uppercase flex items-center gap-1">
                      <Calendar className="w-3 h-3" /> Año
                    </span>
                    <span className="text-sm font-extrabold text-stone-900 mt-0.5 block">
                      {ficha.vehiculo.anio || "-"}
                    </span>
                  </div>

                  <div className="bg-stone-100 p-2.5 rounded-lg border border-stone-200">
                    <span className="text-[10px] font-bold text-stone-500 uppercase flex items-center gap-1">
                      <Gauge className="w-3 h-3" /> Kilometraje
                    </span>
                    <span className="text-sm font-extrabold text-emerald-700 mt-0.5 block font-mono">
                      {Number(ficha.vehiculo.kilometraje || 0).toLocaleString(
                        "es-AR",
                      )}{" "}
                      km
                    </span>
                  </div>

                  <div className="bg-stone-100 p-2.5 rounded-lg border border-stone-200">
                    <span className="text-[10px] font-bold text-stone-500 uppercase flex items-center gap-1">
                      <History className="w-3 h-3" /> Visitas
                    </span>
                    <span className="text-sm font-extrabold text-stone-900 mt-0.5 block">
                      {(ficha.historial || []).length}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 mt-4 pt-3 border-t border-stone-200">
                  <button
                    type="button"
                    onClick={abrirModalEdicion}
                    className="bg-amber-600 hover:bg-amber-500 text-white font-extrabold text-xs px-3.5 py-2 rounded-lg flex items-center gap-1.5 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    Editar
                  </button>
                  <button
                    type="button"
                    onClick={imprimirHistorialPDF}
                    className="bg-stone-900 hover:bg-stone-800 text-white font-bold text-xs px-3.5 py-2 rounded-lg flex items-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    A4 / PDF Historial
                  </button>
                  <button
                    type="button"
                    onClick={handleCopiarLinkHistorial}
                    className="bg-amber-100 hover:bg-amber-200 text-amber-950 border border-amber-300 font-extrabold text-xs px-3.5 py-2 rounded-lg flex items-center gap-1.5 cursor-pointer"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    Copiar Link Público
                  </button>
                  {esAdmin && (
                    <>
                      <button
                        type="button"
                        onClick={handleRegenerarLinkHistorial}
                        title="Genera un link nuevo; el anterior deja de funcionar"
                        className="bg-white hover:bg-stone-100 text-stone-800 border border-stone-300 font-extrabold text-xs px-3 py-2 rounded-lg cursor-pointer"
                      >
                        Link nuevo
                      </button>
                      <button
                        type="button"
                        onClick={handleAnularLinkHistorial}
                        title="Anula el link actual sin crear otro"
                        className="bg-white hover:bg-red-50 text-red-800 border border-red-300 font-extrabold text-xs px-3 py-2 rounded-lg cursor-pointer"
                      >
                        Anular link
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="bg-white border border-stone-300 rounded-xl p-4 shadow-xs flex flex-col justify-between">
                <div>
                  <span className="text-[10px] font-extrabold uppercase text-stone-500 mb-2 block">
                    Datos del Cliente
                  </span>
                  <div className="flex items-center gap-2.5 mb-3">
                    <div className="w-9 h-9 rounded-lg bg-stone-200 flex items-center justify-center text-stone-800">
                      <User className="w-5 h-5" />
                    </div>
                    <div>
                      <h4 className="text-sm font-extrabold text-stone-900">
                        {ficha.vehiculo.cliente_nombre}
                      </h4>
                      <span className="text-[11px] font-semibold text-stone-500">
                        Cliente #{ficha.vehiculo.cliente_numero ?? ficha.vehiculo.cliente_id}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1.5 text-xs font-semibold text-stone-700">
                    <div className="flex items-center gap-2">
                      <Phone className="w-3.5 h-3.5 text-stone-500" />
                      <span>{ficha.vehiculo.cliente_telefono}</span>
                    </div>
                    {ficha.vehiculo.cliente_email && (
                      <div className="flex items-center gap-2">
                        <Mail className="w-3.5 h-3.5 text-stone-500" />
                        <span className="truncate">
                          {ficha.vehiculo.cliente_email}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {telFichaWA && (
                  <a
                    href={`https://wa.me/${telFichaWA}?text=Hola%20${encodeURIComponent(ficha.vehiculo.cliente_nombre)},%20te%20escribimos%20desde%20el%20taller`}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-4 w-full bg-emerald-600 hover:bg-emerald-500 text-white py-2 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 transition"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    WHATSAPP
                  </a>
                )}
              </div>
            </div>

            {esAdmin && <CuentaCliente clienteId={ficha.vehiculo.cliente_id} />}

            <div className="bg-white border border-stone-300 rounded-xl p-4 shadow-xs text-xs">
              <h3 className="text-sm font-black text-stone-900 mb-3 flex items-center gap-1.5">
                <History className="w-4 h-4 text-amber-600" />
                Trabajos y Repuestos Anteriores
              </h3>

              {(ficha.historial || []).length === 0 ? (
                <p className="text-stone-500 py-6 text-center font-medium">
                  Este vehículo todavía no tiene trabajos anteriores
                  registrados.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {ficha.historial.map((ot) => (
                    <div
                      key={ot.ot_id}
                      className="bg-stone-50 border border-stone-200 rounded-lg p-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-200 pb-2 mb-2">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-extrabold bg-stone-900 text-white px-2 py-0.5 rounded">
                            O.T. #{ot.ot_id}
                          </span>
                          <span className="font-bold text-stone-700">
                            {new Date(ot.fecha_ingreso).toLocaleDateString(
                              "es-AR",
                            )}
                          </span>
                          <span className="font-mono font-bold text-stone-500">
                            ·{" "}
                            {Number(ot.kilometraje_ingreso || 0).toLocaleString(
                              "es-AR",
                            )}{" "}
                            km
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-extrabold px-2 py-0.5 rounded bg-stone-200 text-stone-800">
                            {ot.estado}
                          </span>
                          <span className="font-mono font-extrabold text-stone-900">
                            $
                            {Number(ot.total_final || 0).toLocaleString(
                              "es-AR",
                            )}
                          </span>
                        </div>
                      </div>

                      <p className="text-stone-800 font-medium mb-1.5">
                        <strong className="text-stone-600">Trabajo: </strong>
                        {ot.falla_declarada}
                      </p>

                      {ot.repuestos && ot.repuestos.length > 0 && (
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {ot.repuestos.map((rep, idx) => (
                            <span
                              key={idx}
                              className="bg-white border border-stone-300 text-stone-800 px-2 py-0.5 rounded text-[11px] font-bold"
                            >
                              {rep.descripcion} (x{rep.cantidad}) — $
                              {Number(rep.subtotal || 0).toLocaleString(
                                "es-AR",
                              )}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* Modal Nuevo Cliente + Vehículo */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border-2 border-stone-300 rounded-2xl max-w-lg w-full p-5 my-8 text-stone-900 shadow-2xl relative">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="absolute right-4 top-4 text-stone-500 hover:text-stone-900 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <h3 className="text-base font-black text-stone-900 mb-0.5">
              Anotar Cliente y Vehículo Nuevo
            </h3>
            <p className="text-xs text-stone-600 mb-3">
              Creá la ficha del auto para abrirle órdenes de trabajo.
            </p>

            {modalError && (
              <div className="bg-red-100 border-l-4 border-red-600 text-red-900 p-2.5 rounded-r-lg flex items-center gap-2 mb-3 text-xs font-bold">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{modalError}</span>
              </div>
            )}

            <form onSubmit={handleCreateSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block font-extrabold text-stone-700 mb-1">
                  Nombre y Apellido del Cliente *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej: Matías Pereyra"
                  value={formData.nombre_completo}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      nombre_completo: e.target.value,
                      cliente_id: "",
                    })
                  }
                  className="w-full border border-stone-300 rounded-lg px-3 py-2 font-medium"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Teléfono WhatsApp *
                  </label>
                  <input
                    type="text"
                    required={!formData.cliente_id}
                    placeholder="Ej: 3435482910"
                    value={formData.telefono}
                    onChange={(e) =>
                      setFormData({ ...formData, telefono: e.target.value, cliente_id: "" })
                    }
                    className="w-full border border-stone-300 rounded-lg px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Email (Opcional)
                  </label>
                  <input
                    type="email"
                    placeholder="cliente@gmail.com"
                    value={formData.email}
                    onChange={(e) =>
                      setFormData({ ...formData, email: e.target.value })
                    }
                    className="w-full border border-stone-300 rounded-lg px-3 py-2"
                  />
                </div>
              </div>

              {formData.cliente_id ? (
                <p className="font-bold text-emerald-900 bg-emerald-50 border border-emerald-300 rounded-lg px-3 py-2">
                  El vehículo se suma a {formData.nombre_completo}, que ya es cliente.
                </p>
              ) : (
                <ClientesParecidos
                  nombre={formData.nombre_completo}
                  telefono={formData.telefono}
                  onElegir={(c) => setFormData({ ...formData, cliente_id: c.id, nombre_completo: c.nombre_completo, telefono: c.telefono || "", email: c.email || "" })}
                />
              )}

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Patente *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="AB318CD"
                    maxLength={10}
                    value={formData.patente}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        patente: e.target.value.toUpperCase(),
                      })
                    }
                    className="w-full border border-stone-300 rounded-lg px-2.5 py-2 font-mono font-bold uppercase"
                  />
                </div>
                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Marca *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Volkswagen"
                    value={formData.marca}
                    onChange={(e) =>
                      setFormData({ ...formData, marca: e.target.value })
                    }
                    className="w-full border border-stone-300 rounded-lg px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Modelo *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Gol Trend"
                    value={formData.modelo}
                    onChange={(e) =>
                      setFormData({ ...formData, modelo: e.target.value })
                    }
                    className="w-full border border-stone-300 rounded-lg px-2.5 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Año
                  </label>
                  <input
                    type="text"
                    placeholder="2017"
                    value={formData.anio}
                    onChange={(e) =>
                      setFormData({ ...formData, anio: e.target.value })
                    }
                    className="w-full border border-stone-300 rounded-lg px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Kilometraje Actual
                  </label>
                  <input
                    type="text"
                    placeholder="Ej: 96.400"
                    value={formData.kilometraje}
                    onChange={(e) =>
                      setFormData({ ...formData, kilometraje: e.target.value })
                    }
                    className="w-full border border-stone-300 rounded-lg px-3 py-2 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-extrabold text-stone-700 mb-1">
                  Foto del Vehículo (Opcional, se ve al abrir su ficha)
                </label>
                <label className="inline-flex items-center gap-2 bg-stone-50 hover:bg-stone-100 border border-stone-300 rounded-lg px-3 py-2 font-bold text-stone-800 cursor-pointer">
                  <Upload className="w-4 h-4 text-amber-700" />
                  <span>
                    {archivoFoto ? archivoFoto.name : "Seleccionar imagen"}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      setArchivoFoto(f);
                      e.target.value = "";
                    }}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t border-stone-200">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-stone-300 font-bold text-stone-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="bg-amber-600 hover:bg-amber-500 text-white font-extrabold text-xs px-4 py-2 rounded-lg flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {submitting ? "Guardando..." : "Guardar Ficha"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Editar Cliente + Vehículo + Foto */}
      {editModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border-2 border-stone-300 rounded-2xl max-w-lg w-full p-5 my-8 text-stone-900 shadow-2xl relative">
            <button
              type="button"
              onClick={() => setEditModalOpen(false)}
              className="absolute right-4 top-4 text-stone-500 hover:text-stone-900 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>

            <h3 className="text-base font-black text-stone-900 mb-0.5">
              Editar Cliente y Vehículo
            </h3>
            <p className="text-xs text-stone-600 mb-3">
              Actualizá los datos o subí una foto para verla en la ficha y en la
              consulta por patente.
            </p>

            {editModalError && (
              <div className="bg-red-100 border-l-4 border-red-600 text-red-900 p-2.5 rounded-r-lg flex items-center gap-2 mb-3 text-xs font-bold">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{editModalError}</span>
              </div>
            )}

            <form onSubmit={handleEditSubmit} className="space-y-3 text-xs">
              <div>
                <label className="block font-extrabold text-stone-700 mb-1">
                  Nombre y Apellido del Cliente *
                </label>
                <input
                  type="text"
                  required
                  value={editFormData.nombre_completo}
                  onChange={(e) =>
                    setEditFormData({
                      ...editFormData,
                      nombre_completo: e.target.value,
                    })
                  }
                  className="w-full border border-stone-300 rounded-lg px-3 py-2 font-medium"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Teléfono WhatsApp *
                  </label>
                  <input
                    type="text"
                    required
                    value={editFormData.telefono}
                    onChange={(e) =>
                      setEditFormData({
                        ...editFormData,
                        telefono: e.target.value,
                      })
                    }
                    className="w-full border border-stone-300 rounded-lg px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Email (Opcional)
                  </label>
                  <input
                    type="email"
                    value={editFormData.email}
                    onChange={(e) =>
                      setEditFormData({
                        ...editFormData,
                        email: e.target.value,
                      })
                    }
                    className="w-full border border-stone-300 rounded-lg px-3 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Patente *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={10}
                    value={editFormData.patente}
                    onChange={(e) =>
                      setEditFormData({
                        ...editFormData,
                        patente: e.target.value.toUpperCase(),
                      })
                    }
                    className="w-full border border-stone-300 rounded-lg px-2.5 py-2 font-mono font-bold uppercase"
                  />
                </div>
                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Marca *
                  </label>
                  <input
                    type="text"
                    required
                    value={editFormData.marca}
                    onChange={(e) =>
                      setEditFormData({
                        ...editFormData,
                        marca: e.target.value,
                      })
                    }
                    className="w-full border border-stone-300 rounded-lg px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Modelo *
                  </label>
                  <input
                    type="text"
                    required
                    value={editFormData.modelo}
                    onChange={(e) =>
                      setEditFormData({
                        ...editFormData,
                        modelo: e.target.value,
                      })
                    }
                    className="w-full border border-stone-300 rounded-lg px-2.5 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Año
                  </label>
                  <input
                    type="text"
                    value={editFormData.anio}
                    onChange={(e) =>
                      setEditFormData({ ...editFormData, anio: e.target.value })
                    }
                    className="w-full border border-stone-300 rounded-lg px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Kilometraje Actual
                  </label>
                  <input
                    type="text"
                    value={editFormData.kilometraje}
                    onChange={(e) =>
                      setEditFormData({
                        ...editFormData,
                        kilometraje: e.target.value,
                      })
                    }
                    className="w-full border border-stone-300 rounded-lg px-3 py-2 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-extrabold text-stone-700 mb-1">
                  Foto del Vehículo
                </label>
                {editFotoActual && !editArchivoFoto && (
                  <p className="text-[11px] text-stone-500 font-semibold mb-1.5">
                    Ya tiene una foto cargada. Elegí otra solo si querés
                    reemplazarla.
                  </p>
                )}
                <label className="inline-flex items-center gap-2 bg-stone-50 hover:bg-stone-100 border border-stone-300 rounded-lg px-3 py-2 font-bold text-stone-800 cursor-pointer">
                  <Upload className="w-4 h-4 text-amber-700" />
                  <span>
                    {editArchivoFoto
                      ? editArchivoFoto.name
                      : "Elegir nueva imagen"}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      setEditArchivoFoto(f);
                      e.target.value = "";
                    }}
                    className="hidden"
                  />
                </label>
              </div>

              <div className="pt-3 flex justify-end gap-2 border-t border-stone-200">
                <button
                  type="button"
                  onClick={() => setEditModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-stone-300 font-bold text-stone-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={editSubmitting}
                  className="bg-amber-600 hover:bg-amber-500 text-white font-extrabold text-xs px-4 py-2 rounded-lg flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {editSubmitting ? "Guardando..." : "Guardar Cambios"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
