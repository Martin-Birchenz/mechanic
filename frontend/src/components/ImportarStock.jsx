import { useState, useMemo, useRef } from "react";
import { apiFetch } from "../api/client";
import { analizarHoja, sugerirColumnasStock, extraerStock } from "../lib/lista-excel";
import { Upload, AlertCircle, CheckCircle2, X } from "lucide-react";

const LOTE = 200;
const pesos = (n) => `$${Number(n || 0).toLocaleString("es-AR", { maximumFractionDigits: 2 })}`;
const CAMPOS = [
  ["precio_venta", "Precio de venta"],
  ["precio_costo", "Costo"],
  ["stock_actual", "Cantidad en stock"],
  ["stock_minimo", "Stock mínimo"],
  ["nombre", "Nombre"],
  ["marca", "Marca"],
];

export default function ImportarStock({ items, onListo, onCerrar }) {
  const [archivo, setArchivo] = useState(null);
  const [error, setError] = useState(null);
  const [leyendo, setLeyendo] = useState(false);
  const [mapa, setMapa] = useState({});
  const [tipoDefecto, setTipoDefecto] = useState("");
  const [ivaVenta, setIvaVenta] = useState("");
  const [ivaCosto, setIvaCosto] = useState("");
  const [actualizar, setActualizar] = useState({});
  const [progreso, setProgreso] = useState(null);
  const [resultado, setResultado] = useState(null);
  const entrada = useRef(null);

  const elegirArchivo = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setError(null); setResultado(null); setArchivo(null); setLeyendo(true);
    try {
      if (f.size > 25 * 1024 * 1024) throw new Error("El archivo es demasiado grande (máximo 25 MB).");
      const XLSX = await import("@e965/xlsx");
      const wb = XLSX.read(await f.arrayBuffer(), { type: "array" });
      const hoja = wb.Sheets[wb.SheetNames[0]];
      if (!hoja) throw new Error("El archivo no tiene hojas.");
      const filas = XLSX.utils.sheet_to_json(hoja, { header: 1, defval: "", raw: true });
      const analisis = analizarHoja(filas);
      if (!analisis.ok) throw new Error(analisis.motivo);
      setArchivo({ nombre: f.name, filas, analisis });
      setMapa(sugerirColumnasStock(analisis.columnas));
      setIvaVenta(""); setIvaCosto(""); setActualizar({});
    } catch (err) {
      setError(err.message || "No se pudo leer el archivo.");
    } finally {
      setLeyendo(false);
      if (entrada.current) entrada.current.value = "";
    }
  };

  const factor = (v) => (v === "NO" ? 1.21 : 1);
  const extraido = useMemo(() => {
    if (!archivo || mapa.codigo == null || mapa.nombre == null || !tipoDefecto) return null;
    return extraerStock(archivo.filas, archivo.analisis.filaTitulos, mapa, { tipoPorDefecto: tipoDefecto, factorVenta: factor(ivaVenta), factorCosto: factor(ivaCosto) });
  }, [archivo, mapa, tipoDefecto, ivaVenta, ivaCosto]);

  const existentes = useMemo(() => new Map(items.map((i) => [String(i.codigo || "").trim().toLowerCase(), i])), [items]);
  const clasif = useMemo(() => {
    if (!extraido) return null;
    const nuevos = []; const yaEstan = [];
    for (const it of extraido.items) (existentes.has(it.codigo.toLowerCase()) ? yaEstan : nuevos).push(it);
    const cambios = yaEstan.flatMap((it) => {
      const viejo = existentes.get(it.codigo.toLowerCase());
      return it.precio_venta !== undefined && actualizar.precio_venta && Number(viejo.precio_venta) !== it.precio_venta ? [{ it, de: Number(viejo.precio_venta), a: it.precio_venta }] : [];
    });
    return { nuevos, yaEstan, cambios };
  }, [extraido, existentes, actualizar]);

  const faltaIva = (mapa.precio_venta != null && ivaVenta === "") || (mapa.precio_costo != null && ivaCosto === "");
  const marcados = CAMPOS.filter(([k]) => actualizar[k]).map(([, t]) => t.toLowerCase());
  const listo = !!extraido && extraido.items.length > 0 && !faltaIva && !progreso;

  const importar = async () => {
    const total = extraido.items.length;
    const textoAct = clasif.yaEstan.length === 0 ? "" : marcados.length ? ` De los ${clasif.yaEstan.length} que ya existen se va a actualizar: ${marcados.join(", ")}.` : ` Los ${clasif.yaEstan.length} que ya existen quedan igual.`;
    if (!window.confirm(`Vas a crear ${clasif.nuevos.length} artículos nuevos.${textoAct} ¿Confirmás?`)) return;
    setError(null); setResultado(null);
    setProgreso({ hechas: 0, total });
    let creados = 0; let actualizados = 0; let sinCambios = 0; const omitidos = [];
    try {
      for (let i = 0; i < total; i += LOTE) {
        const r = await apiFetch("/gestion/stock/importar", {
          method: "POST",
          body: JSON.stringify({ items: extraido.items.slice(i, i + LOTE), actualizar }),
        });
        creados += r.data?.creados ?? 0; actualizados += r.data?.actualizados ?? 0; sinCambios += r.data?.sin_cambios ?? 0; omitidos.push(...(r.data?.omitidos || []));
        setProgreso({ hechas: Math.min(i + LOTE, total), total });
      }
      await apiFetch("/gestion/stock/importar/fin", { method: "POST", body: JSON.stringify({ creados, actualizados, campos: marcados.join(", ") }) });
      setResultado({ creados, actualizados, sinCambios, omitidos });
      setArchivo(null);
      onListo?.();
    } catch (err) {
      setError(`${err.message || "Falló la carga."} Se guardaron los lotes anteriores (${creados} nuevos hasta ahora). Podés volver a subir el mismo archivo: los que ya se cargaron no se duplican.`);
      onListo?.();
    } finally {
      setProgreso(null);
    }
  };

  const colSelect = (clave, etiqueta, obligatoria = false) => (
    <label className="text-[11px] font-extrabold text-stone-600 block">
      {etiqueta}
      <select aria-label={etiqueta} value={mapa[clave] ?? ""} onChange={(e) => setMapa({ ...mapa, [clave]: e.target.value === "" ? null : Number(e.target.value) })} className="mt-0.5 w-full border border-stone-300 rounded-lg px-2 py-2 text-xs font-semibold bg-white">
        <option value="">{obligatoria ? "Elegí una columna..." : "No tiene"}</option>
        {archivo.analisis.columnas.map((c) => <option key={c.idx} value={c.idx}>{c.label} (ej: {c.ejemplo})</option>)}
      </select>
    </label>
  );
  const radioIva = (nombre, valor, set, etiqueta) => (
    <fieldset className="flex flex-wrap items-center gap-4 text-xs font-bold">
      <legend className="sr-only">{etiqueta}</legend>
      <span className="text-stone-700">{etiqueta}</span>
      <label className="inline-flex items-center gap-1.5 cursor-pointer"><input type="radio" name={nombre} checked={valor === "SI"} onChange={() => set("SI")} /> Sí, ya lo incluye</label>
      <label className="inline-flex items-center gap-1.5 cursor-pointer"><input type="radio" name={nombre} checked={valor === "NO"} onChange={() => set("NO")} /> No, hay que sumarle 21%</label>
    </fieldset>
  );

  return (
    <div className="fixed inset-0 bg-stone-900/60 flex items-start justify-center p-4 z-50 overflow-y-auto" role="dialog" aria-label="Importar stock desde Excel">
      <div className="bg-white rounded-xl max-w-3xl w-full p-4 space-y-3 my-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-black">Importar stock desde Excel</h2>
            <p className="text-xs text-stone-500 font-semibold">Crea los artículos nuevos y, si querés, actualiza los que ya tenés (se reconocen por el código). Antes de guardar te muestro qué entendí.</p>
          </div>
          <button type="button" aria-label="Cerrar" onClick={onCerrar} className="cursor-pointer"><X className="w-4 h-4" /></button>
        </div>

        {error && <div role="alert" className="bg-red-50 border border-red-300 text-red-800 rounded-lg px-3 py-2 text-xs font-bold flex items-start gap-2"><AlertCircle className="w-4 h-4 shrink-0 mt-0.5" /> {error}</div>}
        {resultado && <div role="status" className="bg-emerald-50 border border-emerald-300 text-emerald-900 rounded-lg px-3 py-2 text-xs font-bold flex items-center gap-2"><CheckCircle2 className="w-4 h-4" /> Listo: {resultado.creados} artículos nuevos y {resultado.actualizados} actualizados.{resultado.sinCambios > 0 && ` ${resultado.sinCambios} ya existían y no se tocaron (marcá qué campos actualizar si querés pisarlos).`}</div>}
        {resultado?.omitidos?.length > 0 && (
          <div role="alert" className="bg-amber-50 border border-amber-300 text-amber-900 rounded-lg px-3 py-2 text-xs space-y-1">
            <p className="font-black">{resultado.omitidos.length} código(s) no se cargaron porque ya son de otro artículo:</p>
            <ul className="list-disc pl-4 font-semibold max-h-40 overflow-y-auto">
              {resultado.omitidos.slice(0, 50).map((o, i) => <li key={i}><span className="font-mono">{o.codigo}</span>: {o.motivo}</li>)}
            </ul>
            {resultado.omitidos.length > 50 && <p>Y {resultado.omitidos.length - 50} más.</p>}
          </div>
        )}

        <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-stone-900 text-amber-400 font-extrabold text-xs cursor-pointer">
          <Upload className="w-3.5 h-3.5" /> {leyendo ? "Leyendo..." : "Elegir archivo (.xls, .xlsx o .csv)"}
          <input ref={entrada} aria-label="Archivo del stock" type="file" accept=".xls,.xlsx,.csv" onChange={elegirArchivo} disabled={leyendo || !!progreso} className="sr-only" />
        </label>

        {archivo && (
          <div className="space-y-3">
            <p className="text-xs font-bold text-stone-700">Archivo: {archivo.nombre} · {archivo.filas.length.toLocaleString("es-AR")} filas leídas</p>
            <div className="grid gap-3 sm:grid-cols-2">
              {colSelect("codigo", "Columna del código", true)}
              {colSelect("codigos_alternativos", "Columna de barras o EAN (si es distinto del código)")}
              {colSelect("nombre", "Columna del nombre", true)}
              {colSelect("marca", "Columna de la marca")}
              {colSelect("tipo", "Columna del tipo (repuesto, aceite, mano de obra)")}
              {colSelect("stock_actual", "Columna de la cantidad en stock")}
              {colSelect("stock_minimo", "Columna del stock mínimo")}
              {colSelect("precio_venta", "Columna del precio de venta")}
              {colSelect("precio_costo", "Columna del costo")}
              <label className="text-[11px] font-extrabold text-stone-600 block">
                Tipo de los artículos {mapa.tipo != null ? "(si la celda está vacía)" : "nuevos"}
                <select aria-label="Tipo de los artículos" value={tipoDefecto} onChange={(e) => setTipoDefecto(e.target.value)} className="mt-0.5 w-full border border-stone-300 rounded-lg px-2 py-2 text-xs font-semibold bg-white">
                  <option value="">Elegí uno...</option>
                  <option value="REPUESTO">Repuesto</option>
                  <option value="LUBRICANTE">Lubricante</option>
                  <option value="MANO_DE_OBRA">Mano de obra</option>
                </select>
              </label>
            </div>
            {mapa.precio_venta != null && radioIva("iva-venta", ivaVenta, setIvaVenta, "¿El precio de venta del archivo ya incluye IVA?")}
            {mapa.precio_costo != null && radioIva("iva-costo", ivaCosto, setIvaCosto, "¿El costo del archivo ya incluye IVA?")}

            <fieldset className="border border-stone-200 rounded-lg p-3 space-y-1.5">
              <legend className="px-1 text-xs font-black">Si el artículo ya existe en tu stock, ¿qué actualizo?</legend>
              <p className="text-[11px] font-semibold text-stone-500">Si no tildás nada, los que ya existen quedan igual y solo se crean los nuevos.</p>
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                {CAMPOS.map(([k, t]) => (
                  <label key={k} className="inline-flex items-center gap-1.5 text-xs font-bold cursor-pointer">
                    <input type="checkbox" checked={!!actualizar[k]} onChange={(e) => setActualizar({ ...actualizar, [k]: e.target.checked })} /> {t}
                  </label>
                ))}
              </div>
              {actualizar.stock_actual && <p className="text-[11px] font-extrabold text-red-700">Cuidado: esto reemplaza la cantidad que tenés ahora por la del archivo.</p>}
            </fieldset>

            {clasif && (
              <div className="border border-stone-200 rounded-lg p-3 space-y-2 bg-stone-50">
                <p className="text-xs font-black">Esto es lo que entendí:</p>
                <ul className="text-xs font-semibold space-y-0.5">
                  <li><span className="font-black">{clasif.nuevos.length.toLocaleString("es-AR")}</span> artículos nuevos para crear</li>
                  <li><span className="font-black">{clasif.yaEstan.length.toLocaleString("es-AR")}</span> ya existen en tu stock{marcados.length ? ` (se actualiza: ${marcados.join(", ")})` : " (quedan igual)"}</li>
                  {extraido.descartadas.length > 0 && <li className="text-amber-800">{extraido.descartadas.length} se saltean ({[...new Set(extraido.descartadas.map((d) => d.motivo))].join(", ")})</li>}
                  {extraido.avisos.repetidos > 0 && <li className="text-amber-800">{extraido.avisos.repetidos} códigos repetidos en el archivo (queda el último)</li>}
                  {extraido.avisos.negativos > 0 && <li className="text-amber-800">{extraido.avisos.negativos} valores negativos se cargan como 0</li>}
                  {extraido.avisos.invalidos > 0 && <li className="text-amber-800">{extraido.avisos.invalidos} valores no son números y se ignoran</li>}
                </ul>
                {clasif.cambios.length > 0 && (
                  <div className="text-[11px] font-semibold">
                    <p className="font-black">Cambios de precio de venta (primeros 5 de {clasif.cambios.length}):</p>
                    {clasif.cambios.slice(0, 5).map(({ it, de, a }) => <p key={it.codigo}>{it.nombre}: {pesos(de)} → {pesos(a)}</p>)}
                  </div>
                )}
                {clasif.nuevos.length > 0 && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-[11px]">
                      <thead className="text-stone-500 font-black"><tr><th className="text-left p-1">Código</th><th className="text-left p-1">Nombre</th><th className="text-left p-1">Marca</th><th className="text-right p-1">Stock</th><th className="text-right p-1">Venta</th></tr></thead>
                      <tbody>{clasif.nuevos.slice(0, 5).map((l) => <tr key={l.codigo} className="border-t border-stone-200"><td className="p-1 font-mono">{l.codigo}</td><td className="p-1">{l.nombre}</td><td className="p-1">{l.marca || "—"}</td><td className="p-1 text-right">{l.stock_actual ?? 0}</td><td className="p-1 text-right font-mono">{l.precio_venta !== undefined ? pesos(l.precio_venta) : "—"}</td></tr>)}</tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {!listo && !progreso && <p className="text-[11px] font-bold text-amber-800">Para poder importar falta: {[(mapa.codigo == null || mapa.nombre == null) && "elegir código y nombre", !tipoDefecto && "elegir el tipo de artículo", faltaIva && "decir si los precios incluyen IVA"].filter(Boolean).join(", ") || "revisar que haya artículos válidos"}.</p>}
            {progreso && (
              <div role="progressbar" aria-valuenow={progreso.hechas} aria-valuemax={progreso.total} className="space-y-1">
                <div className="h-2 bg-stone-200 rounded-full overflow-hidden"><div className="h-full bg-amber-500" style={{ width: `${(progreso.hechas / progreso.total) * 100}%` }} /></div>
                <p className="text-[11px] font-bold">Cargando {progreso.hechas.toLocaleString("es-AR")} de {progreso.total.toLocaleString("es-AR")}... no cierres esta pantalla.</p>
              </div>
            )}
            <button type="button" onClick={importar} disabled={!listo} className="px-4 py-2 rounded-lg bg-amber-500 text-stone-900 font-extrabold text-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">
              Importar {extraido ? extraido.items.length.toLocaleString("es-AR") : ""} artículos
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
