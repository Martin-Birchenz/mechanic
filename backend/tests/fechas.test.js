// De 21 a 24 h (hora argentina) en UTC ya es mañana: la caja tiene que seguir en el día de hoy.
const path = require("node:path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");

const consultas = [];
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: { execute: async (sql, params) => { consultas.push({ sql, params }); return [[]]; } } };
const cajaService = require(path.join(BACKEND, "src/services/caja.service"));

test("a las 22:30 la caja es la de hoy y busca los cobros en hora argentina", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-26T01:30:00Z") });
  const r = await cajaService.obtenerResumenDiario(4);
  assert.equal(r.fecha, "2026-12-25");
  assert.equal(consultas.length, 2);
  for (const c of consultas) {
    assert.deepEqual(c.params, [4, "2026-12-25"]);
    assert.match(c.sql, /DATE\(CONVERT_TZ\((p\.)?created_at, @@session\.time_zone, '-03:00'\)\)/);
  }
});
