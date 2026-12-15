import { useCallback, useEffect, useState } from "react";
import { Loader2, BarChart3 } from "lucide-react";
import { Link } from "react-router-dom";
import { apiFetch } from "../../api/client";
import AdminNavbar from "../../components/AdminNavbar";

const plata = (n) => `${Number(n) < 0 ? "-" : ""}$${Math.abs(Number(n || 0)).toLocaleString("es-AR", { maximumFractionDigits: 0 })}`;
const METODOS = { EFECTIVO: "Efectivo", TRANSFERENCIA: "Transferencia", TARJETA: "Tarjeta", MERCADO_PAGO: "Mercado Pago", OTRO: "Otro" };
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const nombreMes = (m) => { const [a, mm] = m.split("-"); return `${MESES[Number(mm) - 1]} ${a}`; };
const mesActual = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };

function Tarjeta({ titulo, valor, ayuda, fuerte }) {
  return (
    <div className={`rounded-2xl border-2 p-4 ${fuerte ? "bg-stone-900 border-stone-900 text-white" : "bg-white border-stone-200"}`}>
      <p className={`text-xs font-extrabold ${fuerte ? "text-stone-300" : "text-stone-500"}`}>{titulo}</p>
      <p className="text-2xl font-black mt-0.5">{valor}</p>
      {ayuda && <p className={`text-[11px] font-semibold mt-1 ${fuerte ? "text-stone-400" : "text-stone-500"}`}>{ayuda}</p>}
    </div>
  );
}

function Barras({ filas, etiqueta, valor, formato = (v) => v }) {
  const max = Math.max(1, ...filas.map(valor));
  return (
    <ul className="space-y-1.5">
      {filas.map((f) => (
        <li key={etiqueta(f)} className="flex items-center gap-2 text-xs font-bold">
          <span className="w-16 shrink-0 text-stone-600">{etiqueta(f)}</span>
          <span className="flex-1 bg-stone-100 rounded h-5 overflow-hidden">
            <span className="block h-full bg-amber-500 rounded" style={{ width: `${Math.max(2, (valor(f) / max) * 100)}%` }} />
          </span>
          <span className="w-24 text-right text-stone-900">{formato(valor(f))}</span>
        </li>
      ))}
    </ul>
  );
}

export default function Estadisticas() {
  const [mes, setMes] = useState(mesActual());
  const [d, setD] = useState(null);
  const [error, setError] = useState(null);

  const cargar = useCallback(() => {
    return apiFetch(`/gestion/estadisticas?mes=${mes}`)
      .then((r) => {
        setError(null);
        setD(r.data);
      })
      .catch((e) => setError(e.message || "No se pudieron cargar las estadísticas."));
  }, [mes]);
  useEffect(() => {
    cargar();
  }, [cargar]);

  return (
    <div className="min-h-screen bg-stone-100">
      <AdminNavbar />
      <main className="max-w-5xl mx-auto p-4 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-black text-stone-900 flex items-center gap-2">
              <BarChart3 className="w-6 h-6 text-amber-600" /> Estadísticas
            </h1>
            <p className="text-sm font-semibold text-stone-600">Cómo le fue al taller en el mes.</p>
          </div>
          <label className="text-xs font-extrabold text-stone-700">
            Mes
            <input type="month" aria-label="Mes" value={mes} max={mesActual()} onChange={(e) => e.target.value && setMes(e.target.value)} className="block mt-1 border-2 border-stone-300 rounded-lg px-3 py-2 text-sm font-bold bg-white" />
          </label>
        </div>

        {error && <p role="alert" className="text-sm font-bold text-red-700 bg-red-50 border border-red-300 rounded-lg px-3 py-2">{error}</p>}
        {!d && !error && <p className="flex items-center gap-2 text-sm font-bold text-stone-500"><Loader2 className="w-4 h-4 animate-spin" /> Cargando...</p>}

        {d && (
          <>
            <section aria-label="Resumen del mes" className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <Tarjeta titulo={`Trabajos en ${nombreMes(d.mes)}`} valor={d.trabajos} ayuda={d.ventas_mostrador > 0 ? `y ${d.ventas_mostrador} ventas de mostrador` : "órdenes ingresadas"} />
              <Tarjeta titulo="Vendido" valor={plata(d.vendido)} ayuda="órdenes + mostrador" />
              <Tarjeta titulo="Ganancia bruta" valor={plata(d.ganancia_bruta)} ayuda={`Vendido menos ${plata(d.costo_mercaderia)} de costo de repuestos`} />
              <Tarjeta fuerte titulo="Ganancia neta" valor={plata(d.ganancia_neta)} ayuda={`Después de ${plata(d.gastos_caja)} de gastos de caja y ${plata(d.gastos_fijos)} de gastos fijos`} />
            </section>

            {d.gastos_fijos === 0 && (
              <p className="text-xs font-bold text-amber-900 bg-amber-50 border border-amber-300 rounded-lg px-3 py-2">
                Todavía no cargaste gastos fijos, así que la ganancia neta no descuenta sueldos ni alquiler. <Link to="/admin/gastos-fijos" className="underline font-black">Cargarlos ahora</Link>.
              </p>
            )}

            <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-white border-2 border-stone-200 rounded-2xl p-4 space-y-2">
                <h2 className="font-black text-stone-900">Cómo te pagan</h2>
                {d.formas_pago.length === 0 ? (
                  <p className="text-sm font-semibold text-stone-500">No hubo cobros este mes.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {d.formas_pago.map((f) => (
                      <li key={f.metodo} className="flex justify-between text-sm font-bold">
                        <span>{METODOS[f.metodo] || f.metodo}</span>
                        <span>{f.porcentaje}% · {plata(f.total)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <div className="bg-white border-2 border-stone-200 rounded-2xl p-4 space-y-2">
                <h2 className="font-black text-stone-900">Cada trabajo</h2>
                <dl className="text-sm font-bold space-y-1.5">
                  <div className="flex justify-between"><dt>Tiempo promedio desde que entra hasta que se entrega</dt><dd>{d.tiempo_promedio_horas === null ? "sin datos" : d.tiempo_promedio_horas >= 24 ? `${Math.round((d.tiempo_promedio_horas / 24) * 10) / 10} días` : `${d.tiempo_promedio_horas} h`}</dd></div>
                  <div className="flex justify-between"><dt>Gasto fijo que le toca a cada trabajo</dt><dd>{d.costo_fijo_por_trabajo === null ? "sin datos" : plata(d.costo_fijo_por_trabajo)}</dd></div>
                  <div className="flex justify-between"><dt>Ganancia neta por trabajo</dt><dd>{d.ganancia_neta_por_trabajo === null ? "sin datos" : plata(d.ganancia_neta_por_trabajo)}</dd></div>
                  <div className="flex justify-between"><dt>Mano de obra vendida</dt><dd>{plata(d.vendido_mano_obra)}</dd></div>
                </dl>
                <p className="text-[11px] font-semibold text-stone-500">El tiempo cuenta solo los trabajos entregados este mes ({d.trabajos_entregados}).</p>
              </div>
            </section>

            <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-white border-2 border-stone-200 rounded-2xl p-4 space-y-2">
                <h2 className="font-black text-stone-900">Trabajos por día</h2>
                {d.por_dia.length === 0 ? <p className="text-sm font-semibold text-stone-500">Sin trabajos este mes.</p> : <Barras filas={d.por_dia} etiqueta={(f) => f.dia.slice(8) + "/" + f.dia.slice(5, 7)} valor={(f) => f.trabajos} />}
              </div>
              <div className="bg-white border-2 border-stone-200 rounded-2xl p-4 space-y-2">
                <h2 className="font-black text-stone-900">Últimos meses (trabajos)</h2>
                {d.por_mes.length === 0 ? <p className="text-sm font-semibold text-stone-500">Sin datos.</p> : <Barras filas={d.por_mes} etiqueta={(f) => f.mes} valor={(f) => f.trabajos} />}
              </div>
            </section>

            <section className="bg-white border-2 border-stone-200 rounded-2xl p-4 space-y-2">
              <h2 className="font-black text-stone-900">Mejores clientes (últimos 12 meses)</h2>
              <p className="text-xs font-semibold text-stone-500">Sirve para pensar descuentos o promociones para quienes más vuelven.</p>
              {d.mejores_clientes.length === 0 ? (
                <p className="text-sm font-semibold text-stone-500">Todavía no hay datos.</p>
              ) : (
                <ol className="divide-y divide-stone-100">
                  {d.mejores_clientes.map((c, i) => (
                    <li key={c.id} className="flex items-center gap-3 py-2 text-sm">
                      <span className="w-6 font-black text-stone-400">{i + 1}</span>
                      <span className="flex-1 min-w-0"><span className="font-black text-stone-900">{c.nombre}</span> <span className="text-xs font-semibold text-stone-500">{c.ordenes} {c.ordenes === 1 ? "orden" : "órdenes"}</span></span>
                      <span className="font-black">{plata(c.gastado)}</span>
                    </li>
                  ))}
                </ol>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
