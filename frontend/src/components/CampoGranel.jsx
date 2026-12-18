import { esGranel } from "../lib/granel";

// Casilla "es un líquido a granel" + capacidad del envase. Sirve para el alta y la edición del stock.
export default function CampoGranel({ unidad, capacidad, onChange }) {
  const granel = esGranel({ unidad });
  return (
    <div className="border border-stone-200 rounded-lg p-2.5 bg-stone-50 space-y-2">
      <label className="flex items-start gap-2 cursor-pointer">
        <input
          type="checkbox"
          checked={granel}
          onChange={(e) => onChange({ unidad: e.target.checked ? "L" : "u", capacidad_envase: e.target.checked ? capacidad : "" })}
          className="mt-0.5 h-4 w-4 accent-stone-900"
        />
        <span className="text-xs">
          <span className="font-extrabold text-stone-800">Es un líquido a granel (se mide en litros)</span>
          <span className="block text-stone-600 font-semibold">Aceite, refrigerante, líquido de frenos. Se descuenta por litros en cada orden.</span>
        </span>
      </label>
      {granel && (
        <label className="block text-xs">
          <span className="block font-extrabold text-stone-700 mb-1">Litros del envase (ej. 205 para un tambor, 4 para un bidón)</span>
          <input
            type="text"
            inputMode="decimal"
            value={capacidad ?? ""}
            onChange={(e) => onChange({ unidad: "L", capacidad_envase: e.target.value })}
            placeholder="205"
            className="w-full border border-stone-300 rounded-lg px-2.5 py-2 font-mono"
          />
          <span className="block mt-1 font-semibold text-stone-600">En «Cantidad» cargá los litros que hay. El precio es por litro.</span>
        </label>
      )}
    </div>
  );
}
