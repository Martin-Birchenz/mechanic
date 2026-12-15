import { useCallback, useEffect, useState } from "react";
import { Loader2, Receipt, Trash2, Pause, Play } from "lucide-react";
import { apiFetch } from "../../api/client";
import AdminNavbar from "../../components/AdminNavbar";

const plata = (n) => `$${Number(n || 0).toLocaleString("es-AR", { maximumFractionDigits: 0 })}`;
const NOMBRES = { SUELDOS: "Sueldos", ALQUILER: "Alquiler", LUZ: "Luz", AGUA: "Agua", INTERNET: "Internet", IMPUESTOS: "Impuestos", SEGUROS: "Seguros", OTROS: "Otros" };
const VACIO = { concepto: "", categoria: "SUELDOS", monto_mensual: "" };

// Gastos que se pagan todos los meses (sueldos, alquiler, luz...). Se cargan una vez; las estadísticas los restan.
export default function GastosFijos() {
  const [datos, setDatos] = useState(null);
  const [form, setForm] = useState(VACIO);
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);

  const cargar = useCallback(
    () =>
      apiFetch("/gestion/gastos-fijos")
        .then((r) => setDatos(r.data))
        .catch((e) => setError(e.message || "No se pudieron cargar los gastos fijos.")),
    [],
  );
  useEffect(() => {
    cargar();
  }, [cargar]);

  const agregar = async (e) => {
    e.preventDefault();
    setError(null);
    const monto = Number(String(form.monto_mensual).replace(/\./g, "").replace(",", "."));
    if (form.concepto.trim().length < 2) return setError("Poné un nombre, por ejemplo «Sueldo de Jeremías».");
    if (!(monto > 0)) return setError("El monto mensual tiene que ser mayor a 0.");
    setGuardando(true);
    try {
      await apiFetch("/gestion/gastos-fijos", { method: "POST", body: JSON.stringify({ concepto: form.concepto.trim(), categoria: form.categoria, monto_mensual: monto }) });
      setForm(VACIO);
      await cargar();
    } catch (err) {
      setError(err.message || "No se pudo guardar.");
    } finally {
      setGuardando(false);
    }
  };

  const alternar = async (g) => {
    setError(null);
    try {
      await apiFetch(`/gestion/gastos-fijos/${g.id}`, { method: "PATCH", body: JSON.stringify({ activo: !Number(g.activo) }) });
      await cargar();
    } catch (err) {
      setError(err.message || "No se pudo cambiar.");
    }
  };

  const borrar = async (g) => {
    if (!window.confirm(`¿Borrar «${g.concepto}»? Si solo querés dejar de contarlo, usá Pausar.`)) return;
    setError(null);
    try {
      await apiFetch(`/gestion/gastos-fijos/${g.id}`, { method: "DELETE" });
      await cargar();
    } catch (err) {
      setError(err.message || "No se pudo borrar.");
    }
  };

  const campo = "w-full border-2 border-stone-300 focus:border-stone-900 rounded-lg px-3 py-2 text-sm font-semibold outline-none bg-white";

  return (
    <div className="min-h-screen bg-stone-100">
      <AdminNavbar />
      <main className="max-w-3xl mx-auto p-4 sm:p-6 space-y-4">
        <div>
          <h1 className="text-2xl font-black text-stone-900 flex items-center gap-2">
            <Receipt className="w-6 h-6 text-amber-600" /> Gastos fijos
          </h1>
          <p className="text-sm font-semibold text-stone-600">Lo que pagás todos los meses, aunque no entre ningún auto: sueldos, alquiler, luz. Se cargan una sola vez y las estadísticas los restan para mostrarte la ganancia real.</p>
        </div>

        {error && <p role="alert" className="text-sm font-bold text-red-700 bg-red-50 border border-red-300 rounded-lg px-3 py-2">{error}</p>}

        <form onSubmit={agregar} className="bg-white border-2 border-stone-200 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <label className="sm:col-span-5 text-xs font-extrabold text-stone-700">
            Nombre
            <input aria-label="Nombre del gasto" value={form.concepto} onChange={(e) => setForm({ ...form, concepto: e.target.value })} placeholder="Ej: Sueldo de Jeremías" className={`${campo} mt-1`} />
          </label>
          <label className="sm:col-span-3 text-xs font-extrabold text-stone-700">
            Tipo
            <select aria-label="Tipo de gasto" value={form.categoria} onChange={(e) => setForm({ ...form, categoria: e.target.value })} className={`${campo} mt-1`}>
              {Object.entries(NOMBRES).map(([k, v]) => (
                <option key={k} value={k}>{v}</option>
              ))}
            </select>
          </label>
          <label className="sm:col-span-2 text-xs font-extrabold text-stone-700">
            Por mes ($)
            <input aria-label="Monto por mes" inputMode="decimal" value={form.monto_mensual} onChange={(e) => setForm({ ...form, monto_mensual: e.target.value })} placeholder="250000" className={`${campo} mt-1`} />
          </label>
          <button type="submit" disabled={guardando} className="sm:col-span-2 bg-stone-900 text-white font-black rounded-lg px-3 py-2.5 text-sm cursor-pointer disabled:opacity-60">
            {guardando ? "Guardando..." : "Agregar"}
          </button>
        </form>

        {!datos ? (
          <p className="flex items-center gap-2 text-sm font-bold text-stone-500"><Loader2 className="w-4 h-4 animate-spin" /> Cargando...</p>
        ) : datos.gastos.length === 0 ? (
          <p className="text-sm font-semibold text-stone-500 bg-white border-2 border-dashed border-stone-300 rounded-2xl p-6 text-center">Todavía no cargaste ningún gasto fijo. Empezá por los sueldos y el alquiler.</p>
        ) : (
          <div className="bg-white border-2 border-stone-200 rounded-2xl overflow-hidden">
            <ul className="divide-y divide-stone-100">
              {datos.gastos.map((g) => (
                <li key={g.id} className={`flex items-center gap-3 px-4 py-3 ${Number(g.activo) ? "" : "opacity-50"}`}>
                  <div className="flex-1 min-w-0">
                    <p className="font-black text-stone-900 truncate">{g.concepto}</p>
                    <p className="text-xs font-semibold text-stone-500">{NOMBRES[g.categoria] || g.categoria}{Number(g.activo) ? "" : " · pausado (no se cuenta)"}</p>
                  </div>
                  <span className="font-black text-stone-900">{plata(g.monto_mensual)}</span>
                  <button type="button" onClick={() => alternar(g)} aria-label={`${Number(g.activo) ? "Pausar" : "Reactivar"} ${g.concepto}`} title={Number(g.activo) ? "Pausar" : "Reactivar"} className="p-1.5 text-stone-600 hover:text-stone-900 cursor-pointer">
                    {Number(g.activo) ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  </button>
                  <button type="button" onClick={() => borrar(g)} aria-label={`Borrar ${g.concepto}`} className="p-1.5 text-red-600 cursor-pointer">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </li>
              ))}
            </ul>
            <div className="bg-stone-900 text-white px-4 py-3 flex justify-between font-black">
              <span>Total por mes</span>
              <span>{plata(datos.total_mensual)}</span>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
