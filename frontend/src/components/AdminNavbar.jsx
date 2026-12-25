import { useState, useEffect, useCallback } from "react";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { apiFetch } from "../api/client";
import AvisoAbono from "./AvisoAbono";
import Campanita from "./Campanita";
import AsistenteChat from "./AsistenteChat";
import GuiaPasos from "./GuiaPasos";
import {
  ShoppingBag,
  Wrench,
  Hammer,
  Zap,
  Boxes,
  LayoutDashboard,
  DollarSign,
  Package,
  CalendarClock,
  CalendarDays,
  Truck,
  Settings,
  LogOut,
  ShieldAlert,
  Menu,
  X,
  FileText,
  History,
  ShoppingCart,
  FileSpreadsheet,
  FileCheck2,
  Contact,
  ChevronDown,
  MessageCircle,
  Receipt,
  BarChart3,
  Users,
  Trash2,
  UserCog,
  CreditCard,
} from "lucide-react";

// Lo de todos los días queda siempre a la vista; el resto va en un desplegable por apartado.
// En pantallas grandes el menú es lateral; en celular y tablet chica es una barra con botón desplegable.
const PRINCIPALES = [
  { to: "/admin/ordenes", label: "Tablero", icon: LayoutDashboard },
  { to: "/admin/mostrador", label: "Recibir auto", icon: Zap },
  { to: "/admin/presupuestos", label: "Presupuestos", icon: FileText },
  { to: "/admin/clientes", label: "Clientes y vehículos", icon: Contact },
  { to: "/admin/stock", label: "Stock", icon: Package },
  { to: "/admin/caja", label: "Caja", icon: DollarSign, adminOnly: true },
];

const GRUPOS = [
  {
    titulo: "Atención",
    items: [
      { to: "/admin/venta-mostrador", label: "Venta mostrador", icon: ShoppingBag, adminOnly: true },
      { to: "/admin/solicitudes-whatsapp", label: "Solicitudes WhatsApp", icon: MessageCircle, badge: "wa" },
      { to: "/admin/recordatorios", label: "Recordatorios", icon: CalendarClock },
      { to: "/admin/calendario", label: "Calendario", icon: CalendarDays },
    ],
  },
  {
    titulo: "Precios",
    items: [
      { to: "/admin/paquetes", label: "Paquetes de servicio", icon: Boxes },
      { to: "/admin/mano-de-obra", label: "Mano de obra", icon: Hammer },
    ],
  },
  {
    titulo: "Dinero",
    items: [
      { to: "/admin/estadisticas", label: "Estadísticas", icon: BarChart3, adminOnly: true },
      { to: "/admin/facturas", label: "Facturas", icon: FileCheck2, adminOnly: true },
      { to: "/admin/compras-ventas", label: "Cuentas de clientes", icon: ShoppingCart, adminOnly: true },
      { to: "/admin/proveedores", label: "Proveedores", icon: Truck, adminOnly: true },
      { to: "/admin/gastos-fijos", label: "Gastos fijos", icon: Receipt, adminOnly: true },
    ],
  },
  {
    titulo: "Taller",
    items: [
      { to: "/admin/importar", label: "Importar datos", icon: FileSpreadsheet, adminOnly: true },
      { to: "/admin/empleados", label: "Empleados", icon: Users, adminOnly: true },
      { to: "/admin/usuarios", label: "Usuarios", icon: UserCog, adminOnly: true },
      { to: "/admin/mi-abono", label: "Mi abono", icon: CreditCard, adminOnly: true },
      { to: "/admin/mi-taller", label: "Mi Taller", icon: Settings, adminOnly: true },
      { to: "/admin/auditoria", label: "Auditoría", icon: History, adminOnly: true },
      { to: "/admin/papelera", label: "Papelera", icon: Trash2, adminOnly: true },
    ],
  },
];

// Cada pantalla dibuja su propio menú, así que al cambiar de pantalla el menú se arma de cero.
// Se recuerda hasta dónde estaba bajado para que no vuelva siempre al principio.
let scrollMenuGuardado = 0;

export default function AdminNavbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);
  const { pathname } = useLocation();
  // Arranca abierto el apartado de la pantalla actual, para que se vea dónde estás. Hay uno abierto a la vez.
  const [apartado, setApartado] = useState(
    () => GRUPOS.find((g) => g.items.some((i) => i.to === pathname))?.titulo ?? null,
  );
  const [nombreOperado, setNombreOperado] = useState(null);
  const restaurarScroll = useCallback((el) => {
    if (el) el.scrollTop = scrollMenuGuardado;
  }, []);

  // El SuperAdmin puede "gestionar" el taller de un cliente: ahí los datos son de ese
  // taller, así que el menú tiene que mostrar SU nombre y no el del propio SuperAdmin.
  const operandoOtroTaller =
    user?.rol === "SUPERADMIN" && !!localStorage.getItem("superadmin_taller_id");
  useEffect(() => {
    if (!operandoOtroTaller) return undefined;
    let vivo = true;
    apiFetch("/gestion/mi-taller")
      .then((r) => vivo && setNombreOperado(r?.data?.nombre || null))
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, [operandoOtroTaller]);

  const salirDelTaller = () => {
    localStorage.removeItem("superadmin_taller_id");
    setMobileOpen(false);
    navigate("/superadmin");
  };

  // Cantidad de pedidos de WhatsApp sin atender (si falla, simplemente no se muestra).
  const [pendientesWa, setPendientesWa] = useState(0);
  useEffect(() => {
    let vivo = true;
    const traer = () =>
      apiFetch("/gestion/solicitudes-whatsapp/pendientes")
        .then((r) => vivo && setPendientesWa(Number(r?.data?.pendientes || 0)))
        .catch(() => {});
    traer();
    window.addEventListener("solicitudes-wa:cambio", traer);
    return () => {
      vivo = false;
      window.removeEventListener("solicitudes-wa:cambio", traer);
    };
  }, []);

  // Deja lugar al menú lateral en pantallas grandes (ver index.css).
  useEffect(() => {
    document.body.classList.add("con-menu-lateral");
    return () => document.body.classList.remove("con-menu-lateral");
  }, []);

  const handleLogout = () => {
    setMobileOpen(false);
    logout();
    navigate("/login");
  };

  // El mecánico no ve las secciones de plata ni la configuración del taller.
  const puedeVerAdmin = user?.rol === "ADMIN" || user?.rol === "SUPERADMIN";
  const grupos = GRUPOS.map((g) => ({
    ...g,
    items: g.items.filter((i) => !i.adminOnly || puedeVerAdmin),
  })).filter((g) => g.items.length > 0);

  const linkClass = ({ isActive }) =>
    `flex items-center gap-3 h-10 px-3 rounded-xl text-[15px] font-semibold transition-colors ${
      isActive
        ? "bg-amber-100 text-stone-950"
        : "text-stone-700 hover:bg-stone-100 hover:text-stone-950"
    }`;

  const marca = (
    <div className="flex items-center gap-2.5 min-w-0">
      <div className="w-9 h-9 bg-amber-500 rounded-xl flex items-center justify-center text-stone-950 shrink-0">
        <Wrench className="w-5 h-5" />
      </div>
      <div className="min-w-0">
        <span className="font-black text-stone-900 tracking-tight text-[17px] block leading-none">
          Gesto<span className="text-amber-600">Car</span>
        </span>
        <span className="text-[13px] text-stone-600 font-medium block truncate">
          {operandoOtroTaller
            ? nombreOperado || "Cargando..."
            : user?.taller_nombre || "Panel de Taller"}
        </span>
      </div>
    </div>
  );

  const avisoOperando = operandoOtroTaller && (
    <div role="status" className="mt-3 rounded-xl border border-amber-400 bg-amber-100 px-3 py-2.5 text-[13px] text-stone-900">
      <div className="font-bold">Estás gestionando el taller de un cliente</div>
      <div className="font-semibold">{nombreOperado || "Cargando..."}</div>
      <button type="button" onClick={salirDelTaller} className="mt-1.5 font-extrabold text-amber-800 underline cursor-pointer">
        Salir de este taller
      </button>
    </div>
  );

  const insigniaWa = pendientesWa > 0 && (
    <span data-testid="badge-wa" className="ml-auto bg-amber-500 text-stone-950 text-[11px] font-black rounded-full min-w-5 h-5 px-1.5 flex items-center justify-center">
      {pendientesWa}
    </span>
  );

  const enlace = (item, onClick) => {
    const Icon = item.icon;
    return (
      <NavLink key={item.to} to={item.to} onClick={onClick} className={linkClass}>
        <Icon className="w-[18px] h-[18px] shrink-0" />
        {item.label}
        {item.badge === "wa" && insigniaWa}
      </NavLink>
    );
  };

  const listaMenu = (onClick) => (
    <>
      <div className="mt-4">
        {PRINCIPALES.filter((i) => !i.adminOnly || puedeVerAdmin).map((i) => enlace(i, onClick))}
      </div>
      <div className="mt-3 pt-3 border-t border-stone-200">
        {grupos.map((g) => {
          const abierto = apartado === g.titulo;
          const insignia = !abierto && g.items.some((i) => i.badge === "wa") && insigniaWa;
          return (
            <div key={g.titulo}>
              <button
                type="button"
                aria-expanded={abierto}
                onClick={() => setApartado(abierto ? null : g.titulo)}
                className="w-full flex items-center gap-2 h-10 px-3 rounded-xl text-[15px] font-bold text-stone-900 hover:bg-stone-100 cursor-pointer"
              >
                {g.titulo}
                {insignia}
                <ChevronDown className={`w-[18px] h-[18px] shrink-0 text-stone-500 transition-transform ${abierto ? "rotate-180" : ""} ${insignia ? "" : "ml-auto"}`} />
              </button>
              {abierto && <div className="pl-3 pb-1">{g.items.map((i) => enlace(i, onClick))}</div>}
            </div>
          );
        })}
      </div>
    </>
  );

  const acciones = (
    <>
      {user?.rol === "SUPERADMIN" && (
        <button
          type="button"
          onClick={() => {
            setMobileOpen(false);
            navigate("/superadmin");
          }}
          className="w-full flex items-center justify-center gap-2 text-sm font-bold bg-amber-100 hover:bg-amber-200 border border-amber-400 text-stone-950 px-3 py-2.5 rounded-xl cursor-pointer"
        >
          <ShieldAlert className="w-4 h-4 text-amber-700" />
          Consola Central
        </button>
      )}
      <button
        type="button"
        onClick={handleLogout}
        className="w-full flex items-center justify-center gap-2 text-sm font-bold text-stone-700 hover:text-red-700 hover:bg-red-50 border border-stone-300 px-3 py-2.5 rounded-xl cursor-pointer"
      >
        <LogOut className="w-4 h-4" />
        Salir
      </button>
    </>
  );

  return (
    <>
      <AvisoAbono user={user} />
      <Campanita />
      {puedeVerAdmin && <AsistenteChat />}
      <GuiaPasos />
      {/* Menú lateral (pantallas grandes) */}
      <aside
        ref={restaurarScroll}
        onScroll={(e) => { scrollMenuGuardado = e.currentTarget.scrollTop; }}
        aria-label="Menú principal"
        className="hidden xl:flex fixed left-0 top-0 bottom-0 w-60 z-40 flex-col bg-white border-r border-stone-200 px-3.5 pt-5 pb-4 overflow-y-auto"
      >
        <div className="pl-2 pr-12">{marca}</div>
        {avisoOperando}
        <nav className="flex-1">{listaMenu()}</nav>
        <div className="sticky bottom-0 bg-white mt-3 pt-3 space-y-2 border-t border-stone-100">
          <div className="px-3 text-[13px] font-medium text-stone-500 truncate">
            {user?.nombre ? `${user.nombre} · ` : ""}
            {user?.rol === "MECANICO" ? "Mecánico" : "Administrador"}
          </div>
          {acciones}
        </div>
      </aside>

      {/* Barra superior (celular y pantallas chicas) */}
      <header className="xl:hidden bg-white border-b border-stone-200 sticky top-0 z-40">
        <div className="px-3 sm:px-5 h-16 flex items-center justify-between gap-3">
          {marca}
          <button
            type="button"
            onClick={() => setMobileOpen(!mobileOpen)}
            className="p-2 rounded-xl border border-stone-300 text-stone-800 hover:bg-stone-100 cursor-pointer shrink-0"
            aria-label={mobileOpen ? "Cerrar menú" : "Abrir menú"}
            aria-expanded={mobileOpen}
          >
            {mobileOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          </button>
        </div>
        {mobileOpen && (
          <div className="bg-white border-t border-stone-200 px-4 pt-1 pb-5 shadow-xl max-h-[80vh] overflow-y-auto">
            {avisoOperando}
            {listaMenu(() => setMobileOpen(false))}
            <div className="pt-4 mt-4 border-t border-stone-200 space-y-2">{acciones}</div>
          </div>
        )}
      </header>
    </>
  );
}
