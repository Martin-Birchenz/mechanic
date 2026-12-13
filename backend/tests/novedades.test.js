// Novedades del taller: solo el admin las maneja, cada taller ve las suyas, máximo 8, y la página pública las muestra.
const path = require("path");
const test = require("node:test");
const assert = require("node:assert/strict");
const BACKEND = path.join(__dirname, "..");
process.env.JWT_SECRET = "x".repeat(48);
process.env.NODE_ENV = "test";
delete process.env.GEMINI_API_KEY;
const jwt = require(path.join(BACKEND, "node_modules/jsonwebtoken"));

let NOV, id, subidas, sinTabla;
const reset = () => { NOV = [{ id: 1, taller_id: 4, imagen_url: "https://x/a.jpg", titulo: "Promo" }, { id: 2, taller_id: 9, imagen_url: "https://x/ajena.jpg", titulo: "Ajena" }]; id = 10; subidas = 0; sinTabla = false; };
reset();
const fakePool = {
  async execute(sql, params = []) {
    if (/FROM talleres/.test(sql)) return [[{ id: 4, nombre: "Fischer", slug: "fischer" }]];
    return [[]];
  },
  async query(sql, params = []) {
    if (/INSERT INTO auditoria/.test(sql)) return [{ insertId: 1 }];
    if (/FROM taller_novedades/.test(sql) && sinTabla) throw new Error("Table 'taller_novedades' doesn't exist");
    if (/SELECT COUNT\(\*\) AS total FROM taller_novedades WHERE taller_id = \?/.test(sql)) return [[{ total: NOV.filter((n) => n.taller_id === params[0]).length }]];
    if (/SELECT id, imagen_url, titulo FROM taller_novedades WHERE taller_id = \?/.test(sql)) return [NOV.filter((n) => n.taller_id === params[0]).sort((a, b) => b.id - a.id)];
    if (/INSERT INTO taller_novedades/.test(sql)) { NOV.push({ id: ++id, taller_id: params[0], imagen_url: params[1], titulo: params[2] }); return [{ insertId: id }]; }
    if (/DELETE FROM taller_novedades WHERE id = \? AND taller_id = \?/.test(sql)) { const n = NOV.length; NOV = NOV.filter((x) => !(x.id === params[0] && x.taller_id === params[1])); return [{ affectedRows: n - NOV.length }]; }
    return [[]];
  },
};
const dbPath = require.resolve(path.join(BACKEND, "src/config/db"));
require.cache[dbPath] = { id: dbPath, filename: dbPath, loaded: true, exports: fakePool };
const cloudPath = require.resolve(path.join(BACKEND, "src/config/cloudinary"));
require.cache[cloudPath] = { id: cloudPath, filename: cloudPath, loaded: true, exports: { subirBufferACloudinary: async () => `https://res.cloudinary.test/novedad-${++subidas}.jpg` } };
const app = require(path.join(BACKEND, "src/app"));
const tok = (o) => jwt.sign({ userId: 7, tallerId: 4, rol: "ADMIN", nombre: "Gonzalo", ...o }, process.env.JWT_SECRET, { expiresIn: "1h" });

test("novedades del taller", async () => {
  const server = app.listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  let n = 0;
  const call = async (method, url, { token = tok(), form } = {}) => {
    const r = await fetch(base + url, { method, headers: { Authorization: `Bearer ${token}`, "X-Forwarded-For": `172.40.0.${++n}` }, body: form });
    let j = {}; try { j = await r.json(); } catch {}
    return { status: r.status, body: j };
  };
  const imagen = (titulo) => { const f = new FormData(); f.append("imagen", new Blob([Buffer.from("fakejpg")], { type: "image/jpeg" }), "v.jpg"); if (titulo) f.append("titulo", titulo); return f; };
  try {
    // permisos
    assert.equal((await call("GET", "/api/gestion/novedades", { token: tok({ rol: "MECANICO" }) })).status, 403);
    assert.equal((await call("POST", "/api/gestion/novedades", { token: tok({ rol: "MECANICO" }), form: imagen() })).status, 403);
    assert.equal((await call("DELETE", "/api/gestion/novedades/1", { token: tok({ rol: "MECANICO" }) })).status, 403);

    // cada taller ve solo las suyas
    let r = await call("GET", "/api/gestion/novedades");
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.data.map((x) => x.id), [1]);

    // sin imagen no sube; con archivo que no es imagen tampoco
    assert.equal((await call("POST", "/api/gestion/novedades", { form: new FormData() })).status, 400);
    const noImg = new FormData(); noImg.append("imagen", new Blob(["hola"], { type: "text/plain" }), "a.txt");
    assert.equal((await call("POST", "/api/gestion/novedades", { form: noImg })).status, 400);
    assert.equal(subidas, 0);

    // sube y queda en SU taller
    r = await call("POST", "/api/gestion/novedades", { form: imagen("Sorteo Día del Padre") });
    assert.equal(r.status, 201);
    assert.equal(NOV.find((x) => x.id === r.body.data.id).taller_id, 4);
    assert.equal(NOV.find((x) => x.id === r.body.data.id).titulo, "Sorteo Día del Padre");

    // máximo 8 por taller (los de otro taller no cuentan)
    for (let i = 0; i < 6; i++) assert.equal((await call("POST", "/api/gestion/novedades", { form: imagen() })).status, 201);
    assert.equal(NOV.filter((x) => x.taller_id === 4).length, 8);
    const subidasAntes = subidas;
    r = await call("POST", "/api/gestion/novedades", { form: imagen() });
    assert.equal(r.status, 400);
    assert.match(r.body.message || "", /8 novedades/);
    assert.equal(subidas, subidasAntes, "no sube la imagen si ya está lleno");

    // no se puede borrar la de otro taller
    assert.equal((await call("DELETE", "/api/gestion/novedades/2")).status, 404);
    assert.ok(NOV.some((x) => x.id === 2));
    assert.equal((await call("DELETE", "/api/gestion/novedades/abc")).status, 400);
    assert.equal((await call("DELETE", "/api/gestion/novedades/1")).status, 200);
    assert.ok(!NOV.some((x) => x.id === 1));

    // la página pública muestra las del taller y ninguna ajena
    r = await fetch(base + "/api/public/fischer").then(async (x) => ({ status: x.status, body: await x.json() }));
    assert.equal(r.status, 200);
    assert.equal(r.body.data.novedades.length, 7);
    assert.ok(r.body.data.novedades.every((x) => !/ajena/.test(x.imagen_url)));

    // si la tabla todavía no existe, la página sigue andando
    sinTabla = true;
    r = await fetch(base + "/api/public/fischer").then(async (x) => ({ status: x.status, body: await x.json() }));
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.data.novedades, []);
  } finally { server.close(); }
});
