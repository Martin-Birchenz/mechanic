import { esGranel, fmtCant } from "../lib/granel";

// Resumen de tambores, bidones y garrafas de gas: cuánto queda y cuáles hay que reponer.
export default function LiquidosGranel({ items }) {
  const lista = items.filter((i) => esGranel(i) && String(i.tipo || "").toUpperCase() !== "MANO_DE_OBRA");
  if (lista.length === 0) return null;
  const bajos = lista.filter((i) => Number(i.stock_actual) <= Number(i.stock_minimo)).length;
  return (
    <section aria-label="Líquidos y gases a granel" className="bg-white border border-stone-300 rounded-xl p-3 space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-black">Líquidos y gases a granel</h2>
        <p className={`text-xs font-bold ${bajos > 0 ? "text-red-700" : "text-stone-600"}`}>
          {bajos > 0 ? `${bajos} para reponer` : "Todo en orden"}
        </p>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2">
        {lista.map((i) => {
          const stock = Number(i.stock_actual) || 0;
          const minimo = Number(i.stock_minimo) || 0;
          const cap = Number(i.capacidad_envase) || 0;
          const tope = Math.max(cap, stock, minimo * 3, 1);
          const bajo = stock <= minimo;
          return (
            <li key={i.id}>
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-xs font-extrabold truncate">{i.nombre}</p>
                <p className={`text-xs font-mono font-black whitespace-nowrap ${bajo ? "text-red-700" : "text-stone-800"}`}>{fmtCant(stock, i)}</p>
              </div>
              <div className="relative mt-1 h-2.5 rounded-full bg-stone-200 overflow-hidden" role="img" aria-label={`Quedan ${fmtCant(stock, i)}`}>
                <span className={`absolute inset-y-0 left-0 rounded-full ${bajo ? "bg-red-600" : "bg-emerald-600"}`} style={{ width: `${Math.min(100, (stock / tope) * 100)}%` }} />
                {minimo > 0 && <span aria-hidden="true" className="absolute inset-y-0 w-[3px] bg-stone-900" style={{ left: `${Math.min(100, (minimo / tope) * 100)}%` }} />}
              </div>
              <p className="mt-1 text-[11px] font-semibold text-stone-600">
                {bajo ? "Queda poco: hay que reponer." : cap > 0 ? `Equivale a ${new Intl.NumberFormat("es-AR", { maximumFractionDigits: 1 }).format(stock / cap)} envases de ${fmtCant(cap, i)}.` : `Mínimo: ${fmtCant(minimo, i)}.`}
              </p>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
