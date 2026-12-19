import { unidadGranel, nombreMedida } from "../lib/granel";

// Casilla "se mide a granel" (litros o kilos) + capacidad del envase. Sirve para el alta y la edición del stock.
export default function CampoGranel({ unidad, capacidad, onChange }) {
  const medida = unidadGranel({ unidad });
  const granel = medida !== null;
  const kilos = medida === "KG";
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
          <span className="font-extrabold text-stone-800">Se mide a granel (litros o kilos)</span>
          <span className="block text-stone-600 font-semibold">Aceite y refrigerante en litros; garrafas de gas en kilos. Se descuenta en cada orden y avisa cuando queda poco.</span>
        </span>
      </label>
      {granel && (
        <div className="space-y-2">
          <label className="block text-xs">
            <span className="block font-extrabold text-stone-700 mb-1">Se mide en</span>
            <select
              value={medida}
              onChange={(e) => onChange({ unidad: e.target.value, capacidad_envase: capacidad })}
              className="w-full border border-stone-300 rounded-lg px-2.5 py-2 font-semibold bg-white"
            >
              <option value="L">Litros (aceite, refrigerante, líquido de frenos)</option>
              <option value="KG">Kilos (garrafas de gas)</option>
            </select>
          </label>
          <label className="block text-xs">
            <span className="block font-extrabold text-stone-700 mb-1">
              {kilos ? "Kilos de la garrafa (ej. 13 o 10)" : "Litros del envase (ej. 205 para un tambor, 4 para un bidón)"}
            </span>
            <input
              type="text"
              inputMode="decimal"
              value={capacidad ?? ""}
              onChange={(e) => onChange({ unidad: medida, capacidad_envase: e.target.value })}
              placeholder={kilos ? "13" : "205"}
              className="w-full border border-stone-300 rounded-lg px-2.5 py-2 font-mono"
            />
            <span className="block mt-1 font-semibold text-stone-600">
              En «Cantidad» cargá los {nombreMedida({ unidad: medida })} que hay.{kilos ? " Para gastar 450 g, en la orden poné 0,45." : ""} El precio es por {kilos ? "kilo" : "litro"}.
            </span>
          </label>
        </div>
      )}
    </div>
  );
}
