import { useState, useRef, useEffect } from "react";
import { NavLink, useNavigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import {
  ShoppingBag,
  Wrench,
  Hammer,
  Zap,
  Boxes,
  LayoutDashboard,
  Users,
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
  ClipboardList,
  FileSpreadsheet,
  ChevronDown,
} from "lucide-react";

export default function AdminNavbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (moreRef.current && !moreRef.current.contains(e.target)) {
        setMoreOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleLogout = () => {
    setMobileOpen(false);
    setMoreOpen(false);
    logout();
    navigate("/login");
  };

  const allMainNavItems = [
    { to: "/admin/mostrador", label: "Orden rápida", icon: Zap },
    { to: "/admin/venta-mostrador", label: "Venta mostrador", icon: ShoppingBag, adminOnly: true },
    { to: "/admin/ordenes", label: "Tablero", icon: LayoutDashboard },
    { to: "/admin/presupuestos", label: "Presupuestos", icon: FileText },
    { to: "/admin/clientes", label: "Clientes", icon: Users },
    { to: "/admin/caja", label: "Caja", icon: DollarSign, adminOnly: true },
    { to: "/admin/stock", label: "Stock", icon: Package },
    {
      to: "/admin/compras-ventas",
      label: "Compras",
      icon: Truck,
      adminOnly: true,
    },
  ];

  const allSecondaryNavItems = [
    {
      to: "/admin/recordatorios",
      label: "Recordatorios",
      icon: CalendarClock,
    },
    { to: "/admin/mano-de-obra", label: "Mano de obra", icon: Hammer },
    { to: "/admin/paquetes", label: "Paquetes de servicio", icon: Boxes },
    { to: "/admin/lista-proveedores", label: "Listas de precios", icon: ClipboardList, adminOnly: true },
    { to: "/admin/importar", label: "Importar datos", icon: FileSpreadsheet, adminOnly: true },
    { to: "/admin/calendario", label: "Calendario", icon: CalendarDays },
    {
      to: "/admin/mi-taller",
      label: "Mi Taller",
      icon: Settings,
      adminOnly: true,
    },
    {
      to: "/admin/auditoria",
      label: "Auditoría",
      icon: History,
      adminOnly: true,
    },
  ];

  // El mecánico no ve las secciones de plata ni la configuración del taller.
  const puedeVerAdmin = user?.rol === "ADMIN" || user?.rol === "SUPERADMIN";
  const visible = (item) => !item.adminOnly || puedeVerAdmin;
  const mainNavItems = allMainNavItems.filter(visible);
  const secondaryNavItems = allSecondaryNavItems.filter(visible);

  const allNavItems = [...mainNavItems, ...secondaryNavItems];
  const isSecondaryActive = secondaryNavItems.some((item) =>
    location.pathname.startsWith(item.to),
  );

  const desktopLinkClass = ({ isActive }) =>
    `flex items-center gap-1.5 px-2.5 py-2 rounded-xl text-[11px] font-extrabold uppercase tracking-wider transition-all whitespace-nowrap ${
      isActive
        ? "bg-amber-500 text-stone-950 border border-stone-900 shadow-xs"
        : "text-stone-700 hover:bg-stone-200 hover:text-stone-950"
    }`;

  const mobileLinkClass = ({ isActive }) =>
    `flex items-center gap-3 px-4 py-3 rounded-xl text-sm font-extrabold transition-all ${
      isActive
        ? "bg-amber-500 text-stone-950 border border-stone-900 shadow-xs"
        : "text-stone-800 hover:bg-stone-200"
    }`;

  return (
    <header className="bg-white border-b-2 border-stone-300 sticky top-0 z-40 shadow-xs">
      <div className="w-full px-3 sm:px-5 h-16 flex items-center justify-between gap-3">
        {/* Marca */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="w-10 h-10 bg-amber-500 border-2 border-stone-900 rounded-xl flex items-center justify-center text-stone-950 shrink-0 shadow-xs">
            <Wrench className="w-5 h-5" />
          </div>
          <div className="whitespace-nowrap">
            <span className="font-black text-stone-900 tracking-tight text-base block leading-none">
              Gesto<span className="text-amber-600">Car</span>
            </span>
            <span className="text-[11px] text-stone-600 font-bold block max-w-[170px] truncate">
              {user?.taller_nombre || "Panel de Taller"}
            </span>
          </div>
        </div>

        {/* Navegación escritorio */}
        <nav className="hidden min-[2300px]:flex items-center gap-1">
          {allNavItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink key={item.to} to={item.to} className={desktopLinkClass}>
                <Icon className="w-3.5 h-3.5 shrink-0" />
                {item.label}
              </NavLink>
            );
          })}
        </nav>

        {/* Navegación intermedia (lg a 2xl) con desplegable "Más" */}
        <nav className="hidden xl:flex min-[2300px]:hidden items-center gap-1">
          {mainNavItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink key={item.to} to={item.to} className={desktopLinkClass}>
                <Icon className="w-3.5 h-3.5 shrink-0" />
                {item.label}
              </NavLink>
            );
          })}

          <div className="relative" ref={moreRef}>
            <button
              type="button"
              onClick={() => setMoreOpen((prev) => !prev)}
              className={`flex items-center gap-1 px-2.5 py-2 rounded-xl text-[11px] font-extrabold uppercase tracking-wider transition-all whitespace-nowrap cursor-pointer ${
                isSecondaryActive
                  ? "bg-amber-500 text-stone-950 border border-stone-900 shadow-xs"
                  : "text-stone-700 hover:bg-stone-200 hover:text-stone-950"
              }`}
            >
              Más
              <ChevronDown className="w-3.5 h-3.5" />
            </button>

            {moreOpen && (
              <div className="absolute right-0 mt-1.5 w-48 bg-white border-2 border-stone-300 rounded-xl shadow-xl py-1.5 z-50">
                {secondaryNavItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      onClick={() => setMoreOpen(false)}
                      className={({ isActive }) =>
                        `flex items-center gap-2 px-3.5 py-2 text-xs font-extrabold ${
                          isActive
                            ? "bg-amber-100 text-stone-950"
                            : "text-stone-700 hover:bg-stone-100"
                        }`
                      }
                    >
                      <Icon className="w-4 h-4 text-amber-700" />
                      {item.label}
                    </NavLink>
                  );
                })}
              </div>
            )}
          </div>
        </nav>

        {/* Acciones derecha escritorio */}
        <div className="hidden xl:flex items-center gap-2 shrink-0">
          {user?.rol === "SUPERADMIN" && (
            <button
              type="button"
              onClick={() => navigate("/superadmin")}
              className="flex items-center gap-1.5 text-[11px] font-extrabold bg-amber-100 hover:bg-amber-200 border border-amber-400 text-stone-950 px-2.5 py-2 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
            >
              <ShieldAlert className="w-3.5 h-3.5 text-amber-700 shrink-0" />
              Consola Central
            </button>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="flex items-center gap-1.5 text-[11px] font-extrabold text-stone-700 hover:text-red-700 hover:bg-stone-100 border border-stone-300 px-2.5 py-2 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-3.5 h-3.5 shrink-0" />
            Salir
          </button>
        </div>

        {/* Botón mobile */}
        <button
          type="button"
          onClick={() => setMobileOpen(!mobileOpen)}
          className="xl:hidden p-2 rounded-xl border border-stone-300 text-stone-800 hover:bg-stone-100 transition-colors cursor-pointer shrink-0"
          aria-label="Abrir menú"
        >
          {mobileOpen ? (
            <X className="w-6 h-6" />
          ) : (
            <Menu className="w-6 h-6" />
          )}
        </button>
      </div>

      {/* Menú mobile */}
      {mobileOpen && (
        <div className="xl:hidden bg-white border-t-2 border-stone-300 px-4 pt-3 pb-5 space-y-1.5 shadow-xl">
          {allNavItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setMobileOpen(false)}
                className={mobileLinkClass}
              >
                <Icon className="w-5 h-5" />
                {item.label}
              </NavLink>
            );
          })}

          <div className="pt-3 mt-3 border-t border-stone-200 flex flex-col gap-2">
            {user?.rol === "SUPERADMIN" && (
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  navigate("/superadmin");
                }}
                className="w-full flex items-center justify-center gap-2 text-sm font-extrabold bg-amber-100 hover:bg-amber-200 border border-amber-400 text-stone-950 px-4 py-3 rounded-xl transition-colors cursor-pointer"
              >
                <ShieldAlert className="w-4 h-4 text-amber-700" />
                Ir a Consola Central
              </button>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="w-full flex items-center justify-center gap-2 text-sm font-extrabold text-red-700 bg-stone-100 hover:bg-red-50 border border-stone-300 px-4 py-3 rounded-xl transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              Cerrar Sesión
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
