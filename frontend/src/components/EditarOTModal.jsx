import { useEffect, useState } from "react";
import { X, Plus, Trash2 } from "lucide-react";
import { apiFetch } from "../api/client";
import { textoFaltantes } from "../lib/avisoStock";

const VACIA = { stock_item_id: null, codigo: "", descripcion: "", cantidad: "1", costo_unitario: "0", precio_unitario: "0" };
const num = (v) => Number(String(v).replace(",", ".")) || 0;

// Edita una orden ya creada. El stock se ajusta solo en el servidor al guardar.
export default function EditarOTModal({ orden, onClose, onGuardada }) {
  const [falla, setFalla] = useState(orden?.falla_declarada || "");
  const [diagnostico, setDiagnostico] = useState(orden?.diagnostico_tecnico || "");
  const [km, setKm] = useState(String(orden?.kilometraje_ingreso ?? ""));
  const [manoObra, setManoObra] = useState(String(Number(orden?.total_mano_obra || 0)));
  const [filas, setFilas] = useState(() =>
    (Array.isArray(orden?.repuestos) ? orden.repuestos : []).map((r) => ({
      stock_item_id: r.stock_item_id || null,
      codigo: r.codigo || "",
      descripcion: r.descripcion || "",
      cantidad: String(Number(r.cantidad || 1)),
      costo_unitario: String(Number(r.costo_unitario || 0)),
      precio_unitario: String(Number(r.precio_unitario || 0)),
    })),
  );
  const [catalogo, setCatalogo] = useState([]);
  const [error, setError] = useState(null);
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    let vivo = true;
    apiFetch("/gestion/stock")
      .then((r) => vivo && setCatalogo(r.data || []))
      .catch(() => {});
    return () => {
      vivo = false;
    };
  }, []);

  const total = num(manoObra) + filas.reduce((a, f) => a + num(f.cantidad) * num(f.precio_unitario), 0);

  const cambiar = (i, campo, valor) =>
    setFilas((prev) =>
      prev.map((f, k) => {
        if (k !== i) return f;
        const nueva = { ...f, [campo]: valor };
        if (campo === "descripcion") {
          // Si lo escrito es exactamente un artículo del stock, se completa con sus datos.
          const it = catalogo.find((c) => String(c.nombre).toLowerCase() === String(valor).trim().toLowerCase());
          if (it) {
            nueva.stock_item_id = it.id;
            nueva.codigo = it.codigo || "";
            nueva.precio_unitario = String(Number(it.precio_venta || 0));
            nueva.costo_unitario = String(Number(it.precio_costo || 0));
          }
        }
        return nueva;
      }),
    );

  const guardar = async (e) => {
    e.preventDefault();
    setError(null);
    if (falla.trim().length < 4) return setError("Contá qué hay que hacer (mínimo 4 letras).");
    if (filas.some((f) => f.descripcion.trim().length < 2)) return setError("Todos los renglones necesitan una descripción.");
    setGuardando(true);
    try {
      const res = await apiFetch(`/ordenes/${orden.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          falla_declarada: falla.trim(),
          diagnostico_tecnico: diagnostico.trim() || null,
          kilometraje_ingreso: Math.round(num(km)),
          total_mano_obra: num(manoObra),
          repuestos: filas.map((f) => ({
            stock_item_id: f.stock_item_id || undefined,
            codigo: f.codigo.trim() || undefined,
            descripcion: f.descripcion.trim(),
            cantidad: num(f.cantidad) || 1,
            costo_unitario: num(f.costo_unitario),
            precio_unitario: num(f.precio_unitario),
          })),
        }),
      });
      const aviso = textoFaltantes(res?.data?.faltantes);
      if (aviso) window.alert(aviso);
      onGuardada?.(res.data);
    } catch (err) {
      setError(err.message || "No se pudo guardar.");
    } finally {
      setGuardando(false);
    }
  };

  const input = "w-full border border-stone-300 rounded-lg px-2.5 py-2 text-xs font-semibold focus:border-stone-900 outline-none";

  return (
    <div className="fixed inset-0 z-[60] bg-black/60 flex items-center justify-center p-4" role="dialog" aria-label="Editar orden">
      <form onSubmit={guardar} className="bg-white border-2 border-stone-300 rounded-2xl max-w-2xl w-full p-5 shadow-2xl relative space-y-3 max-h-[92vh] overflow-y-auto text-xs">
        <button type="button" onClick={onClose} aria-label="Cerrar" className="absolute right-4 top-4 text-stone-500 hover:text-stone-900 cursor-pointer">
          <X className="w-5 h-5" />
        </button>
        <h3 className="text-base font-black text-stone-900">Editar O.T. #{orden.id} · {orden.patente}</h3>
        <p className="text-stone-600 font-semibold">Al guardar, el stock se ajusta solo: se devuelve lo que sacás y se descuenta lo que agregás.</p>

        <label className="block font-extrabold text-stone-700">
          Qué hay que hacer
          <textarea aria-label="Qué hay que hacer" rows={2} value={falla} onChange={(e) => setFalla(e.target.value)} className={`${input} mt-1`} />
        </label>
        <label className="block font-extrabold text-stone-700">
          Diagnóstico (opcional)
          <textarea aria-label="Diagnóstico" rows={2} value={diagnostico} onChange={(e) => setDiagnostico(e.target.value)} className={`${input} mt-1`} />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block font-extrabold text-stone-700">
            Kilometraje
            <input aria-label="Kilometraje" inputMode="numeric" value={km} onChange={(e) => setKm(e.target.value)} className={`${input} mt-1`} />
          </label>
          <label className="block font-extrabold text-stone-700">
            Mano de obra ($)
            <input aria-label="Mano de obra" inputMode="decimal" value={manoObra} onChange={(e) => setManoObra(e.target.value)} className={`${input} mt-1`} />
          </label>
        </div>

        <div className="border border-stone-200 rounded-xl">
          <div className="bg-stone-100 px-3 py-2 font-black text-stone-800 border-b border-stone-200 flex justify-between items-center">
            Repuestos e insumos
            <button type="button" onClick={() => setFilas((p) => [...p, { ...VACIA }])} className="flex items-center gap-1 text-[11px] font-black bg-stone-900 text-white rounded-lg px-2.5 py-1 cursor-pointer">
              <Plus className="w-3.5 h-3.5" /> Agregar renglón
            </button>
          </div>
          <datalist id="catalogo-editar-ot">
            {catalogo.map((c) => (
              <option key={c.id} value={c.nombre} />
            ))}
          </datalist>
          {filas.length === 0 && <p className="p-3 text-stone-500 font-semibold">Sin repuestos. Usá «Agregar renglón» para sumar uno.</p>}
          <div className="divide-y divide-stone-100">
            {filas.map((f, i) => (
              <div key={i} className="p-2 grid grid-cols-12 gap-2 items-end">
                <label className="col-span-12 sm:col-span-5 font-bold text-stone-600">
                  Descripción
                  <input aria-label={`Descripción ${i + 1}`} list="catalogo-editar-ot" value={f.descripcion} onChange={(e) => cambiar(i, "descripcion", e.target.value)} className={`${input} mt-0.5`} />
                </label>
                <label className="col-span-4 sm:col-span-2 font-bold text-stone-600">
                  Cant.
                  <input aria-label={`Cantidad ${i + 1}`} inputMode="decimal" value={f.cantidad} onChange={(e) => cambiar(i, "cantidad", e.target.value)} className={`${input} mt-0.5`} />
                </label>
                <label className="col-span-4 sm:col-span-2 font-bold text-stone-600">
                  Costo
                  <input aria-label={`Costo ${i + 1}`} inputMode="decimal" value={f.costo_unitario} onChange={(e) => cambiar(i, "costo_unitario", e.target.value)} className={`${input} mt-0.5`} />
                </label>
                <label className="col-span-3 sm:col-span-2 font-bold text-stone-600">
                  Precio
                  <input aria-label={`Precio ${i + 1}`} inputMode="decimal" value={f.precio_unitario} onChange={(e) => cambiar(i, "precio_unitario", e.target.value)} className={`${input} mt-0.5`} />
                </label>
                <button type="button" aria-label={`Quitar renglón ${i + 1}`} onClick={() => setFilas((p) => p.filter((_, k) => k !== i))} className="col-span-1 pb-2 text-red-600 cursor-pointer">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="flex justify-between items-center font-black text-stone-900 text-sm">
          <span>Nuevo total</span>
          <span>${total.toLocaleString("es-AR", { maximumFractionDigits: 2 })}</span>
        </div>
        {error && <p role="alert" className="text-xs font-bold text-red-700 bg-red-50 border border-red-300 rounded-lg px-3 py-2">{error}</p>}
        <div className="flex gap-2 justify-end">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg border border-stone-300 font-black text-stone-700 cursor-pointer">Cancelar</button>
          <button type="submit" disabled={guardando} className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-600 text-stone-950 font-black cursor-pointer disabled:opacity-60">
            {guardando ? "Guardando..." : "Guardar cambios"}
          </button>
        </div>
      </form>
    </div>
  );
}
