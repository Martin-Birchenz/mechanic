import { OPCIONES_PAGINA, paginaEfectiva, rutaPaginaTaller } from "../../lib/paginasTaller";
import { useState, useEffect } from "react";
import { apiFetch } from "../../api/client";
import { useAuth } from "../../context/AuthContext";
import { Link, useNavigate } from "react-router-dom";
import TramitesConsola from "../../components/TramitesConsola";
import AbonosConsola from "../../components/AbonosConsola";
import {
  Wrench,
  Plus,
  ExternalLink,
  Power,
  Globe,
  LogOut,
  CheckCircle2,
  AlertCircle,
  Settings,
  Trash2,
  FileCode2,
  FlaskConical,
  History,
} from "lucide-react";
import Cargando from "../../components/Cargando";

const INITIAL_FORM = {
  nombreTaller: "",
  slug: "",
  telefono: "",
  direccion: "",
  horarios: "Lun a Vie 8:00 a 12:30 y 15:30 a 19:30",
  tienePortalPublico: true,
  adminNombre: "",
  adminEmail: "",
  adminPassword: "",
};

function obtenerPaginaActiva(taller) {
  if (!taller.tiene_portal_publico) {
    return { ruta: null, etiqueta: "Solo Sistema", tipo: "Sin web" };
  }
  const medida = paginaEfectiva(taller.slug, taller.pagina);
  return {
    ruta: rutaPaginaTaller(taller.slug),
    etiqueta: rutaPaginaTaller(taller.slug),
    tipo: medida ? "A medida" : "Portal estándar",
  };
}

const SALUD = {
  activo: { t: "Activo", c: "bg-emerald-100 text-emerald-800" },
  en_riesgo: { t: "En riesgo", c: "bg-amber-100 text-amber-900" },
  inactivo: { t: "Sin uso", c: "bg-red-100 text-red-800" },
  nuevo: { t: "Nuevo", c: "bg-sky-100 text-sky-900" },
  pausado: { t: "Pausado", c: "bg-stone-200 text-stone-700" },
};
const FILTROS = [
  ["", "Todos"],
  ["activo", "Activos"],
  ["en_riesgo", "En riesgo"],
  ["nuevo", "Nuevos"],
  ["pausado", "Pausados"],
];
// "En riesgo" junta a los que aflojaron y a los que ya dejaron de usarlo: a los dos hay que llamarlos.
const enFiltro = (t, f) => !f || t.salud === f || (f === "en_riesgo" && t.salud === "inactivo");

function ultimaOrden(dias) {
  if (dias === null) return "Sin órdenes todavía";
  if (dias === 0) return "Última orden: hoy";
  return `Última orden: hace ${dias} ${dias === 1 ? "día" : "días"}`;
}

export default function SuperAdminDashboard() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const [talleres, setTalleres] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [successMsg, setSuccessMsg] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState(INITIAL_FORM);
  const [esperando, setEsperando] = useState([]);
  const [filtro, setFiltro] = useState("");
  const visibles = talleres.filter((t) => enFiltro(t, filtro));
  const cuantos = (f) => talleres.filter((t) => enFiltro(t, f)).length;

  const cargarTalleres = async () => {
    try {
      setLoading(true);
      setError(null);
      const res = await apiFetch("/superadmin/talleres");
      setTalleres(res.data || []);
    } catch (err) {
      setError(err.message || "Error al cargar los talleres");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    localStorage.removeItem("superadmin_taller_id");
    cargarTalleres();
  }, []);

  const handleNombreChange = (val) => {
    const autoSlug = val
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "");
    setForm((prev) => ({ ...prev, nombreTaller: val, slug: autoSlug }));
  };

  const handleCrear = async (e) => {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setSubmitting(true);

    try {
      await apiFetch("/superadmin/talleres", {
        method: "POST",
        body: JSON.stringify(form),
      });
      setSuccessMsg(`Taller "${form.nombreTaller}" creado con éxito.`);
      setShowModal(false);
      setForm(INITIAL_FORM);
      cargarTalleres();
    } catch (err) {
      setError(err.message || "No se pudo crear el taller");
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggle = async (taller, campo) => {
    try {
      setError(null);
      await apiFetch(`/superadmin/talleres/${taller.id}`, {
        method: "PATCH",
        body: JSON.stringify({ [campo]: !taller[campo] }),
      });
      cargarTalleres();
    } catch (err) {
      setError(err.message || "Error al actualizar estado del taller");
    }
  };

  const handleEliminarTaller = async (taller) => {
    const escrito = window.prompt(
      `Esto borra para siempre el taller "${taller.nombre}" y TODOS sus datos (clientes, órdenes, stock, usuarios).\n\nPara confirmar, escribí el nombre exacto del taller:`,
    );
    if (escrito === null) return;

    try {
      setError(null);
      setSuccessMsg(null);
      await apiFetch(`/superadmin/talleres/${taller.id}`, {
        method: "DELETE",
        body: JSON.stringify({ confirmar: escrito }),
      });
      setSuccessMsg(`Taller "${taller.nombre}" eliminado.`);
      cargarTalleres();
    } catch (err) {
      setError(err.message || "No se pudo eliminar el taller.");
    }
  };

  const handleElegirPagina = async (taller, pagina) => {
    try {
      setError(null);
      await apiFetch(`/superadmin/talleres/${taller.id}/pagina`, {
        method: "PUT",
        body: JSON.stringify({ pagina }),
      });
      setSuccessMsg(`Página de "${taller.nombre}" actualizada.`);
      cargarTalleres();
    } catch (err) {
      setError(err.message || "No se pudo cambiar la página");
    }
  };

  const handleDemo = async (taller) => {
    const borrar = Boolean(taller.tiene_demo);
    const ok = window.confirm(
      borrar
        ? `¿Borrar los datos demo de "${taller.nombre}"? Solo se borran los que cargó el demo; lo que cargó el cliente no se toca.`
        : `¿Cargar datos de ejemplo (clientes, autos, stock, órdenes) en "${taller.nombre}"?`,
    );
    if (!ok) return;
    try {
      setError(null);
      setSuccessMsg(null);
      await apiFetch(`/superadmin/talleres/${taller.id}/demo`, { method: borrar ? "DELETE" : "POST" });
      setSuccessMsg(borrar ? `Datos demo de "${taller.nombre}" borrados.` : `Datos demo cargados en "${taller.nombre}".`);
      cargarTalleres();
    } catch (err) {
      setError(err.message || "No se pudo completar la acción del demo");
    }
  };

  const handleGestionarTaller = (tallerId) => {
    localStorage.setItem("superadmin_taller_id", String(tallerId));
    navigate("/admin/ordenes");
  };

  return (
    <div className="min-h-screen bg-stone-200 text-stone-900 pb-12">
      <header className="bg-white border-b-2 border-stone-300 px-6 py-4 flex items-center justify-between shadow-xs">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 bg-amber-500 border-2 border-stone-900 text-stone-950 rounded-xl font-bold shadow-xs flex items-center justify-center">
            <Wrench className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-black text-lg leading-tight text-stone-900">
              GestoCar — Consola Central
            </h1>
            <p className="text-xs font-semibold text-stone-600">
              Operador: {user?.nombre || "SuperAdmin"}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            localStorage.removeItem("superadmin_taller_id");
            logout();
            navigate("/login");
          }}
          className="flex items-center gap-2 bg-stone-900 hover:bg-stone-800 text-white px-4 py-2 rounded-xl text-xs font-extrabold transition cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          Salir
        </button>
      </header>

      <main className="max-w-6xl mx-auto p-6 space-y-6">
        {esperando.length > 0 && (
          <a href="#tramites" className="flex items-center gap-3 bg-amber-100 border-2 border-amber-500 text-stone-900 p-4 rounded-xl hover:bg-amber-200">
            <span className="shrink-0 min-w-8 h-8 px-2 rounded-full bg-stone-900 text-amber-400 font-black flex items-center justify-center">{esperando.length}</span>
            <span className="text-sm font-extrabold">Listos para que les configures WhatsApp: {esperando.join(", ")}</span>
          </a>
        )}

        {error && (
          <div className="bg-red-100 border-l-4 border-red-600 text-red-900 p-4 rounded-r-xl flex items-center gap-2 text-sm font-bold shadow-xs">
            <AlertCircle className="w-5 h-5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {successMsg && (
          <div className="bg-amber-100 border-l-4 border-amber-600 text-stone-900 p-4 rounded-r-xl flex items-center gap-2 text-sm font-extrabold shadow-xs">
            <CheckCircle2 className="w-5 h-5 shrink-0 text-amber-700" />
            <span>{successMsg}</span>
          </div>
        )}

        {!loading && talleres.length > 0 && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              ["Talleres habilitados", talleres.length - cuantos("pausado"), `pausados: ${cuantos("pausado")}`],
              ["Altas del mes", talleres.filter((t) => t.antiguedad_dias <= 30).length, "últimos 30 días"],
              ["En riesgo", cuantos("en_riesgo"), "más de 7 días sin órdenes"],
              ["Órdenes", talleres.reduce((a, t) => a + t.ordenes_30d, 0).toLocaleString("es-AR"), "últimos 30 días, sin las demo"],
            ].map(([titulo, valor, detalle]) => (
              <div key={titulo} className="bg-white border-2 border-stone-300 rounded-2xl p-4">
                <p className="text-xs font-bold text-stone-600">{titulo}</p>
                <p className="text-2xl font-black text-stone-900">{valor}</p>
                <p className="text-xs font-semibold text-stone-500">{detalle}</p>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-black text-stone-900 tracking-tight">
              Talleres Clientes ({talleres.length})
            </h2>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link to="/superadmin/auditoria" className="bg-white border-2 border-stone-300 hover:bg-stone-100 font-extrabold px-5 py-3 rounded-xl flex items-center gap-2 text-sm">
              <History className="w-5 h-5" />
              Auditoría
            </Link>
            <button
              type="button"
              onClick={() => setShowModal(true)}
              className="bg-stone-900 hover:bg-stone-800 text-white font-extrabold px-5 py-3 rounded-xl shadow-md flex items-center gap-2 text-sm transition cursor-pointer"
            >
              <Plus className="w-5 h-5 text-amber-400" />
              Nuevo Taller
            </button>
          </div>
        </div>

        <div role="group" aria-label="Filtrar talleres" className="flex flex-wrap gap-2">
          {FILTROS.map(([valor, etiqueta]) => (
            <button
              key={valor}
              type="button"
              aria-pressed={filtro === valor}
              onClick={() => setFiltro(valor)}
              className={`px-3.5 py-2 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                filtro === valor ? "bg-stone-900 text-white border-stone-900" : "bg-white text-stone-700 border-stone-300 hover:bg-stone-100"
              }`}
            >
              {etiqueta} ({cuantos(valor)})
            </button>
          ))}
        </div>

        <div className="bg-white border-2 border-stone-300 rounded-2xl shadow-sm overflow-hidden">
          {loading ? (
            <div className="p-10 text-center text-stone-600 font-bold">
              <Cargando texto="Cargando talleres..." />
            </div>
          ) : talleres.length === 0 ? (
            <div className="p-10 text-center text-stone-500 font-semibold">
              Todavía no hay talleres registrados. Tocá &ldquo;Nuevo
              Taller&rdquo; para crear el primero.
            </div>
          ) : visibles.length === 0 ? (
            <div className="p-10 text-center text-stone-500 font-semibold">Ningún taller en este filtro.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-stone-100 text-stone-700 text-xs font-black uppercase tracking-wider border-b-2 border-stone-300">
                    <th className="p-4">Taller</th>
                    <th className="p-4">Página Activa</th>
                    <th className="p-4">Uso</th>
                    <th className="p-4">Plan Web</th>
                    <th className="p-4">Estado</th>
                    <th className="p-4 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200 text-sm">
                  {visibles.map((t) => {
                    const paginaActiva = obtenerPaginaActiva(t);
                    return (
                      <tr key={t.id} className="hover:bg-stone-50">
                        <td className="p-4">
                          <div className="font-extrabold text-stone-900 text-base">
                            {t.nombre}
                          </div>
                          <div className="text-xs font-semibold text-stone-500">
                            {t.direccion || "Sin dirección"}{" "}
                            {t.telefono ? `• ${t.telefono}` : ""}
                          </div>
                          {t.horarios && (
                            <div className="text-[11px] font-medium text-stone-500">
                              {t.horarios}
                            </div>
                          )}
                        </td>

                        <td className="p-4">
                          {paginaActiva.ruta ? (
                            <div className="space-y-1">
                              <a
                                href={paginaActiva.ruta}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1.5 text-amber-700 font-extrabold hover:underline"
                              >
                                {paginaActiva.etiqueta}
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                              <div className="inline-flex items-center gap-1 text-[11px] font-extrabold px-2 py-0.5 rounded bg-stone-100 border border-stone-300 text-stone-700">
                                <FileCode2 className="w-3 h-3 text-amber-600" />
                                {paginaActiva.tipo}
                              </div>
                              <select
                                aria-label={`Página de ${t.nombre}`}
                                value={t.pagina || "auto"}
                                onChange={(e) => handleElegirPagina(t, e.target.value)}
                                className="block text-[11px] font-bold border border-stone-300 rounded-lg px-1.5 py-1 bg-white"
                              >
                                {OPCIONES_PAGINA.map((o) => (
                                  <option key={o.valor} value={o.valor}>{o.etiqueta}</option>
                                ))}
                              </select>
                            </div>
                          ) : (
                            <span className="text-xs font-bold text-stone-500">
                              {paginaActiva.etiqueta}
                            </span>
                          )}
                        </td>

                        <td className="p-4 whitespace-nowrap">
                          <span className={`text-xs font-black px-2 py-1 rounded-full ${SALUD[t.salud]?.c}`}>{SALUD[t.salud]?.t}</span>
                          <div className="mt-1.5 text-xs font-semibold text-stone-600">{ultimaOrden(t.dias_sin_ordenes)}</div>
                          <div className="text-xs font-semibold text-stone-600">
                            {t.ordenes_30d} en 30 días
                            {t.ordenes_30d !== t.ordenes_30d_ant && (
                              <span className={t.ordenes_30d > t.ordenes_30d_ant ? "text-emerald-700" : "text-red-700"}>
                                {" "}
                                {t.ordenes_30d > t.ordenes_30d_ant ? "▲" : "▼"} antes {t.ordenes_30d_ant}
                              </span>
                            )}
                          </div>
                          <div className="text-xs font-semibold text-stone-500">{t.total_ordenes || 0} en total</div>
                        </td>

                        <td className="p-4">
                          <button
                            type="button"
                            onClick={() =>
                              handleToggle(t, "tiene_portal_publico")
                            }
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                              t.tiene_portal_publico
                                ? "bg-amber-100 text-stone-950 border-amber-400"
                                : "bg-stone-100 text-stone-600 border-stone-300"
                            }`}
                          >
                            <Globe className="w-3.5 h-3.5" />
                            {t.tiene_portal_publico
                              ? "Web Activa"
                              : "Solo Sistema"}
                          </button>
                        </td>

                        <td className="p-4">
                          <button
                            type="button"
                            onClick={() => handleToggle(t, "activo")}
                            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                              t.activo
                                ? "bg-stone-900 text-white border-stone-900"
                                : "bg-red-50 text-red-900 border-red-300"
                            }`}
                          >
                            <Power className="w-3.5 h-3.5" />
                            {t.activo ? "Activo" : "Pausado"}
                          </button>
                        </td>

                        <td className="p-4 text-right">
                          <div className="inline-flex items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => handleGestionarTaller(t.id)}
                              className="inline-flex items-center gap-1.5 bg-stone-900 hover:bg-stone-800 text-white px-3.5 py-2 rounded-xl text-xs font-extrabold transition shadow-xs cursor-pointer"
                            >
                              <Settings className="w-3.5 h-3.5 text-amber-400" />
                              Gestionar
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDemo(t)}
                              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-extrabold border transition cursor-pointer ${
                                t.tiene_demo
                                  ? "bg-red-50 text-red-900 border-red-300 hover:bg-red-100"
                                  : "bg-amber-100 text-stone-900 border-amber-400 hover:bg-amber-200"
                              }`}
                            >
                              <FlaskConical className="w-3.5 h-3.5" />
                              {t.tiene_demo ? "Borrar demo" : "Cargar demo"}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleEliminarTaller(t)}
                              title="Eliminar taller"
                              className="inline-flex items-center justify-center bg-stone-100 hover:bg-red-100 text-stone-700 hover:text-red-700 border border-stone-300 p-2 rounded-xl transition cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <AbonosConsola />

        <TramitesConsola onEsperando={setEsperando} />
      </main>

      {showModal && (
        <div className="fixed inset-0 bg-black/60 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-2xl border-2 border-stone-300 max-h-[90vh] overflow-y-auto">
            <h3 className="text-lg font-black text-stone-900 mb-4">
              Alta de Nuevo Taller + Cuenta Dueño
            </h3>
            <form onSubmit={handleCrear} className="space-y-3 text-sm">
              <div>
                <label className="block font-bold text-stone-700 mb-1">
                  Nombre del Taller *
                </label>
                <input
                  type="text"
                  required
                  value={form.nombreTaller}
                  onChange={(e) => handleNombreChange(e.target.value)}
                  placeholder="Ej: Taller Integral del Litoral"
                  className="w-full bg-stone-100 border-2 border-stone-300 rounded-xl px-3 py-2 font-semibold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-stone-700 mb-1">
                    Slug URL *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.slug}
                    onChange={(e) => setForm({ ...form, slug: e.target.value })}
                    className="w-full border-2 border-stone-300 rounded-xl px-3 py-2 bg-stone-100 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-stone-700 mb-1">
                    Teléfono / WhatsApp
                  </label>
                  <input
                    type="text"
                    value={form.telefono}
                    onChange={(e) =>
                      setForm({ ...form, telefono: e.target.value })
                    }
                    placeholder="3435478920"
                    className="w-full bg-stone-100 border-2 border-stone-300 rounded-xl px-3 py-2 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-stone-700 mb-1">
                  Dirección
                </label>
                <input
                  type="text"
                  value={form.direccion}
                  onChange={(e) =>
                    setForm({ ...form, direccion: e.target.value })
                  }
                  placeholder="Calle y número"
                  className="w-full bg-stone-100 border-2 border-stone-300 rounded-xl px-3 py-2 font-semibold"
                />
              </div>

              <div>
                <label className="block font-bold text-stone-700 mb-1">
                  Horarios de Atención
                </label>
                <input
                  type="text"
                  value={form.horarios}
                  onChange={(e) =>
                    setForm({ ...form, horarios: e.target.value })
                  }
                  className="w-full bg-stone-100 border-2 border-stone-300 rounded-xl px-3 py-2 font-semibold"
                />
              </div>

              <label className="flex items-center gap-2 font-bold text-stone-800 pt-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.tienePortalPublico}
                  onChange={(e) =>
                    setForm({ ...form, tienePortalPublico: e.target.checked })
                  }
                  className="w-4 h-4 accent-amber-600"
                />
                Incluir Página Web Pública (/p/{form.slug || "slug"})
              </label>

              <hr className="my-3 border-stone-200" />
              <p className="font-extrabold text-stone-900">
                Acceso del Dueño (Administrador)
              </p>

              <div>
                <label className="block font-bold text-stone-700 mb-1">
                  Nombre del Dueño *
                </label>
                <input
                  type="text"
                  required
                  value={form.adminNombre}
                  onChange={(e) =>
                    setForm({ ...form, adminNombre: e.target.value })
                  }
                  placeholder="Ej: Diego Albornoz"
                  className="w-full bg-stone-100 border-2 border-stone-300 rounded-xl px-3 py-2 font-semibold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-stone-700 mb-1">
                    Email de Acceso *
                  </label>
                  <input
                    type="email"
                    required
                    value={form.adminEmail}
                    onChange={(e) =>
                      setForm({ ...form, adminEmail: e.target.value })
                    }
                    placeholder="taller@gmail.com"
                    className="w-full bg-stone-100 border-2 border-stone-300 rounded-xl px-3 py-2 font-semibold"
                  />
                </div>
                <div>
                  <label className="block font-bold text-stone-700 mb-1">
                    Contraseña *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.adminPassword}
                    onChange={(e) =>
                      setForm({ ...form, adminPassword: e.target.value })
                    }
                    placeholder="Litoral2026!"
                    className="w-full bg-stone-100 border-2 border-stone-300 rounded-xl px-3 py-2 font-mono font-semibold"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-4">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-xl border border-stone-300 font-bold text-stone-700 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2.5 rounded-xl bg-stone-900 hover:bg-stone-800 text-white font-extrabold disabled:opacity-60 cursor-pointer"
                >
                  {submitting ? "Creando..." : "Crear Taller"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
