// Facturación ARCA con ARCA_SIMULAR=true: solo comprobantes DE PRUEBA, marcados sin validez fiscal.
process.env.ARCA_SIMULAR = "true";
const test = require("node:test");
const { main } = require("./support/arca-suite");

test("ARCA modo prueba: emite comprobantes de prueba marcados", { timeout: 60000 }, async () => {
  await main();
});
