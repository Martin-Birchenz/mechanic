import { useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import { apiFetch } from "../../api/client";
import AdminNavbar from "../../components/AdminNavbar";
import { History, AlertCircle, RefreshCw, ArrowLeft } from "lucide-react";
import Cargando from "../../components/Cargando";

const ENTIDADES = [
  { value: "", label: "Todo" },
  { value: "orden", label: "Órdenes de trabajo" },
  { value: "presupuesto", label: "Presupuestos" },
  { value: "cliente_vehiculo", label: "Clientes y vehículos" },
  { value: "vehiculo", label: "Vehículos" },
  { value: "repuesto", label: "Stock" },
  { value: "egreso", label: "Egresos" },
  { value: "compra", label: "Compras" },
  { value: "venta_mostrador", label: "Ventas de mostrador" },
  { value: "proveedor", label: "Proveedores" },
  { value: "taller", label: "Configuración del taller" },
  { value: "usuario", label: "Usuarios" },
  { value: "tramite", label: "Trámites" },
  { value: "facturacion", label: "Activación de facturación" },
  { value: "factura", label: "Facturas anuladas" },
];

const ENTIDADES_CENTRAL = [
  ...ENTIDADES,
  { value: "abono", label: "Abonos" },
  { value: "pago_abono", label: "Pagos de abonos" },
  { value: "demo_taller", label: "Datos de demostración" },
  { value: "pagina_publica", label: "Páginas públicas" },
];

// En estos, el número del evento es el del taller afectado.
const SOBRE_UN_TALLER = ["taller", "abono", "pago_abono", "demo_taller", "pagina_publica"];

const ACCIONES = {
  CREAR: "Creó",
  ACTUALIZAR: "Modificó",
  AJUSTAR: "Ajustó",
  ELIMINAR: "Eliminó",
  CAMBIAR_ESTADO: "Cambió el estado de",
  REGISTRAR_COBRO: "Registró un cobro en",
  EMITIR_COMPROBANTE: "Emitió comprobante de",
  AGREGAR_FOTOS: "Agregó fotos a",
  GENERAR_LINK_PUBLICO: "Generó el link público de",
  REGENERAR_LINK_PUBLICO: "Regeneró el link público de",
  REVOCAR_LINK_PUBLICO: "Anuló el link público de",
  RESPUESTA_CLIENTE: "Respuesta del cliente en",
  CONVERTIR_A_ORDEN: "Convirtió en orden a",
  RECHAZAR: "Rechazó",
  CREAR_USUARIO: "Creó el usuario",
  ACTIVAR_DESACTIVAR: "Activó o desactivó",
  LOGIN: "Inició sesión",
  EDITAR: "Modificó",
  CONECTAR: "Pidió conectar",
  DESCONECTAR: "Desconectó",
  CREAR_LINK_COBRO: "Creó un link de pago para",
  ANULAR: "Anuló con nota de crédito",
  ACTIVAR: "Activó",
  INICIAR_PAGO: "Inició el pago de",
  LIQUIDAR: "Liquidó",
  RESTAURAR: "Restauró",
};

const ENTIDAD_TEXTO = {
  orden: "la orden",
  presupuesto: "el presupuesto",
  cliente_vehiculo: "un cliente y vehículo",
  vehiculo: "el vehículo",
  repuesto: "el repuesto",
  egreso: "el egreso",
  compra: "la compra",
  venta_mostrador: "la venta de mostrador",
  proveedor: "el proveedor",
  taller: "el taller",
  usuario: "",
  tramite: "el trámite",
  facturacion: "la facturación con ARCA",
  factura: "la factura",
  mercadopago: "Mercado Pago",
  abono: "el abono",
  pago_abono: "el pago de abono",
  demo_taller: "los datos de demostración",
  pagina_publica: "la página pública",
};

const ETIQUETAS_DETALLE = {
  estado: "Estado",
  monto: "Monto",
  metodo: "Método",
  concepto: "Concepto",
  nombre: "Nombre",
  patente: "Patente",
  email: "Email",
  rol: "Rol",
  total: "Total",
  stock: "Stock",
  campos: "Campos",
  respuesta: "Respuesta",
  comentario: "Comentario",
  descripcion: "Descripción",
  vehiculo_id: "Vehículo N°",
  proveedor_id: "Proveedor N°",
  factura: "Factura",
  nota_credito: "Nota de crédito",
  tallerId: "Taller N°",
  tipo: "Trámite",
  activo: "Activo",
  tiene_portal_publico: "Web pública",
  pagina: "Página",
  meses: "Meses",
};

function describir(ev, nombres) {
  const verbo = ACCIONES[ev.accion] || ev.accion;
  const que = ENTIDAD_TEXTO[ev.entidad] ?? ev.entidad;
  const afectado = SOBRE_UN_TALLER.includes(ev.entidad) && nombres[ev.entidad_id];
  const id = afectado ? ` · ${afectado}` : ev.entidad_id ? ` #${ev.entidad_id}` : "";
  return `${verbo} ${que}${id}`.replace(/\s+/g, " ").trim();
}

function formatearFecha(valor) {
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return String(valor || "");
  return d.toLocaleString("es-AR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const POR_PAGINA = 50;

// `central`: la misma pantalla para la consola de GestoCar, con los movimientos de todos los talleres.
export default function Auditoria({ central = false }) {
  const [talleres, setTalleres] = useState([]);
  const [tallerId, setTallerId] = useState("");
  const nombres = Object.fromEntries(talleres.map((t) => [t.id, t.nombre]));
  const [eventos, setEventos] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState("");
  const [entidad, setEntidad] = useState("");
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");
  const [hayMas, setHayMas] = useState(false);

  const cargar = useCallback(
    async (offset = 0) => {
      setCargando(true);
      setError("");
      try {
        const q = new URLSearchParams({
          limit: String(POR_PAGINA),
          offset: String(offset),
        });
        if (entidad) q.set("entidad", entidad);
        if (desde) q.set("desde", desde);
        if (hasta) q.set("hasta", hasta);
        if (tallerId) q.set("taller_id", tallerId);
        const res = await apiFetch(`${central ? "/superadmin" : ""}/auditoria?${q.toString()}`);
        const filas = Array.isArray(res?.data) ? res.data : [];
        setEventos((prev) => (offset === 0 ? filas : [...prev, ...filas]));
        setHayMas(filas.length === POR_PAGINA);
      } catch (err) {
        setError(err.message || "No se pudo cargar el historial");
      } finally {
        setCargando(false);
      }
    },
    [entidad, desde, hasta, tallerId, central],
  );

  useEffect(() => {
    if (!central) return;
    apiFetch("/superadmin/talleres")
      .then((r) => setTalleres(r.data || []))
      .catch(() => {}); // sin nombres, la tabla muestra el número de taller
  }, [central]);

  useEffect(() => {
    // Carga inicial y recarga al cambiar un filtro.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    cargar(0);
  }, [cargar]);

  return (
    <div className="min-h-screen bg-stone-100 text-stone-900 pb-10">
      {central ? (
        <header className="bg-white border-b-2 border-stone-300 px-3 sm:px-6 py-4">
          <Link to="/superadmin" className="inline-flex items-center gap-2 text-sm font-extrabold text-stone-900 hover:underline">
            <ArrowLeft className="w-4 h-4" /> Volver a la consola
          </Link>
        </header>
      ) : (
        <AdminNavbar />
      )}
      <main className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 space-y-4">
        <div className="bg-white border border-stone-300 rounded-xl p-4 shadow-xs flex flex-col lg:flex-row lg:items-end justify-between gap-3">
          <div className="flex items-start gap-3">
            <History className="w-6 h-6 text-stone-700 mt-0.5 shrink-0" />
            <div>
              <h2 className="text-xl font-black text-stone-900 tracking-tight">
                Auditoría: quién hizo qué
              </h2>
              <p className="text-xs text-stone-600 font-medium">
                {central
                  ? "Todos los talleres, incluido lo que hacés vos desde la consola."
                  : "Quién hizo qué y cuándo en tu taller. Solo lo ve el administrador."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-2">
            {central && (
              <label className="text-[11px] font-extrabold uppercase text-stone-600">
                Taller
                <select
                  value={tallerId}
                  onChange={(e) => setTallerId(e.target.value)}
                  className="block mt-1 border border-stone-300 rounded-lg px-2 py-1.5 text-sm font-semibold bg-white"
                >
                  <option value="">Todos</option>
                  {talleres.map((t) => (
                    <option key={t.id} value={t.id}>{t.nombre}</option>
                  ))}
                </select>
              </label>
            )}
            <label className="text-[11px] font-extrabold uppercase text-stone-600">
              Sobre
              <select
                value={entidad}
                onChange={(e) => setEntidad(e.target.value)}
                className="block mt-1 border border-stone-300 rounded-lg px-2 py-1.5 text-sm font-semibold bg-white"
              >
                {(central ? ENTIDADES_CENTRAL : ENTIDADES).map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-[11px] font-extrabold uppercase text-stone-600">
              Desde
              <input
                type="date"
                value={desde}
                onChange={(e) => setDesde(e.target.value)}
                className="block mt-1 border border-stone-300 rounded-lg px-2 py-1.5 text-sm font-semibold"
              />
            </label>
            <label className="text-[11px] font-extrabold uppercase text-stone-600">
              Hasta
              <input
                type="date"
                value={hasta}
                onChange={(e) => setHasta(e.target.value)}
                className="block mt-1 border border-stone-300 rounded-lg px-2 py-1.5 text-sm font-semibold"
              />
            </label>
            <button
              type="button"
              onClick={() => cargar(0)}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-300 bg-white text-xs font-extrabold hover:bg-stone-100"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Actualizar
            </button>
          </div>
        </div>

        {error && (
          <div className="bg-red-100 border-l-4 border-red-600 text-red-900 px-4 py-2.5 rounded-r-lg flex items-center gap-2 text-xs font-extrabold">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="bg-white border border-stone-300 rounded-xl shadow-xs overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-stone-50 text-[11px] uppercase tracking-wider text-stone-600">
              <tr>
                <th className="text-left px-3 py-2 font-extrabold">Cuándo</th>
                {central && <th className="text-left px-3 py-2 font-extrabold">Taller</th>}
                <th className="text-left px-3 py-2 font-extrabold">Quién</th>
                <th className="text-left px-3 py-2 font-extrabold">Qué hizo</th>
                <th className="text-left px-3 py-2 font-extrabold">Detalle</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-200">
              {eventos.map((ev) => (
                <tr key={ev.id} className="align-top">
                  <td className="px-3 py-2 whitespace-nowrap text-stone-700 font-medium">
                    {formatearFecha(ev.created_at)}
                  </td>
                  {central && (
                    <td className="px-3 py-2 font-semibold">
                      {ev.rol === "SUPERADMIN" && !nombres[ev.taller_id] ? "Consola" : nombres[ev.taller_id] || `N° ${ev.taller_id}`}
                    </td>
                  )}
                  <td className="px-3 py-2 whitespace-nowrap">
                    <span className="font-extrabold">
                      {ev.usuario_nombre || "Usuario"}
                    </span>
                    {ev.rol && (
                      <span className="ml-1.5 text-[10px] font-extrabold uppercase text-stone-500">
                        {ev.rol}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-2 font-semibold">{describir(ev, nombres)}</td>
                  <td className="px-3 py-2 text-xs text-stone-600">
                    {ev.detalle &&
                      Object.entries(ev.detalle).map(([k, v]) => (
                        <span key={k} className="mr-3 whitespace-nowrap">
                          <span className="font-extrabold">
                            {ETIQUETAS_DETALLE[k] || k}:
                          </span>{" "}
                          {typeof v === "boolean" ? (v ? "Sí" : "No") : String(v)}
                        </span>
                      ))}
                  </td>
                </tr>
              ))}
              {!cargando && eventos.length === 0 && !error && (
                <tr>
                  <td
                    colSpan={central ? 5 : 4}
                    className="px-3 py-8 text-center text-stone-500 font-semibold"
                  >
                    Todavía no hay movimientos registrados con esos filtros.
                  </td>
                </tr>
              )}
              {cargando && (
                <tr>
                  <td
                    colSpan={central ? 5 : 4}
                    className="px-3 py-6 text-center text-stone-500 font-semibold"
                  >
                    <Cargando />
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {hayMas && !cargando && (
          <div className="text-center">
            <button
              type="button"
              onClick={() => cargar(eventos.length)}
              className="px-4 py-2 rounded-lg border border-stone-300 bg-white text-xs font-extrabold hover:bg-stone-100"
            >
              Ver más
            </button>
          </div>
        )}
      </main>
    </div>
  );
}
