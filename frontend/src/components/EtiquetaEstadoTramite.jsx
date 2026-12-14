const ESTADO_TRAMITE = {
  PENDIENTE: { texto: "Faltan datos", clase: "bg-stone-100 text-stone-700 border-stone-300" },
  COMPLETO: { texto: "Datos completos · en revisión", clase: "bg-amber-100 text-stone-900 border-amber-400" },
  EN_PROCESO: { texto: "Lo estamos configurando", clase: "bg-sky-100 text-sky-900 border-sky-300" },
  ACTIVO: { texto: "Activo", clase: "bg-emerald-100 text-emerald-900 border-emerald-300" },
};

export default function EtiquetaEstado({ estado }) {
  const e = ESTADO_TRAMITE[estado] || ESTADO_TRAMITE.PENDIENTE;
  return <span className={`inline-block text-xs font-extrabold px-2 py-0.5 rounded border ${e.clase}`}>{e.texto}</span>;
}

