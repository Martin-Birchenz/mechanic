import { useState, useEffect, useMemo, useCallback } from "react";
import { apiFetch } from "../../api/client";
import { hoyISO } from "../../lib/vencimientos";
import AdminNavbar from "../../components/AdminNavbar";
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Wrench,
  Bell,
  TrendingUp,
  TrendingDown,
  ShoppingBag,
  RefreshCw,
  AlertCircle,
} from "lucide-react";
import Cargando from "../../components/Cargando";

function toDateKey(valor) {
  if (!valor) return "";
  const str = String(valor);
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
    return str.slice(0, 10);
  }
  const d = new Date(str);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

function buildMonthGrid(year, monthIndex) {
  const firstDay = new Date(year, monthIndex, 1);
  const startWeekday = (firstDay.getDay() + 6) % 7; // Lunes = 0, Domingo = 6
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();

  const cells = [];
  for (let i = 0; i < startWeekday; i += 1) {
    cells.push({ dateKey: null, dayNumber: null });
  }
  for (let day = 1; day <= daysInMonth; day += 1) {
    const m = String(monthIndex + 1).padStart(2, "0");
    const d = String(day).padStart(2, "0");
    cells.push({
      dateKey: `${year}-${m}-${d}`,
      dayNumber: day,
    });
  }
  while (cells.length % 7 !== 0) {
    cells.push({ dateKey: null, dayNumber: null });
  }
  return cells;
}

const MESES = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

const DIAS_SEMANA = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];

export default function CalendarioOperativo() {
  const hoyKey = hoyISO();
  const [cursorDate, setCursorDate] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDate, setSelectedDate] = useState(hoyKey);
  const [filtroTipo, setFiltroTipo] = useState("TODOS"); // TODOS | TRABAJO | TURNO | INGRESO | EGRESO

  const [ordenes, setOrdenes] = useState([]);
  const [recordatorios, setRecordatorios] = useState([]);
  const [pagosDia, setPagosDia] = useState([]);
  const [egresosDia, setEgresosDia] = useState([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState(null);

  const cargarMes = useCallback(async () => {
    try {
      setLoading(true);
      setErrorMsg(null);
      const [resOrdenes, resRec] = await Promise.all([
        apiFetch("/ordenes"),
        apiFetch("/gestion/recordatorios"),
      ]);
      setOrdenes(resOrdenes.data || []);
      setRecordatorios(resRec.data || []);
    } catch (err) {
      setErrorMsg(
        err.message || "No se pudieron cargar los eventos del calendario.",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  const cargarMovimientosDia = useCallback(async (fechaKey) => {
    if (!fechaKey) return;
    try {
      const [resPagos, resEgresos] = await Promise.all([
        apiFetch(`/gestion/pagos?fecha=${fechaKey}`),
        apiFetch(`/gestion/egresos?fecha=${fechaKey}`),
      ]);
      setPagosDia(resPagos.data || []);
      setEgresosDia(resEgresos.data || []);
    } catch {
      setPagosDia([]);
      setEgresosDia([]);
    }
  }, []);

  useEffect(() => {
    cargarMes();
  }, [cargarMes]);

  useEffect(() => {
    cargarMovimientosDia(selectedDate);
  }, [selectedDate, cargarMovimientosDia]);

  const year = cursorDate.getFullYear();
  const monthIndex = cursorDate.getMonth();
  const gridCells = useMemo(
    () => buildMonthGrid(year, monthIndex),
    [year, monthIndex],
  );

  // Agrupa trabajos (O.T.) y turnos/recordatorios por fecha YYYY-MM-DD
  const eventosPorDia = useMemo(() => {
    const map = new Map();

    const pushEvento = (key, ev) => {
      if (!key) return;
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(ev);
    };

    for (const ot of ordenes) {
      const key = toDateKey(ot.fecha_ingreso || ot.created_at);
      pushEvento(key, {
        id: `ot-${ot.id}`,
        tipo: "TRABAJO",
        titulo: `O.T. #${ot.id} · ${ot.patente}`,
        subtitulo: `${ot.marca || ""} ${ot.modelo || ""} · ${String(ot.estado || "").replace(/_/g, " ")}`,
        monto: Number(ot.total_final || 0),
      });
    }

    for (const rec of recordatorios) {
      const key = toDateKey(rec.fecha_recordatorio);
      pushEvento(key, {
        id: `rec-${rec.id}`,
        tipo: "TURNO",
        titulo: `Service / Turno · ${rec.patente}`,
        subtitulo: `${rec.cliente_nombre || ""} — ${rec.motivo || ""}`,
        monto: null,
      });
    }

    return map;
  }, [ordenes, recordatorios]);

  // Eventos combinados del día seleccionado (incluye pagos/ingresos y egresos de esa fecha)
  const eventosDiaSeleccionado = useMemo(() => {
    const base = eventosPorDia.get(selectedDate) || [];

    const ingresosEv = pagosDia.map((p) => ({
      id: `ing-${p.id}`,
      tipo: "INGRESO",
      titulo: p.patente
        ? `Cobro / Seña · ${p.patente}`
        : `Cobro Orden #${p.orden_id}`,
      subtitulo: `${p.metodo_pago || ""}${p.notas ? ` · ${p.notas}` : ""}`,
      monto: Number(p.monto || 0),
    }));

    const egresosEv = egresosDia.map((g) => ({
      id: `egr-${g.id}`,
      tipo: "EGRESO",
      titulo: `Gasto · ${g.concepto}`,
      subtitulo: `${g.categoria || "VARIOS"} · ${g.metodo_pago || ""}`,
      monto: Number(g.monto || 0),
    }));

    const todos = [...base, ...ingresosEv, ...egresosEv];
    if (filtroTipo === "TODOS") return todos;
    return todos.filter((e) => e.tipo === filtroTipo);
  }, [eventosPorDia, selectedDate, pagosDia, egresosDia, filtroTipo]);

  const totalIngresosSel = pagosDia.reduce(
    (acc, p) => acc + Number(p.monto || 0),
    0,
  );
  const totalEgresosSel = egresosDia.reduce(
    (acc, g) => acc + Number(g.monto || 0),
    0,
  );
  const trabajosMesCount = useMemo(() => {
    const prefix = `${year}-${String(monthIndex + 1).padStart(2, "0")}`;
    return ordenes.filter((o) =>
      toDateKey(o.fecha_ingreso || o.created_at).startsWith(prefix),
    ).length;
  }, [ordenes, year, monthIndex]);

  const turnosMesCount = useMemo(() => {
    const prefix = `${year}-${String(monthIndex + 1).padStart(2, "0")}`;
    return recordatorios.filter((r) =>
      toDateKey(r.fecha_recordatorio).startsWith(prefix),
    ).length;
  }, [recordatorios, year, monthIndex]);

  const badgeTipo = {
    TRABAJO: "bg-stone-900 text-white",
    TURNO: "bg-amber-100 text-amber-950 border border-amber-300",
    INGRESO: "bg-emerald-100 text-emerald-900 border border-emerald-300",
    EGRESO: "bg-red-100 text-red-900 border border-red-300",
    VENTA: "bg-sky-100 text-sky-900 border border-sky-300",
  };

  return (
    <div className="min-h-screen bg-stone-100 text-stone-900 pb-10">
      <AdminNavbar />

      <main className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 space-y-4">
        {errorMsg && (
          <div className="bg-red-100 border-l-4 border-red-600 text-red-900 px-4 py-2.5 rounded-r-lg flex items-center gap-2 text-xs font-extrabold">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Cabecera + KPIs compactos */}
        <div className="bg-white border border-stone-300 rounded-xl p-4 shadow-xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-black text-stone-900 tracking-tight flex items-center gap-2">
                <CalendarIcon className="w-5 h-5 text-amber-600" />
                Calendario Operativo del Taller
              </h2>
              <p className="text-xs text-stone-600 font-medium">
                Turnos y services, trabajos ingresados, ingresos y egresos día
                por día.
              </p>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => {
                  cargarMes();
                  cargarMovimientosDia(selectedDate);
                }}
                className="p-2 rounded-lg bg-stone-100 border border-stone-300 hover:bg-stone-200 cursor-pointer"
                title="Actualizar"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setCursorDate(new Date(year, monthIndex - 1, 1))}
                className="p-2 rounded-lg bg-stone-100 border border-stone-300 hover:bg-stone-200 cursor-pointer"
                title="Mes anterior"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="font-black text-stone-900 px-2 min-w-[125px] text-center">
                {MESES[monthIndex]} {year}
              </span>
              <button
                type="button"
                onClick={() => setCursorDate(new Date(year, monthIndex + 1, 1))}
                className="p-2 rounded-lg bg-stone-100 border border-stone-300 hover:bg-stone-200 cursor-pointer"
                title="Mes siguiente"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <div className="bg-stone-100 border border-stone-200 rounded-lg px-3 py-2">
              <span className="text-[10px] font-extrabold uppercase text-stone-500 block">
                Trabajos en el mes
              </span>
              <span className="font-mono font-black text-sm text-stone-900">
                {trabajosMesCount}
              </span>
            </div>
            <div className="bg-stone-100 border border-stone-200 rounded-lg px-3 py-2">
              <span className="text-[10px] font-extrabold uppercase text-stone-500 block">
                Turnos / services mes
              </span>
              <span className="font-mono font-black text-sm text-amber-900">
                {turnosMesCount}
              </span>
            </div>
            <div className="bg-stone-100 border border-stone-200 rounded-lg px-3 py-2">
              <span className="text-[10px] font-extrabold uppercase text-stone-500 block">
                Ingresos ({selectedDate})
              </span>
              <span className="font-mono font-black text-sm text-emerald-800">
                ${totalIngresosSel.toLocaleString("es-AR")}
              </span>
            </div>
            <div className="bg-stone-100 border border-stone-200 rounded-lg px-3 py-2">
              <span className="text-[10px] font-extrabold uppercase text-stone-500 block">
                Egresos ({selectedDate})
              </span>
              <span className="font-mono font-black text-sm text-red-700">
                -${totalEgresosSel.toLocaleString("es-AR")}
              </span>
            </div>
          </div>
        </div>

        {/* Grilla mensual + Detalle diario */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
          {/* Calendario mensual */}
          <div className="lg:col-span-7 bg-white border border-stone-300 rounded-xl p-3.5 shadow-xs">
            <div className="grid grid-cols-7 gap-1 mb-1.5 text-center text-[11px] font-black uppercase text-stone-500">
              {DIAS_SEMANA.map((d) => (
                <div key={d} className="py-1">
                  {d}
                </div>
              ))}
            </div>

            {loading ? (
              <div className="py-12 text-center font-bold text-stone-500">
                <Cargando texto="Cargando calendario..." />
              </div>
            ) : (
              <div className="grid grid-cols-7 gap-1">
                {gridCells.map((cell, idx) => {
                  if (!cell.dateKey) {
                    return (
                      <div
                        key={`empty-${idx}`}
                        className="h-20 bg-stone-50/60 rounded-lg border border-stone-100"
                      />
                    );
                  }

                  const evs = eventosPorDia.get(cell.dateKey) || [];
                  const cantTrabajos = evs.filter(
                    (e) => e.tipo === "TRABAJO",
                  ).length;
                  const cantTurnos = evs.filter(
                    (e) => e.tipo === "TURNO",
                  ).length;
                  const isSelected = cell.dateKey === selectedDate;
                  const isHoy = cell.dateKey === hoyKey;

                  return (
                    <button
                      key={cell.dateKey}
                      type="button"
                      onClick={() => setSelectedDate(cell.dateKey)}
                      className={`h-20 rounded-lg border p-1.5 text-left flex flex-col justify-between transition cursor-pointer ${
                        isSelected
                          ? "bg-amber-50 border-amber-500 ring-1 ring-amber-500"
                          : isHoy
                            ? "bg-stone-100 border-stone-900"
                            : "bg-white border-stone-200 hover:border-stone-400"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span
                          className={`font-mono font-black text-xs ${
                            isHoy ? "text-amber-700" : "text-stone-900"
                          }`}
                        >
                          {cell.dayNumber}
                        </span>
                        {isHoy && (
                          <span className="text-[9px] font-black uppercase bg-stone-900 text-white px-1.5 rounded">
                            Hoy
                          </span>
                        )}
                      </div>

                      <div className="space-y-0.5">
                        {cantTrabajos > 0 && (
                          <div className="text-[10px] font-extrabold bg-stone-900 text-white px-1.5 py-0.5 rounded truncate">
                            {cantTrabajos} trabajo(s)
                          </div>
                        )}
                        {cantTurnos > 0 && (
                          <div className="text-[10px] font-extrabold bg-amber-100 text-amber-950 border border-amber-300 px-1.5 py-0.5 rounded truncate">
                            {cantTurnos} turno(s)
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Detalle del día seleccionado */}
          <div className="lg:col-span-5 bg-white border border-stone-300 rounded-xl p-4 shadow-xs space-y-3">
            <div className="flex items-center justify-between border-b border-stone-200 pb-2.5">
              <div>
                <span className="text-[10px] font-black uppercase text-stone-500 block">
                  Detalle diario
                </span>
                <h3 className="text-sm font-black text-stone-900 font-mono">
                  {selectedDate}
                </h3>
              </div>
              <input
                type="date"
                value={selectedDate}
                onChange={(e) => {
                  if (e.target.value) setSelectedDate(e.target.value);
                }}
                className="bg-stone-50 border border-stone-300 rounded-lg px-2.5 py-1 font-mono font-bold text-xs"
              />
            </div>

            {/* Filtros por tipo de movimiento/evento */}
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: "TODOS", label: "Todos" },
                { id: "TRABAJO", label: "Trabajos" },
                { id: "TURNO", label: "Turnos" },
                { id: "INGRESO", label: "Ingresos" },
                { id: "EGRESO", label: "Egresos" },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFiltroTipo(f.id)}
                  className={`px-2.5 py-1 rounded-lg font-extrabold border text-[11px] cursor-pointer ${
                    filtroTipo === f.id
                      ? "bg-stone-900 text-white border-stone-900"
                      : "bg-stone-50 text-stone-700 border-stone-300 hover:bg-stone-100"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {eventosDiaSeleccionado.length === 0 ? (
              <div className="py-10 text-center text-stone-500 border border-dashed border-stone-300 rounded-xl">
                No hay trabajos, turnos, ingresos ni egresos registrados para{" "}
                <strong className="font-mono">{selectedDate}</strong>.
              </div>
            ) : (
              <div className="divide-y divide-stone-200 max-h-[430px] overflow-y-auto">
                {eventosDiaSeleccionado.map((ev) => (
                  <div
                    key={ev.id}
                    className="py-2.5 flex items-start justify-between gap-2"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`text-[10px] font-black uppercase px-1.5 py-0.5 rounded inline-flex items-center gap-1 ${
                            badgeTipo[ev.tipo] || "bg-stone-200 text-stone-800"
                          }`}
                        >
                          {ev.tipo === "TRABAJO" && (
                            <Wrench className="w-2.5 h-2.5" />
                          )}
                          {ev.tipo === "TURNO" && (
                            <Bell className="w-2.5 h-2.5" />
                          )}
                          {ev.tipo === "INGRESO" && (
                            <TrendingUp className="w-2.5 h-2.5" />
                          )}
                          {ev.tipo === "EGRESO" && (
                            <TrendingDown className="w-2.5 h-2.5" />
                          )}
                          {ev.tipo === "VENTA" && (
                            <ShoppingBag className="w-2.5 h-2.5" />
                          )}
                          {ev.tipo}
                        </span>
                        <span className="font-extrabold text-stone-900 truncate">
                          {ev.titulo}
                        </span>
                      </div>
                      {ev.subtitulo && (
                        <p className="text-[11px] text-stone-600 truncate">
                          {ev.subtitulo}
                        </p>
                      )}
                    </div>

                    {ev.monto !== null && ev.monto !== undefined && (
                      <span
                        className={`font-mono font-black shrink-0 ${
                          ev.tipo === "EGRESO"
                            ? "text-red-600"
                            : ev.tipo === "INGRESO"
                              ? "text-emerald-700"
                              : "text-stone-900"
                        }`}
                      >
                        {ev.tipo === "EGRESO" ? "-" : ""}$
                        {Number(ev.monto).toLocaleString("es-AR")}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
