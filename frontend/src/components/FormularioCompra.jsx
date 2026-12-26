import { redondear3 } from "../lib/granel";
import { useState, useEffect } from "react";
import { apiFetch } from "../api/client";
import { hoyISO } from "../lib/vencimientos";
import AvisoCodigo from "./AvisoCodigo";
import { Link } from "react-router-dom";
import { Barcode, Plus } from "lucide-react";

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
  const rawAlt = item?.codigos_alternativos ?? item?.codigo_barras ?? item?.codigos_barra ?? "";
  const alternativos = Array.isArray(rawAlt) ? rawAlt : String(rawAlt).split(/[,\n;|]+/);
  return Array.from(new Set([item?.codigo, ...alternativos].map((c) => String(c || "").trim()).filter(Boolean)));
}

// Formulario para registrar una compra a un proveedor. Se usa en la ficha del proveedor
// (proveedorFijoId) y en la pantalla de Compras (donde se elige el proveedor).
export default function FormularioCompra({ proveedores, proveedorFijoId = null, proveedorInicialId = null, stockItems, onStockChange, onRecargarStock, onRegistrada, onAviso, onError }) {
  const [compraForm, setCompraForm] = useState({
    stock_item_id: null,
    codigo: "",
    proveedor_id: proveedorFijoId ? String(proveedorFijoId) : (proveedorInicialId ? String(proveedorInicialId) : ""),
    fecha_vencimiento: "",
    descripcion: "",
    cantidad: 1,
    costo_unitario: "",
    condicion: "CONTADO", // CONTADO | CTA_CTE
    sumar_stock: true,
  });


  const [sugLista, setSugLista] = useState([]);
  const [sugAbierta, setSugAbierta] = useState(false);
  const proveedorId = compraForm.proveedor_id;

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
    const prov = proveedores.find((p) => String(p.id) === String(proveedorId));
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
  }, [compraForm.descripcion, proveedorId, compraForm.stock_item_id, proveedores, sugAbierta]);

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


  const handleRegistrarCompra = async (e) => {
    e.preventDefault();
    const cant = redondear3(limpiarNumero(compraForm.cantidad)) > 0 ? redondear3(limpiarNumero(compraForm.cantidad)) : 1;
    const unit = limpiarNumero(compraForm.costo_unitario);
    const total = cant * unit;
    if (!compraForm.descripcion.trim() || total <= 0) {
      onError("Completá la descripción y un costo unitario mayor a 0.");
      return;
    }

    const provObj = proveedores.find(
      (p) => String(p.id) === String(proveedorId),
    );
    const nuevaCompra = {
      id: Date.now(),
      fecha: hoyISO(),
      stock_item_id: compraForm.stock_item_id || undefined,
      codigo: compraForm.codigo.trim() || undefined,
      proveedor_id: proveedorId || null,
      proveedor_nombre: provObj?.nombre || "Proveedor general",
      descripcion: compraForm.descripcion.trim(),
      cantidad: cant,
      costo_unitario: unit,
      total,
      condicion: compraForm.condicion,
      sumar_stock: Boolean(compraForm.sumar_stock),
      fecha_vencimiento: compraForm.condicion === "CTA_CTE" && compraForm.fecha_vencimiento ? compraForm.fecha_vencimiento : undefined,
    };

    try {
      onError(null);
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

      onRegistrada?.({ compra: nuevaCompra, proveedor: provObj || null, total });

      setCompraForm({
        stock_item_id: null,
        codigo: "",
        proveedor_id: compraForm.proveedor_id,
        fecha_vencimiento: "",
        descripcion: "",
        cantidad: 1,
        costo_unitario: "",
        condicion: compraForm.condicion,
        sumar_stock: compraForm.sumar_stock,
      });
      if (avisoCaja) onError(avisoCaja);
      else onAviso?.("Compra registrada.");
      onRecargarStock?.();
    } catch (err) {
      onError(err.message || "No se pudo registrar la compra.");
    }
  };


  return (
    <>
      <datalist id="sugerencias-stock-compra">
        {stockItems.map((s) => (
          <option key={s.id} value={s.nombre} label={s.codigo ? `[${s.codigo}] ${s.nombre}` : s.nombre} />
        ))}
      </datalist>
            <form
        onSubmit={handleRegistrarCompra}
        className="bg-white border border-stone-300 rounded-xl p-4 shadow-xs space-y-3 self-start text-xs"
      >
        <h3 className="text-sm font-black text-stone-900">
          Nueva Compra a Proveedor
        </h3>
        {proveedorFijoId ? (
          <p className="font-bold text-stone-700">Proveedor: <span className="font-black">{proveedores.find((p) => String(p.id) === String(proveedorFijoId))?.nombre}</span></p>
        ) : (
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
            {proveedores.length === 0 && (
              <p className="text-[11px] font-semibold text-amber-800 mt-1">
                Todavía no cargaste proveedores. <Link to="/admin/proveedores" className="underline font-black">Cargalos en Proveedores</Link>.
              </p>
            )}
          </div>
        )}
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
              list="sugerencias-stock-compra"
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
        <AvisoCodigo
          codigo={compraForm.codigo}
          items={stockItems}
          onRecargar={onRecargarStock}
          onAsociado={(item) => {
            onStockChange((prev) => prev.map((x) => (x.id === item.id ? item : x)));
            setCompraForm((prev) => ({
              ...prev,
              stock_item_id: item.id,
              codigo: item.codigo || prev.codigo,
              descripcion: item.marca ? `${item.nombre} (${item.marca})` : item.nombre,
              costo_unitario: String(Number(item.precio_costo || 0)),
            }));
          }}
        />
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
        {compraForm.condicion === "CTA_CTE" && (
          <div>
            <label className="block font-extrabold text-stone-700 mb-1">
              Vence el <span className="font-semibold text-stone-500">(opcional)</span>
            </label>
            <input
              type="date"
              aria-label="Fecha de vencimiento"
              value={compraForm.fecha_vencimiento}
              onChange={(e) => setCompraForm({ ...compraForm, fecha_vencimiento: e.target.value })}
              className="w-full bg-stone-50 border border-stone-300 rounded-lg px-2.5 py-2 font-mono"
            />
            <p className="mt-1 text-[10px] font-semibold text-stone-500">Sirve para avisarte qué compras vencen esta semana.</p>
          </div>
        )}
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
    </>
  );
}
