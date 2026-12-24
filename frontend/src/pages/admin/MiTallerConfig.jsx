import { rutaPaginaTaller } from "../../lib/paginasTaller";
import { useState, useEffect } from "react";
import { apiFetch } from "../../api/client";
import { useAuth } from "../../context/AuthContext";
import AdminNavbar from "../../components/AdminNavbar";
import NovedadesTaller from "../../components/NovedadesTaller";
import TramitesTaller from "../../components/TramitesTaller";
import ConectarMercadoPago from "../../components/ConectarMercadoPago";
import {
  Store,
  CheckCircle2,
  AlertCircle,
  ExternalLink,
  Upload,
  Globe,
  MessageCircle,
  FileCheck2,
} from "lucide-react";
import Cargando from "../../components/Cargando";

export default function MiTallerConfig() {
  const { user } = useAuth();
  const puedeCambiarAmbiente = user?.rol === "SUPERADMIN";
  const [form, setForm] = useState({
    nombre: "",
    cuit: "",
    condicion_iva: "MONOTRIBUTO",
    pto_vta: "",
    arca_ambiente: "HOMO",
    slug: "",
    telefono: "",
    direccion: "",
    horarios: "",
    logo_url: "",
    descripcion_servicios: "",
    tiene_portal_publico: true,
    consulta_patente_habilitada: true,
    mensaje_listo_wa: "",
    mensaje_presupuesto_wa: "",
  });
  const [archivoLogo, setArchivoLogo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);

  useEffect(() => {
    const cargar = async () => {
      try {
        const res = await apiFetch("/gestion/mi-taller");
        if (res.data) {
          setForm({
            nombre: res.data.nombre || "",
            cuit: res.data.cuit || "",
            condicion_iva: res.data.condicion_iva || "MONOTRIBUTO",
            pto_vta:
              res.data.pto_vta !== undefined && res.data.pto_vta !== null
                ? String(res.data.pto_vta)
                : "",
            arca_ambiente: res.data.arca_ambiente || "HOMO",
            slug: res.data.slug || "",
            telefono: res.data.telefono || "",
            direccion: res.data.direccion || "",
            horarios: res.data.horarios || "",
            logo_url: res.data.logo_url || "",
            descripcion_servicios: res.data.descripcion_servicios || "",
            tiene_portal_publico:
              res.data.tiene_portal_publico !== undefined
                ? Boolean(res.data.tiene_portal_publico)
                : true,
            consulta_patente_habilitada:
              res.data.consulta_patente_habilitada !== undefined
                ? Boolean(res.data.consulta_patente_habilitada)
                : true,
            mensaje_listo_wa: res.data.mensaje_listo_wa || "",
            mensaje_presupuesto_wa: res.data.mensaje_presupuesto_wa || "",
          });
        }
      } catch (err) {
        setErrorMsg(err.message);
      } finally {
        setLoading(false);
      }
    };
    cargar();
  }, []);

  // Los trámites cambian estos datos en el servidor: se traen para no pisarlos al guardar este formulario.
  const refrescarFiscales = () =>
    apiFetch("/gestion/mi-taller")
      .then(({ data }) => data && setForm((f) => ({ ...f, cuit: data.cuit || "", condicion_iva: data.condicion_iva || f.condicion_iva, pto_vta: data.pto_vta ? String(data.pto_vta) : "", arca_ambiente: data.arca_ambiente || "HOMO" })))
      .catch(() => {});

  const handleLogoFile = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setArchivoLogo(file);
    setForm((prev) => ({ ...prev, logo_url: file.name }));
    e.target.value = "";
  };

  const handleGuardar = async (e) => {
    e.preventDefault();
    try {
      setSaving(true);
      setMsg(null);
      setErrorMsg(null);

      if (archivoLogo) {
        const fd = new FormData();
        fd.append("nombre", form.nombre);
        fd.append("cuit", form.cuit);
        fd.append("condicion_iva", form.condicion_iva);
        fd.append("pto_vta", form.pto_vta);
        fd.append("arca_ambiente", form.arca_ambiente);
        fd.append("telefono", form.telefono);
        fd.append("direccion", form.direccion);
        fd.append("horarios", form.horarios);
        fd.append("descripcion_servicios", form.descripcion_servicios);
        fd.append(
          "tiene_portal_publico",
          form.tiene_portal_publico ? "1" : "0",
        );
        fd.append(
          "consulta_patente_habilitada",
          form.consulta_patente_habilitada ? "1" : "0",
        );
        fd.append("mensaje_listo_wa", form.mensaje_listo_wa);
        fd.append("mensaje_presupuesto_wa", form.mensaje_presupuesto_wa);
        fd.append("logo", archivoLogo);

        const res = await apiFetch("/gestion/mi-taller", {
          method: "PUT",
          body: fd,
        });

        if (res?.data?.logo_url !== undefined) {
          setForm((prev) => ({ ...prev, logo_url: res.data.logo_url || "" }));
        }
        setArchivoLogo(null);
      } else {
        await apiFetch("/gestion/mi-taller", {
          method: "PUT",
          body: JSON.stringify({
            ...form,
            pto_vta: form.pto_vta !== "" ? Number(form.pto_vta) : null,
            tiene_portal_publico: form.tiene_portal_publico ? 1 : 0,
            consulta_patente_habilitada: form.consulta_patente_habilitada
              ? 1
              : 0,
          }),
        });
      }

      setMsg(
        "¡Datos de tu taller guardados! Ya se ven reflejados en tu panel, comprobantes y página web pública.",
      );
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-stone-200 text-stone-900 pb-10">
      <AdminNavbar />

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-6 space-y-4">
        <div className="bg-white border border-stone-300 rounded-xl p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-black text-stone-900 tracking-tight flex items-center gap-2">
              <Store className="w-5 h-5 text-amber-600" />
              Configuración del Taller, ARCA, Portal Público y WhatsApp
            </h2>
            <p className="text-xs font-semibold text-stone-600 mt-0.5">
              Datos fiscales/comerciales, parámetros ARCA, logo, visibilidad de
              la web y mensajes para clientes.
            </p>
          </div>

          {form.slug && (
            <a
              href={rutaPaginaTaller(form.slug)}
              target="_blank"
              rel="noreferrer"
              className="bg-stone-900 hover:bg-stone-800 text-white font-extrabold text-xs px-4 py-2 rounded-lg flex items-center gap-1.5 transition"
            >
              Ver Mi Página Web{" "}
              <ExternalLink className="w-3.5 h-3.5 text-amber-400" />
            </a>
          )}
        </div>

        {msg && (
          <div className="bg-amber-100 border-l-4 border-amber-600 text-stone-900 px-4 py-3 rounded-r-lg flex items-center gap-2 text-xs font-extrabold">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-amber-700" />
            <span>{msg}</span>
          </div>
        )}

        {errorMsg && (
          <div className="bg-red-100 border-l-4 border-red-600 text-red-900 px-4 py-3 rounded-r-lg flex items-center gap-2 text-xs font-bold">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="bg-white border border-stone-300 rounded-xl p-5 shadow-xs">
          {loading ? (
            <p className="text-xs font-bold text-stone-500">
              <Cargando texto="Cargando configuración..." />
            </p>
          ) : (
            <form onSubmit={handleGuardar} className="space-y-5 text-xs">
              <div className="space-y-3">
                <h3 className="text-xs font-black uppercase tracking-wider text-stone-500 border-b border-stone-200 pb-1.5">
                  Datos Fiscales y Comerciales
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block font-extrabold text-stone-700 mb-1">
                      Nombre del Taller / Razón Social *
                    </label>
                    <input
                      type="text"
                      required
                      value={form.nombre}
                      onChange={(e) =>
                        setForm({ ...form, nombre: e.target.value })
                      }
                      className="w-full bg-stone-50 border border-stone-300 rounded-lg px-3 py-2 font-bold focus:outline-none focus:border-amber-600"
                    />
                  </div>
                  <div>
                    <label className="block font-extrabold text-stone-700 mb-1">
                      CUIT
                    </label>
                    <input
                      type="text"
                      placeholder="Ej: 20-34567890-3"
                      value={form.cuit}
                      onChange={(e) =>
                        setForm({ ...form, cuit: e.target.value })
                      }
                      className="w-full bg-stone-50 border border-stone-300 rounded-lg px-3 py-2 font-mono font-semibold focus:outline-none focus:border-amber-600"
                    />
                  </div>
                </div>

                <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-3 space-y-2.5">
                  <h4 className="text-[11px] font-black uppercase tracking-wider text-amber-900 flex items-center gap-1.5">
                    <FileCheck2 className="w-3.5 h-3.5 text-amber-700" />
                    Facturación Electrónica (ARCA)
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-extrabold text-stone-700 mb-1">
                        Condición frente al IVA
                      </label>
                      <select
                        value={form.condicion_iva}
                        onChange={(e) =>
                          setForm({ ...form, condicion_iva: e.target.value })
                        }
                        className="w-full bg-white border border-stone-300 rounded-lg px-2.5 py-2 font-bold text-stone-800 focus:outline-none focus:border-amber-600"
                      >
                        <option value="MONOTRIBUTO">Monotributo</option>
                        <option value="RESPONSABLE_INSCRIPTO">
                          Responsable Inscripto
                        </option>
                        <option value="EXENTO">Exento</option>
                      </select>
                    </div>
                    <div>
                      <label className="block font-extrabold text-stone-700 mb-1">
                        Punto de Venta (Web Service)
                      </label>
                      <input
                        type="number"
                        min="1"
                        placeholder="Ej: 1"
                        value={form.pto_vta}
                        onChange={(e) =>
                          setForm({ ...form, pto_vta: e.target.value })
                        }
                        className="w-full bg-white border border-stone-300 rounded-lg px-3 py-2 font-mono font-semibold focus:outline-none focus:border-amber-600"
                      />
                    </div>
                    <div>
                      <label className="block font-extrabold text-stone-700 mb-1">
                        Ambiente ARCA
                      </label>
                      <select
                        value={form.arca_ambiente}
                        onChange={(e) =>
                          setForm({ ...form, arca_ambiente: e.target.value })
                        }
                        disabled={!puedeCambiarAmbiente}
                        className="w-full bg-white border border-stone-300 rounded-lg px-2.5 py-2 font-bold text-stone-800 focus:outline-none focus:border-amber-600 disabled:bg-stone-100 disabled:text-stone-600"
                      >
                        <option value="HOMO">Homologación (Pruebas)</option>
                        <option value="PROD">Producción</option>
                      </select>
                      {!puedeCambiarAmbiente && (
                        <p className="text-xs font-semibold text-stone-500 mt-1">
                          Se activa más abajo, en «Trámites y conexiones».
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-extrabold text-stone-700 mb-1">
                      WhatsApp del Taller
                    </label>
                    <input
                      type="text"
                      placeholder="Ej: 3435123456"
                      value={form.telefono}
                      onChange={(e) =>
                        setForm({ ...form, telefono: e.target.value })
                      }
                      className="w-full bg-stone-50 border border-stone-300 rounded-lg px-3 py-2 font-mono font-semibold focus:outline-none focus:border-amber-600"
                    />
                  </div>
                  <div>
                    <label className="block font-extrabold text-stone-700 mb-1">
                      Dirección
                    </label>
                    <input
                      type="text"
                      placeholder="Ej: Chacabuco 317, Nogoyá"
                      value={form.direccion}
                      onChange={(e) =>
                        setForm({ ...form, direccion: e.target.value })
                      }
                      className="w-full bg-stone-50 border border-stone-300 rounded-lg px-3 py-2 font-semibold focus:outline-none focus:border-amber-600"
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Horarios de Atención
                  </label>
                  <input
                    type="text"
                    placeholder="Lun a Vie 8:00 a 12:30 y 15:30 a 19:30"
                    value={form.horarios}
                    onChange={(e) =>
                      setForm({ ...form, horarios: e.target.value })
                    }
                    className="w-full bg-stone-50 border border-stone-300 rounded-lg px-3 py-2 font-semibold focus:outline-none focus:border-amber-600"
                  />
                </div>

                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Especialidades del Taller (se muestra en la web)
                  </label>
                  <textarea
                    rows={2}
                    placeholder="Ej: Mecánica general, inyección electrónica, tren delantero, frenos y embragues."
                    value={form.descripcion_servicios}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        descripcion_servicios: e.target.value,
                      })
                    }
                    className="w-full bg-stone-50 border border-stone-300 rounded-lg px-3 py-2 font-semibold focus:outline-none focus:border-amber-600"
                  />
                </div>

                <div className="bg-stone-50 border border-stone-200 rounded-xl p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 flex-1">
                    {form.logo_url && form.logo_url.startsWith("http") ? (
                      <img
                        src={form.logo_url}
                        alt="Logo del taller"
                        className="w-12 h-12 rounded-lg object-contain bg-white border border-stone-300 p-1 shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-lg bg-stone-200 border border-stone-300 flex items-center justify-center text-[10px] font-black text-stone-500 shrink-0">
                        LOGO
                      </div>
                    )}
                    <div className="flex-1 space-y-1">
                      <label className="block font-extrabold text-stone-700">
                        Logo del Taller (URL o archivo)
                      </label>
                      <input
                        type="text"
                        placeholder="https://... o seleccioná archivo"
                        value={form.logo_url}
                        onChange={(e) => {
                          setArchivoLogo(null);
                          setForm({ ...form, logo_url: e.target.value });
                        }}
                        className="w-full bg-white border border-stone-300 rounded-lg px-2.5 py-1.5 font-medium"
                      />
                    </div>
                  </div>
                  <label className="inline-flex items-center gap-1.5 bg-white hover:bg-stone-100 border border-stone-300 px-3 py-2 rounded-lg font-bold text-stone-800 cursor-pointer self-start sm:self-end shrink-0">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{archivoLogo ? archivoLogo.name : "Subir logo"}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleLogoFile}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              <div className="space-y-2.5">
                <h3 className="text-xs font-black uppercase tracking-wider text-stone-500 border-b border-stone-200 pb-1.5 flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5 text-amber-600" />
                  Parámetros del Portal Público
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex items-center justify-between bg-stone-50 border border-stone-200 rounded-lg px-3 py-2.5 cursor-pointer">
                    <span className="font-bold text-stone-800">
                      Página web pública activa ({rutaPaginaTaller(form.slug || "taller")})
                    </span>
                    <input
                      type="checkbox"
                      checked={form.tiene_portal_publico}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          tiene_portal_publico: e.target.checked,
                        })
                      }
                      className="rounded border-stone-400"
                    />
                  </label>

                  <label className="flex items-center justify-between bg-stone-50 border border-stone-200 rounded-lg px-3 py-2.5 cursor-pointer">
                    <span className="font-bold text-stone-800">
                      Permitir consulta de estado por patente
                    </span>
                    <input
                      type="checkbox"
                      checked={form.consulta_patente_habilitada}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          consulta_patente_habilitada: e.target.checked,
                        })
                      }
                      className="rounded border-stone-400"
                    />
                  </label>
                </div>
              </div>

              <div className="space-y-2.5">
                <h3 className="text-xs font-black uppercase tracking-wider text-stone-500 border-b border-stone-200 pb-1.5 flex items-center gap-1.5">
                  <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                  Opciones de WhatsApp (notas o plantillas opcionales)
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-extrabold text-stone-700 mb-1">
                      Nota adicional al avisar "Vehículo Listo"
                    </label>
                    <input
                      type="text"
                      placeholder="Ej: Recordá traer la cédula o comprobante."
                      value={form.mensaje_listo_wa}
                      onChange={(e) =>
                        setForm({ ...form, mensaje_listo_wa: e.target.value })
                      }
                      className="w-full bg-stone-50 border border-stone-300 rounded-lg px-3 py-2 font-medium"
                    />
                  </div>
                  <div>
                    <label className="block font-extrabold text-stone-700 mb-1">
                      Nota adicional al enviar Presupuesto
                    </label>
                    <input
                      type="text"
                      placeholder="Ej: Los precios de repuestos están sujetos a stock."
                      value={form.mensaje_presupuesto_wa}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          mensaje_presupuesto_wa: e.target.value,
                        })
                      }
                      className="w-full bg-stone-50 border border-stone-300 rounded-lg px-3 py-2 font-medium"
                    />
                  </div>
                </div>
              </div>

              <div className="pt-1">
                <button
                  type="submit"
                  disabled={saving}
                  className="bg-stone-900 hover:bg-stone-800 text-white font-extrabold px-5 py-2.5 rounded-lg shadow-xs transition cursor-pointer"
                >
                  {saving ? "Guardando..." : "Guardar cambios"}
                </button>
              </div>
            </form>
          )}
        </div>
        <div className="mt-6">
          <NovedadesTaller />
        </div>
        <div className="mt-6">
          <TramitesTaller onCambio={refrescarFiscales} />
        </div>
        <ConectarMercadoPago />
      </main>
    </div>
  );
}
