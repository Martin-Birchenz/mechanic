import { redondear3 } from "../../lib/granel";
import { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { apiFetch } from "../../api/client";
import { hoyISO } from "../../lib/vencimientos";
import { useAuth } from "../../context/AuthContext";
import AdminNavbar from "../../components/AdminNavbar";
import {
  Bell,
  Plus,
  MessageCircle,
  CheckCircle2,
  AlertCircle,
  X,
  Search,
  Wrench,
  Trash2,
  Barcode,
} from "lucide-react";
import Cargando from "../../components/Cargando";

function parsearNumero(valor) {
  if (typeof valor === "number") return Number.isFinite(valor) ? valor : 0;
  if (!valor) return 0;
  const limpio = String(valor)
    .trim()
    .replace(/\s+/g, "")
    .replace(/\.(?=\d{3}(\D|$))/g, "")
    .replace(",", ".");
  const n = parseFloat(limpio);
  return Number.isNaN(n) ? 0 : n;
}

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

const REPUESTO_INICIAL = {
  stock_item_id: null,
  codigo: "",
  stock_disponible: null,
  descripcion: "",
  cantidad: 1,
  precio_unitario: "",
};

export default function RecordatoriosService() {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [lista, setLista] = useState([]);
  const [vehiculos, setVehiculos] = useState([]);
  const [stockItems, setStockItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [filtroEstado, setFiltroEstado] = useState("PENDIENTES");
  const [busqueda, setBusqueda] = useState("");

  // Repuestos y mano de obra dentro del service
  const [repuestosService, setRepuestosService] = useState([]);
  // Nombre del taller con el que se está trabajando (si el SuperAdmin gestiona otro, no es el suyo).
  const [tallerNombre, setTallerNombre] = useState("");
  useEffect(() => {
    let vivo = true;
    apiFetch("/gestion/mi-taller")
      .then((r) => vivo && setTallerNombre(r?.data?.nombre || ""))
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, []);
  const [nuevoRepuesto, setNuevoRepuesto] = useState({ ...REPUESTO_INICIAL });

  const [form, setForm] = useState({
    patente: "",
    fecha_recordatorio: hoyISO(),
    km_proximo: "",
    motivo: "Cambio de aceite y filtros (Service preventivo)",
    detalle_tarea: "",
    mano_obra: "",
  });

  const cargar = async () => {
    try {
      setLoading(true);
      const [resRec, resVeh, resStock] = await Promise.allSettled([
        apiFetch("/gestion/recordatorios"),
        apiFetch("/gestion/vehiculos-lista"),
        apiFetch("/gestion/stock"),
      ]);
      if (resRec.status === "fulfilled") setLista(resRec.value.data || []);
      if (resVeh.status === "fulfilled") setVehiculos(resVeh.value.data || []);
      if (resStock.status === "fulfilled")
        setStockItems(resStock.value.data || []);
    } catch (err) {
      setErrorMsg(err.message || "No se pudieron cargar los recordatorios.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    cargar();
  }, []);

  const vehiculoSeleccionado = useMemo(
    () => vehiculos.find((v) => v.patente === form.patente) || null,
    [vehiculos, form.patente],
  );

  const handleSeleccionarVehiculo = (pat) => {
    const encontrado = vehiculos.find((v) => v.patente === pat);
    const kmActual = Number(encontrado?.kilometraje || 0);
    setForm((prev) => ({
      ...prev,
      patente: pat,
      km_proximo:
        kmActual > 0 && !prev.km_proximo
          ? String(kmActual + 10000)
          : prev.km_proximo,
    }));
  };

  const aplicarProductoCatalogo = (prod) => {
    if (!prod) return;
    const esServicio = (prod.tipo || "").toUpperCase() === "MANO_DE_OBRA";
    const cods = extraerCodigosItem(prod);
    setNuevoRepuesto((prev) => ({
      ...prev,
      stock_item_id: prod.id,
      codigo: prod.codigo || cods[0] || prev.codigo,
      stock_disponible: esServicio ? null : Number(prod.stock_actual ?? 0),
      descripcion: prod.marca ? `${prod.nombre} (${prod.marca})` : prod.nombre,
      precio_unitario: String(
        Number(prod.precio_venta ?? prod.precio_costo ?? 0),
      ),
    }));
  };

  const handleSeleccionarStock = (nombreStock) => {
    const prod = stockItems.find(
      (s) => String(s.nombre || "").toLowerCase() === nombreStock.toLowerCase(),
    );
    if (prod) {
      aplicarProductoCatalogo(prod);
    } else {
      setNuevoRepuesto((prev) => ({
        ...prev,
        stock_item_id: null,
        stock_disponible: null,
        descripcion: nombreStock,
      }));
    }
  };

  const handleCodigoRepuestoChange = (val) => {
    const target = String(val || "")
      .trim()
      .toLowerCase();
    const match = stockItems.find((it) =>
      extraerCodigosItem(it).some((c) => c.toLowerCase() === target),
    );
    if (match) {
      aplicarProductoCatalogo(match);
    } else {
      setNuevoRepuesto((prev) => ({
        ...prev,
        codigo: val,
        stock_item_id: null,
        stock_disponible: null,
      }));
    }
  };

  const handleKeyDownCodigoRepuesto = (e) => {
    if (e.key !== "Enter") return;
    const target = String(nuevoRepuesto.codigo || "")
      .trim()
      .toLowerCase();
    if (!target) return;
    const match = stockItems.find((it) =>
      extraerCodigosItem(it).some((c) => c.toLowerCase() === target),
    );
    if (match) {
      e.preventDefault();
      aplicarProductoCatalogo(match);
    }
  };

  const handleAgregarRepuesto = () => {
    const cant = redondear3(parsearNumero(nuevoRepuesto.cantidad)) > 0 ? redondear3(parsearNumero(nuevoRepuesto.cantidad)) : 1;
    const unit = Math.max(0, parsearNumero(nuevoRepuesto.precio_unitario));
    if (!nuevoRepuesto.descripcion.trim()) return;

    setRepuestosService((prev) => [
      ...prev,
      {
        id: Date.now() + Math.random(),
        stock_item_id: nuevoRepuesto.stock_item_id || undefined,
        codigo: nuevoRepuesto.codigo.trim() || undefined,
        descripcion: nuevoRepuesto.descripcion.trim(),
        cantidad: cant,
        precio_unitario: unit,
        subtotal: cant * unit,
      },
    ]);
    setNuevoRepuesto({ ...REPUESTO_INICIAL });
  };

  const totalRepuestos = useMemo(
    () => repuestosService.reduce((acc, r) => acc + Number(r.subtotal || 0), 0),
    [repuestosService],
  );

  const manoObraNum = Math.max(0, parsearNumero(form.mano_obra));
  const totalEstimado = totalRepuestos + manoObraNum;

  const handleCrear = async (e) => {
    e.preventDefault();
    if (!form.patente) {
      setErrorMsg("Seleccioná un cliente y su vehículo de la lista.");
      return;
    }

    const motivoCompleto = form.detalle_tarea.trim()
      ? `${form.motivo.trim()} — ${form.detalle_tarea.trim()}`
      : form.motivo.trim();

    try {
      setErrorMsg(null);
      const kmNum = Math.round(parsearNumero(form.km_proximo));

      await apiFetch("/gestion/recordatorios", {
        method: "POST",
        body: JSON.stringify({
          patente: form.patente.trim().toUpperCase(),
          fecha_recordatorio: form.fecha_recordatorio,
          km_proximo: kmNum > 0 ? kmNum : null,
          motivo: motivoCompleto,
          repuestos: repuestosService,
          mano_obra: manoObraNum,
          total_estimado: totalEstimado,
        }),
      });

      setModalOpen(false);
      setRepuestosService([]);
      setNuevoRepuesto({ ...REPUESTO_INICIAL });
      setForm((prev) => ({
        ...prev,
        patente: "",
        km_proximo: "",
        detalle_tarea: "",
        mano_obra: "",
      }));
      cargar();
    } catch (err) {
      setErrorMsg(
        err.message?.includes("Invalid input")
          ? "Revisá los números ingresados (kilometraje, cantidades o montos)."
          : err.message || "No se pudo agendar el próximo service.",
      );
    }
  };

  // Un recordatorio de service es preventivo/programado; este botón lo lleva a una O.T. operativa
  const handlePasarAOT = (item) => {
    navigate("/admin/ordenes", {
      state: {
        prefillOT: {
          patente: item.patente,
          kilometraje: item.km_proximo || "",
          falla_declarada: `Service: ${item.motivo}`,
        },
      },
    });
  };

  const enviarRecordatorioWhatsApp = async (item) => {
    const tel = String(item.cliente_telefono || "").replace(/\D/g, "");
    const telAR = tel.startsWith("54") ? tel : `549${tel}`;
    const taller =
      tallerNombre ||
      (localStorage.getItem("superadmin_taller_id") ? "" : user?.taller_nombre) ||
      "el taller";
    const msg = `Hola ${item.cliente_nombre}, te saludamos desde ${taller}. Te recordamos que tu ${item.marca} ${item.modelo} (${item.patente}) ya está próximo a su service (${item.motivo}). ¿Querés que te reservemos un turno?`;

    window.open(
      `https://wa.me/${telAR}?text=${encodeURIComponent(msg)}`,
      "_blank",
    );

    await apiFetch(`/gestion/recordatorios/${item.id}/contactado`, {
      method: "PATCH",
    });
    cargar();
  };

  const listaFiltrada = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return lista.filter((r) => {
      if (filtroEstado === "PENDIENTES" && r.contactado) return false;
      if (filtroEstado === "AVISADOS" && !r.contactado) return false;
      if (!q) return true;
      return (
        String(r.patente || "")
          .toLowerCase()
          .includes(q) ||
        String(r.cliente_nombre || "")
          .toLowerCase()
          .includes(q) ||
        String(r.marca || "")
          .toLowerCase()
          .includes(q) ||
        String(r.modelo || "")
          .toLowerCase()
          .includes(q) ||
        String(r.motivo || "")
          .toLowerCase()
          .includes(q)
      );
    });
  }, [lista, filtroEstado, busqueda]);

  const pendientesCount = lista.filter((r) => !r.contactado).length;
  const avisadosCount = lista.filter((r) => Boolean(r.contactado)).length;

  return (
    <div className="min-h-screen bg-stone-100 text-stone-900 pb-10">
      <AdminNavbar />

      <main className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 space-y-4">
        {errorMsg && (
          <div className="bg-red-100 border-l-4 border-red-600 text-red-900 px-4 py-2.5 rounded-r-lg flex items-center gap-2 text-xs font-bold">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="bg-white border border-stone-300 rounded-xl p-4 shadow-xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-black text-stone-900 tracking-tight">
                Recordatorios y Programación de Service
              </h2>
              <p className="text-xs text-stone-600 font-medium">
                El service programado figura en agenda/calendario; cuando el
                auto entra al taller, podés pasarlo a O.T. para trabajarlo en
                tablero.
              </p>
            </div>

            <button
              onClick={() => {
                setErrorMsg(null);
                setModalOpen(true);
              }}
              className="bg-amber-600 hover:bg-amber-500 text-white font-extrabold text-xs px-4 py-2.5 rounded-lg flex items-center gap-1.5 shadow-xs self-start sm:self-auto cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              AGENDAR SERVICE
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2.5 text-xs">
            <div className="bg-stone-100 border border-stone-200 rounded-lg px-3 py-2">
              <span className="text-[10px] font-extrabold uppercase text-stone-500 block">
                Total agendados
              </span>
              <span className="font-mono font-black text-sm text-stone-900">
                {lista.length}
              </span>
            </div>
            <div className="bg-stone-100 border border-stone-200 rounded-lg px-3 py-2">
              <span className="text-[10px] font-extrabold uppercase text-stone-500 block">
                Pendientes de aviso
              </span>
              <span className="font-mono font-black text-sm text-amber-900">
                {pendientesCount}
              </span>
            </div>
            <div className="bg-stone-100 border border-stone-200 rounded-lg px-3 py-2">
              <span className="text-[10px] font-extrabold uppercase text-stone-500 block">
                Avisados
              </span>
              <span className="font-mono font-black text-sm text-emerald-800">
                {avisadosCount}
              </span>
            </div>
          </div>
        </div>

        <div className="bg-white border border-stone-300 rounded-xl p-3 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { id: "PENDIENTES", label: `Pendientes (${pendientesCount})` },
              { id: "AVISADOS", label: `Avisados (${avisadosCount})` },
              { id: "TODOS", label: `Todos (${lista.length})` },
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
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar patente, cliente o motivo..."
              className="w-full bg-stone-50 border border-stone-300 rounded-lg pl-8 pr-3 py-1.5 font-semibold text-stone-900 focus:outline-none focus:border-stone-900"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          {loading ? (
            <p className="text-stone-600 font-bold">
              <Cargando texto="Cargando recordatorios..." />
            </p>
          ) : listaFiltrada.length === 0 ? (
            <div className="col-span-full bg-white border-2 border-dashed border-stone-300 rounded-xl p-8 text-center">
              <Bell className="w-9 h-9 text-stone-400 mx-auto mb-2" />
              <p className="font-black text-stone-900">
                Sin recordatorios en esta vista
              </p>
              <p className="text-stone-600 mt-0.5">
                Agendá un próximo service o cambiá el filtro.
              </p>
            </div>
          ) : (
            listaFiltrada.map((r) => (
              <div
                key={r.id}
                className={`bg-white border rounded-xl p-4 flex flex-col justify-between shadow-xs ${
                  r.contactado
                    ? "border-stone-200 opacity-85"
                    : "border-amber-400"
                }`}
              >
                <div>
                  <div className="flex justify-between items-center mb-2">
                    <span className="font-mono font-black bg-stone-900 text-white px-2 py-0.5 rounded text-[11px]">
                      {r.patente}
                    </span>
                    <span
                      className={`text-[11px] font-extrabold px-2 py-0.5 rounded ${
                        r.contactado
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-amber-100 text-amber-900"
                      }`}
                    >
                      {r.contactado
                        ? "Avisado"
                        : `Fecha: ${new Date(r.fecha_recordatorio).toLocaleDateString("es-AR")}`}
                    </span>
                  </div>
                  <h3 className="font-extrabold text-sm text-stone-900">
                    {r.marca} {r.modelo}
                  </h3>
                  <p className="text-[11px] font-semibold text-stone-600 mb-2">
                    Cliente: {r.cliente_nombre} · {r.cliente_telefono}
                  </p>
                  <p className="text-xs font-medium text-stone-800 bg-stone-100 p-2.5 rounded-lg border border-stone-200">
                    {r.motivo}
                    {r.km_proximo
                      ? ` · A los ${Number(r.km_proximo).toLocaleString("es-AR")} km`
                      : ""}
                  </p>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => handlePasarAOT(r)}
                    className="bg-stone-900 hover:bg-stone-800 text-white font-extrabold text-[11px] py-2 rounded-lg flex items-center justify-center gap-1 transition cursor-pointer"
                  >
                    <Wrench className="w-3.5 h-3.5 text-amber-400" />
                    PASAR A O.T.
                  </button>
                  <button
                    type="button"
                    onClick={() => enviarRecordatorioWhatsApp(r)}
                    className="bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold text-[11px] py-2 rounded-lg flex items-center justify-center gap-1 transition cursor-pointer"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    WHATSAPP
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </main>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border-2 border-stone-300 rounded-2xl max-w-lg w-full p-5 my-8 shadow-2xl relative">
            <button
              onClick={() => setModalOpen(false)}
              className="absolute right-4 top-4 text-stone-500 hover:text-stone-900 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <h3 className="text-base font-black text-stone-900 mb-3">
              Agendar / Detallar Service
            </h3>
            <form onSubmit={handleCrear} className="space-y-3 text-xs">
              <div>
                <label className="block font-extrabold text-stone-700 mb-1">
                  Cliente y Vehículo *
                </label>
                <select
                  required
                  value={form.patente}
                  onChange={(e) => handleSeleccionarVehiculo(e.target.value)}
                  className="w-full border border-stone-300 rounded-lg px-3 py-2 font-semibold bg-white"
                >
                  <option value="">Seleccioná un cliente y su auto...</option>
                  {vehiculos.map((v) => (
                    <option key={v.id} value={v.patente}>
                      {v.cliente_nombre} — {v.patente} ({v.marca} {v.modelo})
                    </option>
                  ))}
                </select>
                {vehiculoSeleccionado && (
                  <p className="text-[11px] font-bold text-amber-800 mt-1">
                    Km actual registrado:{" "}
                    <span className="font-mono">
                      {Number(
                        vehiculoSeleccionado.kilometraje || 0,
                      ).toLocaleString("es-AR")}{" "}
                      km
                    </span>
                  </p>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Fecha Aviso / Turno *
                  </label>
                  <input
                    type="date"
                    required
                    value={form.fecha_recordatorio}
                    onChange={(e) =>
                      setForm({ ...form, fecha_recordatorio: e.target.value })
                    }
                    className="w-full border border-stone-300 rounded-lg px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Km Próximo Service
                  </label>
                  <input
                    type="text"
                    placeholder="Ej: 106.400"
                    value={form.km_proximo}
                    onChange={(e) =>
                      setForm({ ...form, km_proximo: e.target.value })
                    }
                    className="w-full border border-stone-300 rounded-lg px-3 py-2 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-extrabold text-stone-700 mb-1">
                  Trabajo Principal *
                </label>
                <input
                  type="text"
                  required
                  value={form.motivo}
                  onChange={(e) => setForm({ ...form, motivo: e.target.value })}
                  className="w-full border border-stone-300 rounded-lg px-3 py-2"
                />
              </div>

              <div>
                <label className="block font-extrabold text-stone-700 mb-1">
                  Detalle de la Tarea
                </label>
                <textarea
                  rows={2}
                  placeholder="Aceite sintético, filtros, revisión de niveles..."
                  value={form.detalle_tarea}
                  onChange={(e) =>
                    setForm({ ...form, detalle_tarea: e.target.value })
                  }
                  className="w-full border border-stone-300 rounded-lg px-3 py-2"
                />
              </div>

              {/* Repuestos / Insumos con código/lector o manual */}
              <div className="bg-stone-100 border border-stone-300 rounded-xl p-3 space-y-2">
                <span className="font-extrabold text-stone-800 block">
                  Repuestos / Insumos del Service (Catálogo o Manual)
                </span>
                <div className="grid grid-cols-12 gap-1.5">
                  <div className="col-span-4 relative">
                    <Barcode className="w-3.5 h-3.5 text-stone-400 absolute left-2 top-2" />
                    <input
                      type="text"
                      placeholder="Código / Barras"
                      value={nuevoRepuesto.codigo}
                      onChange={(e) =>
                        handleCodigoRepuestoChange(e.target.value)
                      }
                      onKeyDown={handleKeyDownCodigoRepuesto}
                      className="w-full bg-white border border-stone-300 rounded-lg pl-7 pr-2 py-1.5 font-mono font-bold"
                    />
                  </div>
                  <input
                    type="text"
                    list="stock-service-list"
                    placeholder="Repuesto, aceite o manual"
                    value={nuevoRepuesto.descripcion}
                    onChange={(e) => handleSeleccionarStock(e.target.value)}
                    className="col-span-8 bg-white border border-stone-300 rounded-lg px-2 py-1.5"
                  />
                  <datalist id="stock-service-list">
                    {stockItems.map((s) => (
                      <option
                        key={s.id}
                        value={s.nombre}
                        label={
                          s.codigo ? `[${s.codigo}] ${s.nombre}` : s.nombre
                        }
                      />
                    ))}
                  </datalist>
                </div>

                <div className="grid grid-cols-12 gap-1.5">
                  <input
                    type="text"
                    placeholder="Cant."
                    value={nuevoRepuesto.cantidad}
                    onChange={(e) =>
                      setNuevoRepuesto({
                        ...nuevoRepuesto,
                        cantidad: e.target.value,
                      })
                    }
                    className="col-span-3 bg-white border border-stone-300 rounded-lg px-2 py-1.5 font-mono text-center"
                  />
                  <input
                    type="text"
                    placeholder="Precio $"
                    value={nuevoRepuesto.precio_unitario}
                    onChange={(e) =>
                      setNuevoRepuesto({
                        ...nuevoRepuesto,
                        precio_unitario: e.target.value,
                      })
                    }
                    className="col-span-6 bg-white border border-stone-300 rounded-lg px-2 py-1.5 font-mono"
                  />
                  <button
                    type="button"
                    onClick={handleAgregarRepuesto}
                    className="col-span-3 bg-stone-900 hover:bg-stone-800 text-white rounded-lg font-extrabold flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Agregar
                  </button>
                </div>

                {nuevoRepuesto.stock_disponible !== null && (
                  <p className="text-[10px] font-bold text-stone-600 px-0.5">
                    Stock disponible: {nuevoRepuesto.stock_disponible} u.
                  </p>
                )}

                {repuestosService.length > 0 && (
                  <div className="space-y-1 pt-1">
                    {repuestosService.map((r) => (
                      <div
                        key={r.id}
                        className="flex items-center justify-between bg-white border border-stone-200 rounded-lg px-2.5 py-1"
                      >
                        <span className="font-semibold">
                          {r.codigo ? `[${r.codigo}] ` : ""}
                          {r.cantidad}x {r.descripcion}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold">
                            ${Number(r.subtotal).toLocaleString("es-AR")}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setRepuestosService((prev) =>
                                prev.filter((item) => item.id !== r.id),
                              )
                            }
                            className="text-red-600 hover:text-red-800 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-2 gap-2.5 items-center">
                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Mano de Obra ($)
                  </label>
                  <input
                    type="text"
                    placeholder="Ej: 35.000"
                    value={form.mano_obra}
                    onChange={(e) =>
                      setForm({ ...form, mano_obra: e.target.value })
                    }
                    className="w-full border border-stone-300 rounded-lg px-3 py-2 font-mono font-bold"
                  />
                </div>
                <div className="bg-stone-100 border border-stone-300 rounded-lg px-3 py-2 text-right">
                  <span className="text-[10px] font-extrabold uppercase text-stone-500 block">
                    Total Estimado
                  </span>
                  <span className="font-mono font-black text-sm text-stone-900">
                    ${totalEstimado.toLocaleString("es-AR")}
                  </span>
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-3.5 py-2 rounded-lg border border-stone-300 font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="bg-amber-600 hover:bg-amber-500 text-white font-extrabold px-4 py-2 rounded-lg flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  Guardar Service
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
