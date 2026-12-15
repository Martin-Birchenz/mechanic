import { useState, useMemo, useRef } from "react";
import { apiFetch } from "../api/client";
import { analizarContactos, extraerContactos } from "../lib/lista-excel";
import { Upload, AlertCircle, CheckCircle2 } from "lucide-react";

const LOTE = 100;

const CONFIG = {
  clientes: {
    titulo: "Clientes y vehículos",
    ayuda: "Una fila por vehículo (un cliente con dos autos puede repetirse en dos filas: se junta en un solo cliente). Si la fila no tiene patente, se carga solo el cliente.",
    ruta: "/gestion/clientes/importar",
    obligatorio: "nombre_completo",
    numericos: ["anio", "kilometraje"],
    campos: [
      { k: "nombre_completo", t: "Nombre del cliente", req: true, re: /^(NOMBRE|NOMBRE COMPLETO|CLIENTE|NOMBRE Y APELLIDO|APELLIDO Y NOMBRE|RAZON SOCIAL)$/ },
      { k: "telefono", t: "Teléfono", re: /^(TELEFONO|TEL|TEL\.|CELULAR|WHATSAPP|CEL)$/ },
      { k: "email", t: "Email", re: /^(EMAIL|E-MAIL|MAIL|CORREO)$/ },
      { k: "patente", t: "Patente", re: /^(PATENTE|DOMINIO)$/ },
      { k: "marca", t: "Marca del vehículo", re: /^(MARCA|MARCA VEHICULO)$/ },
      { k: "modelo", t: "Modelo del vehículo", re: /^(MODELO|VEHICULO)$/ },
      { k: "anio", t: "Año", re: /^(ANIO|AÑO|ANO)$/ },
      { k: "kilometraje", t: "Kilometraje", re: /^(KM|KILOMETRAJE|KILOMETROS)$/ },
    ],
  },
  proveedores: {
    titulo: "Proveedores",
    ayuda: "Una fila por proveedor. Los que ya tenés cargados (mismo nombre) se saltean.",
    ruta: "/gestion/proveedores/importar",
    obligatorio: "nombre",
    numericos: [],
    campos: [
      { k: "nombre", t: "Nombre del proveedor", req: true, re: /^(NOMBRE|PROVEEDOR|RAZON SOCIAL|EMPRESA)$/ },
      { k: "telefono", t: "Teléfono", re: /^(TELEFONO|TEL|TEL\.|CELULAR|WHATSAPP|CEL)$/ },
      { k: "rubro", t: "Rubro", re: /^(RUBRO|CATEGORIA|PRODUCTOS|TIPO)$/ },
    ],
  },
};

export default function ImportarContactos({ tipo }) {
  const cfg = CONFIG[tipo];
  const [archivo, setArchivo] = useState(null);
  const [mapa, setMapa] = useState({});
  const [error, setError] = useState(null);
  const [leyendo, setLeyendo] = useState(false);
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
      const analisis = analizarContactos(filas, Object.fromEntries(cfg.campos.map((c) => [c.k, { re: c.re }])));
      if (!analisis.ok) throw new Error(analisis.motivo);
      setArchivo({ nombre: f.name, filas, analisis });
      setMapa(analisis.sugerido);
    } catch (err) {
      setError(err.message || "No se pudo leer el archivo.");
    } finally {
      setLeyendo(false);
      if (entrada.current) entrada.current.value = "";
    }
  };

  const extraido = useMemo(() => {
    if (!archivo || mapa[cfg.obligatorio] == null) return null;
    return extraerContactos(archivo.filas, archivo.analisis.filaTitulos, mapa, { obligatorio: cfg.obligatorio, numericos: cfg.numericos });
  }, [archivo, mapa, cfg]);

  const sinTelefono = tipo === "clientes" && extraido ? extraido.filas.filter((f) => !f.telefono).length : 0;
  const conPatente = tipo === "clientes" && extraido ? extraido.filas.filter((f) => f.patente).length : 0;
  const listo = !!extraido && extraido.filas.length > 0 && !progreso;

  const importar = async () => {
    const total = extraido.filas.length;
    if (!window.confirm(`Vas a cargar ${total.toLocaleString("es-AR")} filas de ${cfg.titulo.toLowerCase()}. Lo que ya existe no se pisa ni se duplica. ¿Confirmás?`)) return;
    setError(null); setResultado(null); setProgreso({ hechas: 0, total });
    const acum = { clientes_nuevos: 0, clientes_existentes: 0, vehiculos_nuevos: 0, vehiculos_saltados: [], creados: 0, ya_existian: 0 };
    try {
      for (let i = 0; i < total; i += LOTE) {
        const r = await apiFetch(cfg.ruta, { method: "POST", body: JSON.stringify({ filas: extraido.filas.slice(i, i + LOTE) }) });
        const d = r.data || {};
        for (const k of ["clientes_nuevos", "clientes_existentes", "vehiculos_nuevos", "creados", "ya_existian"]) acum[k] += d[k] ?? 0;
        acum.vehiculos_saltados.push(...(d.vehiculos_saltados || []));
        setProgreso({ hechas: Math.min(i + LOTE, total), total });
      }
      await apiFetch("/gestion/importar/fin", { method: "POST", body: JSON.stringify({ que: tipo, resumen: tipo === "clientes" ? `${acum.clientes_nuevos} clientes, ${acum.vehiculos_nuevos} vehículos` : `${acum.creados} proveedores` }) });
      setResultado(acum); setArchivo(null);
    } catch (err) {
      setError(`${err.message || "Falló la carga."} Los lotes anteriores quedaron guardados; podés volver a subir el mismo archivo y no se duplica nada.`);
    } finally {
      setProgreso(null);
    }
  };

  return (
    <section className="bg-white border border-stone-300 rounded-xl p-4 space-y-3" aria-label={`Importar ${cfg.titulo}`}>
      <div>
        <h2 className="text-sm font-black">Importar {cfg.titulo.toLowerCase()} desde Excel</h2>
        <p className="text-xs text-stone-500 font-semibold">{cfg.ayuda}</p>
      </div>
      {error && <div role="alert" className="bg-red-50 border border-red-300 text-red-800 rounded-lg px-3 py-2 text-xs font-bold flex items-start gap-2"><AlertCircle className="w-4 h-4 shrink-0 mt-0.5" /> {error}</div>}
      {resultado && (
        <div role="status" className="bg-emerald-50 border border-emerald-300 text-emerald-900 rounded-lg px-3 py-2 text-xs font-bold space-y-0.5">
          <p className="flex items-center gap-2"><CheckCircle2 className="w-4 h-4" /> Listo.</p>
          {tipo === "clientes" ? (
            <>
              <p>{resultado.clientes_nuevos} clientes nuevos ({resultado.clientes_existentes} filas eran de clientes que ya estaban) y {resultado.vehiculos_nuevos} vehículos nuevos.</p>
              {resultado.vehiculos_saltados.length > 0 && <p className="text-amber-800">{resultado.vehiculos_saltados.length} patentes ya estaban cargadas y no se tocaron: {resultado.vehiculos_saltados.slice(0, 10).join(", ")}{resultado.vehiculos_saltados.length > 10 ? "…" : ""}</p>}
            </>
          ) : (
            <p>{resultado.creados} proveedores nuevos. {resultado.ya_existian > 0 ? `${resultado.ya_existian} ya estaban y no se tocaron.` : ""}</p>
          )}
        </div>
      )}
      <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-stone-900 text-amber-400 font-extrabold text-xs cursor-pointer">
        <Upload className="w-3.5 h-3.5" /> {leyendo ? "Leyendo..." : "Elegir archivo (.xls, .xlsx o .csv)"}
        <input ref={entrada} aria-label={`Archivo de ${cfg.titulo}`} type="file" accept=".xls,.xlsx,.csv" onChange={elegirArchivo} disabled={leyendo || !!progreso} className="sr-only" />
      </label>

      {archivo && (
        <div className="space-y-3">
          <p className="text-xs font-bold text-stone-700">Archivo: {archivo.nombre} · {archivo.filas.length.toLocaleString("es-AR")} filas leídas</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {cfg.campos.map((c) => (
              <label key={c.k} className="text-[11px] font-extrabold text-stone-600 block">
                {c.t}
                <select aria-label={c.t} value={mapa[c.k] ?? ""} onChange={(e) => setMapa({ ...mapa, [c.k]: e.target.value === "" ? null : Number(e.target.value) })} className="mt-0.5 w-full border border-stone-300 rounded-lg px-2 py-2 text-xs font-semibold bg-white">
                  <option value="">{c.req ? "Elegí una columna..." : "No tiene"}</option>
                  {archivo.analisis.columnas.map((col) => <option key={col.idx} value={col.idx}>{col.label}{col.ejemplo ? ` (ej: ${col.ejemplo})` : ""}</option>)}
                </select>
              </label>
            ))}
          </div>
          {extraido && (
            <div className="border border-stone-200 rounded-lg p-3 space-y-2 bg-stone-50">
              <p className="text-xs font-black">Esto es lo que entendí:</p>
              <ul className="text-xs font-semibold space-y-0.5">
                <li><span className="font-black">{extraido.filas.length.toLocaleString("es-AR")}</span> filas para cargar{tipo === "clientes" ? `, ${conPatente} con vehículo` : ""}</li>
                {extraido.descartadas.length > 0 && <li className="text-amber-800">{extraido.descartadas.length} se saltean ({[...new Set(extraido.descartadas.map((d) => d.motivo))].join(", ")})</li>}
                {sinTelefono > 0 && <li className="text-amber-800">{sinTelefono} no tienen teléfono (se cargan igual, pero no se les podrá mandar el link por WhatsApp)</li>}
              </ul>
              <div className="overflow-x-auto">
                <table className="w-full text-[11px]">
                  <thead className="text-stone-500 font-black"><tr>{cfg.campos.filter((c) => mapa[c.k] != null).map((c) => <th key={c.k} className="text-left p-1">{c.t}</th>)}</tr></thead>
                  <tbody>{extraido.filas.slice(0, 5).map((f, i) => <tr key={i} className="border-t border-stone-200">{cfg.campos.filter((c) => mapa[c.k] != null).map((c) => <td key={c.k} className="p-1">{f[c.k] ?? "—"}</td>)}</tr>)}</tbody>
                </table>
              </div>
            </div>
          )}
          {progreso && (
            <div role="progressbar" aria-valuenow={progreso.hechas} aria-valuemax={progreso.total} className="space-y-1">
              <div className="h-2 bg-stone-200 rounded-full overflow-hidden"><div className="h-full bg-amber-500" style={{ width: `${(progreso.hechas / progreso.total) * 100}%` }} /></div>
              <p className="text-[11px] font-bold">Cargando {progreso.hechas.toLocaleString("es-AR")} de {progreso.total.toLocaleString("es-AR")}... no cierres esta pantalla.</p>
            </div>
          )}
          {!extraido && <p className="text-[11px] font-bold text-amber-800">Elegí qué columna tiene el nombre para poder importar.</p>}
          <button type="button" onClick={importar} disabled={!listo} className="px-4 py-2 rounded-lg bg-amber-500 text-stone-900 font-extrabold text-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">
            Importar {extraido ? extraido.filas.length.toLocaleString("es-AR") : ""} filas
          </button>
        </div>
      )}
    </section>
  );
}
