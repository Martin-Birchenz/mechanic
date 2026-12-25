import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "./context/AuthContext";
import PublicTracker from "./pages/public/PublicTracker";
import LandingComercial from "./pages/public/LandingComercial";
import TallerLitoral from "./pages/clientes/TallerLitoral";
import TallerFischer from "./pages/clientes/TallerFischer";
import MecanicaFischer from "./pages/clientes/MecanicaFischer";
import SPTallerMecanico from "./pages/clientes/SPTallerMecanico";
import Legal from "./pages/public/Legal";
import Contrasena from "./pages/admin/Contrasena";
import Login from "./pages/admin/Login";
import ProtectedRoute from "./components/ProtectedRoute";
import OrdenesTrabajo from "./pages/admin/OrdenesTrabajo";
import CajaDiaria from "./pages/admin/CajaDiaria";
import ClientesVehiculos from "./pages/admin/ClientesVehiculos";
import MiAbono from "./pages/admin/MiAbono";
import Usuarios from "./pages/admin/Usuarios";
import Papelera from "./pages/admin/Papelera";
import SuperAdminDashboard from "./pages/superadmin/SuperAdminDashboard";
import StockRepuestos from "./pages/admin/StockRepuestos";
import ManoDeObra from "./pages/admin/ManoDeObra";
import PaquetesServicio from "./pages/admin/PaquetesServicio";
import ListaProveedores from "./pages/admin/ListaProveedores";
import CompararPrecios from "./pages/admin/CompararPrecios";
import Proveedores from "./pages/admin/Proveedores";
import ImportarDatos from "./pages/admin/ImportarDatos";
import MostradorRapido from "./pages/admin/MostradorRapido";
import RecordatoriosService from "./pages/admin/RecordatoriosService";
import SolicitudesWhatsApp from "./pages/admin/SolicitudesWhatsApp";
import Estadisticas from "./pages/admin/Estadisticas";
import GastosFijos from "./pages/admin/GastosFijos";
import Empleados from "./pages/admin/Empleados";
import MiTallerConfig from "./pages/admin/MiTallerConfig";
import PublicHistorial from "./pages/public/PublicHistorial";
import PublicPresupuesto from "./pages/public/PublicPresupuesto";
import Presupuestos from "./pages/admin/Presupuestos";
import CalendarioOperativo from "./pages/admin/CalendarioOperativo";
import ComprasVentasCtaCte from "./pages/admin/ComprasVentasCtaCte";
import Auditoria from "./pages/admin/Auditoria";
import Facturas from "./pages/admin/Facturas";

const ADMIN_ROLES = ["ADMIN", "SUPERADMIN"];

function RequireSuperAdmin({ children }) {
  const { user, isAuthenticated, loading } = useAuth();
  if (loading) return null;
  if (!isAuthenticated) return <Navigate to="/login" replace />;
  if (user?.rol !== "SUPERADMIN") {
    return <Navigate to="/admin/ordenes" replace />;
  }
  return children;
}

// Quien ya entró sigue a su panel; la app instalada abre el login; el resto ve la página comercial.
function Inicio() {
  const { user, isAuthenticated, loading } = useAuth();
  if (loading) return null;
  if (isAuthenticated) {
    return <Navigate to={user?.rol === "SUPERADMIN" ? "/superadmin" : "/admin/ordenes"} replace />;
  }
  if (window.matchMedia("(display-mode: standalone)").matches) return <Navigate to="/login" replace />;
  return <LandingComercial />;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          {/* Páginas comerciales y a medida de clientes */}
          <Route path="/" element={<Inicio />} />
          <Route path="/promo" element={<LandingComercial />} />
          <Route path="/clientes/taller-litoral" element={<TallerLitoral />} />
          <Route path="/clientes/mecanica-fischer" element={<MecanicaFischer />} />
          <Route path="/clientes/sp-taller-mecanico" element={<SPTallerMecanico />} />
          <Route path="/clientes/portal-fischer" element={<TallerFischer demo />} />

          {/* Portal público del cliente */}
          <Route path="/p/:slug" element={<PublicTracker />} />
          {/* Link único de una orden: detalle completo sin pedir datos */}
          <Route
            path="/p/:slug/seguimiento/:token"
            element={<PublicTracker />}
          />
          {/* Link único de un presupuesto: el cliente lo ve y lo acepta o rechaza */}
          <Route
            path="/p/:slug/presupuesto/:token"
            element={<PublicPresupuesto />}
          />
          {/* Link único de la libreta de historial de un vehículo */}
          <Route
            path="/p/:slug/historial/:token"
            element={<PublicHistorial />}
          />

          {/* Login unificado */}
          <Route path="/login" element={<Login />} />
          <Route path="/olvide" element={<Contrasena key="olvide" />} />
          <Route path="/restablecer" element={<Contrasena key="restablecer" conEnlace />} />
          <Route path="/terminos" element={<Legal tipo="terminos" />} />
          <Route path="/privacidad" element={<Legal tipo="privacidad" />} />

          {/* Consola SuperAdmin (GestoCar) */}
          <Route
            path="/superadmin"
            element={
              <RequireSuperAdmin>
                <SuperAdminDashboard />
              </RequireSuperAdmin>
            }
          />
          <Route
            path="/superadmin/auditoria"
            element={
              <RequireSuperAdmin>
                <Auditoria central />
              </RequireSuperAdmin>
            }
          />

          {/* Rutas protegidas del Taller */}
          <Route element={<ProtectedRoute />}>
            <Route path="/admin/ordenes" element={<OrdenesTrabajo />} />
            <Route path="/admin/presupuestos" element={<Presupuestos />} />
            <Route path="/admin/clientes" element={<ClientesVehiculos />} />
            <Route path="/admin/stock" element={<StockRepuestos />} />
            <Route path="/admin/papelera" element={<Papelera />} />
            <Route path="/admin/usuarios" element={<Usuarios />} />
            <Route path="/admin/mi-abono" element={<MiAbono />} />
            <Route path="/admin/mano-de-obra" element={<ManoDeObra />} />
            <Route path="/admin/paquetes" element={<PaquetesServicio />} />
            <Route path="/admin/proveedores" element={<Proveedores />} />
            <Route path="/admin/lista-proveedores" element={<ListaProveedores />} />
            <Route path="/admin/comparar-precios" element={<CompararPrecios />} />
            <Route path="/admin/importar" element={<ImportarDatos />} />
            <Route path="/admin/mostrador" element={<MostradorRapido />} />
            <Route
              path="/admin/recordatorios"
              element={<RecordatoriosService />}
            />
            <Route path="/admin/calendario" element={<CalendarioOperativo />} />
            <Route path="/admin/solicitudes-whatsapp" element={<SolicitudesWhatsApp />} />
            <Route path="/admin/estadisticas" element={<Estadisticas />} />
            <Route path="/admin/gastos-fijos" element={<GastosFijos />} />
            <Route path="/admin/empleados" element={<Empleados />} />

            {/* Solo ADMIN / SUPERADMIN (el backend también lo exige) */}
            <Route element={<ProtectedRoute roles={ADMIN_ROLES} />}>
              <Route path="/admin/caja" element={<CajaDiaria />} />
              <Route
                path="/admin/compras-ventas"
                element={<ComprasVentasCtaCte key="compras" />}
              />
              <Route
                path="/admin/venta-mostrador"
                element={<ComprasVentasCtaCte key="venta" tabInicial="VENTAS" />}
              />
              <Route path="/admin/mi-taller" element={<MiTallerConfig />} />
              <Route path="/admin/auditoria" element={<Auditoria />} />
              <Route path="/admin/facturas" element={<Facturas />} />
            </Route>
            <Route
              path="/admin/tablero"
              element={<Navigate replace to="/admin/ordenes" />}
            />
          </Route>

          {/* Redirección por defecto */}
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
