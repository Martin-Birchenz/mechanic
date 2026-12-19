// Texto del aviso cuando una orden usa más stock del que hay cargado (la orden se guarda igual).
export function textoFaltantes(faltantes) {
  if (!Array.isArray(faltantes) || faltantes.length === 0) return null;
  const f = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 3 });
  const lineas = faltantes.map((x) => `• ${x.nombre}: pusiste ${f.format(x.pedido)} y en stock había ${f.format(x.disponible)}`);
  return `La orden se guardó, pero no alcanza el stock de:\n${lineas.join("\n")}\n\nRevisá el stock de esos artículos.`;
}
