import { Navigate, Outlet } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import Cargando from "./Cargando";

// `roles` es opcional: si se pasa, solo esos roles pueden ver la ruta.
// El backend igual valida cada request; esto evita mostrar pantallas que van a dar 403.
export default function ProtectedRoute({ roles }) {
  const { isAuthenticated, loading, user } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center text-slate-400">
        <Cargando texto="Cargando sistema..." />
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (roles && !roles.includes(user?.rol)) {
    return <Navigate to="/admin/ordenes" replace />;
  }

  return <Outlet />;
}
