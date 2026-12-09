// Tema de marca por taller: color y mensaje de bienvenida en el portal público (base simulada con estado).
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.GEMINI_API_KEY;

const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

let migrado = true; // ¿ya existen las columnas nuevas?
const taller = { id: 1, nombre: "Mecánica Fischer", slug: "fischer", telefono: "3435611122", direccion: "Maciá", horarios: null, logo_url: null, descripcion_servicios: null, color_marca: null, mensaje_bienvenida: null };
let ultimoUpdate = null;

const fakePool = {
  async execute(sql, params = []) {
    if (/FROM talleres\s+WHERE LOWER\(TRIM\(slug\)\)/.test(sql)) {
      if (!migrado && /color_marca/.test(sql)) {
        const e = new Error("Unknown column 'color_marca' in 'field list'");
        e.code = "ER_BAD_FIELD_ERROR";
        throw e;
      }
      if (String(params[0]).toLowerCase() !== taller.slug) return [[]];
      const fila = { ...taller };
      if (!/color_marca/.test(sql)) { delete fila.color_marca; delete fila.mensaje_bienvenida; }
      return [[fila]];
    }
    return [[]];
  },
  async query(sql, params = []) {
    if (/INSERT INTO auditoria/i.test(sql)) return [{ insertId: 1 }];
    if (/UPDATE talleres/.test(sql)) {
      ultimoUpdate = { sql, params };
      // Orden: nombre, tel, dir, horarios, flagLogo, logo, descripcion, flagColor, color, flagMsg, msg, ...
      const [fc, color, fm, msg] = params.slice(7, 11);
      if (fc) taller.color_marca = color;
      if (fm) taller.mensaje_bienvenida = msg;
      return [{ affectedRows: 1 }];
    }
    return [[]];
  },
  async getConnection() { return { release() {}, query: async () => [[]] }; },
};
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePool };

const app = require(path.join(BACKEND, "src/app"));
const firmar = (rol) => jwt.sign({ userId: 1, tallerId: 1, rol, nombre: rol }, process.env.JWT_SECRET, { expiresIn: "1h" });
const admin = firmar("ADMIN");
const mecanico = firmar("MECANICO");

let fails = 0;
const fallidas = [];
const check = (name, cond, extra = "") => {
  if (!cond) { fails += 1; fallidas.push(name); }
  console.log(`${cond ? "PASS" : "FAIL"}  ${name}${extra !== "" ? "  -> " + extra : ""}`);
};
const esperar = () => new Promise((r) => setTimeout(r, 60));

async function main() {
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  let ipN = 0;
  const call = async (method, url, { tok, body } = {}) => {
    const headers = { "Content-Type": "application/json", "X-Forwarded-For": `172.31.0.${++ipN}` };
    if (tok) headers.Authorization = `Bearer ${tok}`;
    const res = await fetch(base + url, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
    let json = {};
    try { json = await res.json(); } catch {}
    await esperar();
    return { status: res.status, json };
  };
  const guardar = (body, tok = admin) => call("PUT", "/api/gestion/mi-taller", { tok, body });

  console.log("\n== Portal público ==");
  let r = await call("GET", "/api/public/fischer");
  check("sin tema cargado, el portal responde igual (color vacío)", r.status === 200 && !r.json.data.color_marca, r.status);

  console.log("\n== Guardar el tema (Mi Taller) ==");
  r = await guardar({ nombre: "Mecánica Fischer", color_marca: "#d8201f", mensaje_bienvenida: "Consultá el estado de tu auto en el momento." });
  check("el administrador guarda color y mensaje", r.status === 200, r.status);
  r = await call("GET", "/api/public/fischer");
  check("el portal devuelve el color (normalizado en mayúsculas)", r.json.data.color_marca === "#D8201F", r.json.data?.color_marca);
  check("el portal devuelve el mensaje de bienvenida", r.json.data.mensaje_bienvenida === "Consultá el estado de tu auto en el momento.");

  console.log("\n== Validaciones ==");
  for (const malo of ["rojo", "#12345", "#GGGGGG", "red; background:url(x)", "#D8201F00", "<script>"]) {
    r = await guardar({ color_marca: malo });
    check(`color inválido rechazado (400): ${malo}`, r.status === 400, r.status);
  }
  r = await guardar({ mensaje_bienvenida: "x".repeat(161) });
  check("mensaje de más de 160 caracteres rechazado (400)", r.status === 400, r.status);
  check("lo rechazado no pisó lo guardado", taller.color_marca === "#D8201F" && taller.mensaje_bienvenida.startsWith("Consultá"));
  r = await guardar({ nombre: "Mecánica Fischer" });
  check("guardar sin esos campos no los borra", r.status === 200 && taller.color_marca === "#D8201F" && taller.mensaje_bienvenida.startsWith("Consultá"));
  r = await guardar({ color_marca: "", mensaje_bienvenida: "" });
  check("mandarlos vacíos vuelve al diseño estándar", r.status === 200 && taller.color_marca === null && taller.mensaje_bienvenida === null);
  r = await guardar({ color_marca: "#000000" }, mecanico);
  check("el mecánico no puede cambiar el tema (403)", r.status === 403 && taller.color_marca === null, r.status);

  console.log("\n== Migración todavía sin correr ==");
  migrado = false;
  r = await call("GET", "/api/public/fischer");
  check("el portal sigue funcionando (200) con el diseño estándar", r.status === 200 && r.json.data.nombre === "Mecánica Fischer" && !r.json.data.color_marca, r.status);
  r = await call("GET", "/api/public/no-existe");
  check("un taller inexistente sigue dando 404", r.status === 404, r.status);

  server.close();
  assert.equal(fails, 0, `Fallaron ${fails} verificaciones: ${fallidas.join(" | ")}`);
}

test("Tema de marca por taller", { timeout: 60000 }, async () => {
  await main();
});
