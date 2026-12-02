import { useState, useEffect } from "react";
import { useParams } from "react-router-dom";
import { apiFetch } from "../../api/client";
import {
  Wrench,
  Car,
  History,
  CheckCircle2,
  Printer,
  AlertCircle,
} from "lucide-react";

export default function PublicHistorial() {
  const { slug, patente } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    const cargar = async () => {
      try {
        setLoading(true);
        const res = await apiFetch(`/public/${slug}/historial/${patente}`);
        setData(res.data);
      } catch (err) {
        setError(err.message || "No se encontró el historial solicitado.");
      } finally {
        setLoading(false);
      }
    };
    cargar();
  }, [slug, patente]);

  if (loading) {
    return (
      <div className="min-h-screen bg-stone-200 flex items-center justify-center font-bold text-stone-700">
        Cargando libreta de mantenimiento...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="min-h-screen bg-stone-200 flex items-center justify-center p-6">
        <div className="bg-white border-2 border-stone-300 rounded-2xl p-8 max-w-md text-center">
          <AlertCircle className="w-10 h-10 text-red-600 mx-auto mb-2" />
          <h2 className="font-black text-lg text-stone-900">
            Historial no disponible
          </h2>
          <p className="text-sm font-semibold text-stone-600 mt-1">{error}</p>
        </div>
      </div>
    );
  }

  const { taller, vehiculo, historial } = data;

  return (
    <div
      style={{ fontFamily: "'Plus Jakarta Sans', sans-serif" }}
      className="min-h-screen bg-stone-200 text-stone-900 pb-12"
    >
      <header className="bg-white border-b-2 border-stone-300 py-4 px-4">
        <div className="max-w-4xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-amber-500 border-2 border-stone-900 text-stone-950 rounded-xl flex items-center justify-center">
              <Wrench className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-black text-lg leading-tight text-stone-900">
                {taller.nombre}
              </h1>
              <span className="text-xs font-bold text-stone-600">
                Libreta Digital de Mantenimiento Verificada
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="bg-stone-900 text-white hover:bg-stone-800 font-extrabold text-xs px-4 py-2.5 rounded-xl flex items-center gap-1.5 print:hidden cursor-pointer"
          >
            <Printer className="w-4 h-4 text-amber-400" />
            Guardar / Imprimir PDF
          </button>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 pt-8 space-y-6">
        <div className="bg-white border-2 border-stone-300 rounded-2xl p-6 shadow-xs flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Car className="w-8 h-8 text-amber-600" />
            <div>
              <h2 className="text-xl font-black text-stone-900">
                {vehiculo.marca} {vehiculo.modelo}{" "}
                {vehiculo.anio ? `(${vehiculo.anio})` : ""}
              </h2>
              <p className="text-xs font-semibold text-stone-500">
                Último kilometraje registrado:{" "}
                {Number(vehiculo.kilometraje || 0).toLocaleString("es-AR")} km
              </p>
            </div>
          </div>
          <span
            style={{ fontFamily: "'JetBrains Mono', monospace" }}
            className="bg-stone-900 text-white font-extrabold text-base px-4 py-1.5 rounded-xl tracking-widest"
          >
            {vehiculo.patente}
          </span>
        </div>

        <div className="bg-white border-2 border-stone-300 rounded-2xl p-6 shadow-xs">
          <h3 className="text-base font-black text-stone-900 mb-4 flex items-center gap-2">
            <History className="w-5 h-5 text-amber-600" />
            Services y Reparaciones Realizadas ({historial.length})
          </h3>

          {historial.length === 0 ? (
            <p className="text-sm font-semibold text-stone-500 py-6 text-center">
              Sin servicios registrados aún.
            </p>
          ) : (
            <div className="space-y-4">
              {historial.map((h) => (
                <div
                  key={h.orden_id}
                  className="border border-stone-300 rounded-xl p-4 bg-stone-100"
                >
                  <div className="flex flex-wrap justify-between items-center gap-2 border-b border-stone-200 pb-2 mb-2">
                    <div className="flex items-center gap-2 text-xs font-bold">
                      <CheckCircle2 className="w-4 h-4 text-amber-700" />
                      <span>
                        {new Date(h.fecha_ingreso).toLocaleDateString("es-AR")}
                      </span>
                      <span className="text-stone-500">
                        •{" "}
                        {Number(h.kilometraje_ingreso || 0).toLocaleString(
                          "es-AR",
                        )}{" "}
                        km
                      </span>
                    </div>
                    <span className="text-[11px] font-extrabold bg-white border border-stone-300 text-stone-800 px-2.5 py-0.5 rounded">
                      {h.estado.replace(/_/g, " ")}
                    </span>
                  </div>
                  <p className="text-sm font-semibold text-stone-800 mb-2">
                    {h.falla_declarada}
                  </p>
                  {h.repuestos?.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {h.repuestos.map((r, i) => (
                        <span
                          key={i}
                          className="bg-white border border-stone-300 text-xs font-semibold px-2.5 py-1 rounded-lg"
                        >
                          {r.cantidad}x {r.descripcion}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
