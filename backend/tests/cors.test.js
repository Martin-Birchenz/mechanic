// CORS: solo el frontend propio puede llamar a la API desde un navegador.
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
process.env.FRONTEND_URL = "https://gestocar.mbsoftware.com.ar/";
delete process.env.GEMINI_API_KEY;
const fakePool = { async query() { return [[]]; }, async execute() { return [[]]; }, async getConnection() { throw new Error("no se usa"); } };
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePool };
const app = require(path.join(BACKEND, "src/app"));

test("CORS acepta solo orígenes propios", async () => {
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  let n = 0;
  const acao = async (origin) => {
    const r = await fetch(base + "/api/gestion/proveedores", { method: "OPTIONS", headers: { Origin: origin, "Access-Control-Request-Method": "GET", "X-Forwarded-For": `172.29.0.${++n}` } });
    return r.headers.get("access-control-allow-origin");
  };
  try {
    for (const ok of ["https://gestocar.mbsoftware.com.ar", "https://www.mbsoftware.com.ar", "https://mechanic-bojwoomcq-birchenz.vercel.app", "https://mechanic-git-feat-x-birchenz.vercel.app", "http://localhost:5173"]) {
      assert.equal(await acao(ok), ok, ok);
    }
    for (const mal of ["https://evil.vercel.app", "https://mbsoftware.com.ar.evil.com", "https://evilmbsoftware.com.ar", "http://gestocar.mbsoftware.com.ar", "https://mechanic-x-otro.vercel.app", "https://otro.com"]) {
      assert.equal(await acao(mal), null, mal);
    }
  } finally { server.close(); }
});
