import { useState, useMemo, useRef, useEffect } from "react";
import { apiFetch } from "../api/client";
import { analizarHoja, extraerLineas } from "../lib/lista-excel";
import { Upload, AlertCircle, CheckCircle2 } from "lucide-react";

const LOTE = 300;
const pesos = (n) => `$${Number(n || 0).toLocaleString("es-AR", { maximumFractionDigits: 2 })}`;

export default function ImportarLista({ onListo, proveedorFijo = null }) {
  const [archivo, setArchivo] = useState(null); // { nombre, filas, analisis }
  const [error, setError] = useState(null);
  const [leyendo, setLeyendo] = useState(false);
  const [proveedor, setProveedor] = useState("");
  const [agenda, setAgenda] = useState([]); // proveedores cargados en Compras
  const [proveedorId, setProveedorId] = useState(proveedorFijo ? String(proveedorFijo.id) : ""); // "" = escribir otro nombre
  const [mapa, setMapa] = useState({});
  const [marcaFija, setMarcaFija] = useState("");
  const [iva, setIva] = useState(""); // "", SI, NO
  const [progreso, setProgreso] = useState(null); // { hechas, total }
  const [resultado, setResultado] = useState(null);
  const entrada = useRef(null);

  useEffect(() => {
    let vivo = true;
    apiFetch("/gestion/proveedores").then((r) => vivo && setAgenda(r.data || [])).catch(() => {});
    return () => { vivo = false; };
  }, []);
  const elegido = proveedorFijo ? { id: proveedorFijo.id, nombre: proveedorFijo.nombre } : agenda.find((p) => String(p.id) === String(proveedorId));
  const nombreProveedor = elegido ? elegido.nombre : proveedor.trim();

  const elegirArchivo = async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setError(null); setResultado(null); setArchivo(null); setLeyendo(true);
    try {
      if (f.size > 25 * 1024 * 1024) throw new Error("El archivo es demasiado grande (máximo 25 MB).");
      const XLSX = await import("@e965/xlsx"); // se descarga recién al importar
      const wb = XLSX.read(await f.arrayBuffer(), { type: "array" });
      const hoja = wb.Sheets[wb.SheetNames[0]];
      if (!hoja) throw new Error("El archivo no tiene hojas.");
      const filas = XLSX.utils.sheet_to_json(hoja, { header: 1, defval: "", raw: true });
      const analisis = analizarHoja(filas);
      if (!analisis.ok) throw new Error(analisis.motivo);
      setArchivo({ nombre: f.name, filas, analisis });
      setMapa({ ...analisis.sugerido, precio: null });
      setProveedor((p) => p || "");
      setIva("");
    } catch (err) {
      setError(err.message || "No se pudo leer el archivo.");
    } finally {
      setLeyendo(false);
      if (entrada.current) entrada.current.value = "";
    }
  };

  const extraido = useMemo(() => {
    if (!archivo || mapa.codigo == null || mapa.descripcion == null || mapa.precio == null) return null;
    return extraerLineas(archivo.filas, archivo.analisis.filaTitulos, mapa, marcaFija);
  }, [archivo, mapa, marcaFija]);

  const listo = !!extraido && extraido.lineas.length > 0 && nombreProveedor.length >= 2 && iva !== "" && !progreso;

  const importar = async () => {
    const total = extraido.lineas.length;
    const queIva = iva === "SI" ? "ya incluyen IVA" : "NO incluyen IVA (se les suma 21% para calcular el costo)";
    if (!window.confirm(`Vas a cargar ${total.toLocaleString("es-AR")} líneas de «${nombreProveedor}». Los precios ${queIva}. ¿Confirmás?`)) return;
    setError(null); setResultado(null);
    setProgreso({ hechas: 0, total });
    try {
      for (let i = 0; i < total; i += LOTE) {
        await apiFetch("/gestion/lista-precios/importar", {
          method: "POST",
          body: JSON.stringify({ proveedor: nombreProveedor, proveedor_id: elegido ? elegido.id : undefined, iva_incluido: iva === "SI", lineas: extraido.lineas.slice(i, i + LOTE) }),
        });
        setProgreso({ hechas: Math.min(i + LOTE, total), total });
      }
      await apiFetch("/gestion/lista-precios/importar/fin", { method: "POST", body: JSON.stringify({ proveedor: nombreProveedor, total }) });
      setResultado({ total, proveedor: nombreProveedor });
      setArchivo(null);
      onListo?.();
    } catch (err) {
      setError(`${err.message || "Falló la carga."} Se alcanzaron a cargar ${progreso?.hechas ?? 0} de ${total}. Podés volver a importar el mismo archivo: no se duplica nada.`);
    } finally {
      setProgreso(null);
    }
  };

  const colSelect = (clave, etiqueta, { obligatoria = true, soloNumericas = false } = {}) => {
    const opciones = archivo.analisis.columnas.filter((c) => !soloNumericas || c.numerica);
    return (
      <label className="text-[11px] font-extrabold text-stone-600 block">
        {etiqueta}
        <select aria-label={etiqueta} value={mapa[clave] ?? ""} onChange={(e) => setMapa({ ...mapa, [clave]: e.target.value === "" ? null : Number(e.target.value) })} className="mt-0.5 w-full border border-stone-300 rounded-lg px-2 py-2 text-xs font-semibold bg-white">
          <option value="">{obligatoria ? "Elegí una columna..." : "No tiene"}</option>
          {opciones.map((c) => <option key={c.idx} value={c.idx}>{c.label} (ej: {c.ejemplo})</option>)}
        </select>
      </label>
    );
  };

  return (
    <section className="bg-white border border-stone-300 rounded-xl p-4 space-y-3" aria-label="Importar lista">
      <div>
        <h2 className="text-sm font-black">{proveedorFijo ? "Subir una lista nueva" : "Importar una lista de un proveedor"}</h2>
        <p className="text-xs text-stone-500 font-semibold">Subí el Excel que te manda el proveedor. Antes de guardar nada te muestro qué entendí.</p>
      </div>

      {error && <div role="alert" className="bg-red-50 border border-red-300 text-red-800 rounded-lg px-3 py-2 text-xs font-bold flex items-start gap-2"><AlertCircle className="w-4 h-4 shrink-0 mt-0.5" /> {error}</div>}
      {resultado && (
        <div role="status" className="bg-emerald-50 border border-emerald-300 text-emerald-900 rounded-lg px-3 py-2 text-xs font-bold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> Listo: se cargaron {resultado.total.toLocaleString("es-AR")} líneas de {resultado.proveedor}.
        </div>
      )}

      <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-stone-900 text-amber-400 font-extrabold text-xs cursor-pointer">
        <Upload className="w-3.5 h-3.5" /> {leyendo ? "Leyendo..." : "Elegir archivo (.xls, .xlsx o .csv)"}
        <input ref={entrada} aria-label="Archivo de la lista" type="file" accept=".xls,.xlsx,.csv" onChange={elegirArchivo} disabled={leyendo || !!progreso} className="sr-only" />
      </label>

      {archivo && (
        <div className="space-y-3">
          <p className="text-xs font-bold text-stone-700">Archivo: {archivo.nombre} · {archivo.filas.length.toLocaleString("es-AR")} filas leídas</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {proveedorFijo ? (
              <p className="text-xs font-bold text-stone-700 self-end pb-2">Proveedor: <span className="font-black">{proveedorFijo.nombre}</span></p>
            ) : (
            <div className="space-y-1.5">
                <label className="text-[11px] font-extrabold text-stone-600 block">
                  Proveedor
                  <select aria-label="Proveedor" value={proveedorId} onChange={(e) => setProveedorId(e.target.value)} className="mt-0.5 w-full border border-stone-300 rounded-lg px-2 py-2 text-xs font-semibold bg-white">
                    <option value="">{agenda.length ? "Otro (escribir el nombre)..." : "Escribir el nombre..."}</option>
                    {agenda.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                  </select>
                </label>
                {!elegido && (
                  <input aria-label="Nombre del proveedor" value={proveedor} onChange={(e) => setProveedor(e.target.value)} placeholder="Ej: Auto Náutica" className="w-full border border-stone-300 rounded-lg px-2 py-2 text-xs font-semibold" />
                )}
                <p className="text-[10px] font-semibold text-stone-500">Los proveedores se cargan en la pantalla Proveedores. Si lo elegís de acá, la lista queda unida a él.</p>
              </div>
            )}
            {colSelect("precio", "¿Qué precio usar?", { soloNumericas: true })}
            {colSelect("codigo", "Columna del código")}
            {colSelect("descripcion", "Columna de la descripción")}
            {colSelect("marca", "Columna de la marca", { obligatoria: false })}
            {colSelect("rubro", "Columna de la familia o rubro", { obligatoria: false })}
            {mapa.marca == null && (
              <label className="text-[11px] font-extrabold text-stone-600 block">
                Marca de todos los artículos
                <input aria-label="Marca de todos los artículos" value={marcaFija} onChange={(e) => setMarcaFija(e.target.value)} className="mt-0.5 w-full border border-stone-300 rounded-lg px-2 py-2 text-xs font-semibold" />
              </label>
            )}
          </div>

          <fieldset className="flex flex-wrap items-center gap-4 text-xs font-bold">
            <legend className="sr-only">¿Ese precio ya incluye IVA?</legend>
            <span className="text-stone-700">¿Ese precio ya incluye IVA?</span>
            <label className="inline-flex items-center gap-1.5 cursor-pointer"><input type="radio" name="iva-import" checked={iva === "SI"} onChange={() => setIva("SI")} /> Sí, ya lo incluye</label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer"><input type="radio" name="iva-import" checked={iva === "NO"} onChange={() => setIva("NO")} /> No, hay que sumarle 21%</label>
          </fieldset>

          {extraido && (
            <div className="border border-stone-200 rounded-lg p-3 space-y-2 bg-stone-50">
              <p className="text-xs font-black">Esto es lo que entendí:</p>
              <ul className="text-xs font-semibold space-y-0.5">
                <li><span className="font-black">{extraido.lineas.length.toLocaleString("es-AR")}</span> líneas para cargar</li>
                {extraido.descartadas.length > 0 && <li className="text-amber-800">{extraido.descartadas.length.toLocaleString("es-AR")} se saltean ({[...new Set(extraido.descartadas.map((d) => d.motivo))].join(", ")}){extraido.descartadas.slice(0, 3).map((d) => ` · ${d.codigo || `fila ${d.fila}`}`).join("")}</li>}
                {extraido.repetidas > 0 && <li className="text-amber-800">{extraido.repetidas} están repetidas en el archivo (queda la última)</li>}
              </ul>
              <div className="overflow-x-auto">
                <table className="w-full text-[11px]">
                  <thead className="text-stone-500 font-black"><tr><th className="text-left p-1">Código</th><th className="text-left p-1">Marca</th><th className="text-left p-1">Descripción</th><th className="text-right p-1">Precio</th></tr></thead>
                  <tbody>{extraido.lineas.slice(0, 5).map((l) => <tr key={l.marca + l.codigo} className="border-t border-stone-200"><td className="p-1 font-mono">{l.codigo}</td><td className="p-1">{l.marca}</td><td className="p-1">{l.descripcion}</td><td className="p-1 text-right font-mono">{pesos(l.precio)}</td></tr>)}</tbody>
                </table>
              </div>
              {iva === "NO" && extraido.lineas[0] && <p className="text-[11px] font-bold text-stone-600">Ejemplo: {pesos(extraido.lineas[0].precio)} + 21% = costo real {pesos(extraido.lineas[0].precio * 1.21)}</p>}
            </div>
          )}

          {!listo && !progreso && <p className="text-[11px] font-bold text-amber-800">Para poder importar falta: {[nombreProveedor.length < 2 && "elegir el proveedor", mapa.precio == null && "elegir el precio", iva === "" && "decir si incluye IVA", (mapa.codigo == null || mapa.descripcion == null) && "elegir código y descripción"].filter(Boolean).join(", ") || "revisar que haya líneas válidas"}.</p>}
          {progreso && (
            <div role="progressbar" aria-valuenow={progreso.hechas} aria-valuemax={progreso.total} className="space-y-1">
              <div className="h-2 bg-stone-200 rounded-full overflow-hidden"><div className="h-full bg-amber-500" style={{ width: `${(progreso.hechas / progreso.total) * 100}%` }} /></div>
              <p className="text-[11px] font-bold">Cargando {progreso.hechas.toLocaleString("es-AR")} de {progreso.total.toLocaleString("es-AR")}... no cierres esta pantalla.</p>
            </div>
          )}
          <button type="button" onClick={importar} disabled={!listo} className="px-4 py-2 rounded-lg bg-amber-500 text-stone-900 font-extrabold text-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">
            Importar {extraido ? extraido.lineas.length.toLocaleString("es-AR") : ""} líneas
          </button>
        </div>
      )}
    </section>
  );
}
