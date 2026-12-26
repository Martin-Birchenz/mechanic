import { useState, useEffect, useCallback, useMemo } from "react";
import { apiFetch } from "../../api/client";
import { hoyISO } from "../../lib/vencimientos";
import AdminNavbar from "../../components/AdminNavbar";
import { abrirImpresion, htmlCierreCaja } from "../../lib/imprimir";
import {
  DollarSign,
  TrendingUp,
  TrendingDown,
  Wallet,
  Calendar,
  Plus,
  Trash2,
  AlertCircle,
  CheckCircle2,
  X,
  BarChart3,
  ArrowLeftRight,
  Landmark,
  Smartphone,
  Calculator,
  Printer,
} from "lucide-react";
import Cargando from "../../components/Cargando";

function limpiarNumero(valor) {
  if (typeof valor === "number") return Number.isFinite(valor) ? valor : 0;
  if (!valor) return 0;
  let limpio = String(valor).trim().replace(/\s+/g, "");
  if (limpio.includes(",") && limpio.includes(".")) {
    limpio = limpio.replace(/\./g, "").replace(",", ".");
  } else if (limpio.includes(",")) {
    limpio = limpio.replace(",", ".");
  } else if (/^\d{1,3}(\.\d{3})+$/.test(limpio)) {
    limpio = limpio.replace(/\./g, "");
  }
  const n = parseFloat(limpio);
  return Number.isNaN(n) ? 0 : n;
}

function normalizarBilletera(metodo) {
  const m = String(metodo || "").toUpperCase();
  if (m.includes("MERCADO") || m === "MP") return "MERCADO_PAGO";
  if (
    m.includes("BANCO") ||
    m.includes("TRANSF") ||
    m.includes("DEBITO") ||
    m.includes("CREDITO") ||
    m.includes("TARJETA")
  ) {
    return "BANCO";
  }
  return "EFECTIVO";
}

export default function CajaDiaria() {
  const hoy = hoyISO();
  const [fecha, setFecha] = useState(hoy);
  const [ingresos, setIngresos] = useState([]);
  const [egresos, setEgresos] = useState([]);
  const [metricasMes, setMetricasMes] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState(null);
  const [notif, setNotif] = useState(null);
  const [tallerNombre, setTallerNombre] = useState("");

  // Transferencias entre billeteras (se guardan en la base, por día)
  const [transferencias, setTransferencias] = useState([]);
  const [modalTransfOpen, setModalTransfOpen] = useState(false);
  const [transfForm, setTransfForm] = useState({
    origen: "EFECTIVO",
    destino: "BANCO",
    monto: "",
    nota: "",
  });

  // Arqueo de caja contado
  const [arqueoAbierto, setArqueoAbierto] = useState(false);
  const [contadoEfectivo, setContadoEfectivo] = useState("");
  const [contadoBanco, setContadoBanco] = useState("");
  const [contadoMP, setContadoMP] = useState("");

  // Modal de gasto
  const [modalGastoOpen, setModalGastoOpen] = useState(false);
  const [savingGasto, setSavingGasto] = useState(false);
  const [gastoForm, setGastoForm] = useState({
    concepto: "",
    categoria: "INSUMOS",
    monto: "",
    metodo_pago: "EFECTIVO",
  });

  const cargarTransferencias = useCallback(async () => {
    try {
      const res = await apiFetch(`/gestion/transferencias?fecha=${fecha}`);
      setTransferencias(Array.isArray(res?.data) ? res.data : []);
    } catch {
      setTransferencias([]);
    }
  }, [fecha]);

  useEffect(() => {
    cargarTransferencias();
  }, [cargarTransferencias]);

  const mostrarAviso = (texto) => {
    setNotif(texto);
    setTimeout(() => setNotif(null), 3500);
  };

  const cargarCaja = useCallback(async () => {
    try {
      setLoading(true);
      setErrorMsg(null);
      const mesActual = fecha.slice(0, 7);

      const [resIngresos, resEgresos, resMetricas, resTaller] = await Promise.all([
        apiFetch(`/gestion/pagos?fecha=${fecha}`),
        apiFetch(`/gestion/egresos?fecha=${fecha}`),
        apiFetch(`/gestion/metricas?mes=${mesActual}`),
        // El nombre del taller es solo para el encabezado impreso: si falla, no frena la caja.
        apiFetch("/gestion/mi-taller").catch(() => null),
      ]);
      setTallerNombre(resTaller?.data?.nombre || "");

      setIngresos(resIngresos.data || []);
      setEgresos(resEgresos.data || []);
      setMetricasMes(resMetricas.data || null);
    } catch (err) {
      setErrorMsg(
        err.message?.includes("Invalid input")
          ? "Revisá los valores ingresados en la caja."
          : err.message || "No se pudo cargar la caja diaria.",
      );
    } finally {
      setLoading(false);
    }
  }, [fecha]);

  useEffect(() => {
    cargarCaja();
  }, [cargarCaja]);

  const handleCrearGasto = async (e) => {
    e.preventDefault();
    const montoNum = limpiarNumero(gastoForm.monto);
    if (!gastoForm.concepto.trim() || montoNum <= 0) {
      setErrorMsg("Ingresá un concepto y un monto mayor a cero.");
      return;
    }

    try {
      setSavingGasto(true);
      setErrorMsg(null);
      await apiFetch("/gestion/egresos", {
        method: "POST",
        body: JSON.stringify({
          ...gastoForm,
          concepto: gastoForm.concepto.trim(),
          monto: montoNum,
          fecha: `${fecha} 12:00:00`,
        }),
      });
      setModalGastoOpen(false);
      setGastoForm({
        concepto: "",
        categoria: "INSUMOS",
        monto: "",
        metodo_pago: "EFECTIVO",
      });
      mostrarAviso("Gasto registrado en caja");
      cargarCaja();
    } catch (err) {
      setErrorMsg(
        err.message?.includes("Invalid input")
          ? "Ingresá un monto válido mayor a cero."
          : err.message || "No se pudo guardar el gasto.",
      );
    } finally {
      setSavingGasto(false);
    }
  };

  const handleEliminarGasto = async (id) => {
    if (!window.confirm("¿Eliminar este gasto registrado?")) return;
    try {
      await apiFetch(`/gestion/egresos/${id}`, { method: "DELETE" });
      mostrarAviso("Gasto eliminado");
      cargarCaja();
    } catch (err) {
      setErrorMsg(err.message || "No se pudo eliminar el gasto.");
    }
  };

  const handleCrearTransferencia = async (e) => {
    e.preventDefault();
    const montoNum = limpiarNumero(transfForm.monto);
    if (montoNum <= 0 || transfForm.origen === transfForm.destino) {
      setErrorMsg(
        "Seleccioná billeteras distintas e ingresá un monto mayor a cero.",
      );
      return;
    }

    try {
      setErrorMsg(null);
      await apiFetch("/gestion/transferencias", {
        method: "POST",
        body: JSON.stringify({
          fecha,
          origen: transfForm.origen,
          destino: transfForm.destino,
          monto: montoNum,
          nota: transfForm.nota.trim(),
        }),
      });
      await cargarTransferencias();
      setModalTransfOpen(false);
      setTransfForm({
        origen: "EFECTIVO",
        destino: "BANCO",
        monto: "",
        nota: "",
      });
      mostrarAviso("Transferencia entre billeteras registrada");
    } catch (err) {
      setErrorMsg(err.message || "No se pudo registrar la transferencia.");
    }
  };

  const handleEliminarTransferencia = async (id) => {
    try {
      await apiFetch(`/gestion/transferencias/${id}`, { method: "DELETE" });
      await cargarTransferencias();
    } catch (err) {
      setErrorMsg(err.message || "No se pudo quitar la transferencia.");
    }
  };

  const totalIngresosDia = ingresos.reduce(
    (acc, p) => acc + Number(p.monto || 0),
    0,
  );
  const totalEgresosDia = egresos.reduce(
    (acc, g) => acc + Number(g.monto || 0),
    0,
  );
  const balanceNetoDia = totalIngresosDia - totalEgresosDia;

  const saldosBilleteras = useMemo(() => {
    const base = {
      EFECTIVO: 0,
      BANCO: 0,
      MERCADO_PAGO: 0,
    };

    for (const p of ingresos) {
      const b = normalizarBilletera(p.metodo_pago);
      base[b] += Number(p.monto || 0);
    }

    for (const g of egresos) {
      const b = normalizarBilletera(g.metodo_pago);
      base[b] -= Number(g.monto || 0);
    }

    for (const t of transferencias) {
      const m = Number(t.monto || 0);
      if (base[t.origen] !== undefined) base[t.origen] -= m;
      if (base[t.destino] !== undefined) base[t.destino] += m;
    }

    return base;
  }, [ingresos, egresos, transferencias]);

  const diffEfectivo =
    contadoEfectivo !== ""
      ? limpiarNumero(contadoEfectivo) - saldosBilleteras.EFECTIVO
      : null;
  const diffBanco =
    contadoBanco !== ""
      ? limpiarNumero(contadoBanco) - saldosBilleteras.BANCO
      : null;
  const diffMP =
    contadoMP !== ""
      ? limpiarNumero(contadoMP) - saldosBilleteras.MERCADO_PAGO
      : null;

  const totalContadoArqueo =
    limpiarNumero(contadoEfectivo) +
    limpiarNumero(contadoBanco) +
    limpiarNumero(contadoMP);
  const totalSistemaArqueo =
    saldosBilleteras.EFECTIVO +
    saldosBilleteras.BANCO +
    saldosBilleteras.MERCADO_PAGO;
  const imprimirCierre = () => {
    const nombresBilletera = {
      EFECTIVO: "Efectivo",
      BANCO: "Banco / Transferencia / Tarjeta",
      MERCADO_PAGO: "Mercado Pago",
    };
    const contados = {
      EFECTIVO: contadoEfectivo !== "" ? limpiarNumero(contadoEfectivo) : null,
      BANCO: contadoBanco !== "" ? limpiarNumero(contadoBanco) : null,
      MERCADO_PAGO: contadoMP !== "" ? limpiarNumero(contadoMP) : null,
    };
    const saldos = Object.keys(nombresBilletera).map((k) => ({
      nombre: nombresBilletera[k],
      esperado: saldosBilleteras[k],
      contado: contados[k],
      diferencia: contados[k] === null ? null : contados[k] - saldosBilleteras[k],
    }));
    const ok = abrirImpresion(
      `Cierre de caja ${fecha}`,
      htmlCierreCaja({
        taller: tallerNombre,
        fecha,
        ingresos,
        egresos,
        saldos,
        arqueo: Object.values(contados).some((v) => v !== null),
        metricas: metricasMes,
      }),
    );
    if (!ok) setErrorMsg("El navegador bloqueó la ventana de impresión. Permitila e intentá de nuevo.");
  };

  const hayAlgunContado =
    contadoEfectivo !== "" || contadoBanco !== "" || contadoMP !== "";

  return (
    <div className="min-h-screen bg-stone-100 text-stone-900 pb-10">
      <AdminNavbar />

      <main className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 space-y-4">
        {notif && (
          <div className="bg-emerald-100 border-l-4 border-emerald-600 text-emerald-900 px-4 py-2.5 rounded-r-lg flex items-center justify-between text-xs font-extrabold">
            <span>{notif}</span>
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          </div>
        )}

        {errorMsg && (
          <div className="bg-red-100 border-l-4 border-red-600 text-red-900 px-4 py-2.5 rounded-r-lg flex items-center gap-2 text-xs font-extrabold">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="bg-white border border-stone-300 rounded-xl p-4 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-black text-stone-900 tracking-tight">
              Caja Diaria, Billeteras y Arqueo
            </h2>
            <p className="text-xs text-stone-600 font-medium">
              Efectivo, Banco y Mercado Pago al día, transferencias internas y
              cierre con arqueo.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <div className="flex items-center gap-1.5 bg-stone-50 border border-stone-300 rounded-lg px-2.5 py-1.5">
              <Calendar className="w-3.5 h-3.5 text-stone-500" />
              <input
                type="date"
                value={fecha}
                onChange={(e) => setFecha(e.target.value)}
                className="font-mono font-bold text-stone-900 bg-transparent focus:outline-none"
              />
            </div>

            <button
              type="button"
              onClick={() => setModalTransfOpen(true)}
              className="bg-stone-900 hover:bg-stone-800 text-white font-extrabold px-3 py-2 rounded-lg flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeftRight className="w-3.5 h-3.5 text-amber-400" />
              TRANSFERIR
            </button>

            <button
              type="button"
              onClick={() => setArqueoAbierto((v) => !v)}
              className="bg-amber-500 hover:bg-amber-400 border border-stone-900 text-stone-950 font-extrabold px-3 py-2 rounded-lg flex items-center gap-1.5 cursor-pointer"
            >
              <Calculator className="w-3.5 h-3.5" />
              ARQUEO
            </button>

            <button
              type="button"
              onClick={imprimirCierre}
              disabled={loading}
              title="Imprime el resumen del día: ingresos, gastos, saldos por billetera y arqueo"
              className="bg-white hover:bg-stone-100 border border-stone-400 text-stone-900 font-extrabold px-3 py-2 rounded-lg flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            >
              <Printer className="w-3.5 h-3.5" />
              IMPRIMIR CIERRE
            </button>

            <button
              type="button"
              onClick={() => setModalGastoOpen(true)}
              className="bg-red-600 hover:bg-red-500 text-white font-extrabold px-3.5 py-2 rounded-lg flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              GASTO
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="bg-stone-900 text-white border border-stone-800 rounded-xl p-4 flex items-center justify-between shadow-xs">
            <div>
              <span className="text-[10px] font-extrabold uppercase text-amber-400 block">
                Billetera · Efectivo
              </span>
              <p className="text-xl font-mono font-black mt-0.5">
                ${saldosBilleteras.EFECTIVO.toLocaleString("es-AR")}
              </p>
            </div>
            <Wallet className="w-6 h-6 text-amber-400 shrink-0" />
          </div>

          <div className="bg-white border border-stone-300 rounded-xl p-4 flex items-center justify-between shadow-xs">
            <div>
              <span className="text-[10px] font-extrabold uppercase text-stone-500 block">
                Billetera · Banco / Transferencia
              </span>
              <p className="text-xl font-mono font-black text-stone-900 mt-0.5">
                ${saldosBilleteras.BANCO.toLocaleString("es-AR")}
              </p>
            </div>
            <Landmark className="w-6 h-6 text-stone-700 shrink-0" />
          </div>

          <div className="bg-white border border-stone-300 rounded-xl p-4 flex items-center justify-between shadow-xs">
            <div>
              <span className="text-[10px] font-extrabold uppercase text-stone-500 block">
                Billetera · Mercado Pago
              </span>
              <p className="text-xl font-mono font-black text-stone-900 mt-0.5">
                ${saldosBilleteras.MERCADO_PAGO.toLocaleString("es-AR")}
              </p>
            </div>
            <Smartphone className="w-6 h-6 text-sky-700 shrink-0" />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="bg-white border border-stone-300 rounded-xl p-4 shadow-xs">
            <div className="flex items-center justify-between text-emerald-700 mb-1">
              <span className="text-[11px] font-black uppercase">
                Ingresos del Día
              </span>
              <TrendingUp className="w-4 h-4" />
            </div>
            <p className="text-xl font-black text-emerald-700 font-mono">
              ${totalIngresosDia.toLocaleString("es-AR")}
            </p>
            <p className="text-[11px] text-stone-500 mt-0.5">
              {ingresos.length} cobro(s) / seña(s)
            </p>
          </div>

          <div className="bg-white border border-stone-300 rounded-xl p-4 shadow-xs">
            <div className="flex items-center justify-between text-red-600 mb-1">
              <span className="text-[11px] font-black uppercase">
                Gastos del Día
              </span>
              <TrendingDown className="w-4 h-4" />
            </div>
            <p className="text-xl font-black text-red-600 font-mono">
              -${totalEgresosDia.toLocaleString("es-AR")}
            </p>
            <p className="text-[11px] text-stone-500 mt-0.5">
              {egresos.length} egreso(s) registrado(s)
            </p>
          </div>

          <div className="bg-white border border-stone-300 rounded-xl p-4 shadow-xs">
            <div className="flex items-center justify-between text-stone-800 mb-1">
              <span className="text-[11px] font-black uppercase">
                Balance Neto Día
              </span>
              <DollarSign className="w-4 h-4" />
            </div>
            <p
              className={`text-xl font-black font-mono ${
                balanceNetoDia >= 0 ? "text-stone-900" : "text-red-600"
              }`}
            >
              ${balanceNetoDia.toLocaleString("es-AR")}
            </p>
            <p className="text-[11px] text-stone-500 mt-0.5">
              Ingresos menos gastos
            </p>
          </div>
        </div>

        {arqueoAbierto && (
          <div className="bg-white border-2 border-stone-900 rounded-xl p-4 shadow-sm space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-stone-900 uppercase">
                Arqueo de Caja · {fecha}
              </h3>
              <button
                type="button"
                onClick={() => setArqueoAbierto(false)}
                className="text-stone-500 hover:text-stone-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div className="bg-stone-50 border border-stone-200 rounded-lg p-3 space-y-1.5">
                <span className="font-black text-stone-800 block">
                  Efectivo (Sistema: $
                  {saldosBilleteras.EFECTIVO.toLocaleString("es-AR")})
                </span>
                <input
                  type="text"
                  value={contadoEfectivo}
                  onChange={(e) => setContadoEfectivo(e.target.value)}
                  placeholder="Monto contado..."
                  className="w-full bg-white border border-stone-300 rounded-lg px-2.5 py-1.5 font-mono font-bold"
                />
                {diffEfectivo !== null && (
                  <p
                    className={`font-mono font-black ${
                      diffEfectivo === 0 ? "text-emerald-700" : "text-amber-800"
                    }`}
                  >
                    Diferencia: ${diffEfectivo.toLocaleString("es-AR")}
                  </p>
                )}
              </div>

              <div className="bg-stone-50 border border-stone-200 rounded-lg p-3 space-y-1.5">
                <span className="font-black text-stone-800 block">
                  Banco (Sistema: $
                  {saldosBilleteras.BANCO.toLocaleString("es-AR")})
                </span>
                <input
                  type="text"
                  value={contadoBanco}
                  onChange={(e) => setContadoBanco(e.target.value)}
                  placeholder="Saldo bancario..."
                  className="w-full bg-white border border-stone-300 rounded-lg px-2.5 py-1.5 font-mono font-bold"
                />
                {diffBanco !== null && (
                  <p
                    className={`font-mono font-black ${
                      diffBanco === 0 ? "text-emerald-700" : "text-amber-800"
                    }`}
                  >
                    Diferencia: ${diffBanco.toLocaleString("es-AR")}
                  </p>
                )}
              </div>

              <div className="bg-stone-50 border border-stone-200 rounded-lg p-3 space-y-1.5">
                <span className="font-black text-stone-800 block">
                  Mercado Pago (Sistema: $
                  {saldosBilleteras.MERCADO_PAGO.toLocaleString("es-AR")})
                </span>
                <input
                  type="text"
                  value={contadoMP}
                  onChange={(e) => setContadoMP(e.target.value)}
                  placeholder="Saldo en MP..."
                  className="w-full bg-white border border-stone-300 rounded-lg px-2.5 py-1.5 font-mono font-bold"
                />
                {diffMP !== null && (
                  <p
                    className={`font-mono font-black ${
                      diffMP === 0 ? "text-emerald-700" : "text-amber-800"
                    }`}
                  >
                    Diferencia: ${diffMP.toLocaleString("es-AR")}
                  </p>
                )}
              </div>
            </div>

            {hayAlgunContado && (
              <div className="bg-stone-100 border border-stone-200 rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 font-mono font-bold">
                <span>
                  Sistema: ${totalSistemaArqueo.toLocaleString("es-AR")} ·
                  Contado: ${totalContadoArqueo.toLocaleString("es-AR")}
                </span>
                <span
                  className={
                    totalContadoArqueo - totalSistemaArqueo === 0
                      ? "text-emerald-700 font-black"
                      : "text-amber-900 font-black"
                  }
                >
                  Dif. total: $
                  {(totalContadoArqueo - totalSistemaArqueo).toLocaleString(
                    "es-AR",
                  )}
                </span>
              </div>
            )}
          </div>
        )}

        {transferencias.length > 0 && (
          <div className="bg-white border border-stone-300 rounded-xl p-3.5 shadow-xs text-xs space-y-2">
            <h3 className="font-black text-stone-800 uppercase text-[11px]">
              Transferencias entre billeteras ({transferencias.length})
            </h3>
            <div className="divide-y divide-stone-200">
              {transferencias.map((t) => (
                <div
                  key={t.id}
                  className="py-2 flex items-center justify-between gap-2"
                >
                  <div>
                    <span className="font-extrabold text-stone-900">
                      {t.origen.replace(/_/g, " ")} →{" "}
                      {t.destino.replace(/_/g, " ")}
                    </span>
                    {t.nota && (
                      <span className="text-stone-500 ml-2">· {t.nota}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span className="font-mono font-black text-stone-900">
                      ${Number(t.monto || 0).toLocaleString("es-AR")}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleEliminarTransferencia(t.id)}
                      className="text-stone-400 hover:text-red-600 cursor-pointer"
                      title="Quitar transferencia"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {metricasMes && (
          <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 text-xs">
            <div className="flex items-center gap-2 text-amber-900 font-black uppercase mb-2.5">
              <BarChart3 className="w-4 h-4" />
              <span>Acumulado del Mes ({metricasMes.mes})</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div>
                <span className="text-[11px] text-stone-600 block">
                  Cobrado Mes
                </span>
                <strong className="text-sm font-mono font-black text-emerald-800">
                  $
                  {Number(metricasMes.total_ingresos || 0).toLocaleString(
                    "es-AR",
                  )}
                </strong>
              </div>
              <div>
                <span className="text-[11px] text-stone-600 block">
                  Gastos Mes
                </span>
                <strong className="text-sm font-mono font-black text-red-700">
                  -$
                  {Number(metricasMes.total_egresos || 0).toLocaleString(
                    "es-AR",
                  )}
                </strong>
              </div>
              <div>
                <span className="text-[11px] text-stone-600 block">
                  Balance Neto Mes
                </span>
                <strong className="text-sm font-mono font-black text-stone-900">
                  $
                  {Number(metricasMes.balance_neto || 0).toLocaleString(
                    "es-AR",
                  )}
                </strong>
              </div>
              <div>
                <span className="text-[11px] text-stone-600 block">
                  Órdenes Mes
                </span>
                <strong className="text-sm font-mono font-black text-stone-900">
                  {metricasMes.cant_ordenes || 0}
                </strong>
              </div>
              <div>
                <span className="text-[11px] text-stone-600 block">
                  Ticket Promedio
                </span>
                <strong className="text-sm font-mono font-black text-stone-900">
                  $
                  {Number(metricasMes.ticket_promedio || 0).toLocaleString(
                    "es-AR",
                  )}
                </strong>
              </div>
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
          <div className="bg-white border border-stone-300 rounded-xl overflow-hidden shadow-xs">
            <div className="bg-emerald-50 border-b border-stone-300 px-4 py-2.5 flex justify-between items-center">
              <h3 className="font-black text-emerald-950 uppercase">
                Ingresos / Señas y Cobros del Día
              </h3>
              <span className="font-mono font-black text-emerald-800">
                ${totalIngresosDia.toLocaleString("es-AR")}
              </span>
            </div>

            {loading ? (
              <div className="p-6 text-center font-bold text-stone-500">
                <Cargando />
              </div>
            ) : ingresos.length === 0 ? (
              <div className="p-6 text-center text-stone-500">
                No se registraron cobros o señas en esta fecha.
              </div>
            ) : (
              <div className="divide-y divide-stone-200">
                {ingresos.map((pago) => (
                  <div
                    key={pago.id}
                    className="px-4 py-2.5 flex items-center justify-between"
                  >
                    <div>
                      <p className="font-extrabold text-stone-900">
                        {pago.orden_id
                          ? pago.patente
                            ? `Patente ${pago.patente}`
                            : `Orden #${pago.orden_id}`
                          : pago.patente
                            ? `Orden rápida · ${pago.patente}`
                            : "Venta de mostrador"}
                        {pago.cliente_nombre ? ` — ${pago.cliente_nombre}` : ""}
                      </p>
                      <p className="text-[11px] text-stone-500 font-semibold">
                        {pago.metodo_pago}
                        {pago.notas ? ` · ${pago.notas}` : ""}
                      </p>
                    </div>
                    <span className="font-mono font-black text-emerald-700">
                      +${Number(pago.monto || 0).toLocaleString("es-AR")}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="bg-white border border-stone-300 rounded-xl overflow-hidden shadow-xs">
            <div className="bg-red-50 border-b border-stone-300 px-4 py-2.5 flex justify-between items-center">
              <h3 className="font-black text-red-950 uppercase">
                Egresos / Gastos del Día
              </h3>
              <span className="font-mono font-black text-red-700">
                -${totalEgresosDia.toLocaleString("es-AR")}
              </span>
            </div>

            {loading ? (
              <div className="p-6 text-center font-bold text-stone-500">
                <Cargando />
              </div>
            ) : egresos.length === 0 ? (
              <div className="p-6 text-center text-stone-500">
                No se registraron gastos en esta fecha.
              </div>
            ) : (
              <div className="divide-y divide-stone-200">
                {egresos.map((gasto) => (
                  <div
                    key={gasto.id}
                    className="px-4 py-2.5 flex items-center justify-between"
                  >
                    <div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-stone-200 text-stone-800">
                          {gasto.categoria}
                        </span>
                        <p className="font-extrabold text-stone-900">
                          {gasto.concepto}
                        </p>
                      </div>
                      <p className="text-[11px] text-stone-500 font-semibold mt-0.5">
                        {gasto.metodo_pago}
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono font-black text-red-600">
                        -${Number(gasto.monto || 0).toLocaleString("es-AR")}
                      </span>
                      <button
                        onClick={() => handleEliminarGasto(gasto.id)}
                        title="Eliminar gasto"
                        className="text-stone-400 hover:text-red-600 p-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </main>

      {modalTransfOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white border-2 border-stone-300 rounded-2xl max-w-md w-full p-5 shadow-2xl relative">
            <button
              onClick={() => setModalTransfOpen(false)}
              className="absolute right-4 top-4 text-stone-500 hover:text-stone-900 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <h3 className="text-base font-black text-stone-900 mb-3">
              Transferencia entre Billeteras
            </h3>
            <form
              onSubmit={handleCrearTransferencia}
              className="space-y-3 text-xs"
            >
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Origen
                  </label>
                  <select
                    value={transfForm.origen}
                    onChange={(e) =>
                      setTransfForm({ ...transfForm, origen: e.target.value })
                    }
                    className="w-full border border-stone-300 rounded-lg px-2.5 py-2 font-bold bg-white"
                  >
                    <option value="EFECTIVO">Efectivo</option>
                    <option value="BANCO">Banco</option>
                    <option value="MERCADO_PAGO">Mercado Pago</option>
                  </select>
                </div>
                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Destino
                  </label>
                  <select
                    value={transfForm.destino}
                    onChange={(e) =>
                      setTransfForm({ ...transfForm, destino: e.target.value })
                    }
                    className="w-full border border-stone-300 rounded-lg px-2.5 py-2 font-bold bg-white"
                  >
                    <option value="BANCO">Banco</option>
                    <option value="EFECTIVO">Efectivo</option>
                    <option value="MERCADO_PAGO">Mercado Pago</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-extrabold text-stone-700 mb-1">
                  Monto ($) *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej: 25000 o 25.000"
                  value={transfForm.monto}
                  onChange={(e) =>
                    setTransfForm({ ...transfForm, monto: e.target.value })
                  }
                  className="w-full border border-stone-300 rounded-lg px-3 py-2 font-mono font-bold text-sm"
                />
              </div>

              <div>
                <label className="block font-extrabold text-stone-700 mb-1">
                  Nota (opcional)
                </label>
                <input
                  type="text"
                  placeholder="Ej: Depósito bancario / Retiro MP"
                  value={transfForm.nota}
                  onChange={(e) =>
                    setTransfForm({ ...transfForm, nota: e.target.value })
                  }
                  className="w-full border border-stone-300 rounded-lg px-3 py-2"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalTransfOpen(false)}
                  className="px-3.5 py-2 rounded-lg border border-stone-300 font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="bg-stone-900 hover:bg-stone-800 text-white font-extrabold px-4 py-2 rounded-lg cursor-pointer"
                >
                  Registrar Transferencia
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {modalGastoOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white border-2 border-stone-300 rounded-2xl max-w-md w-full p-6 shadow-2xl relative">
            <button
              onClick={() => setModalGastoOpen(false)}
              className="absolute right-4 top-4 text-stone-500 hover:text-stone-900 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <h3 className="text-lg font-extrabold text-stone-900 mb-4">
              Registrar Egreso / Gasto de Taller
            </h3>
            <form onSubmit={handleCrearGasto} className="space-y-3 text-sm">
              <div>
                <label className="block font-bold text-stone-700 mb-1">
                  Concepto / Detalle *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej: Compra de desengrasante y trapos"
                  value={gastoForm.concepto}
                  onChange={(e) =>
                    setGastoForm({ ...gastoForm, concepto: e.target.value })
                  }
                  className="w-full border-2 border-stone-300 rounded-xl px-3 py-2 font-semibold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-stone-700 mb-1">
                    Categoría
                  </label>
                  <select
                    value={gastoForm.categoria}
                    onChange={(e) =>
                      setGastoForm({ ...gastoForm, categoria: e.target.value })
                    }
                    className="w-full border-2 border-stone-300 rounded-xl px-3 py-2 font-semibold"
                  >
                    <option value="INSUMOS">Insumos</option>
                    <option value="REPUESTOS">Repuestos</option>
                    <option value="SERVICIOS">
                      Servicios (Luz, Agua, Internet)
                    </option>
                    <option value="SUELDOS">Sueldos / Adelantos</option>
                    <option value="VARIOS">Varios</option>
                  </select>
                </div>

                <div>
                  <label className="block font-bold text-stone-700 mb-1">
                    Billetera / Medio
                  </label>
                  <select
                    value={gastoForm.metodo_pago}
                    onChange={(e) =>
                      setGastoForm({
                        ...gastoForm,
                        metodo_pago: e.target.value,
                      })
                    }
                    className="w-full border-2 border-stone-300 rounded-xl px-3 py-2 font-semibold"
                  >
                    <option value="EFECTIVO">Efectivo</option>
                    <option value="TRANSFERENCIA">Banco / Transferencia</option>
                    <option value="MERCADO_PAGO">Mercado Pago</option>
                    <option value="TARJETA">Tarjeta</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block font-bold text-stone-700 mb-1">
                  Monto ($) *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej: 16800 o 16.800"
                  value={gastoForm.monto}
                  onChange={(e) =>
                    setGastoForm({ ...gastoForm, monto: e.target.value })
                  }
                  className="w-full border-2 border-stone-300 rounded-xl px-3 py-2 font-mono font-bold text-base"
                />
              </div>

              <div className="pt-3 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalGastoOpen(false)}
                  className="px-4 py-2 rounded-xl border border-stone-300 font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingGasto}
                  className="bg-red-600 hover:bg-red-500 text-white font-extrabold px-5 py-2.5 rounded-xl flex items-center gap-1.5 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {savingGasto ? "Guardando..." : "Guardar Gasto"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
