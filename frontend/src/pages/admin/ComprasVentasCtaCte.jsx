import { useState, useEffect, useMemo, useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import { apiFetch } from "../../api/client";
import AdminNavbar from "../../components/AdminNavbar";
import { fechaCorta } from "../../lib/imprimir";
import {
  Truck,
  Users,
  Wallet,
  Plus,
  Search,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Barcode,
  Trash2,
} from "lucide-react";

const CTA_CTE_STORAGE_KEY = "gestorcar_ctacte_movimientos_v1";

function limpiarNumero(val) {
  if (typeof val === "number") return Number.isFinite(val) ? val : 0;
  if (!val) return 0;
  const limpio = String(val)
    .trim()
    .replace(/\s+/g, "")
    .replace(/\.(?=\d{3}(\D|$))/g, "")
    .replace(",", ".");
  const n = parseFloat(limpio);
  return Number.isNaN(n) ? 0 : n;
}

function extraerCodigosItem(item) {
  const rawAlt =
    item?.codigos_alternativos ??
    item?.codigo_barras ??
    item?.codigos_barra ??
    "";
  const alternativos = Array.isArray(rawAlt)
    ? rawAlt
    : String(rawAlt).split(/[,\n;|]+/);
  return Array.from(
    new Set(
      [item?.codigo, ...alternativos]
        .map((c) => String(c || "").trim())
        .filter(Boolean),
    ),
  );
}

export default function ComprasVentasCtaCte({ tabInicial = "COMPRAS" }) {
  const [tab, setTab] = useState(tabInicial);
  const [params] = useSearchParams();
  const proveedorDeLaFicha = params.get("proveedor"); // viene de la ficha de un proveedor
  // Con tabInicial="VENTAS" la pantalla es solo "Venta mostrador"; si no, es "Compras y cuentas".
  const soloVenta = tabInicial === "VENTAS"; // COMPRAS | PROVEEDORES | CTA_CTE | VENTAS
  const [busqueda, setBusqueda] = useState("");
  const [loading, setLoading] = useState(true);
  const [notif, setNotif] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);

  const [proveedores, setProveedores] = useState([]);
  // Sugerencias de la lista de precios del proveedor elegido (se buscan mientras se escribe).
  const [sugLista, setSugLista] = useState([]);
  const [sugAbierta, setSugAbierta] = useState(false);
  const [compras, setCompras] = useState([]);
  const [ventas, setVentas] = useState([]);
  const [stockItems, setStockItems] = useState([]);
  const [vehiculos, setVehiculos] = useState([]);

  // Estado alta Proveedor
  const [provForm, setProvForm] = useState({
    nombre: "",
    telefono: "",
    rubro: "",
    saldo_inicial: "",
  });

  // Estado alta Compra
  const [compraForm, setCompraForm] = useState({
    stock_item_id: null,
    codigo: "",
    proveedor_id: "",
    descripcion: "",
    cantidad: 1,
    costo_unitario: "",
    condicion: "CONTADO", // CONTADO | CTA_CTE
    sumar_stock: true,
  });

  // Estado alta Venta Mostrador
  const [ventaForm, setVentaForm] = useState({
    stock_item_id: null,
    codigo: "",
    cliente_nombre: "",
    patente: "",
    descripcion: "",
    cantidad: 1,
    precio_unitario: "",
    metodo_pago: "EFECTIVO",
    condicion: "CONTADO", // CONTADO | CTA_CTE
    descontar_stock: true,
  });

  // Estado movimiento Cuenta Corriente
  const [ctaCteForm, setCtaCteForm] = useState({
    tipo_entidad: "CLIENTE", // CLIENTE | PROVEEDOR
    referencia: "",
    direccion_mov: "COBRO_CLIENTE", // COBRO_CLIENTE | PAGO_PROVEEDOR
    monto: "",
    metodo_pago: "EFECTIVO",
    notas: "",
  });

  const [movimientosCtaCte, setMovimientosCtaCte] = useState([]);

  // La cuenta corriente se guarda en la base. Si este navegador todavía tenía movimientos
  // de la versión anterior (guardados solo acá), se pasan a la base una única vez.
  const cargarMovimientosCtaCte = useCallback(async () => {
    try {
      const raw = localStorage.getItem(CTA_CTE_STORAGE_KEY);
      const viejos = raw ? JSON.parse(raw) : [];
      if (Array.isArray(viejos) && viejos.length > 0) {
        await apiFetch("/gestion/cuenta-corriente/importar", {
          method: "POST",
          body: JSON.stringify({
            movimientos: viejos.map((m) => ({
              fecha: m.fecha,
              entidad: m.entidad,
              tipo: m.tipo,
              monto: m.monto,
              metodo_pago: m.metodo_pago,
              notas: m.notas,
            })),
          }),
        });
        localStorage.removeItem(CTA_CTE_STORAGE_KEY);
      }
    } catch {
      // Si no se pudo importar ahora, queda en el navegador y se reintenta la próxima vez.
    }
    try {
      const res = await apiFetch("/gestion/cuenta-corriente");
      setMovimientosCtaCte(Array.isArray(res?.data) ? res.data : []);
    } catch {
      // Se mantiene lo que había en pantalla.
    }
  }, []);

  const mostrarNotif = (texto) => {
    setNotif(texto);
    setTimeout(() => setNotif(null), 3500);
  };

  const cargarDatos = useCallback(async () => {
    try {
      setLoading(true);
      setErrorMsg(null);

      cargarMovimientosCtaCte();
      const [resProv, resCompras, resVentas, resStock, resVeh] =
        await Promise.allSettled([
          apiFetch("/gestion/proveedores"),
          apiFetch("/gestion/compras"),
          apiFetch("/gestion/ventas-mostrador"),
          apiFetch("/gestion/stock"),
          apiFetch("/gestion/vehiculos-lista"),
        ]);

      if (
        resProv.status === "fulfilled" &&
        Array.isArray(resProv.value?.data)
      ) {
        setProveedores(resProv.value.data);
        // Si se llegó desde la ficha de un proveedor, la compra ya queda a su nombre.
        if (proveedorDeLaFicha && resProv.value.data.some((p) => String(p.id) === proveedorDeLaFicha)) {
          setCompraForm((prev) => (prev.proveedor_id ? prev : { ...prev, proveedor_id: proveedorDeLaFicha }));
        }
      }
      if (
        resCompras.status === "fulfilled" &&
        Array.isArray(resCompras.value?.data)
      ) {
        setCompras(resCompras.value.data);
      }
      if (
        resVentas.status === "fulfilled" &&
        Array.isArray(resVentas.value?.data)
      ) {
        setVentas(resVentas.value.data);
      }
      if (
        resStock.status === "fulfilled" &&
        Array.isArray(resStock.value?.data)
      ) {
        setStockItems(resStock.value.data);
      }
      if (resVeh.status === "fulfilled" && Array.isArray(resVeh.value?.data)) {
        setVehiculos(resVeh.value.data);
      }
    } catch (err) {
      setErrorMsg(err.message || "Error al cargar datos del módulo.");
    } finally {
      setLoading(false);
    }
  }, [cargarMovimientosCtaCte, proveedorDeLaFicha]);

  useEffect(() => {
    cargarDatos();
  }, [cargarDatos]);

  const buscarItemPorCodigo = (codigoStr) => {
    const target = String(codigoStr || "")
      .trim()
      .toLowerCase();
    if (!target) return null;
    return (
      stockItems.find((it) =>
        extraerCodigosItem(it).some((c) => c.toLowerCase() === target),
      ) || null
    );
  };

  useEffect(() => {
    const texto = String(compraForm.descripcion || "").trim();
    if (!sugAbierta || texto.length < 3 || compraForm.stock_item_id) return undefined;
    const prov = proveedores.find((p) => String(p.id) === String(compraForm.proveedor_id));
    const params = new URLSearchParams({ q: texto, limit: "8" });
    if (prov?.nombre) params.set("proveedor", prov.nombre);
    let vigente = true;
    const t = setTimeout(async () => {
      try {
        const res = await apiFetch(`/gestion/lista-precios?${params.toString()}`);
        if (vigente) setSugLista(Array.isArray(res?.data) ? res.data : []);
      } catch {
        if (vigente) setSugLista([]);
      }
    }, 250);
    return () => {
      vigente = false;
      clearTimeout(t);
    };
  }, [compraForm.descripcion, compraForm.proveedor_id, compraForm.stock_item_id, proveedores, sugAbierta]);

  // El costo siempre se guarda con IVA: si la lista viene sin IVA, se le suma el 21%.
  const elegirDeLista = (l) => {
    const costo = l.iva_incluido === false ? l.precio * 1.21 : l.precio;
    const existente = stockItems.find((it) =>
      extraerCodigosItem(it).some((c) => l.codigo && c.toLowerCase() === String(l.codigo).toLowerCase()),
    );
    setCompraForm((prev) => ({
      ...prev,
      stock_item_id: existente ? existente.id : null,
      codigo: l.codigo || prev.codigo,
      descripcion: l.marca ? `${l.descripcion} (${l.marca})` : l.descripcion,
      costo_unitario: String(Math.round(costo * 100) / 100),
    }));
    setSugLista([]);
    setSugAbierta(false);
  };

  const handleSeleccionarStockCompra = (nombreOCodigo) => {
    const prod =
      stockItems.find(
        (s) =>
          String(s.nombre || "").toLowerCase() ===
          String(nombreOCodigo || "").toLowerCase(),
      ) || buscarItemPorCodigo(nombreOCodigo);

    if (prod) {
      const cods = extraerCodigosItem(prod);
      setCompraForm((prev) => ({
        ...prev,
        stock_item_id: prod.id,
        codigo: prod.codigo || cods[0] || prev.codigo,
        descripcion: prod.marca
          ? `${prod.nombre} (${prod.marca})`
          : prod.nombre,
        costo_unitario: String(Number(prod.precio_costo || 0)),
      }));
    } else {
      setCompraForm((prev) => ({
        ...prev,
        stock_item_id: null,
        descripcion: nombreOCodigo,
      }));
    }
  };

  const handleCodigoCompraChange = (val) => {
    const match = buscarItemPorCodigo(val);
    if (match) {
      const cods = extraerCodigosItem(match);
      setCompraForm((prev) => ({
        ...prev,
        stock_item_id: match.id,
        codigo: match.codigo || cods[0] || val,
        descripcion: match.marca
          ? `${match.nombre} (${match.marca})`
          : match.nombre,
        costo_unitario: String(Number(match.precio_costo || 0)),
      }));
    } else {
      setCompraForm((prev) => ({
        ...prev,
        stock_item_id: null,
        codigo: val,
      }));
    }
  };

  const handleKeyDownCodigoCompra = (e) => {
    if (e.key !== "Enter") return;
    const match = buscarItemPorCodigo(compraForm.codigo);
    if (match) {
      e.preventDefault();
      handleCodigoCompraChange(compraForm.codigo);
    }
  };

  const handleSeleccionarStockVenta = (nombreOCodigo) => {
    const prod =
      stockItems.find(
        (s) =>
          String(s.nombre || "").toLowerCase() ===
          String(nombreOCodigo || "").toLowerCase(),
      ) || buscarItemPorCodigo(nombreOCodigo);

    if (prod) {
      const cods = extraerCodigosItem(prod);
      setVentaForm((prev) => ({
        ...prev,
        stock_item_id: prod.id,
        codigo: prod.codigo || cods[0] || prev.codigo,
        descripcion: prod.marca
          ? `${prod.nombre} (${prod.marca})`
          : prod.nombre,
        precio_unitario: String(Number(prod.precio_venta || 0)),
      }));
    } else {
      setVentaForm((prev) => ({
        ...prev,
        stock_item_id: null,
        descripcion: nombreOCodigo,
      }));
    }
  };

  const handleCodigoVentaChange = (val) => {
    const match = buscarItemPorCodigo(val);
    if (match) {
      const cods = extraerCodigosItem(match);
      setVentaForm((prev) => ({
        ...prev,
        stock_item_id: match.id,
        codigo: match.codigo || cods[0] || val,
        descripcion: match.marca
          ? `${match.nombre} (${match.marca})`
          : match.nombre,
        precio_unitario: String(Number(match.precio_venta || 0)),
      }));
    } else {
      setVentaForm((prev) => ({
        ...prev,
        stock_item_id: null,
        codigo: val,
      }));
    }
  };

  const handleKeyDownCodigoVenta = (e) => {
    if (e.key !== "Enter") return;
    const match = buscarItemPorCodigo(ventaForm.codigo);
    if (match) {
      e.preventDefault();
      handleCodigoVentaChange(ventaForm.codigo);
    }
  };

  const handleCrearProveedor = async (e) => {
    e.preventDefault();
    if (!provForm.nombre.trim()) return;
    try {
      setErrorMsg(null);
      const saldoInicial = limpiarNumero(provForm.saldo_inicial);
      const payload = {
        nombre: provForm.nombre.trim(),
        telefono: provForm.telefono.trim(),
        rubro: provForm.rubro.trim(),
        saldo: saldoInicial,
      };
      try {
        const res = await apiFetch("/gestion/proveedores", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        const creado = res.data || {
          id: Date.now(),
          ...payload,
        };
        setProveedores((prev) => [creado, ...prev]);
      } catch {
        setProveedores((prev) => [{ id: Date.now(), ...payload }, ...prev]);
      }
      setProvForm({ nombre: "", telefono: "", rubro: "", saldo_inicial: "" });
      mostrarNotif("Proveedor agregado.");
    } catch (err) {
      setErrorMsg(err.message || "No se pudo guardar el proveedor.");
    }
  };

  const handleRegistrarCompra = async (e) => {
    e.preventDefault();
    const cant = Math.max(1, Math.round(limpiarNumero(compraForm.cantidad)));
    const unit = limpiarNumero(compraForm.costo_unitario);
    const total = cant * unit;
    if (!compraForm.descripcion.trim() || total <= 0) {
      setErrorMsg("Completá la descripción y un costo unitario mayor a 0.");
      return;
    }

    const provObj = proveedores.find(
      (p) => String(p.id) === String(compraForm.proveedor_id),
    );
    const nuevaCompra = {
      id: Date.now(),
      fecha: new Date().toISOString().slice(0, 10),
      stock_item_id: compraForm.stock_item_id || undefined,
      codigo: compraForm.codigo.trim() || undefined,
      proveedor_id: compraForm.proveedor_id || null,
      proveedor_nombre: provObj?.nombre || "Proveedor general",
      descripcion: compraForm.descripcion.trim(),
      cantidad: cant,
      costo_unitario: unit,
      total,
      condicion: compraForm.condicion,
      sumar_stock: Boolean(compraForm.sumar_stock),
    };

    try {
      setErrorMsg(null);
      await apiFetch("/gestion/compras", {
        method: "POST",
        body: JSON.stringify(nuevaCompra),
      });

      // Las compras de contado salen de caja. Si eso falla, la compra ya quedó guardada:
      // se avisa para registrar el gasto a mano en vez de ocultar el problema.
      let avisoCaja = null;
      if (compraForm.condicion === "CONTADO") {
        try {
          await apiFetch("/gestion/egresos", {
            method: "POST",
            body: JSON.stringify({
              concepto: `Compra: ${nuevaCompra.descripcion} (${nuevaCompra.proveedor_nombre})`,
              categoria: "REPUESTOS",
              monto: total,
              metodo_pago: "EFECTIVO",
            }),
          });
        } catch (errCaja) {
          avisoCaja = `La compra se guardó, pero no se pudo registrar el gasto en Caja (${errCaja.message}). Cargalo a mano en Caja > Gasto.`;
        }
      }

      setCompras((prev) => [nuevaCompra, ...prev]);
      if (compraForm.condicion === "CTA_CTE" && provObj) {
        setProveedores((prev) =>
          prev.map((p) =>
            String(p.id) === String(provObj.id)
              ? { ...p, saldo: Number(p.saldo || 0) + total }
              : p,
          ),
        );
      }

      setCompraForm({
        stock_item_id: null,
        codigo: "",
        proveedor_id: compraForm.proveedor_id,
        descripcion: "",
        cantidad: 1,
        costo_unitario: "",
        condicion: compraForm.condicion,
        sumar_stock: compraForm.sumar_stock,
      });
      if (avisoCaja) setErrorMsg(avisoCaja);
      else mostrarNotif("Compra registrada.");
      cargarDatos();
    } catch (err) {
      setErrorMsg(err.message || "No se pudo registrar la compra.");
    }
  };

  const handleRegistrarVenta = async (e) => {
    e.preventDefault();
    const cant = Math.max(1, Math.round(limpiarNumero(ventaForm.cantidad)));
    const unit = limpiarNumero(ventaForm.precio_unitario);
    const total = cant * unit;
    if (!ventaForm.descripcion.trim() || total <= 0) {
      setErrorMsg("Completá el producto/repuesto y un precio mayor a 0.");
      return;
    }

    const nuevaVenta = {
      id: Date.now(),
      fecha: new Date().toISOString().slice(0, 10),
      stock_item_id: ventaForm.stock_item_id || undefined,
      codigo: ventaForm.codigo.trim() || undefined,
      cliente_nombre: ventaForm.cliente_nombre.trim() || "Consumidor Final",
      patente: ventaForm.patente.trim().toUpperCase(),
      descripcion: ventaForm.descripcion.trim(),
      cantidad: cant,
      precio_unitario: unit,
      total,
      metodo_pago: ventaForm.metodo_pago,
      condicion: ventaForm.condicion,
      descontar_stock: Boolean(ventaForm.descontar_stock),
    };

    try {
      setErrorMsg(null);
      // Las ventas al contado suman a Caja solas: el servidor las lee de acá.
      await apiFetch("/gestion/ventas-mostrador", {
        method: "POST",
        body: JSON.stringify(nuevaVenta),
      });

      setVentas((prev) => [nuevaVenta, ...prev]);
      setVentaForm((prev) => ({
        ...prev,
        stock_item_id: null,
        codigo: "",
        descripcion: "",
        cantidad: 1,
        precio_unitario: "",
      }));
      mostrarNotif("Venta registrada.");
      cargarDatos();
    } catch (err) {
      setErrorMsg(err.message || "No se pudo registrar la venta.");
    }
  };

  const handleRegistrarCtaCte = async (e) => {
    e.preventDefault();
    const monto = limpiarNumero(ctaCteForm.monto);
    if (!ctaCteForm.referencia.trim() || monto <= 0) {
      setErrorMsg("Indicá cliente/proveedor y un monto mayor a 0.");
      return;
    }

    const mov = {
      id: Date.now(),
      fecha: new Date().toISOString().slice(0, 10),
      entidad: ctaCteForm.referencia.trim(),
      tipo: ctaCteForm.direccion_mov,
      monto,
      metodo_pago: ctaCteForm.metodo_pago,
      notas: ctaCteForm.notas.trim(),
    };

    try {
      setErrorMsg(null);
      if (ctaCteForm.direccion_mov === "PAGO_PROVEEDOR") {
        const prov = proveedores.find(
          (p) => p.nombre.toLowerCase() === mov.entidad.toLowerCase(),
        );
        if (!prov) {
          setErrorMsg("Elegí un proveedor que ya esté cargado en la pestaña Proveedores.");
          return;
        }
        const res = await apiFetch(`/gestion/proveedores/${prov.id}/pagos`, {
          method: "POST",
          body: JSON.stringify({
            monto,
            metodo_pago: ctaCteForm.metodo_pago,
            notas: mov.notas,
          }),
        });
        setProveedores((prev) =>
          prev.map((p) =>
            p.id === prov.id ? { ...p, saldo: res.data.saldo } : p,
          ),
        );
      }

      if (ctaCteForm.direccion_mov === "COBRO_CLIENTE") {
        await apiFetch("/gestion/cuenta-corriente", {
          method: "POST",
          body: JSON.stringify({
            entidad: mov.entidad,
            tipo: mov.tipo,
            monto,
            metodo_pago: mov.metodo_pago,
            notas: mov.notas,
          }),
        });
      }
      // El pago a proveedor ya quedó anotado por el servidor junto con el gasto de Caja.
      await cargarMovimientosCtaCte();
      setCtaCteForm((prev) => ({ ...prev, monto: "", notas: "" }));
      mostrarNotif(
        mov.tipo === "COBRO_CLIENTE"
          ? "Cobro anotado en la cuenta corriente (no se suma a la Caja; para eso cobrá desde la orden de trabajo)."
          : "Pago al proveedor registrado: bajó la deuda y se anotó el gasto en Caja.",
      );
    } catch (err) {
      setErrorMsg(err.message || "No se pudo guardar el movimiento.");
    }
  };

  const handleAnularMovimiento = async (m) => {
    if (!window.confirm(`¿Anular el movimiento de ${m.entidad} por $${Number(m.monto).toLocaleString("es-AR")}?`)) return;
    try {
      await apiFetch(`/gestion/cuenta-corriente/${m.id}`, { method: "DELETE" });
      await cargarMovimientosCtaCte();
    } catch (err) {
      setErrorMsg(err.message || "No se pudo anular el movimiento.");
    }
  };

  const saldoClientesCtaCte = useMemo(() => {
    return movimientosCtaCte.reduce((acc, m) => {
      if (m.tipo === "CARGO_CLIENTE") return acc + Number(m.monto || 0);
      if (m.tipo === "COBRO_CLIENTE") return acc - Number(m.monto || 0);
      return acc;
    }, 0);
  }, [movimientosCtaCte]);

  const resumenPorEntidad = useMemo(() => {
    const mapa = new Map();

    for (const m of movimientosCtaCte) {
      const nombre = String(m.entidad || "").trim();
      if (!nombre) continue;
      const key = nombre.toLowerCase();
      const actual = mapa.get(key) || {
        entidad: nombre,
        rol: m.tipo === "PAGO_PROVEEDOR" ? "PROVEEDOR" : "CLIENTE",
        saldo: 0,
        movimientos: 0,
      };

      const monto = Number(m.monto || 0);
      if (m.tipo === "CARGO_CLIENTE") {
        actual.saldo += monto;
        actual.rol = "CLIENTE";
      } else if (m.tipo === "COBRO_CLIENTE") {
        actual.saldo -= monto;
        actual.rol = "CLIENTE";
      } else if (m.tipo === "PAGO_PROVEEDOR") {
        actual.saldo -= monto;
        actual.rol = "PROVEEDOR";
      }
      actual.movimientos += 1;
      mapa.set(key, actual);
    }

    return Array.from(mapa.values()).sort(
      (a, b) => Math.abs(b.saldo) - Math.abs(a.saldo),
    );
  }, [movimientosCtaCte]);

  const totalCompras = useMemo(
    () => compras.reduce((acc, c) => acc + Number(c.total || 0), 0),
    [compras],
  );
  const totalVentas = useMemo(
    () => ventas.reduce((acc, v) => acc + Number(v.total || 0), 0),
    [ventas],
  );
  const saldoProveedores = useMemo(
    () => proveedores.reduce((acc, p) => acc + Number(p.saldo || 0), 0),
    [proveedores],
  );

  const q = busqueda.trim().toLowerCase();
  const comprasFiltradas = compras.filter(
    (c) =>
      !q ||
      String(c.codigo || "")
        .toLowerCase()
        .includes(q) ||
      String(c.descripcion || "")
        .toLowerCase()
        .includes(q) ||
      String(c.proveedor_nombre || "")
        .toLowerCase()
        .includes(q),
  );
  const proveedoresFiltrados = proveedores.filter(
    (p) =>
      !q ||
      String(p.nombre || "")
        .toLowerCase()
        .includes(q) ||
      String(p.rubro || "")
        .toLowerCase()
        .includes(q),
  );
  const ventasFiltradas = ventas.filter(
    (v) =>
      !q ||
      String(v.codigo || "")
        .toLowerCase()
        .includes(q) ||
      String(v.descripcion || "")
        .toLowerCase()
        .includes(q) ||
      String(v.cliente_nombre || "")
        .toLowerCase()
        .includes(q) ||
      String(v.patente || "")
        .toLowerCase()
        .includes(q),
  );
  const movimientosCtaCteFiltrados = movimientosCtaCte.filter(
    (m) =>
      !q ||
      String(m.entidad || "")
        .toLowerCase()
        .includes(q) ||
      String(m.tipo || "")
        .toLowerCase()
        .includes(q) ||
      String(m.notas || "")
        .toLowerCase()
        .includes(q),
  );
  const resumenEntidadesFiltrado = resumenPorEntidad.filter(
    (r) =>
      !q ||
      String(r.entidad || "")
        .toLowerCase()
        .includes(q) ||
      String(r.rol || "")
        .toLowerCase()
        .includes(q),
  );

  return (
    <div className="min-h-screen bg-stone-100 text-stone-900 pb-10">
      <AdminNavbar />

      <main className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 space-y-4">
        {notif && (
          <div className="bg-emerald-100 border-l-4 border-emerald-600 text-emerald-900 px-4 py-2.5 rounded-r-lg flex items-center gap-2 text-xs font-extrabold shadow-xs">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notif}</span>
          </div>
        )}

        {errorMsg && (
          <div className="bg-red-100 border-l-4 border-red-600 text-red-900 px-4 py-2.5 rounded-r-lg flex items-center gap-2 text-xs font-extrabold shadow-xs">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Cabecera + KPIs compactos */}
        <div className="bg-white border border-stone-300 rounded-xl p-4 shadow-xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-black text-stone-900 tracking-tight">
                {soloVenta
                  ? "Venta mostrador"
                  : "Compras, Proveedores y Cuenta Corriente"}
              </h2>
              <p className="text-xs text-stone-600 font-medium">
                {soloVenta
                  ? "Ventas sueltas de la tienda, sin orden de trabajo. Se descuenta del stock y se puede dejar a cuenta corriente."
                  : "Compras a proveedores y saldos en cuenta corriente de clientes y proveedores."}
              </p>
            </div>

            <button
              type="button"
              onClick={cargarDatos}
              className="inline-flex items-center gap-1.5 bg-stone-100 hover:bg-stone-200 border border-stone-300 px-3 py-2 rounded-lg text-xs font-extrabold cursor-pointer self-start sm:self-auto"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Actualizar
            </button>
          </div>

          {soloVenta ? (
            <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="bg-stone-100 border border-stone-200 rounded-lg px-3 py-2">
              <span className="text-[10px] font-extrabold uppercase text-stone-500 block">
                Ventas sueltas
              </span>
              <span className="font-mono font-black text-sm text-emerald-800">
                ${totalVentas.toLocaleString("es-AR")}
              </span>
            </div>
            </div>
          ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="bg-stone-100 border border-stone-200 rounded-lg px-3 py-2">
              <span className="text-[10px] font-extrabold uppercase text-stone-500 block">
                Compras registradas
              </span>
              <span className="font-mono font-black text-sm text-stone-900">
                ${totalCompras.toLocaleString("es-AR")}
              </span>
            </div>
            <div className="bg-stone-100 border border-stone-200 rounded-lg px-3 py-2">
              <span className="text-[10px] font-extrabold uppercase text-stone-500 block">
                Saldo Cta. Cte. clientes
              </span>
              <span className="font-mono font-black text-sm text-amber-900">
                ${saldoClientesCtaCte.toLocaleString("es-AR")}
              </span>
            </div>
            <div className="bg-stone-100 border border-stone-200 rounded-lg px-3 py-2">
              <span className="text-[10px] font-extrabold uppercase text-stone-500 block">
                Saldo a proveedores
              </span>
              <span className="font-mono font-black text-sm text-red-700">
                ${saldoProveedores.toLocaleString("es-AR")}
              </span>
            </div>
          </div>
          )}
        </div>

        {/* Pestañas + buscador */}
        <div className="bg-white border border-stone-300 rounded-xl p-3 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap gap-1.5">
            {(soloVenta
              ? []
              : [
                  { id: "COMPRAS", label: "Compras", icon: Truck },
                  { id: "PROVEEDORES", label: "Proveedores", icon: Users },
                  { id: "CTA_CTE", label: "Cuenta Corriente", icon: Wallet },
                ]
            ).map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`px-3 py-1.5 rounded-lg font-extrabold border inline-flex items-center gap-1.5 cursor-pointer ${
                    tab === item.id
                      ? "bg-stone-900 text-white border-stone-900"
                      : "bg-stone-50 text-stone-700 border-stone-300 hover:bg-stone-100"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {item.label}
                </button>
              );
            })}
          </div>

          <div className="relative md:w-64">
            <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-2" />
            <input
              type="text"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Buscar código, nombre o entidad..."
              className="w-full bg-stone-50 border border-stone-300 rounded-lg pl-8 pr-3 py-1.5 font-semibold focus:outline-none focus:border-stone-900"
            />
          </div>
        </div>

        <datalist id="sugerencias-stock">
          {stockItems.map((s) => (
            <option
              key={s.id}
              value={s.nombre}
              label={s.codigo ? `[${s.codigo}] ${s.nombre}` : s.nombre}
            />
          ))}
        </datalist>

        {loading ? (
          <p className="text-center font-bold text-stone-500 py-8 text-xs">
            Cargando información...
          </p>
        ) : tab === "COMPRAS" ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
            <form
              onSubmit={handleRegistrarCompra}
              className="lg:col-span-4 bg-white border border-stone-300 rounded-xl p-4 shadow-xs space-y-3 self-start"
            >
              <h3 className="text-sm font-black text-stone-900">
                Nueva Compra a Proveedor
              </h3>
              <div>
                <label className="block font-extrabold text-stone-700 mb-1">
                  Proveedor
                </label>
                <select
                  value={compraForm.proveedor_id}
                  onChange={(e) =>
                    setCompraForm({
                      ...compraForm,
                      proveedor_id: e.target.value,
                    })
                  }
                  className="w-full bg-stone-50 border border-stone-300 rounded-lg px-2.5 py-2 font-semibold"
                >
                  <option value="">Proveedor general / sin asignar</option>
                  {proveedores.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nombre}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-12 gap-2">
                <div className="col-span-5">
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Código / Barras
                  </label>
                  <div className="relative">
                    <Barcode className="w-3.5 h-3.5 text-stone-400 absolute left-2 top-2.5" />
                    <input
                      type="text"
                      placeholder="Escanear..."
                      value={compraForm.codigo}
                      onChange={(e) => handleCodigoCompraChange(e.target.value)}
                      onKeyDown={handleKeyDownCodigoCompra}
                      className="w-full bg-stone-50 border border-stone-300 rounded-lg pl-7 pr-2 py-2 font-mono font-bold"
                    />
                  </div>
                </div>
                <div className="col-span-7">
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Repuesto / Insumo *
                  </label>
                  <input
                    type="text"
                    required
                    list="sugerencias-stock"
                    placeholder="Ej: Filtro aceite 5W30"
                    value={compraForm.descripcion}
                    onChange={(e) => {
                      setSugAbierta(true);
                      handleSeleccionarStockCompra(e.target.value);
                    }}
                    onBlur={() => setTimeout(() => setSugAbierta(false), 150)}
                    className="w-full bg-stone-50 border border-stone-300 rounded-lg px-2.5 py-2 font-semibold"
                  />
                  {sugAbierta && !compraForm.stock_item_id && String(compraForm.descripcion || "").trim().length >= 3 && sugLista.length > 0 && (
                    <ul
                      data-testid="sugerencias-lista"
                      className="mt-1 max-h-48 overflow-auto rounded-lg border border-stone-300 bg-white shadow-sm"
                    >
                      {sugLista.map((l) => (
                        <li key={l.id}>
                          <button
                            type="button"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => elegirDeLista(l)}
                            className="w-full text-left px-2.5 py-1.5 hover:bg-amber-50 flex justify-between gap-2"
                          >
                            <span className="font-semibold truncate">
                              {l.descripcion}
                              {l.marca ? ` · ${l.marca}` : ""}
                            </span>
                            <span className="font-mono text-stone-600 shrink-0">
                              ${Math.round((l.iva_incluido === false ? l.precio * 1.21 : l.precio) * 100) / 100}
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Cantidad
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={compraForm.cantidad}
                    onChange={(e) =>
                      setCompraForm({ ...compraForm, cantidad: e.target.value })
                    }
                    className="w-full bg-stone-50 border border-stone-300 rounded-lg px-2.5 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Costo Unit. ($) * <span className="font-semibold text-stone-500">(con IVA)</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="0"
                    value={compraForm.costo_unitario}
                    onChange={(e) =>
                      setCompraForm({
                        ...compraForm,
                        costo_unitario: e.target.value,
                      })
                    }
                    className="w-full bg-stone-50 border border-stone-300 rounded-lg px-2.5 py-2 font-mono font-bold"
                  />
                  <p className="mt-1 text-[10px] font-semibold text-stone-500">Poné el precio con el IVA sumado, igual que el precio de venta. Si la factura lo trae aparte, sumale 21%.</p>
                </div>
              </div>
              <div>
                <label className="block font-extrabold text-stone-700 mb-1">
                  Condición
                </label>
                <select
                  value={compraForm.condicion}
                  onChange={(e) =>
                    setCompraForm({ ...compraForm, condicion: e.target.value })
                  }
                  className="w-full bg-stone-50 border border-stone-300 rounded-lg px-2.5 py-2 font-bold"
                >
                  <option value="CONTADO">Contado (impacta en egresos)</option>
                  <option value="CTA_CTE">Cuenta Corriente proveedor</option>
                </select>
              </div>
              <label className="inline-flex items-center gap-2 font-bold text-stone-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={compraForm.sumar_stock}
                  onChange={(e) =>
                    setCompraForm({
                      ...compraForm,
                      sumar_stock: e.target.checked,
                    })
                  }
                  className="rounded border-stone-300"
                />
                <span>Sumar cantidad al stock si existe en catálogo</span>
              </label>
              <button
                type="submit"
                className="w-full bg-amber-600 hover:bg-amber-500 text-white font-extrabold py-2.5 rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                REGISTRAR COMPRA
              </button>
            </form>

            <div className="lg:col-span-8 bg-white border border-stone-300 rounded-xl p-4 shadow-xs">
              <h3 className="text-sm font-black text-stone-900 mb-3">
                Historial de Compras ({comprasFiltradas.length})
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-stone-200 text-stone-800 text-[11px] uppercase font-black border-b border-stone-300">
                      <th className="py-2 px-3">Fecha</th>
                      <th className="py-2 px-3">Proveedor</th>
                      <th className="py-2 px-3">Detalle</th>
                      <th className="py-2 px-3 text-center">Cant.</th>
                      <th className="py-2 px-3">Condición</th>
                      <th className="py-2 px-3 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200">
                    {comprasFiltradas.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="py-6 text-center text-stone-500 font-semibold"
                        >
                          Sin compras registradas.
                        </td>
                      </tr>
                    ) : (
                      comprasFiltradas.map((c) => (
                        <tr key={c.id} className="hover:bg-stone-50">
                          <td className="py-2 px-3 font-mono">{fechaCorta(c.fecha)}</td>
                          <td className="py-2 px-3 font-bold">
                            {c.proveedor_nombre}
                          </td>
                          <td className="py-2 px-3 font-semibold">
                            {c.codigo ? (
                              <span className="font-mono text-[11px] bg-stone-100 border border-stone-200 px-1.5 py-0.5 rounded mr-1.5">
                                {c.codigo}
                              </span>
                            ) : null}
                            {c.descripcion}
                          </td>
                          <td className="py-2 px-3 text-center font-mono">
                            {c.cantidad}
                          </td>
                          <td className="py-2 px-3">
                            <span className="text-[10px] font-black uppercase bg-stone-200 px-2 py-0.5 rounded">
                              {c.condicion}
                            </span>
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-black">
                            ${Number(c.total || 0).toLocaleString("es-AR")}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : tab === "PROVEEDORES" ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
            <form
              onSubmit={handleCrearProveedor}
              className="lg:col-span-4 bg-white border border-stone-300 rounded-xl p-4 shadow-xs space-y-3 self-start"
            >
              <h3 className="text-sm font-black text-stone-900">
                Nuevo Proveedor
              </h3>
              <div>
                <label className="block font-extrabold text-stone-700 mb-1">
                  Nombre / Casa de Repuestos *
                </label>
                <input
                  type="text"
                  required
                  value={provForm.nombre}
                  onChange={(e) =>
                    setProvForm({ ...provForm, nombre: e.target.value })
                  }
                  className="w-full bg-stone-50 border border-stone-300 rounded-lg px-2.5 py-2 font-semibold"
                />
              </div>
              <div>
                <label className="block font-extrabold text-stone-700 mb-1">
                  Teléfono / WhatsApp
                </label>
                <input
                  type="text"
                  value={provForm.telefono}
                  onChange={(e) =>
                    setProvForm({ ...provForm, telefono: e.target.value })
                  }
                  className="w-full bg-stone-50 border border-stone-300 rounded-lg px-2.5 py-2 font-mono"
                />
              </div>
              <div>
                <label className="block font-extrabold text-stone-700 mb-1">
                  Rubro
                </label>
                <input
                  type="text"
                  placeholder="Ej: Lubricantes, Encendido, Frenos"
                  value={provForm.rubro}
                  onChange={(e) =>
                    setProvForm({ ...provForm, rubro: e.target.value })
                  }
                  className="w-full bg-stone-50 border border-stone-300 rounded-lg px-2.5 py-2 font-semibold"
                />
              </div>
              <div>
                <label className="block font-extrabold text-stone-700 mb-1">
                  Saldo Inicial ($)
                </label>
                <input
                  type="text"
                  placeholder="0"
                  value={provForm.saldo_inicial}
                  onChange={(e) =>
                    setProvForm({ ...provForm, saldo_inicial: e.target.value })
                  }
                  className="w-full bg-stone-50 border border-stone-300 rounded-lg px-2.5 py-2 font-mono"
                />
              </div>
              <button
                type="submit"
                className="w-full bg-stone-900 hover:bg-stone-800 text-white font-extrabold py-2.5 rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                GUARDAR PROVEEDOR
              </button>
            </form>

            <div className="lg:col-span-8 bg-white border border-stone-300 rounded-xl p-4 shadow-xs">
              <h3 className="text-sm font-black text-stone-900 mb-3">
                Proveedores ({proveedoresFiltrados.length})
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-stone-200 text-stone-800 text-[11px] uppercase font-black border-b border-stone-300">
                      <th className="py-2 px-3">Proveedor</th>
                      <th className="py-2 px-3">Rubro</th>
                      <th className="py-2 px-3">Teléfono</th>
                      <th className="py-2 px-3 text-right">Saldo Cta. Cte.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200">
                    {proveedoresFiltrados.length === 0 ? (
                      <tr>
                        <td
                          colSpan={4}
                          className="py-6 text-center text-stone-500 font-semibold"
                        >
                          Sin proveedores cargados.
                        </td>
                      </tr>
                    ) : (
                      proveedoresFiltrados.map((p) => (
                        <tr key={p.id} className="hover:bg-stone-50">
                          <td className="py-2 px-3 font-extrabold">
                            {p.nombre}
                          </td>
                          <td className="py-2 px-3 text-stone-600">
                            {p.rubro || "-"}
                          </td>
                          <td className="py-2 px-3 font-mono">
                            {p.telefono || "-"}
                          </td>
                          <td className="py-2 px-3 text-right font-mono font-black">
                            ${Number(p.saldo || 0).toLocaleString("es-AR")}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : tab === "CTA_CTE" ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
            <form
              onSubmit={handleRegistrarCtaCte}
              className="lg:col-span-4 bg-white border border-stone-300 rounded-xl p-4 shadow-xs space-y-3 self-start"
            >
              <h3 className="text-sm font-black text-stone-900">
                Movimiento de Cuenta Corriente
              </h3>
              <div>
                <label className="block font-extrabold text-stone-700 mb-1">
                  Tipo de Movimiento
                </label>
                <select
                  value={ctaCteForm.direccion_mov}
                  onChange={(e) =>
                    setCtaCteForm({
                      ...ctaCteForm,
                      direccion_mov: e.target.value,
                    })
                  }
                  className="w-full bg-stone-50 border border-stone-300 rounded-lg px-2.5 py-2 font-bold"
                >
                  <option value="COBRO_CLIENTE">
                    Cobro de Cliente (baja su deuda; no suma a Caja)
                  </option>
                  <option value="PAGO_PROVEEDOR">
                    Pago a Proveedor (egresa de caja)
                  </option>
                </select>
              </div>
              <div>
                <label className="block font-extrabold text-stone-700 mb-1">
                  Cliente o Proveedor *
                </label>
                <input
                  type="text"
                  required
                  list="lista-entidades-ctacte"
                  placeholder="Escribí o elegí..."
                  value={ctaCteForm.referencia}
                  onChange={(e) =>
                    setCtaCteForm({ ...ctaCteForm, referencia: e.target.value })
                  }
                  className="w-full bg-stone-50 border border-stone-300 rounded-lg px-2.5 py-2 font-semibold"
                />
                <datalist id="lista-entidades-ctacte">
                  {proveedores.map((p) => (
                    <option key={`p-${p.id}`} value={p.nombre} />
                  ))}
                  {vehiculos.map((v) => (
                    <option key={`v-${v.id}`} value={v.cliente_nombre} />
                  ))}
                </datalist>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Monto ($) *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="0"
                    value={ctaCteForm.monto}
                    onChange={(e) =>
                      setCtaCteForm({ ...ctaCteForm, monto: e.target.value })
                    }
                    className="w-full bg-stone-50 border border-stone-300 rounded-lg px-2.5 py-2 font-mono font-bold"
                  />
                </div>
                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Medio
                  </label>
                  <select
                    value={ctaCteForm.metodo_pago}
                    onChange={(e) =>
                      setCtaCteForm({
                        ...ctaCteForm,
                        metodo_pago: e.target.value,
                      })
                    }
                    className="w-full bg-stone-50 border border-stone-300 rounded-lg px-2.5 py-2 font-bold"
                  >
                    <option value="EFECTIVO">Efectivo</option>
                    <option value="TRANSFERENCIA">Transferencia</option>
                    <option value="TARJETA">Tarjeta</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block font-extrabold text-stone-700 mb-1">
                  Observaciones
                </label>
                <input
                  type="text"
                  placeholder="Ej: Pago parcial factura / saldo"
                  value={ctaCteForm.notas}
                  onChange={(e) =>
                    setCtaCteForm({ ...ctaCteForm, notas: e.target.value })
                  }
                  className="w-full bg-stone-50 border border-stone-300 rounded-lg px-2.5 py-2"
                />
              </div>
              <button
                type="submit"
                className="w-full bg-amber-600 hover:bg-amber-500 text-white font-extrabold py-2.5 rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                GUARDAR MOVIMIENTO
              </button>
            </form>

            <div className="lg:col-span-8 space-y-4">
              {/* Resumen de saldo por entidad */}
              <div className="bg-white border border-stone-300 rounded-xl p-4 shadow-xs">
                <h3 className="text-sm font-black text-stone-900 mb-3">
                  Saldo por Entidad ({resumenEntidadesFiltrado.length})
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-stone-200 text-stone-800 text-[11px] uppercase font-black border-b border-stone-300">
                        <th className="py-2 px-3">Entidad</th>
                        <th className="py-2 px-3">Tipo</th>
                        <th className="py-2 px-3 text-center">Mov.</th>
                        <th className="py-2 px-3 text-right">Saldo Neto</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-200">
                      {resumenEntidadesFiltrado.length === 0 ? (
                        <tr>
                          <td
                            colSpan={4}
                            className="py-5 text-center text-stone-500 font-semibold"
                          >
                            Sin saldos registrados por entidad.
                          </td>
                        </tr>
                      ) : (
                        resumenEntidadesFiltrado.map((r) => (
                          <tr
                            key={`${r.rol}-${r.entidad}`}
                            onClick={() =>
                              setCtaCteForm((prev) => ({
                                ...prev,
                                referencia: r.entidad,
                                direccion_mov:
                                  r.rol === "PROVEEDOR"
                                    ? "PAGO_PROVEEDOR"
                                    : "COBRO_CLIENTE",
                              }))
                            }
                            className="hover:bg-amber-50/60 cursor-pointer"
                            title="Clic para seleccionar en el formulario"
                          >
                            <td className="py-2 px-3 font-extrabold">
                              {r.entidad}
                            </td>
                            <td className="py-2 px-3">
                              <span className="text-[10px] font-black uppercase bg-stone-200 px-2 py-0.5 rounded">
                                {r.rol}
                              </span>
                            </td>
                            <td className="py-2 px-3 text-center font-mono">
                              {r.movimientos}
                            </td>
                            <td
                              className={`py-2 px-3 text-right font-mono font-black ${
                                r.saldo > 0
                                  ? "text-amber-900"
                                  : r.saldo < 0
                                    ? "text-emerald-800"
                                    : "text-stone-600"
                              }`}
                            >
                              ${Number(r.saldo || 0).toLocaleString("es-AR")}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Historial de movimientos */}
              <div className="bg-white border border-stone-300 rounded-xl p-4 shadow-xs">
                <h3 className="text-sm font-black text-stone-900 mb-3">
                  Movimientos Registrados ({movimientosCtaCteFiltrados.length})
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-stone-200 text-stone-800 text-[11px] uppercase font-black border-b border-stone-300">
                        <th className="py-2 px-3">Fecha</th>
                        <th className="py-2 px-3">Tipo</th>
                        <th className="py-2 px-3">Entidad</th>
                        <th className="py-2 px-3">Notas</th>
                        <th className="py-2 px-3 text-right">Monto</th>
                        <th className="py-2 px-3 w-8"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-200">
                      {movimientosCtaCteFiltrados.length === 0 ? (
                        <tr>
                          <td
                            colSpan={6}
                            className="py-6 text-center text-stone-500 font-semibold"
                          >
                            Sin movimientos de cuenta corriente registrados.
                          </td>
                        </tr>
                      ) : (
                        movimientosCtaCteFiltrados.map((m) => (
                          <tr key={m.id} className="hover:bg-stone-50">
                            <td className="py-2 px-3 font-mono">{fechaCorta(m.fecha)}</td>
                            <td className="py-2 px-3">
                              <span className="text-[10px] font-black uppercase bg-stone-200 px-2 py-0.5 rounded">
                                {m.tipo}
                              </span>
                            </td>
                            <td className="py-2 px-3 font-extrabold">
                              {m.entidad}
                            </td>
                            <td className="py-2 px-3 text-stone-600">
                              {m.notas || "-"}
                            </td>
                            <td className="py-2 px-3 text-right font-mono font-black">
                              ${Number(m.monto || 0).toLocaleString("es-AR")}
                            </td>
                            <td className="py-2 px-3 text-right">
                              {m.tipo !== "PAGO_PROVEEDOR" && (
                                <button
                                  type="button"
                                  onClick={() => handleAnularMovimiento(m)}
                                  className="text-stone-400 hover:text-red-600 cursor-pointer"
                                  title="Anular movimiento"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 text-xs">
            <form
              onSubmit={handleRegistrarVenta}
              className="lg:col-span-4 bg-white border border-stone-300 rounded-xl p-4 shadow-xs space-y-3 self-start"
            >
              <h3 className="text-sm font-black text-stone-900">
                Nueva venta
              </h3>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Cliente
                  </label>
                  <input
                    type="text"
                    placeholder="Consumidor Final"
                    value={ventaForm.cliente_nombre}
                    onChange={(e) =>
                      setVentaForm({
                        ...ventaForm,
                        cliente_nombre: e.target.value,
                      })
                    }
                    className="w-full bg-stone-50 border border-stone-300 rounded-lg px-2.5 py-2 font-semibold"
                  />
                </div>
                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Patente (opc.)
                  </label>
                  <input
                    type="text"
                    placeholder="AA123BB"
                    value={ventaForm.patente}
                    onChange={(e) =>
                      setVentaForm({
                        ...ventaForm,
                        patente: e.target.value.toUpperCase(),
                      })
                    }
                    className="w-full bg-stone-50 border border-stone-300 rounded-lg px-2.5 py-2 font-mono uppercase"
                  />
                </div>
              </div>
              <div className="grid grid-cols-12 gap-2">
                <div className="col-span-5">
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Código / Barras
                  </label>
                  <div className="relative">
                    <Barcode className="w-3.5 h-3.5 text-stone-400 absolute left-2 top-2.5" />
                    <input
                      type="text"
                      placeholder="Escanear..."
                      value={ventaForm.codigo}
                      onChange={(e) => handleCodigoVentaChange(e.target.value)}
                      onKeyDown={handleKeyDownCodigoVenta}
                      className="w-full bg-stone-50 border border-stone-300 rounded-lg pl-7 pr-2 py-2 font-mono font-bold"
                    />
                  </div>
                </div>
                <div className="col-span-7">
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Producto / Repuesto *
                  </label>
                  <input
                    type="text"
                    required
                    list="sugerencias-stock"
                    placeholder="Ej: Aceite sintético 1L"
                    value={ventaForm.descripcion}
                    onChange={(e) =>
                      handleSeleccionarStockVenta(e.target.value)
                    }
                    className="w-full bg-stone-50 border border-stone-300 rounded-lg px-2.5 py-2 font-semibold"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Cantidad
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={ventaForm.cantidad}
                    onChange={(e) =>
                      setVentaForm({ ...ventaForm, cantidad: e.target.value })
                    }
                    className="w-full bg-stone-50 border border-stone-300 rounded-lg px-2.5 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Precio Unit. ($) *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="0"
                    value={ventaForm.precio_unitario}
                    onChange={(e) =>
                      setVentaForm({
                        ...ventaForm,
                        precio_unitario: e.target.value,
                      })
                    }
                    className="w-full bg-stone-50 border border-stone-300 rounded-lg px-2.5 py-2 font-mono font-bold"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Medio de Pago
                  </label>
                  <select
                    value={ventaForm.metodo_pago}
                    onChange={(e) =>
                      setVentaForm({
                        ...ventaForm,
                        metodo_pago: e.target.value,
                      })
                    }
                    className="w-full bg-stone-50 border border-stone-300 rounded-lg px-2.5 py-2 font-bold"
                  >
                    <option value="EFECTIVO">Efectivo</option>
                    <option value="TRANSFERENCIA">Transferencia</option>
                    <option value="TARJETA">Tarjeta</option>
                  </select>
                </div>
                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Condición
                  </label>
                  <select
                    value={ventaForm.condicion}
                    onChange={(e) =>
                      setVentaForm({ ...ventaForm, condicion: e.target.value })
                    }
                    className="w-full bg-stone-50 border border-stone-300 rounded-lg px-2.5 py-2 font-bold"
                  >
                    <option value="CONTADO">Contado (a caja)</option>
                    <option value="CTA_CTE">Cuenta Corriente</option>
                  </select>
                </div>
              </div>
              <label className="inline-flex items-center gap-2 font-bold text-stone-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={ventaForm.descontar_stock}
                  onChange={(e) =>
                    setVentaForm({
                      ...ventaForm,
                      descontar_stock: e.target.checked,
                    })
                  }
                  className="rounded border-stone-300"
                />
                <span>Descontar cantidad del stock si existe en catálogo</span>
              </label>
              <button
                type="submit"
                className="w-full bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold py-2.5 rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                REGISTRAR VENTA
              </button>
            </form>

            <div className="lg:col-span-8 bg-white border border-stone-300 rounded-xl p-4 shadow-xs">
              <h3 className="text-sm font-black text-stone-900 mb-3">
                Ventas registradas ({ventasFiltradas.length})
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-stone-200 text-stone-800 text-[11px] uppercase font-black border-b border-stone-300">
                      <th className="py-2 px-3">Fecha</th>
                      <th className="py-2 px-3">Cliente</th>
                      <th className="py-2 px-3">Producto</th>
                      <th className="py-2 px-3 text-center">Cant.</th>
                      <th className="py-2 px-3">Pago</th>
                      <th className="py-2 px-3 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-200">
                    {ventasFiltradas.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="py-6 text-center text-stone-500 font-semibold"
                        >
                          Sin ventas registradas.
                        </td>
                      </tr>
                    ) : (
                      ventasFiltradas.map((v) => (
                        <tr key={v.id} className="hover:bg-stone-50">
                          <td className="py-2 px-3 font-mono">{fechaCorta(v.fecha)}</td>
                          <td className="py-2 px-3 font-bold">
                            {v.cliente_nombre}
                          </td>
                          <td className="py-2 px-3 font-semibold">
                            {v.codigo ? (
                              <span className="font-mono text-[11px] bg-stone-100 border border-stone-200 px-1.5 py-0.5 rounded mr-1.5">
                                {v.codigo}
                              </span>
                            ) : null}
                            {v.descripcion}
                          </td>
                          <td className="py-2 px-3 text-center font-mono">
                            {v.cantidad}
                          </td>
                          <td className="py-2 px-3">{v.metodo_pago}</td>
                          <td className="py-2 px-3 text-right font-mono font-black text-emerald-800">
                            ${Number(v.total || 0).toLocaleString("es-AR")}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
