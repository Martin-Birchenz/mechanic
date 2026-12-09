// Patentes: autos y motos, con o sin espacios/guiones; mismo criterio en alta, edición y portal público.
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
const {
  crearClienteVehiculoSchema,
  actualizarClienteVehiculoSchema,
} = require(path.join(BACKEND, "src/schemas/cliente-vehiculo.schema"));
const { consultaPublicaSchema } = require(path.join(BACKEND, "src/schemas/portal.schema"));
const { PATENTE_EN_TEXTO } = require(path.join(BACKEND, "src/utils/patente"));

const base = { nombre_completo: "Juan Pérez", telefono: "3435000001", marca: "Honda", modelo: "Wave" };
const validas = [
  ["AB123CD", "AB123CD"], ["ABC123", "ABC123"], ["A123BCD", "A123BCD"], ["123ABC", "123ABC"],
  ["ab 123 cd", "AB123CD"], ["ab-123-cd", "AB123CD"], [" a123 bcd ", "A123BCD"], ["123-abc", "123ABC"], ["abc.123", "ABC123"],
];
const invalidas = ["", "AB12CD3", "ABCD123", "12345", "1234567", "AB123C", "A1234BC", "ÁB123CD", "AB123CDE", "ABC1234", "AB 12 3CD4"];

test("alta de cliente y vehículo: acepta y normaliza", () => {
  for (const [entrada, esperada] of validas) {
    const r = crearClienteVehiculoSchema.safeParse({ ...base, patente: entrada });
    assert.ok(r.success, `debería aceptar ${JSON.stringify(entrada)}: ${r.error?.message}`);
    assert.equal(r.data.patente, esperada);
  }
  for (const entrada of invalidas) {
    assert.equal(crearClienteVehiculoSchema.safeParse({ ...base, patente: entrada }).success, false, `debería rechazar ${JSON.stringify(entrada)}`);
  }
  assert.equal(crearClienteVehiculoSchema.safeParse(base).success, false, "la patente es obligatoria");
});

test("edición: patente opcional, pero si viene se valida y normaliza", () => {
  assert.ok(actualizarClienteVehiculoSchema.safeParse({ marca: "Fiat" }).success);
  assert.equal(actualizarClienteVehiculoSchema.safeParse({ marca: "Fiat" }).data.patente, undefined);
  assert.equal(actualizarClienteVehiculoSchema.parse({ patente: "a 123 bcd" }).patente, "A123BCD");
  assert.equal(actualizarClienteVehiculoSchema.safeParse({ patente: "AB12CD3" }).success, false);
});

test("portal público: misma regla", () => {
  for (const [entrada, esperada] of validas) {
    const r = consultaPublicaSchema.safeParse({ patente: entrada });
    assert.ok(r.success, `portal debería aceptar ${JSON.stringify(entrada)}`);
    assert.equal(r.data.patente, esperada);
  }
  for (const entrada of invalidas) {
    assert.equal(consultaPublicaSchema.safeParse({ patente: entrada }).success, false, `portal debería rechazar ${JSON.stringify(entrada)}`);
  }
});

test("chatbot: encuentra la patente dentro de un mensaje", () => {
  const cases = [["hola mi patente es AB123CD gracias", "AB123CD"], ["ABC123", "ABC123"], ["moto A123BCD por favor", "A123BCD"], ["la 123ABC está lista?", "123ABC"]];
  for (const [msg, esperada] of cases) {
    const m = msg.toUpperCase().match(PATENTE_EN_TEXTO);
    assert.ok(m, msg);
    assert.equal(m[0], esperada);
  }
  assert.equal("hola, quiero un turno para el martes".toUpperCase().match(PATENTE_EN_TEXTO), null);
  assert.equal("llamame al 3435611122".toUpperCase().match(PATENTE_EN_TEXTO), null);
});
