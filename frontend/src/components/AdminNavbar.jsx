import { useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import {
  Wrench,
  LayoutDashboard,
  Users,
  DollarSign,
  Package,
  CalendarClock,
  Settings,
  LogOut,
  ShieldAlert,
  Menu,
  X,
  FileText,
} from "lucide-react";

export default function AdminNavbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = () => {
    setMobileOpen(false);
    logout();
    navigate("/login");
  };

  const navItems = [
    { to: "/admin/ordenes", label: "Tablero", icon: LayoutDashboard },
    { to: "/admin/presupuestos", label: "Presupuestos", icon: FileText },
    { to: "/admin/clientes", label: "Clientes y Fichas", icon: Users },
    { to: "/admin/caja", label: "Caja y Gastos", icon: DollarSign },
    { to: "/admin/stock", label: "Stock", icon: Package },
    {
      to: "/admin/recordatorios",
      label: "Próximo Service",
      icon: CalendarClock,
    },
    { to: "/admin/mi-taller", label: "Mi Taller", icon: Settings },
  ];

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
        {/* Marca pegada a la izquierda para que siempre se vea completa */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div className="w-10 h-10 bg-amber-500 border-2 border-stone-900 rounded-xl flex items-center justify-center text-stone-950 shrink-0 shadow-xs">
            <Wrench className="w-5 h-5" />
          </div>
          <div className="whitespace-nowrap">
            <span className="font-black text-stone-900 tracking-tight text-base block leading-none">
              Gestor<span className="text-amber-600">Car</span>
            </span>
            <span className="text-[11px] text-stone-600 font-bold block max-w-[170px] truncate">
              {user?.taller_nombre || "Panel de Taller"}
            </span>
          </div>
        </div>

        <nav className="hidden lg:flex items-center gap-1 overflow-x-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink key={item.to} to={item.to} className={desktopLinkClass}>
                <Icon className="w-3.5 h-3.5 shrink-0" />
                {item.label}
              </NavLink>
            );
          })}
        </nav>

        <div className="hidden lg:flex items-center gap-2 shrink-0">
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

        <button
          type="button"
          onClick={() => setMobileOpen(!mobileOpen)}
          className="lg:hidden p-2 rounded-xl border border-stone-300 text-stone-800 hover:bg-stone-100 transition-colors cursor-pointer shrink-0"
          aria-label="Abrir menú"
        >
          {mobileOpen ? (
            <X className="w-6 h-6" />
          ) : (
            <Menu className="w-6 h-6" />
          )}
        </button>
      </div>

      {mobileOpen && (
        <div className="lg:hidden bg-white border-t-2 border-stone-300 px-4 pt-3 pb-5 space-y-1.5 shadow-xl">
          {navItems.map((item) => {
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
