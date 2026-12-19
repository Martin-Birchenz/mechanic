import { useState, useEffect, useMemo } from "react";
import SelectorPaquete from "./SelectorPaquete";
import AvisoCodigo from "./AvisoCodigo";
import { filaDesdeItemPaquete } from "../lib/paquetes";
import { textoFaltantes } from "../lib/avisoStock";
import { apiFetch } from "../api/client";
import {
  X,
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Search,
  Car,
  User,
  Barcode,
} from "lucide-react";

const ITEM_VACIO = {
  stock_item_id: null,
  codigo: "",
  tipo: "",
  stock_disponible: null,
  descripcion: "",
  cantidad: 1,
  costo_unitario: 0,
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

export default function NuevaOTModal({ isOpen, onClose, onCreated }) {
  const [loading, setLoading] = useState(false);
  const [loadingVehiculos, setLoadingVehiculos] = useState(false);
  const [catalogoStock, setCatalogoStock] = useState([]);
  const [filaActivaSugerencias, setFilaActivaSugerencias] = useState(null);
  const [error, setError] = useState(null);
  const [vehiculos, setVehiculos] = useState([]);
  const [busquedaAuto, setBusquedaAuto] = useState("");
  const [mostrarLista, setMostrarLista] = useState(false);

  const [formData, setFormData] = useState({
    vehiculo_id: "",
    falla_declarada: "",
    diagnostico_tecnico: "",
    kilometraje_ingreso: "",
    total_mano_obra: "",
    pago_monto: "",
    pago_metodo: "EFECTIVO",
    pago_notas: "Anticipo de repuestos",
  });

  const [repuestos, setRepuestos] = useState([{ ...ITEM_VACIO }]);

  useEffect(() => {
    if (isOpen) {
      setError(null);
      setBusquedaAuto("");
      setFilaActivaSugerencias(null);
      setFormData({
        vehiculo_id: "",
        falla_declarada: "",
        diagnostico_tecnico: "",
        kilometraje_ingreso: "",
        total_mano_obra: "",
        pago_monto: "",
        pago_metodo: "EFECTIVO",
        pago_notas: "Anticipo de repuestos",
      });
      setRepuestos([{ ...ITEM_VACIO }]);
      cargarVehiculos();
      cargarCatalogoStock();
    }
  }, [isOpen]);

  const cargarVehiculos = async () => {
    setLoadingVehiculos(true);
    try {
      const res = await apiFetch("/gestion/vehiculos-lista");
      setVehiculos(res.data || []);
    } catch {
      setVehiculos([]);
    } finally {
      setLoadingVehiculos(false);
    }
  };

  const cargarCatalogoStock = async () => {
    try {
      const res = await apiFetch("/gestion/stock");
      setCatalogoStock(res.data || []);
    } catch {
      setCatalogoStock([]);
    }
  };

  const vehiculoSeleccionado = useMemo(
    () =>
      vehiculos.find((v) => String(v.id) === String(formData.vehiculo_id)) ||
      null,
    [vehiculos, formData.vehiculo_id],
  );

  const vehiculosFiltrados = useMemo(() => {
    const q = busquedaAuto.trim().toLowerCase();
    if (!q) return vehiculos.slice(0, 8);
    return vehiculos
      .filter(
        (v) =>
          v.patente?.toLowerCase().includes(q) ||
          v.marca?.toLowerCase().includes(q) ||
          v.modelo?.toLowerCase().includes(q) ||
          v.cliente_nombre?.toLowerCase().includes(q),
      )
      .slice(0, 10);
  }, [vehiculos, busquedaAuto]);

  // Sugerencias de mano de obra mientras se escribe "qué hay que hacer": se busca por la última palabra.
  const sugerenciasTrabajo = useMemo(() => {
    const palabra = String(formData.falla_declarada || "").split(/[\s,;+]+/).pop().trim().toLowerCase();
    if (palabra.length < 3) return [];
    return catalogoStock
      .filter((it) => String(it.tipo || "").toUpperCase() === "MANO_DE_OBRA" && String(it.nombre || "").toLowerCase().includes(palabra))
      .slice(0, 6);
  }, [formData.falla_declarada, catalogoStock]);

  if (!isOpen) return null;

  const seleccionarVehiculo = (v) => {
    setFormData((prev) => ({
      ...prev,
      vehiculo_id: v.id,
      kilometraje_ingreso: v.kilometraje || prev.kilometraje_ingreso || 0,
    }));
    setBusquedaAuto(`${v.patente} — ${v.marca} ${v.modelo}`);
    setMostrarLista(false);
  };

  const agregarPaquete = (paquete) => {
    const nuevas = paquete.items.map((it) =>
      filaDesdeItemPaquete(it, { conCosto: true }),
    );
    // Si la única fila está vacía, el paquete la reemplaza
    const sinVacias = repuestos.filter((r) => String(r.descripcion || "").trim() !== "");
    setRepuestos([...sinVacias, ...nuevas]);
  };

  const handleAddRepuesto = () => {
    setRepuestos([...repuestos, { ...ITEM_VACIO }]);
  };

  const handleRemoveRepuesto = (index) => {
    setRepuestos(repuestos.filter((_, i) => i !== index));
    if (filaActivaSugerencias === index) setFilaActivaSugerencias(null);
  };

  const aplicarItemCatalogo = (index, itemCatalogo) => {
    const updated = [...repuestos];
    const actual = updated[index] || { ...ITEM_VACIO };
    const tipo = (itemCatalogo.tipo || "REPUESTO").toUpperCase();
    const esServicio = tipo === "MANO_DE_OBRA";
    const codigos = extraerCodigosItem(itemCatalogo);

    updated[index] = {
      ...actual,
      stock_item_id: itemCatalogo.id,
      codigo: itemCatalogo.codigo || codigos[0] || "",
      tipo,
      stock_disponible: esServicio
        ? null
        : Number(itemCatalogo.stock_actual ?? 0),
      descripcion: itemCatalogo.marca
        ? `${itemCatalogo.nombre} (${itemCatalogo.marca})`
        : itemCatalogo.nombre,
      costo_unitario: Number(itemCatalogo.precio_costo || 0),
      precio_unitario: String(Number(itemCatalogo.precio_venta || 0)),
    };
    setRepuestos(updated);
    setFilaActivaSugerencias(null);
  };

  const handleRepuestoChange = (index, field, value) => {
    const updated = [...repuestos];
    const nextRow = { ...updated[index], [field]: value };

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
        updated[index] = nextRow;
        setRepuestos(updated);
        aplicarItemCatalogo(index, match);
        return;
      }
      nextRow.stock_item_id = null;
      nextRow.stock_disponible = null;
    }

    updated[index] = nextRow;
    setRepuestos(updated);
  };

  const handleKeyDownCodigo = (e, index) => {
    if (e.key !== "Enter") return;
    const raw = String(repuestos[index]?.codigo || "")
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

  const obtenerSugerenciasFila = (rep) => {
    const q = String(rep.descripcion || "")
      .trim()
      .toLowerCase();
    if (!q) return catalogoStock.slice(0, 6);
    return catalogoStock
      .filter((it) => {
        const cods = extraerCodigosItem(it).join(" ").toLowerCase();
        return (
          String(it.nombre || "")
            .toLowerCase()
            .includes(q) ||
          String(it.marca || "")
            .toLowerCase()
            .includes(q) ||
          cods.includes(q)
        );
      })
      .slice(0, 6);
  };

  const elegirTrabajo = (it) => {
    const actual = String(formData.falla_declarada || "");
    const sinPalabra = actual.replace(/[^\s,;+]*$/, "").trimEnd();
    const nuevoTexto = `${sinPalabra}${sinPalabra && !/[,;+]$/.test(sinPalabra) ? "," : ""}${sinPalabra ? " " : ""}${it.nombre}`;
    const precio = Number(it.precio_venta) || 0;
    setFormData({
      ...formData,
      falla_declarada: nuevoTexto,
      total_mano_obra: String((Number(formData.total_mano_obra) || 0) + precio || ""),
    });
  };

  const totalRepuestos = repuestos.reduce(
    (acc, r) =>
      acc + (Number(r.cantidad) || 0) * (Number(r.precio_unitario) || 0),
    0,
  );
  const totalGeneral = (Number(formData.total_mano_obra) || 0) + totalRepuestos;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    if (!formData.vehiculo_id) {
      setError("Seleccioná un vehículo de la lista antes de crear la orden.");
      setLoading(false);
      return;
    }

    const repuestosFiltrados = repuestos
      .filter((r) => r.descripcion.trim() !== "")
      .map((r) => ({
        stock_item_id: r.stock_item_id || undefined,
        codigo: r.codigo.trim() || undefined,
        descripcion: r.descripcion.trim(),
        cantidad: Number(r.cantidad) || 1,
        costo_unitario: Number(r.costo_unitario) || 0,
        precio_unitario: Number(r.precio_unitario) || 0,
      }));

    const payload = {
      vehiculo_id: Number(formData.vehiculo_id),
      falla_declarada: formData.falla_declarada.trim(),
      diagnostico_tecnico: formData.diagnostico_tecnico.trim() || undefined,
      kilometraje_ingreso: Number(formData.kilometraje_ingreso) || 0,
      total_mano_obra: Number(formData.total_mano_obra) || 0,
      repuestos: repuestosFiltrados,
      pago_inicial:
        Number(formData.pago_monto) > 0
          ? {
              monto: Number(formData.pago_monto),
              metodo_pago: formData.pago_metodo,
              notas: formData.pago_notas || "Anticipo",
            }
          : undefined,
    };

    try {
      const res = await apiFetch("/ordenes", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      const aviso = textoFaltantes(res?.data?.faltantes);
      if (aviso) window.alert(aviso);
      onCreated();
      onClose();
    } catch (err) {
      setError(err.message || "Error al crear la orden de trabajo.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
      <div className="bg-white border-2 border-slate-300 rounded-xl max-w-2xl w-full p-5 sm:p-6 my-6 text-slate-800 shadow-2xl relative">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 text-slate-400 hover:text-slate-800 p-1.5 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="border-b border-slate-200 pb-3 mb-5">
          <span className="text-[11px] font-bold uppercase tracking-wider text-amber-600">
            Ingreso a Taller
          </span>
          <h2 className="text-xl font-black text-slate-900">
            Nueva Orden de Trabajo
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Buscá el vehículo y cargá repuestos o servicios escaneando código,
            buscando en catálogo o a mano.
          </p>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-300 text-red-700 p-3 rounded-lg flex items-center gap-2 mb-4 text-xs font-medium">
            <AlertCircle className="w-4 h-4 flex-shrink-0 text-red-600" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Selector inteligente de vehículo */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 relative">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                Buscar Vehículo (Patente o Cliente) *
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  placeholder={
                    loadingVehiculos
                      ? "Cargando flota..."
                      : "Escribí patente (ej: AA123BB) o cliente..."
                  }
                  value={busquedaAuto}
                  onFocus={() => setMostrarLista(true)}
                  onChange={(e) => {
                    setBusquedaAuto(e.target.value);
                    setFormData((prev) => ({ ...prev, vehiculo_id: "" }));
                    setMostrarLista(true);
                  }}
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg pl-9 pr-3 py-2.5 text-sm text-slate-900 font-medium focus:border-amber-500 focus:bg-white outline-none"
                />
              </div>

              {/* Desplegable de resultados */}
              {mostrarLista && (
                <div className="absolute z-20 mt-1 w-full bg-white border-2 border-slate-300 rounded-lg shadow-xl max-h-52 overflow-y-auto">
                  {vehiculosFiltrados.length === 0 ? (
                    <div className="p-3 text-xs text-slate-500">
                      No encontramos ese auto. Registralo primero en{" "}
                      <strong className="text-slate-800">
                        Clientes y Fichas
                      </strong>
                      .
                    </div>
                  ) : (
                    vehiculosFiltrados.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => seleccionarVehiculo(v)}
                        className="w-full text-left px-3 py-2.5 hover:bg-amber-50 border-b border-slate-100 last:border-b-0 flex items-center justify-between gap-2 transition-colors cursor-pointer"
                      >
                        <div>
                          <span className="inline-block bg-slate-900 text-white font-mono font-bold text-xs px-2 py-0.5 rounded mr-2">
                            {v.patente}
                          </span>
                          <span className="text-xs font-bold text-slate-800">
                            {v.marca} {v.modelo}
                          </span>
                          <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5">
                            <User className="w-3 h-3" /> {v.cliente_nombre}
                          </div>
                        </div>
                        <span className="text-[11px] font-mono text-slate-400">
                          {Number(v.kilometraje || 0).toLocaleString("es-AR")}{" "}
                          km
                        </span>
                      </button>
                    ))
                  )}
                </div>
              )}

              {/* Ficha rápida del vehículo elegido */}
              {vehiculoSeleccionado && (
                <div className="mt-2 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 flex items-center justify-between text-xs">
                  <div className="flex items-center gap-2 text-emerald-900">
                    <Car className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                    <span>
                      <strong>{vehiculoSeleccionado.patente}</strong> ·{" "}
                      {vehiculoSeleccionado.marca} {vehiculoSeleccionado.modelo}{" "}
                      ({vehiculoSeleccionado.cliente_nombre})
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setFormData((prev) => ({ ...prev, vehiculo_id: "" }));
                      setBusquedaAuto("");
                      setMostrarLista(true);
                    }}
                    className="text-[11px] font-bold text-emerald-700 hover:underline cursor-pointer"
                  >
                    Cambiar
                  </button>
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                Kilometraje *
              </label>
              <input
                type="number"
                required
                min={0}
                placeholder="Ej: 124500"
                value={formData.kilometraje_ingreso}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    kilometraje_ingreso: e.target.value,
                  })
                }
                className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2.5 text-sm text-slate-900 focus:border-amber-500 focus:bg-white outline-none font-mono font-bold"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
              Trabajo Solicitado / Falla Reportada *
            </label>
            <textarea
              required
              rows={2}
              value={formData.falla_declarada}
              onChange={(e) =>
                setFormData({ ...formData, falla_declarada: e.target.value })
              }
              placeholder="Ej: Service completo 10.000 km + revisión de frenos delanteros"
              className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:border-amber-500 focus:bg-white outline-none"
            />
            {sugerenciasTrabajo.length > 0 && (
              <div className="flex flex-wrap gap-1.5 mt-1.5" aria-label="Trabajos de tu lista de mano de obra">
                {sugerenciasTrabajo.map((it) => (
                  <button
                    key={it.id}
                    type="button"
                    onClick={() => elegirTrabajo(it)}
                    className="text-[11px] font-bold bg-amber-50 border border-amber-300 text-amber-900 rounded-full px-2.5 py-1 hover:bg-amber-100 cursor-pointer"
                  >
                    + {it.nombre}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Repuestos e Insumos conectados al Catálogo */}
          <div className="border-t border-slate-200 pt-3">
            <div className="flex justify-between items-center mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600">
                Repuestos e Insumos (Catálogo o Manual)
              </span>
              <SelectorPaquete onElegir={agregarPaquete} />
              <button
                type="button"
                onClick={handleAddRepuesto}
                className="text-xs bg-slate-100 hover:bg-slate-200 text-slate-800 px-2.5 py-1 rounded-md flex items-center gap-1 font-bold transition-colors cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Agregar ítem
              </button>
            </div>

            <div className="space-y-2.5">
              {repuestos.map((rep, idx) => {
                const sugerencias =
                  filaActivaSugerencias === idx
                    ? obtenerSugerenciasFila(rep)
                    : [];
                const superaStock =
                  rep.stock_disponible !== null &&
                  Number(rep.cantidad || 0) > Number(rep.stock_disponible);

                return (
                  <div
                    key={idx}
                    className="bg-slate-50/80 border border-slate-200 rounded-lg p-2 space-y-1.5"
                  >
                    <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                      <div className="relative sm:w-32 shrink-0">
                        <Barcode className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          placeholder="Código / Barras"
                          value={rep.codigo}
                          onChange={(e) =>
                            handleRepuestoChange(idx, "codigo", e.target.value)
                          }
                          onKeyDown={(e) => handleKeyDownCodigo(e, idx)}
                          className="w-full bg-white border border-slate-300 rounded-lg pl-7 pr-2 py-2 text-xs font-mono font-bold text-slate-900 outline-none focus:border-amber-500"
                        />
                      </div>

                      <div className="relative flex-1">
                        <input
                          type="text"
                          placeholder="Buscar en catálogo o escribir ítem manual..."
                          value={rep.descripcion}
                          onFocus={() => setFilaActivaSugerencias(idx)}
                          onBlur={() =>
                            setTimeout(() => {
                              setFilaActivaSugerencias((curr) =>
                                curr === idx ? null : curr,
                              );
                            }, 160)
                          }
                          onChange={(e) =>
                            handleRepuestoChange(
                              idx,
                              "descripcion",
                              e.target.value,
                            )
                          }
                          className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-2 text-xs text-slate-900 outline-none focus:border-amber-500"
                        />

                        {sugerencias.length > 0 && (
                          <div className="absolute z-30 mt-1 w-full bg-white border-2 border-slate-300 rounded-lg shadow-xl max-h-44 overflow-y-auto">
                            {sugerencias.map((it) => {
                              const esServ =
                                (it.tipo || "").toUpperCase() ===
                                "MANO_DE_OBRA";
                              return (
                                <button
                                  key={it.id}
                                  type="button"
                                  onMouseDown={() =>
                                    aplicarItemCatalogo(idx, it)
                                  }
                                  className="w-full text-left px-3 py-2 hover:bg-amber-50 border-b border-slate-100 last:border-b-0 flex items-center justify-between gap-2 text-xs cursor-pointer"
                                >
                                  <div className="min-w-0">
                                    <div className="font-bold text-slate-900 truncate">
                                      {it.codigo ? `[${it.codigo}] ` : ""}
                                      {it.nombre}
                                    </div>
                                    <div className="text-[10px] text-slate-500">
                                      {it.marca || it.tipo || "Catálogo"} ·{" "}
                                      {esServ
                                        ? "Servicio"
                                        : `Stock: ${it.stock_actual ?? 0}`}
                                    </div>
                                  </div>
                                  <span className="font-mono font-black text-slate-900 shrink-0">
                                    $
                                    {Number(
                                      it.precio_venta || 0,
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
                          value={rep.cantidad}
                          onChange={(e) =>
                            handleRepuestoChange(
                              idx,
                              "cantidad",
                              e.target.value,
                            )
                          }
                          className="w-20 bg-white border border-slate-300 rounded-lg px-2 py-2 text-xs text-slate-900 text-center outline-none focus:border-amber-500 font-mono"
                        />
                        <input
                          type="number"
                          min={0}
                          placeholder="Precio $"
                          value={rep.precio_unitario}
                          onChange={(e) =>
                            handleRepuestoChange(
                              idx,
                              "precio_unitario",
                              e.target.value,
                            )
                          }
                          className="w-28 bg-white border border-slate-300 rounded-lg px-2.5 py-2 text-xs text-slate-900 text-right outline-none focus:border-amber-500 font-mono"
                        />
                        {repuestos.length > 1 && (
                          <button
                            type="button"
                            onClick={() => handleRemoveRepuesto(idx)}
                            className="text-slate-400 hover:text-red-600 p-1.5 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    <AvisoCodigo
                      codigo={rep.codigo}
                      items={catalogoStock}
                      onAsociado={(item) => {
                        setCatalogoStock((prev) => prev.map((x) => (x.id === item.id ? item : x)));
                        aplicarItemCatalogo(idx, item);
                      }}
                      onRecargar={cargarCatalogoStock}
                    />

                    {rep.stock_disponible !== null && (
                      <div className="flex items-center justify-between px-1 text-[10px] font-bold">
                        <span
                          className={
                            superaStock ? "text-red-700" : "text-emerald-700"
                          }
                        >
                          Stock en catálogo: {rep.stock_disponible} u.
                          {superaStock ? " (supera stock actual)" : ""}
                        </span>
                        {Number(rep.costo_unitario) > 0 && (
                          <span className="text-slate-500 font-mono">
                            Costo: $
                            {Number(rep.costo_unitario).toLocaleString("es-AR")}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Mano de Obra y Anticipo */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-slate-200 pt-3">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                Mano de Obra ($)
              </label>
              <input
                type="number"
                min={0}
                placeholder="0"
                value={formData.total_mano_obra}
                onChange={(e) =>
                  setFormData({ ...formData, total_mano_obra: e.target.value })
                }
                className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:border-amber-500 focus:bg-white outline-none font-mono font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                Seña / Anticipo ($)
              </label>
              <input
                type="number"
                min={0}
                placeholder="0"
                value={formData.pago_monto}
                onChange={(e) =>
                  setFormData({ ...formData, pago_monto: e.target.value })
                }
                className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:border-amber-500 focus:bg-white outline-none font-mono font-bold"
              />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-1">
                Medio de Seña
              </label>
              <select
                value={formData.pago_metodo}
                onChange={(e) =>
                  setFormData({ ...formData, pago_metodo: e.target.value })
                }
                className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 focus:border-amber-500 focus:bg-white outline-none"
              >
                <option value="EFECTIVO">Efectivo</option>
                <option value="TRANSFERENCIA">Transferencia</option>
                <option value="TARJETA">Tarjeta</option>
                <option value="MERCADO_PAGO">Mercado Pago</option>
              </select>
            </div>
          </div>

          {/* Totales */}
          <div className="bg-slate-100 p-4 rounded-xl border border-slate-200 flex justify-between items-center">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500 block">
                Total Estimado de la Orden
              </span>
              <span className="text-[11px] text-slate-500">
                Repuestos: ${totalRepuestos.toLocaleString("es-AR")} · M.O.: $
                {(Number(formData.total_mano_obra) || 0).toLocaleString(
                  "es-AR",
                )}
              </span>
            </div>
            <span className="text-2xl text-slate-900 font-mono font-black">
              ${totalGeneral.toLocaleString("es-AR")}
            </span>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={loading}
              className="bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 text-xs font-black uppercase tracking-wider px-5 py-2.5 rounded-lg transition-colors flex items-center gap-1.5 shadow-sm cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              {loading ? "Creando Orden..." : "Abrir Orden de Trabajo"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
