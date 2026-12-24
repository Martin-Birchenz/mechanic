import { useState, useEffect, useMemo, useRef } from "react";
import { apiFetch } from "../../api/client";
import ImportarStock from "../../components/ImportarStock";
import RevisarCodigos from "../../components/RevisarCodigos";
import CampoGranel from "../../components/CampoGranel";
import LiquidosGranel from "../../components/LiquidosGranel";
import { esGranel, fmtCant, redondear3, unidadGranel, nombreMedida } from "../../lib/granel";

import AdminNavbar from "../../components/AdminNavbar";
import {
  Package,
  Plus,
  AlertTriangle,
  CheckCircle2,
  AlertCircle,
  X,
  Search,
  Percent,
  Image as ImageIcon,
  Upload,
  Trash2,
  Pencil,
  Barcode,
  Sparkles,
  Tag,
} from "lucide-react";
import BarraCodigo from "../../components/BarraCodigo";
import ImprimirEtiquetas from "../../components/ImprimirEtiquetas";
import { codigoParaEtiqueta } from "../../lib/etiquetas";
import Cargando from "../../components/Cargando";

const TIPOS_CATALOGO = [
  { value: "REPUESTO", label: "Repuesto" },
  { value: "LUBRICANTE", label: "Lubricante" },
  { value: "MANO_DE_OBRA", label: "Mano de obra" },
];

const PREFIJO_POR_TIPO = {
  REPUESTO: "REP",
  LUBRICANTE: "LUB",
  MANO_DE_OBRA: "MO",
};

// Para comparar códigos se ignoran mayúsculas, espacios, guiones, puntos y apóstrofes:
// "APB-12", "apb 12" y "APB12" son el mismo código.
const claveCodigo = (c) => String(c || "").toLowerCase().replace(/[\s\-_.'`´]/g, "");

// Los lectores de código de barras mandan "Enter" al terminar de leer. Dentro de un formulario eso lo
// guardaba y cerraba antes de tiempo: ahora el Enter solo pasa al campo siguiente.
function enterPasaAlSiguiente(e) {
  if (e.key !== "Enter") return;
  e.preventDefault();
  const f = e.currentTarget.form;
  if (!f) return;
  const campos = Array.from(f.querySelectorAll("input:not([type=hidden]):not([type=file]):not([disabled]), select, textarea"));
  campos[campos.indexOf(e.currentTarget) + 1]?.focus();
}

const FORM_INICIAL = {
  tipo: "REPUESTO",
  codigo: "",
  codigos_alternativos: "",
  nombre: "",
  marca: "",
  stock_actual: 1,
  stock_minimo: 2,
  precio_costo: 0,
  precio_venta: 0,
  foto_url: "",
  unidad: "u",
  capacidad_envase: "",
};

// Los líquidos a granel admiten decimales (4,5 L); el resto se guarda en enteros.
function redondearStock(n, f) {
  return Math.max(0, esGranel(f) ? redondear3(n) : Math.round(n));
}

function parsearNumeroAR(val) {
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

function extraerCodigosAlternativos(item) {
  const raw =
    item?.codigos_alternativos ??
    item?.codigo_barras ??
    item?.codigos_barra ??
    "";
  if (Array.isArray(raw)) {
    return raw.map((c) => String(c || "").trim()).filter(Boolean);
  }
  return String(raw)
    .split(/[,\n;|]+/)
    .map((c) => c.trim())
    .filter(Boolean);
}

function obtenerTodosLosCodigos(item) {
  const principal = String(item?.codigo || "").trim();
  const alternativos = extraerCodigosAlternativos(item);
  return Array.from(new Set([principal, ...alternativos].filter(Boolean)));
}

function generarCodigoSiguiente(items, tipo) {
  const prefijo =
    PREFIJO_POR_TIPO[String(tipo || "REPUESTO").toUpperCase()] || "REP";
  const regex = new RegExp(`^${prefijo}[-_]?(\\d+)$`, "i");
  let maxNum = 0;

  for (const it of items || []) {
    for (const cod of obtenerTodosLosCodigos(it)) {
      const m = cod.trim().match(regex);
      if (m) {
        const n = parseInt(m[1], 10);
        if (!Number.isNaN(n) && n > maxNum) maxNum = n;
      }
    }
  }

  const siguiente = String(maxNum + 1).padStart(3, "0");
  return `${prefijo}-${siguiente}`;
}

// Se vende por debajo de lo que cuesta (solo si ya se cargó el costo).
const estaBajoCosto = (it) =>
  (it.tipo || "REPUESTO").toUpperCase() !== "MANO_DE_OBRA" &&
  Number(it.precio_costo) > 0 &&
  Number(it.precio_venta) < Number(it.precio_costo);

export default function StockRepuestos() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [etiquetaItem, setEtiquetaItem] = useState(null);
  const [errorMsg, setErrorMsg] = useState(null);
  const [notif, setNotif] = useState(null);
  const codigoNuevo = new URLSearchParams(window.location.search).get("nuevo_codigo") || "";
  const [modalOpen, setModalOpen] = useState(Boolean(codigoNuevo));
  const [guardandoNuevo, setGuardandoNuevo] = useState(false);
  const [archivoFoto, setArchivoFoto] = useState(null);

  // Modal de edición
  const [editandoItem, setEditandoItem] = useState(null);
  const [editForm, setEditForm] = useState(FORM_INICIAL);
  const [archivoEdicionFoto, setArchivoEdicionFoto] = useState(null);
  const [guardandoEdicion, setGuardandoEdicion] = useState(false);

  // Filtros, lector de códigos y densidad ERP
  const [busqueda, setBusqueda] = useState("");
  const [asociando, setAsociando] = useState(false);
  const [busquedaAsociar, setBusquedaAsociar] = useState("");
  const [modoEscaneo, setModoEscaneo] = useState(true);
  const [filtroTipo, setFiltroTipo] = useState("TODOS");
  const [soloBajos, setSoloBajos] = useState(false);
  const [soloBajoCosto, setSoloBajoCosto] = useState(false);
  const [filtroMarca, setFiltroMarca] = useState("TODAS");
  const [seleccionados, setSeleccionados] = useState([]);
  const inputBusquedaRef = useRef(null);

  // Actualización masiva de precios
  const [porcentajeMasivo, setPorcentajeMasivo] = useState("");
  const [aplicandoMasivo, setAplicandoMasivo] = useState(false);
  const [importando, setImportando] = useState(false);
  const [revisandoCodigos, setRevisandoCodigos] = useState(false);

  const [form, setForm] = useState(() => ({ ...FORM_INICIAL, codigos_alternativos: codigoNuevo.slice(0, 80) }));

  const cargarStock = async () => {
    try {
      setLoading(true);
      setErrorMsg(null);
      const res = await apiFetch("/gestion/stock");
      setItems(res.data || []);
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    cargarStock();
  }, []);

  const mostrarAviso = (texto) => {
    setNotif(texto);
    setTimeout(() => setNotif(null), 3500);
  };

  const buscarDuplicadoCodigo = (
    codigoPrincipal,
    alternativosStr,
    excludeId = null,
  ) => {
    const candidatos = [
      String(codigoPrincipal || "")
        .trim()
        .toLowerCase(),
      ...String(alternativosStr || "")
        .split(/[,\n;|]+/)
        .map((c) => c.trim().toLowerCase())
        .filter(Boolean),
    ].filter(Boolean);

    if (candidatos.length === 0) return null;

    for (const it of items) {
      if (excludeId && it.id === excludeId) continue;
      const existentes = obtenerTodosLosCodigos(it).map((c) => c.toLowerCase());
      const choque = candidatos.find((cand) => existentes.includes(cand));
      if (choque) {
        return { item: it, codigo: choque };
      }
    }
    return null;
  };

  const duplicadoNuevo = useMemo(
    () => buscarDuplicadoCodigo(form.codigo, form.codigos_alternativos),
    [form.codigo, form.codigos_alternativos, items],
  );

  const duplicadoEdicion = useMemo(
    () =>
      buscarDuplicadoCodigo(
        editForm.codigo,
        editForm.codigos_alternativos,
        editandoItem?.id,
      ),
    [editForm.codigo, editForm.codigos_alternativos, editandoItem?.id, items],
  );

  const handleArchivoStock = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setArchivoFoto(file);
    setForm((prev) => ({ ...prev, foto_url: file.name }));
    e.target.value = "";
  };

  const handleArchivoEdicion = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setArchivoEdicionFoto(file);
    setEditForm((prev) => ({ ...prev, foto_url: file.name }));
    e.target.value = "";
  };

  const handleCrear = async (e) => {
    e.preventDefault();
    try {
      setGuardandoNuevo(true);
      setErrorMsg(null);
      const esServicio = form.tipo === "MANO_DE_OBRA";
      const stockActual = esServicio
        ? 0
        : redondearStock(parsearNumeroAR(form.stock_actual), form);
      const stockMinimo = esServicio
        ? 0
        : redondearStock(parsearNumeroAR(form.stock_minimo), form);
      const precioCosto = Math.max(0, parsearNumeroAR(form.precio_costo));
      const precioVenta = Math.max(0, parsearNumeroAR(form.precio_venta));

      const codigoFinal =
        form.codigo.trim() || generarCodigoSiguiente(items, form.tipo);
      const alternativosLimpios = form.codigos_alternativos.trim();

      if (archivoFoto) {
        const fd = new FormData();
        fd.append("tipo", form.tipo);
        fd.append("codigo", codigoFinal);
        fd.append("codigos_alternativos", alternativosLimpios);
        fd.append("nombre", form.nombre.trim());
        fd.append("marca", form.marca.trim());
        fd.append("stock_actual", String(stockActual));
        fd.append("stock_minimo", String(stockMinimo));
        fd.append("precio_costo", String(precioCosto));
        fd.append("precio_venta", String(precioVenta));
        fd.append("unidad", form.unidad);
        fd.append("capacidad_envase", form.capacidad_envase || "");
        fd.append("foto", archivoFoto);

        await apiFetch("/gestion/stock", {
          method: "POST",
          body: fd,
        });
      } else {
        await apiFetch("/gestion/stock", {
          method: "POST",
          body: JSON.stringify({
            ...form,
            codigo: codigoFinal,
            codigos_alternativos: alternativosLimpios || null,
            nombre: form.nombre.trim(),
            marca: form.marca.trim() || null,
            stock_actual: stockActual,
            stock_minimo: stockMinimo,
            precio_costo: precioCosto,
            precio_venta: precioVenta,
            foto_url: form.foto_url.trim() || null,
          }),
        });
      }

      setModalOpen(false);
      setForm(FORM_INICIAL);
      setArchivoFoto(null);
      mostrarAviso(`Ítem agregado al catálogo (${codigoFinal})`);
      cargarStock();
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setGuardandoNuevo(false);
    }
  };

  const abrirEditarItem = (item) => {
    setErrorMsg(null);
    setEditandoItem(item);
    setArchivoEdicionFoto(null);
    setEditForm({
      tipo: (item.tipo || "REPUESTO").toUpperCase(),
      codigo: item.codigo || "",
      codigos_alternativos: extraerCodigosAlternativos(item).join(", "),
      nombre: item.nombre || "",
      marca: item.marca || "",
      stock_actual: item.stock_actual ?? 0,
      stock_minimo: item.stock_minimo ?? 0,
      precio_costo: item.precio_costo ?? 0,
      precio_venta: item.precio_venta ?? 0,
      foto_url: item.foto_url || "",
      unidad: unidadGranel(item) || "u",
      capacidad_envase: item.capacidad_envase ?? "",
    });
  };

  const handleGuardarEdicion = async (e) => {
    e.preventDefault();
    if (!editandoItem) return;

    try {
      setGuardandoEdicion(true);
      setErrorMsg(null);
      const esServicio = editForm.tipo === "MANO_DE_OBRA";
      const stockActual = esServicio
        ? 0
        : redondearStock(parsearNumeroAR(editForm.stock_actual), editForm);
      const stockMinimo = esServicio
        ? 0
        : redondearStock(parsearNumeroAR(editForm.stock_minimo), editForm);
      const precioCosto = Math.max(0, parsearNumeroAR(editForm.precio_costo));
      const precioVenta = Math.max(0, parsearNumeroAR(editForm.precio_venta));

      const codigoFinal =
        editForm.codigo.trim() || generarCodigoSiguiente(items, editForm.tipo);
      const alternativosLimpios = editForm.codigos_alternativos.trim();

      if (archivoEdicionFoto) {
        const fd = new FormData();
        fd.append("tipo", editForm.tipo);
        fd.append("codigo", codigoFinal);
        fd.append("codigos_alternativos", alternativosLimpios);
        fd.append("nombre", editForm.nombre.trim());
        fd.append("marca", editForm.marca.trim());
        fd.append("stock_actual", String(stockActual));
        fd.append("stock_minimo", String(stockMinimo));
        fd.append("precio_costo", String(precioCosto));
        fd.append("precio_venta", String(precioVenta));
        fd.append("unidad", editForm.unidad);
        fd.append("capacidad_envase", editForm.capacidad_envase || "");
        fd.append("foto", archivoEdicionFoto);

        const res = await apiFetch(`/gestion/stock/${editandoItem.id}`, {
          method: "PATCH",
          body: fd,
        });

        const nuevaFoto = res?.data?.foto_url ?? editandoItem.foto_url ?? null;
        setItems((prev) =>
          prev.map((it) =>
            it.id === editandoItem.id
              ? {
                  ...it,
                  tipo: editForm.tipo,
                  codigo: codigoFinal,
                  codigos_alternativos: alternativosLimpios || null,
                  nombre: editForm.nombre.trim(),
                  marca: editForm.marca.trim() || null,
                  stock_actual: stockActual,
                  stock_minimo: stockMinimo,
                  unidad: editForm.unidad,
                  capacidad_envase: editForm.capacidad_envase || null,
                  precio_costo: precioCosto,
                  precio_venta: precioVenta,
                  foto_url: nuevaFoto,
                }
              : it,
          ),
        );
      } else {
        const payload = {
          tipo: editForm.tipo,
          codigo: codigoFinal,
          codigos_alternativos: alternativosLimpios || null,
          nombre: editForm.nombre.trim(),
          marca: editForm.marca.trim() || null,
          stock_actual: stockActual,
          stock_minimo: stockMinimo,
          precio_costo: precioCosto,
          precio_venta: precioVenta,
          foto_url: editForm.foto_url.trim() || null,
          unidad: editForm.unidad,
          capacidad_envase: editForm.capacidad_envase || "",
        };

        await apiFetch(`/gestion/stock/${editandoItem.id}`, {
          method: "PATCH",
          body: JSON.stringify(payload),
        });

        setItems((prev) =>
          prev.map((it) =>
            it.id === editandoItem.id ? { ...it, ...payload } : it,
          ),
        );
      }

      setEditandoItem(null);
      setArchivoEdicionFoto(null);
      mostrarAviso(`"${editForm.nombre.trim()}" actualizado`);
    } catch (err) {
      setErrorMsg("No se pudo actualizar el ítem: " + err.message);
    } finally {
      setGuardandoEdicion(false);
    }
  };

  const handleAjustar = async (id, delta) => {
    try {
      await apiFetch(`/gestion/stock/${id}`, {
        method: "PATCH",
        body: JSON.stringify({ delta }),
      });
      setItems((prev) =>
        prev.map((it) =>
          it.id === id
            ? {
                ...it,
                stock_actual: Math.max(0, Number(it.stock_actual || 0) + delta),
              }
            : it,
        ),
      );
    } catch (err) {
      setErrorMsg(err.message);
    }
  };

  const handleEliminarItem = async (item) => {
    const ok = window.confirm(
      `¿Eliminar "${item.nombre}" del catálogo de stock?`,
    );
    if (!ok) return;

    try {
      setErrorMsg(null);
      await apiFetch(`/gestion/stock/${item.id}`, {
        method: "DELETE",
      });
      setItems((prev) => prev.filter((it) => it.id !== item.id));
      setSeleccionados((prev) => prev.filter((id) => id !== item.id));
      mostrarAviso(`"${item.nombre}" eliminado del catálogo`);
    } catch (err) {
      setErrorMsg("No se pudo eliminar el ítem: " + err.message);
    }
  };

  // ¿Lo escrito parece un código (sin espacios, con algún número)? Entonces ofrecemos cargarlo o asociarlo.
  const pareceCodigo = (t) => /^[^\s]{4,}$/.test(t) && /\d/.test(t);

  const crearConCodigo = (codigo) => {
    setForm({ ...FORM_INICIAL, codigo: codigo.slice(0, 80) });
    setModalOpen(true);
  };

  // Guarda el código leído como código alternativo de un artículo que ya está cargado (se revisa y se guarda en la edición).
  const asociarCodigoA = (item, codigo) => {
    const actuales = obtenerTodosLosCodigos(item).filter((c) => c !== item.codigo);
    const nuevos = Array.from(new Set([...actuales, codigo])).join(", ");
    abrirEditarItem(item);
    setEditForm((prev) => ({ ...prev, codigos_alternativos: nuevos }));
    setAsociando(false);
    setBusquedaAsociar("");
    setBusqueda("");
  };

  const handleKeyDownBusqueda = (e) => {
    if (e.key !== "Enter") return;
    const raw = busqueda.trim();
    if (!raw) return;

    const target = raw.toLowerCase();
    const coincidenciaExacta = items.find((it) =>
      obtenerTodosLosCodigos(it).some((c) => c.toLowerCase() === target || claveCodigo(c) === claveCodigo(target)),
    );

    if (coincidenciaExacta && modoEscaneo) {
      e.preventDefault();
      abrirEditarItem(coincidenciaExacta);
      setBusqueda("");
      setTimeout(() => inputBusquedaRef.current?.focus(), 50);
    }
  };

  // Marcas que existen en el catálogo, para el filtro (sin repetir mayúsculas/minúsculas).
  const marcas = useMemo(() => {
    const porClave = new Map();
    for (const it of items) {
      const m = String(it.marca || "").trim();
      if (m && !porClave.has(m.toLowerCase())) porClave.set(m.toLowerCase(), m);
    }
    return [...porClave.values()].sort((a, b) => a.localeCompare(b));
  }, [items]);

  const itemsFiltrados = useMemo(() => {
    const q = busqueda.trim().toLowerCase();
    return items.filter((it) => {
      const tipoItem = (it.tipo || "REPUESTO").toUpperCase();
      if (filtroTipo !== "TODOS" && tipoItem !== filtroTipo) return false;
      if (filtroMarca !== "TODAS") {
        const m = String(it.marca || "").trim().toLowerCase();
        if (filtroMarca === "__SIN_MARCA__" ? m !== "" : m !== filtroMarca.toLowerCase()) return false;
      }
      const esBajo =
        tipoItem !== "MANO_DE_OBRA" &&
        Number(it.stock_actual) <= Number(it.stock_minimo);
      if (soloBajos && !esBajo) return false;
      if (soloBajoCosto && !estaBajoCosto(it)) return false;
      if (!q) return true;
      const todosCodigos = obtenerTodosLosCodigos(it).join(" ").toLowerCase();
      const qClave = claveCodigo(q);
      if (qClave.length >= 3 && obtenerTodosLosCodigos(it).some((c) => claveCodigo(c).includes(qClave))) return true;
      return (
        String(it.nombre || "")
          .toLowerCase()
          .includes(q) ||
        String(it.marca || "")
          .toLowerCase()
          .includes(q) ||
        todosCodigos.includes(q)
      );
    });
  }, [items, busqueda, filtroTipo, filtroMarca, soloBajos, soloBajoCosto]);

  const toggleSeleccion = (id) => {
    setSeleccionados((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  const toggleTodosFiltrados = () => {
    const idsVisibles = itemsFiltrados.map((i) => i.id);
    const todosMarcados =
      idsVisibles.length > 0 &&
      idsVisibles.every((id) => seleccionados.includes(id));
    if (todosMarcados) {
      setSeleccionados((prev) =>
        prev.filter((id) => !idsVisibles.includes(id)),
      );
    } else {
      setSeleccionados((prev) =>
        Array.from(new Set([...prev, ...idsVisibles])),
      );
    }
  };

  const handleActualizarPreciosMasivo = async (e) => {
    e.preventDefault();
    const pct = parsearNumeroAR(porcentajeMasivo);
    if (!pct || Number.isNaN(pct)) return;

    const objetivoIds =
      seleccionados.length > 0
        ? seleccionados
        : itemsFiltrados.map((i) => i.id);

    if (objetivoIds.length === 0) return;

    try {
      setAplicandoMasivo(true);
      setErrorMsg(null);
      const factor = 1 + pct / 100;

      const actualizados = items.filter((i) => objetivoIds.includes(i.id));
      await Promise.all(
        actualizados.map((it) => {
          const nuevoCosto = Math.max(
            0,
            Math.round(Number(it.precio_costo || 0) * factor),
          );
          const nuevaVenta = Math.max(
            0,
            Math.round(Number(it.precio_venta || 0) * factor),
          );
          return apiFetch(`/gestion/stock/${it.id}`, {
            method: "PATCH",
            body: JSON.stringify({
              precio_costo: nuevoCosto,
              precio_venta: nuevaVenta,
            }),
          });
        }),
      );

      setItems((prev) =>
        prev.map((it) => {
          if (!objetivoIds.includes(it.id)) return it;
          return {
            ...it,
            precio_costo: Math.max(
              0,
              Math.round(Number(it.precio_costo || 0) * factor),
            ),
            precio_venta: Math.max(
              0,
              Math.round(Number(it.precio_venta || 0) * factor),
            ),
          };
        }),
      );

      setPorcentajeMasivo("");
      mostrarAviso(
        `Precios actualizados (${pct > 0 ? `+${pct}%` : `${pct}%`}) en ${actualizados.length} ítem(s)`,
      );
    } catch (err) {
      setErrorMsg(err.message);
    } finally {
      setAplicandoMasivo(false);
    }
  };

  // Si lo escrito parece un código y ningún artículo lo tiene EXACTO, se ofrece cargarlo o asociarlo
  // (aunque la búsqueda muestre otros resultados que coinciden en parte).
  const codigoBuscado = busqueda.trim();
  const hayCodigoExacto = items.some((it) => obtenerTodosLosCodigos(it).some((c) => claveCodigo(c) === claveCodigo(codigoBuscado)));
  const panelCodigo =
    pareceCodigo(codigoBuscado) && !hayCodigoExacto ? (
                              <div className="mt-4 mx-auto max-w-md text-left border-2 border-amber-300 bg-amber-50 rounded-xl p-3 space-y-2">
                  <p className="text-xs font-black text-stone-900">
                    Ningún artículo tiene el código «{busqueda.trim()}».
                  </p>
                  <p className="text-[11px] font-semibold text-stone-700">
                    Puede ser un artículo nuevo, o uno que ya cargaste con otro código (por ejemplo el interno o el del proveedor).
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={() => crearConCodigo(busqueda.trim())} className="px-3 py-1.5 rounded-lg bg-stone-900 text-white text-xs font-black cursor-pointer">
                      Es un artículo nuevo
                    </button>
                    <button type="button" onClick={() => { setAsociando((v) => !v); setBusquedaAsociar(""); }} className="px-3 py-1.5 rounded-lg border-2 border-stone-900 text-xs font-black cursor-pointer">
                      Es un artículo que ya tengo
                    </button>
                  </div>
                  {asociando && (
                    <div className="space-y-1.5">
                      <input
                        aria-label="Buscar artículo para asociar"
                        value={busquedaAsociar}
                        onChange={(e) => setBusquedaAsociar(e.target.value)}
                        placeholder="Buscá por nombre, marca o código interno (ej: APB-12)"
                        className="w-full border-2 border-stone-300 rounded-lg px-3 py-2 text-xs font-semibold outline-none bg-white"
                      />
                      {(() => {
                        const t = busquedaAsociar.trim().toLowerCase();
                        if (t.length < 2) return null;
                        const tc = claveCodigo(t);
                        return items
                          .filter((i) => String(i.nombre || "").toLowerCase().includes(t) || String(i.marca || "").toLowerCase().includes(t) || (tc.length >= 2 && obtenerTodosLosCodigos(i).some((c) => claveCodigo(c).includes(tc))))
                          .slice(0, 5)
                          .map((i) => (
                            <button key={i.id} type="button" onClick={() => asociarCodigoA(i, busqueda.trim())} className="w-full text-left px-3 py-2 text-xs bg-white border border-stone-200 rounded-lg hover:bg-amber-100 cursor-pointer flex justify-between gap-2">
                              <span className="font-bold">{i.nombre}</span>
                              <span className="font-mono font-semibold text-stone-500">{i.codigo}</span>
                            </button>
                          ));
                      })()}
                    </div>
                  )}
                </div>
    ) : null;

  const bajoCosto = items.filter(estaBajoCosto);
  const bajosDeStock = items.filter(
    (i) =>
      (i.tipo || "REPUESTO").toUpperCase() !== "MANO_DE_OBRA" &&
      Number(i.stock_actual) <= Number(i.stock_minimo),
  );

  const valorInventarioCosto = items.reduce(
    (acc, i) => acc + Number(i.precio_costo || 0) * Number(i.stock_actual || 0),
    0,
  );
  const valorInventarioVenta = items.reduce(
    (acc, i) => acc + Number(i.precio_venta || 0) * Number(i.stock_actual || 0),
    0,
  );

  return (
    <div className="min-h-screen bg-stone-100 text-stone-900 pb-10">
      <AdminNavbar />
      {revisandoCodigos && (
        <RevisarCodigos
          onCerrar={() => setRevisandoCodigos(false)}
          onEditar={(id) => {
            const it = items.find((x) => x.id === id);
            if (it) { setRevisandoCodigos(false); abrirEditarItem(it); }
          }}
        />
      )}
      {etiquetaItem && <ImprimirEtiquetas item={etiquetaItem} onCerrar={() => setEtiquetaItem(null)} />}
      {importando && <ImportarStock items={items} onListo={cargarStock} onCerrar={() => setImportando(false)} />}

      <main className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 space-y-4">
        {notif && (
          <div className="bg-emerald-100 border-l-4 border-emerald-600 text-emerald-900 px-4 py-2.5 rounded-r-lg text-xs font-extrabold flex items-center justify-between">
            <span>{notif}</span>
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          </div>
        )}

        {errorMsg && (
          <div className="bg-red-100 border-l-4 border-red-600 text-red-900 px-4 py-2.5 rounded-r-lg text-xs font-extrabold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {bajoCosto.length > 0 && (
          <div role="alert" className="bg-red-100 border-l-4 border-red-600 text-red-950 px-4 py-2.5 rounded-r-lg text-xs font-extrabold flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
            <span>
              {bajoCosto.length} {bajoCosto.length === 1 ? "artículo se vende" : "artículos se venden"} por debajo de lo que cuesta
            </span>
            <button type="button" onClick={() => setSoloBajoCosto((v) => !v)} className="underline font-black cursor-pointer">
              {soloBajoCosto ? "Ver todos" : "Ver cuáles son"}
            </button>
          </div>
        )}

        {bajosDeStock.length > 0 && (
          <div className="bg-amber-100 border-l-4 border-amber-600 text-amber-950 px-4 py-2.5 rounded-r-lg text-xs font-extrabold flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
            <span>
              {bajosDeStock.length} {bajosDeStock.length === 1 ? "artículo sin stock o por debajo del mínimo" : "artículos sin stock o por debajo del mínimo"}
            </span>
            <button
              type="button"
              onClick={() => setSoloBajos((v) => !v)}
              className="underline font-black cursor-pointer"
            >
              {soloBajos ? "Ver todos" : "Ver cuáles son"}
            </button>
          </div>
        )}

        <div className="bg-white border border-stone-300 rounded-xl p-4 shadow-xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-black text-stone-900 tracking-tight">
                Catálogo Unificado: Repuestos, Lubricantes y Mano de Obra
              </h2>
              <p className="text-xs text-stone-600 font-medium">
                Códigos internos y de barras, lector rápido con Enter, edición
                individual y ajuste masivo de precios por lote.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setImportando(true)}
              className="px-3 py-2 rounded-lg border border-stone-300 bg-white text-stone-900 font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer hover:bg-stone-50"
            >
              Importar desde Excel
            </button>

            <button
              type="button"
              onClick={() => setRevisandoCodigos(true)}
              className="px-3 py-2 rounded-lg border border-stone-300 bg-white text-stone-900 font-extrabold text-xs inline-flex items-center gap-1.5 cursor-pointer hover:bg-stone-50"
            >
              Revisar códigos repetidos
            </button>

            <button
              type="button"
              onClick={() => {
                setArchivoFoto(null);
                setForm({
                  ...FORM_INICIAL,
                  codigo: generarCodigoSiguiente(items, FORM_INICIAL.tipo),
                });
                setModalOpen(true);
              }}
              className="bg-amber-600 hover:bg-amber-500 text-white font-extrabold text-xs px-4 py-2.5 rounded-lg flex items-center gap-1.5 shadow-xs self-start sm:self-auto cursor-pointer"
            >
              <Plus className="w-4 h-4" /> NUEVO ÍTEM
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1 text-xs">
            <div className="bg-stone-100 border border-stone-200 rounded-lg px-3 py-2">
              <span className="text-[10px] font-extrabold uppercase text-stone-500 block">
                Ítems catálogo
              </span>
              <span className="font-mono font-black text-sm text-stone-900">
                {items.length}
              </span>
            </div>
            <div className="bg-stone-100 border border-stone-200 rounded-lg px-3 py-2">
              <span className="text-[10px] font-extrabold uppercase text-stone-500 block">
                Stock bajo/crítico
              </span>
              <span className="font-mono font-black text-sm text-red-700">
                {bajosDeStock.length}
              </span>
            </div>
            <div className="bg-stone-100 border border-stone-200 rounded-lg px-3 py-2">
              <span className="text-[10px] font-extrabold uppercase text-stone-500 block">
                Valor stock (Costo)
              </span>
              <span className="font-mono font-black text-sm text-stone-900">
                ${valorInventarioCosto.toLocaleString("es-AR")}
              </span>
            </div>
            <div className="bg-stone-100 border border-stone-200 rounded-lg px-3 py-2">
              <span className="text-[10px] font-extrabold uppercase text-stone-500 block">
                Valor stock (Venta)
              </span>
              <span className="font-mono font-black text-sm text-emerald-800">
                ${valorInventarioVenta.toLocaleString("es-AR")}
              </span>
            </div>
          </div>
        </div>

        <div className="bg-white border border-stone-300 rounded-xl p-3 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-2 flex-1">
            <div className="relative min-w-[230px] flex-1 max-w-sm">
              <input
                ref={inputBusquedaRef}
                type="text"
                value={busqueda}
                onChange={(e) => setBusqueda(e.target.value)}
                onKeyDown={handleKeyDownBusqueda}
                placeholder="Escanear o buscar código, barra, nombre o marca..."
                className="w-full bg-stone-50 border border-stone-300 rounded-lg pl-8 pr-3 py-1.5 font-semibold text-stone-900 focus:outline-none focus:border-stone-900"
              />
              <Search className="w-3.5 h-3.5 text-stone-400 absolute left-2.5 top-2" />
            </div>

            <button
              type="button"
              onClick={() => setModoEscaneo((v) => !v)}
              title="Al escanear un código exacto y pulsar Enter, abre su edición rápida"
              className={`px-2.5 py-1.5 rounded-lg font-extrabold border inline-flex items-center gap-1 transition cursor-pointer ${
                modoEscaneo
                  ? "bg-stone-900 text-amber-400 border-stone-900"
                  : "bg-stone-50 text-stone-600 border-stone-300 hover:bg-stone-100"
              }`}
            >
              <Barcode className="w-3.5 h-3.5" />
              <span>
                {modoEscaneo ? "Lector Enter: ON" : "Lector Enter: OFF"}
              </span>
            </button>

            <select
              value={filtroTipo}
              onChange={(e) => setFiltroTipo(e.target.value)}
              className="bg-stone-50 border border-stone-300 rounded-lg px-2.5 py-1.5 font-bold text-stone-800"
            >
              <option value="TODOS">Todos los rubros</option>
              {TIPOS_CATALOGO.map((t) => (
                <option key={t.value} value={t.value}>
                  {t.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Filtrar por marca"
              value={filtroMarca}
              onChange={(e) => setFiltroMarca(e.target.value)}
              className="bg-stone-50 border border-stone-300 rounded-lg px-2.5 py-1.5 font-bold text-stone-800 max-w-[11rem]"
            >
              <option value="TODAS">Todas las marcas</option>
              {marcas.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
              <option value="__SIN_MARCA__">Sin marca</option>
            </select>

            <button
              type="button"
              onClick={() => setSoloBajos((v) => !v)}
              className={`px-3 py-1.5 rounded-lg font-extrabold border transition cursor-pointer ${
                soloBajos
                  ? "bg-amber-500 text-stone-950 border-stone-900"
                  : "bg-stone-50 text-stone-700 border-stone-300 hover:bg-stone-100"
              }`}
            >
              Solo stock bajo
            </button>
          </div>

          <form
            onSubmit={handleActualizarPreciosMasivo}
            className="flex items-center gap-2 shrink-0"
          >
            <span className="text-[11px] font-bold text-stone-600">
              {seleccionados.length > 0
                ? `${seleccionados.length} sel.`
                : `${itemsFiltrados.length} filtrados`}
            </span>
            <div className="relative w-24">
              <input
                type="text"
                value={porcentajeMasivo}
                onChange={(e) => setPorcentajeMasivo(e.target.value)}
                placeholder="+15"
                className="w-full bg-stone-50 border border-stone-300 rounded-lg pl-2.5 pr-6 py-1.5 font-mono font-bold text-stone-900"
              />
              <Percent className="w-3 h-3 text-stone-400 absolute right-2 top-2.5" />
            </div>
            <button
              type="submit"
              disabled={aplicandoMasivo || !porcentajeMasivo}
              className="bg-stone-900 hover:bg-stone-800 disabled:opacity-50 text-white font-extrabold px-3 py-1.5 rounded-lg transition cursor-pointer"
            >
              {aplicandoMasivo ? "Aplicando..." : "Aplicar %"}
            </button>
          </form>
        </div>

        <LiquidosGranel items={items} />

        <div className="bg-white border border-stone-300 rounded-xl shadow-xs overflow-hidden">
          {loading ? (
            <div className="p-8 text-center text-xs font-bold text-stone-500">
              <Cargando texto="Cargando catálogo..." />
            </div>
          ) : itemsFiltrados.length === 0 ? (
            <div className="p-10 text-center">
              <Package className="w-10 h-10 text-stone-400 mx-auto mb-2" />
              <h3 className="text-sm font-black text-stone-900">
                Sin ítems para mostrar
              </h3>
              <p className="text-xs text-stone-600 mt-0.5">
                Agregá repuestos, lubricantes o mano de obra, o ajustá los
                filtros.
              </p>
              {panelCodigo}
            </div>
          ) : (
            <div className="overflow-x-auto">
              {panelCodigo && <div className="p-3">{panelCodigo}</div>}
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-stone-200 text-stone-800 text-[11px] uppercase font-black border-b border-stone-300">
                    <th className="py-2.5 px-3 w-8">
                      <input
                        type="checkbox"
                        checked={
                          itemsFiltrados.length > 0 &&
                          itemsFiltrados.every((i) =>
                            seleccionados.includes(i.id),
                          )
                        }
                        onChange={toggleTodosFiltrados}
                        className="rounded border-stone-400 cursor-pointer"
                      />
                    </th>
                    <th className="py-2.5 px-3">Código / Barras</th>
                    <th className="py-2.5 px-3">Rubro</th>
                    <th className="py-2.5 px-3">Ítem</th>
                    <th className="py-2.5 px-3">Marca</th>
                    <th className="py-2.5 px-3 text-right">Costo</th>
                    <th className="py-2.5 px-3 text-right">Venta</th>
                    <th className="py-2.5 px-3">Stock</th>
                    <th className="py-2.5 px-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200">
                  {itemsFiltrados.map((it) => {
                    const tipoItem = (it.tipo || "REPUESTO").toUpperCase();
                    const esServicio = tipoItem === "MANO_DE_OBRA";
                    const alerta =
                      !esServicio &&
                      Number(it.stock_actual) <= Number(it.stock_minimo);
                    const isChecked = seleccionados.includes(it.id);
                    const alternativos = extraerCodigosAlternativos(it);

                    return (
                      <tr
                        key={it.id}
                        className={
                          alerta
                            ? "bg-amber-50/80"
                            : isChecked
                              ? "bg-stone-100/80"
                              : "hover:bg-stone-50"
                        }
                      >
                        <td className="py-2 px-3">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleSeleccion(it.id)}
                            className="rounded border-stone-400 cursor-pointer"
                          />
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          <div className="flex flex-col gap-0.5">
                            <span className="font-mono font-black text-[11px] bg-stone-900 text-white px-2 py-0.5 rounded w-fit">
                              {it.codigo || `ID-${it.id}`}
                            </span>
                            <BarraCodigo codigo={it.codigo} alto={22} />
                            {alternativos.length > 0 && (
                              <span
                                title={alternativos.join(", ")}
                                className="font-mono text-[10px] text-stone-500 font-semibold"
                              >
                                {alternativos.slice(0, 2).join(" · ")}
                                {alternativos.length > 2 ? " +" : ""}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded bg-stone-200 text-stone-800 text-[10px] font-black uppercase">
                            {tipoItem.replace(/_/g, " ")}
                          </span>
                        </td>
                        <td className="py-2 px-3 font-extrabold text-stone-900">
                          <div className="flex items-center gap-2.5">
                            {it.foto_url ? (
                              <img
                                src={it.foto_url}
                                alt={it.nombre}
                                className="w-12 h-12 rounded-lg object-cover border border-stone-300 bg-stone-100 shrink-0"
                              />
                            ) : (
                              <span className="w-12 h-12 rounded-lg bg-stone-100 border border-stone-200 flex items-center justify-center text-stone-400 shrink-0">
                                <ImageIcon className="w-4 h-4" />
                              </span>
                            )}
                            <span>{it.nombre}</span>
                            {estaBajoCosto(it) && (
                              <span title={`Cuesta ${Number(it.precio_costo).toLocaleString("es-AR")} y se vende a ${Number(it.precio_venta).toLocaleString("es-AR")}`} className="ml-1.5 px-1.5 py-0.5 rounded bg-red-600 text-white text-[10px] font-black align-middle">Bajo costo</span>
                            )}
                          </div>
                        </td>
                        <td className="py-2 px-3 text-stone-600 font-medium whitespace-nowrap">
                          {it.marca || "-"}
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-stone-700 whitespace-nowrap">
                          $
                          {Number(it.precio_costo || 0).toLocaleString("es-AR")}
                        </td>
                        <td className="py-2 px-3 text-right font-mono font-black text-stone-900 whitespace-nowrap">
                          $
                          {Number(it.precio_venta || 0).toLocaleString("es-AR")}
                        </td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          {esServicio ? (
                            <span className="text-[11px] font-bold text-stone-500">
                              Servicio
                            </span>
                          ) : (
                            <span
                              className={`px-2 py-0.5 rounded text-[11px] font-mono font-black ${
                                alerta
                                  ? "bg-red-100 text-red-900 border border-red-300"
                                  : "bg-emerald-100 text-emerald-900 border border-emerald-300"
                              }`}
                            >
                              {fmtCant(it.stock_actual, it)} / mín {fmtCant(it.stock_minimo, it)}
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-right whitespace-nowrap space-x-1">
                          {!esServicio && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleAjustar(it.id, -1)}
                                className="bg-stone-200 hover:bg-stone-300 text-stone-900 font-black px-2 py-1 rounded text-[11px] cursor-pointer"
                              >
                                -1
                              </button>
                              <button
                                type="button"
                                onClick={() => handleAjustar(it.id, 1)}
                                className="bg-stone-900 hover:bg-stone-700 text-white font-black px-2 py-1 rounded text-[11px] cursor-pointer"
                              >
                                +1
                              </button>
                            </>
                          )}
                          {codigoParaEtiqueta(it) && (
                            <button
                              type="button"
                              onClick={() => setEtiquetaItem(it)}
                              title="Imprimir etiquetas con código de barras"
                              className="bg-stone-50 hover:bg-stone-100 text-stone-800 border border-stone-300 px-2 py-1 rounded text-[11px] inline-flex items-center align-middle cursor-pointer mr-1"
                            >
                              <Tag className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => abrirEditarItem(it)}
                            title="Editar ítem"
                            className="bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 px-2 py-1 rounded text-[11px] inline-flex items-center align-middle cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleEliminarItem(it)}
                            title="Eliminar ítem"
                            className="bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 px-2 py-1 rounded text-[11px] inline-flex items-center align-middle cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>

      {/* Modal Crear Ítem */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border-2 border-stone-300 rounded-2xl max-w-md w-full p-5 my-8 shadow-2xl relative">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="absolute right-4 top-4 text-stone-500 hover:text-stone-900 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <h3 className="text-base font-black text-stone-900 mb-3">
              Cargar Ítem al Catálogo
            </h3>
            <form onSubmit={handleCrear} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Rubro
                  </label>
                  <select
                    value={form.tipo}
                    onChange={(e) => {
                      const nuevoTipo = e.target.value;
                      setForm((prev) => ({
                        ...prev,
                        tipo: nuevoTipo,
                        codigo:
                          !prev.codigo ||
                          /^(REP|LUB|MO)-\d+$/i.test(prev.codigo.trim())
                            ? generarCodigoSiguiente(items, nuevoTipo)
                            : prev.codigo,
                      }));
                    }}
                    className="w-full border border-stone-300 rounded-lg px-2.5 py-2 font-bold bg-white"
                  >
                    {TIPOS_CATALOGO.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block font-extrabold text-stone-700">
                      Código Principal
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setForm((prev) => ({
                          ...prev,
                          codigo: generarCodigoSiguiente(items, prev.tipo),
                        }))
                      }
                      title="Generar código correlativo"
                      className="text-[10px] font-extrabold text-amber-800 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" /> Auto
                    </button>
                  </div>
                  <input
                    type="text"
                    placeholder="REP-001"
                    value={form.codigo}
                    onKeyDown={enterPasaAlSiguiente}
                    onChange={(e) =>
                      setForm({ ...form, codigo: e.target.value.toUpperCase() })
                    }
                    className="w-full border border-stone-300 rounded-lg px-2.5 py-2 font-mono font-bold"
                  />
                </div>
              </div>

              <div>
                <label className="block font-extrabold text-stone-700 mb-1">
                  Códigos Alternativos / de Barras (opcional)
                </label>
                <input
                  type="text"
                  placeholder="Ej: 7791234567890, EST-12 (separados por coma)"
                  value={form.codigos_alternativos}
                  onKeyDown={enterPasaAlSiguiente}
                  onChange={(e) =>
                    setForm({ ...form, codigos_alternativos: e.target.value })
                  }
                  className="w-full border border-stone-300 rounded-lg px-3 py-2 font-mono"
                />
                {duplicadoNuevo && (
                  <p className="text-[11px] font-bold text-amber-800 mt-1">
                    Atención: el código &ldquo;{duplicadoNuevo.codigo}&rdquo; ya
                    figura en &ldquo;{duplicadoNuevo.item.nombre}&rdquo;.
                  </p>
                )}
              </div>

              <div>
                <label className="block font-extrabold text-stone-700 mb-1">
                  Nombre *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ej: Aceite Elaion F50 10W40 4L o Cambio correa"
                  value={form.nombre}
                  onChange={(e) => setForm({ ...form, nombre: e.target.value })}
                  className="w-full border border-stone-300 rounded-lg px-3 py-2 font-semibold"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Marca / Categoría
                  </label>
                  <input
                    type="text"
                    placeholder="YPF / Bosch / Taller"
                    value={form.marca}
                    onChange={(e) =>
                      setForm({ ...form, marca: e.target.value })
                    }
                    className="w-full border border-stone-300 rounded-lg px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Foto (archivo o URL)
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      placeholder="https://... o archivo"
                      value={form.foto_url}
                      onChange={(e) => {
                        setArchivoFoto(null);
                        setForm({ ...form, foto_url: e.target.value });
                      }}
                      className="w-full border border-stone-300 rounded-lg px-2 py-2"
                    />
                    <label
                      title="Seleccionar imagen"
                      className="px-2.5 py-2 bg-stone-100 hover:bg-stone-200 border border-stone-300 rounded-lg flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <Upload className="w-3.5 h-3.5 text-stone-700" />
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleArchivoStock}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>
              </div>

              {form.tipo !== "MANO_DE_OBRA" && (
                <CampoGranel unidad={form.unidad} capacidad={form.capacidad_envase} onChange={(g) => setForm({ ...form, ...g })} />
              )}

              {form.tipo !== "MANO_DE_OBRA" && (
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-extrabold text-stone-700 mb-1">
                      {esGranel(form) ? `${nombreMedida(form)[0].toUpperCase()}${nombreMedida(form).slice(1)} iniciales` : "Cantidad Inicial"}
                    </label>
                    <input
                      type="text"
                      value={form.stock_actual}
                      onChange={(e) =>
                        setForm({ ...form, stock_actual: e.target.value })
                      }
                      className="w-full border border-stone-300 rounded-lg px-2.5 py-2 font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-extrabold text-stone-700 mb-1">
                      Alerta Stock Mínimo
                    </label>
                    <input
                      type="text"
                      value={form.stock_minimo}
                      onChange={(e) =>
                        setForm({ ...form, stock_minimo: e.target.value })
                      }
                      className="w-full border border-stone-300 rounded-lg px-2.5 py-2 font-mono"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Precio Costo ($)
                  </label>
                  <input
                    type="text"
                    value={form.precio_costo}
                    onChange={(e) =>
                      setForm({ ...form, precio_costo: e.target.value })
                    }
                    className="w-full border border-stone-300 rounded-lg px-2.5 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Precio Venta ($)
                  </label>
                  <input
                    type="text"
                    value={form.precio_venta}
                    onChange={(e) =>
                      setForm({ ...form, precio_venta: e.target.value })
                    }
                    className="w-full border border-stone-300 rounded-lg px-2.5 py-2 font-mono font-bold"
                  />
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-3.5 py-2 rounded-lg border border-stone-300 font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={guardandoNuevo}
                  className="bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white font-extrabold px-4 py-2 rounded-lg flex items-center gap-1 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {guardandoNuevo ? "Guardando..." : "Guardar"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Editar Ítem */}
      {editandoItem && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white border-2 border-stone-300 rounded-2xl max-w-md w-full p-5 my-8 shadow-2xl relative">
            <button
              type="button"
              onClick={() => setEditandoItem(null)}
              className="absolute right-4 top-4 text-stone-500 hover:text-stone-900 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <h3 className="text-base font-black text-stone-900 mb-3">
              Editar Ítem #{editandoItem.id}
            </h3>
            <form onSubmit={handleGuardarEdicion} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Rubro
                  </label>
                  <select
                    value={editForm.tipo}
                    onChange={(e) =>
                      setEditForm({ ...editForm, tipo: e.target.value })
                    }
                    className="w-full border border-stone-300 rounded-lg px-2.5 py-2 font-bold bg-white"
                  >
                    {TIPOS_CATALOGO.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block font-extrabold text-stone-700">
                      Código Principal
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setEditForm((prev) => ({
                          ...prev,
                          codigo: generarCodigoSiguiente(items, prev.tipo),
                        }))
                      }
                      title="Generar código correlativo"
                      className="text-[10px] font-extrabold text-amber-800 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                    >
                      <Sparkles className="w-3 h-3" /> Auto
                    </button>
                  </div>
                  <input
                    type="text"
                    placeholder="REP-001"
                    value={editForm.codigo}
                    onKeyDown={enterPasaAlSiguiente}
                    onChange={(e) =>
                      setEditForm({
                        ...editForm,
                        codigo: e.target.value.toUpperCase(),
                      })
                    }
                    className="w-full border border-stone-300 rounded-lg px-2.5 py-2 font-mono font-bold"
                  />
                  <BarraCodigo codigo={editForm.codigo} alto={32} className="mt-1.5" />
                </div>
              </div>

              <div>
                <label className="block font-extrabold text-stone-700 mb-1">
                  Códigos Alternativos / de Barras (opcional)
                </label>
                <input
                  type="text"
                  placeholder="Ej: 7791234567890, EST-12 (separados por coma)"
                  value={editForm.codigos_alternativos}
                  onKeyDown={enterPasaAlSiguiente}
                  onChange={(e) =>
                    setEditForm({
                      ...editForm,
                      codigos_alternativos: e.target.value,
                    })
                  }
                  className="w-full border border-stone-300 rounded-lg px-3 py-2 font-mono"
                />
                {duplicadoEdicion && (
                  <p className="text-[11px] font-bold text-amber-800 mt-1">
                    Atención: el código &ldquo;{duplicadoEdicion.codigo}&rdquo;
                    ya figura en &ldquo;{duplicadoEdicion.item.nombre}&rdquo;.
                  </p>
                )}
              </div>

              <div>
                <label className="block font-extrabold text-stone-700 mb-1">
                  Nombre *
                </label>
                <input
                  type="text"
                  required
                  value={editForm.nombre}
                  onChange={(e) =>
                    setEditForm({ ...editForm, nombre: e.target.value })
                  }
                  className="w-full border border-stone-300 rounded-lg px-3 py-2 font-semibold"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Marca / Categoría
                  </label>
                  <input
                    type="text"
                    value={editForm.marca}
                    onChange={(e) =>
                      setEditForm({ ...editForm, marca: e.target.value })
                    }
                    className="w-full border border-stone-300 rounded-lg px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Foto (archivo o URL)
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      placeholder="https://... o archivo"
                      value={editForm.foto_url}
                      onChange={(e) => {
                        setArchivoEdicionFoto(null);
                        setEditForm({ ...editForm, foto_url: e.target.value });
                      }}
                      className="w-full border border-stone-300 rounded-lg px-2 py-2"
                    />
                    <label
                      title="Seleccionar imagen"
                      className="px-2.5 py-2 bg-stone-100 hover:bg-stone-200 border border-stone-300 rounded-lg flex items-center justify-center cursor-pointer shrink-0"
                    >
                      <Upload className="w-3.5 h-3.5 text-stone-700" />
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleArchivoEdicion}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>
              </div>

              {editForm.tipo !== "MANO_DE_OBRA" && (
                <CampoGranel unidad={editForm.unidad} capacidad={editForm.capacidad_envase} onChange={(g) => setEditForm({ ...editForm, ...g })} />
              )}

              {editForm.tipo !== "MANO_DE_OBRA" && (
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="block font-extrabold text-stone-700 mb-1">
                      {esGranel(editForm) ? `${nombreMedida(editForm)[0].toUpperCase()}${nombreMedida(editForm).slice(1)} actuales` : "Stock Actual"}
                    </label>
                    <input
                      type="text"
                      value={editForm.stock_actual}
                      onChange={(e) =>
                        setEditForm({
                          ...editForm,
                          stock_actual: e.target.value,
                        })
                      }
                      className="w-full border border-stone-300 rounded-lg px-2.5 py-2 font-mono font-bold"
                    />
                  </div>
                  <div>
                    <label className="block font-extrabold text-stone-700 mb-1">
                      Alerta Stock Mínimo
                    </label>
                    <input
                      type="text"
                      value={editForm.stock_minimo}
                      onChange={(e) =>
                        setEditForm({
                          ...editForm,
                          stock_minimo: e.target.value,
                        })
                      }
                      className="w-full border border-stone-300 rounded-lg px-2.5 py-2 font-mono"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Precio Costo ($)
                  </label>
                  <input
                    type="text"
                    value={editForm.precio_costo}
                    onChange={(e) =>
                      setEditForm({ ...editForm, precio_costo: e.target.value })
                    }
                    className="w-full border border-stone-300 rounded-lg px-2.5 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-extrabold text-stone-700 mb-1">
                    Precio Venta ($)
                  </label>
                  <input
                    type="text"
                    value={editForm.precio_venta}
                    onChange={(e) =>
                      setEditForm({ ...editForm, precio_venta: e.target.value })
                    }
                    className="w-full border border-stone-300 rounded-lg px-2.5 py-2 font-mono font-bold"
                  />
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditandoItem(null)}
                  className="px-3.5 py-2 rounded-lg border border-stone-300 font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={guardandoEdicion}
                  className="bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white font-extrabold px-4 py-2 rounded-lg flex items-center gap-1 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {guardandoEdicion ? "Guardando..." : "Guardar cambios"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
