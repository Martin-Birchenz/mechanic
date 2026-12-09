// Facturación ARCA en modo normal (producción): sin ARCA_SIMULAR no se puede emitir nada.
process.env.ARCA_SIMULAR = "false";
const test = require("node:test");
const { main } = require("./support/arca-suite");

test("ARCA modo normal: no emite comprobantes sin certificado", { timeout: 60000 }, async () => {
  await main();
});
