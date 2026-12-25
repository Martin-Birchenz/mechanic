import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ListChecks, X, ArrowRight, Lightbulb } from "lucide-react";
import { GUIAS, RECORRIDO, guiaDeRuta } from "../lib/guias";

const CLAVE = "guias_vistas";
const leerVistas = () => {
  try { return JSON.parse(localStorage.getItem(CLAVE)) || {}; } catch { return {}; }
};

// Botón "Paso a paso": explica, en cada pantalla, qué hacer y en qué orden para tener un buen flujo de trabajo.
export default function GuiaPasos() {
  const { pathname } = useLocation();
  // Con "key" cada pantalla arranca con la guía cerrada.
  return <GuiaDePantalla key={pathname} pathname={pathname} />;
}

function GuiaDePantalla({ pathname }) {
  const navigate = useNavigate();
  const guia = guiaDeRuta(pathname);
  const [abierta, setAbierta] = useState(false);
  const [vista, setVista] = useState("pantalla");
  const [vistas, setVistas] = useState(leerVistas);

  useEffect(() => {
    if (!abierta) return undefined;
    const esc = (e) => { if (e.key === "Escape") setAbierta(false); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [abierta]);

  if (!guia) return null;
  const ruta = pathname === "/admin/tablero" ? "/admin/ordenes" : pathname;
  const nueva = !vistas[ruta];

  const abrir = () => {
    setAbierta(true);
    if (nueva) {
      const nuevas = { ...vistas, [ruta]: true };
      setVistas(nuevas);
      try { localStorage.setItem(CLAVE, JSON.stringify(nuevas)); } catch { /* sin almacenamiento */ }
    }
  };
  const ir = (r) => { setAbierta(false); navigate(r); };

  return (
    <div className="print:hidden">
      {!abierta && (
        <button
          type="button"
          onClick={abrir}
          aria-label="Ver el paso a paso de esta pantalla"
          className="fixed bottom-[4.75rem] right-4 z-[60] flex items-center gap-2 bg-amber-500 text-stone-900 rounded-full pl-3.5 pr-3.5 sm:pr-4 py-3 sm:py-2.5 shadow-lg hover:bg-amber-400 cursor-pointer"
        >
          <ListChecks className="w-5 h-5" />
          <span className="text-xs font-extrabold hidden sm:inline">Paso a paso</span>
          {nueva && <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-red-600 ring-2 ring-white animate-pulse" aria-hidden="true" />}
        </button>
      )}

      {abierta && (
        <div className="fixed inset-0 z-[70] bg-stone-900/50 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={() => setAbierta(false)}>
          <section
            role="dialog"
            aria-label="Paso a paso"
            onClick={(e) => e.stopPropagation()}
            className="bg-white w-full sm:max-w-lg max-h-[88vh] overflow-y-auto sm:rounded-2xl rounded-t-2xl shadow-2xl"
          >
            <header className="sticky top-0 bg-white border-b border-stone-200 px-5 pt-4 pb-3 flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] font-extrabold text-amber-700">Paso a paso</p>
                <h2 className="text-lg font-black text-stone-900 leading-tight">{vista === "pantalla" ? guia.titulo : "Recorrido de tu taller"}</h2>
              </div>
              <button type="button" onClick={() => setAbierta(false)} aria-label="Cerrar" className="p-1.5 rounded-lg hover:bg-stone-100 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </header>

            <div className="px-5 py-4 space-y-4">
              <div className="flex gap-2 text-xs font-extrabold">
                <button type="button" onClick={() => setVista("pantalla")} className={`px-3 py-1.5 rounded-lg cursor-pointer ${vista === "pantalla" ? "bg-stone-900 text-white" : "bg-stone-100 text-stone-700"}`}>Esta pantalla</button>
                <button type="button" onClick={() => setVista("recorrido")} className={`px-3 py-1.5 rounded-lg cursor-pointer ${vista === "recorrido" ? "bg-stone-900 text-white" : "bg-stone-100 text-stone-700"}`}>Recorrido completo</button>
              </div>

              {vista === "pantalla" ? (
                <>
                  <p className="text-sm font-semibold text-stone-700">{guia.para}</p>
                  <ol className="space-y-2.5">
                    {guia.pasos.map((p, i) => (
                      <li key={i} className="flex gap-3">
                        <span className="shrink-0 w-6 h-6 rounded-full bg-amber-100 text-amber-900 text-xs font-black flex items-center justify-center">{i + 1}</span>
                        <span className="text-sm font-semibold text-stone-800 leading-snug">{p}</span>
                      </li>
                    ))}
                  </ol>
                  {guia.tips?.length > 0 && (
                    <div className="bg-stone-50 border border-stone-200 rounded-xl p-3 space-y-1.5">
                      {guia.tips.map((t, i) => (
                        <p key={i} className="flex gap-2 text-xs font-semibold text-stone-700"><Lightbulb className="w-4 h-4 shrink-0 text-amber-600" />{t}</p>
                      ))}
                    </div>
                  )}
                  {guia.siguiente?.length > 0 && (
                    <div>
                      <p className="text-xs font-extrabold text-stone-500 mb-1.5">Después, seguí con:</p>
                      <div className="flex flex-wrap gap-2">
                        {guia.siguiente.map((r) => (
                          <button key={r} type="button" onClick={() => ir(r)} className="inline-flex items-center gap-1.5 text-xs font-extrabold bg-stone-900 text-white rounded-lg px-3 py-1.5 cursor-pointer">
                            {GUIAS[r]?.titulo || r}<ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <ol className="space-y-2">
                  {RECORRIDO.map((r) => (
                    <li key={r.ruta}>
                      <button type="button" onClick={() => ir(r.ruta)} className={`w-full text-left rounded-xl border px-3 py-2.5 cursor-pointer hover:border-amber-400 ${r.ruta === ruta ? "border-amber-400 bg-amber-50" : "border-stone-200"}`}>
                        <span className="block text-sm font-black text-stone-900">{r.titulo}</span>
                        <span className="block text-xs font-semibold text-stone-600">{r.detalle}</span>
                      </button>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
