import { useEffect, useState, useCallback } from "react";
import { apiFetch } from "../../api/client";
import AdminNavbar from "../../components/AdminNavbar";
import { UserPlus } from "lucide-react";
import Cargando from "../../components/Cargando";

const ROLES = { ADMIN: "Administrador", MECANICO: "Mecánico" };
const inp = "w-full border border-stone-300 rounded-lg px-2.5 py-2 text-sm font-semibold bg-white";
const VACIO = { nombre: "", email: "", password: "", rol: "MECANICO" };

function Fila({ u, onCambio, onAviso, onError }) {
  const [abierto, setAbierto] = useState(false);
  const [clave, setClave] = useState("");

  const cambiar = async (cuerpo, ok) => {
    onError("");
    try {
      await apiFetch(`/gestion/usuarios/${u.id}`, { method: "PATCH", body: JSON.stringify(cuerpo) });
      onAviso(ok); setClave(""); onCambio();
    } catch (e) { onError(e.message); }
  };

  return (
    <li className="border-b border-stone-100 last:border-0">
      <button type="button" onClick={() => setAbierto(!abierto)} className="w-full px-4 py-3 flex flex-wrap items-center gap-3 text-left cursor-pointer hover:bg-stone-50">
        <span className="flex-1 min-w-44">
          <span className={`block font-extrabold text-sm ${u.activo ? "" : "text-stone-400 line-through"}`}>{u.nombre}{u.soy_yo ? " (vos)" : ""}</span>
          <span className="block text-xs font-semibold text-stone-500 break-all">{u.email}</span>
        </span>
        <span className="text-xs font-black px-2 py-1 rounded-full bg-stone-100 text-stone-700">{ROLES[u.rol] || u.rol}</span>
        {!u.activo && <span className="text-xs font-black px-2 py-1 rounded-full bg-red-100 text-red-800">Desactivado</span>}
      </button>
      {abierto && (
        <div className="px-4 pb-4 grid sm:grid-cols-2 gap-4 bg-stone-50">
          <div className="space-y-1.5 pt-3">
            <label className="text-xs font-bold block">Rol
              <select value={u.rol} disabled={u.soy_yo} onChange={(e) => cambiar({ rol: e.target.value }, "Rol cambiado. Tiene que volver a entrar.")} className={inp}>
                <option value="MECANICO">Mecánico (órdenes, presupuestos, clientes, stock)</option>
                <option value="ADMIN">Administrador (todo, incluida la plata)</option>
              </select>
            </label>
            {u.soy_yo && <p className="text-[11px] font-semibold text-stone-500">No podés cambiarte el rol a vos mismo.</p>}
          </div>
          <div className="space-y-1.5 pt-3">
            <label className="text-xs font-bold block">Nueva contraseña
              <input type="text" autoComplete="off" value={clave} onChange={(e) => setClave(e.target.value)} placeholder="Mínimo 8 caracteres" className={inp} />
            </label>
            <button type="button" disabled={clave.length < 8} onClick={() => cambiar({ password: clave }, "Contraseña cambiada. Tiene que volver a entrar.")} className="bg-stone-900 text-amber-400 font-black text-xs rounded-lg px-3 py-2 disabled:opacity-40 cursor-pointer">Cambiar contraseña</button>
          </div>
          {!u.soy_yo && (
            <div className="sm:col-span-2">
              <button type="button" onClick={() => cambiar({ activo: !u.activo }, u.activo ? "Usuario desactivado. Ya no puede entrar." : "Usuario reactivado.")} className={`font-black text-xs rounded-lg px-3 py-2 border cursor-pointer ${u.activo ? "bg-red-50 text-red-700 border-red-200" : "bg-emerald-50 text-emerald-800 border-emerald-300"}`}>
                {u.activo ? "Desactivar usuario" : "Reactivar usuario"}
              </button>
            </div>
          )}
        </div>
      )}
    </li>
  );
}

export default function Usuarios() {
  const [lista, setLista] = useState(null);
  const [nuevo, setNuevo] = useState(null);
  const [aviso, setAviso] = useState("");
  const [error, setError] = useState("");

  const cargar = useCallback(() => apiFetch("/gestion/usuarios").then((r) => setLista(r.data || [])).catch((e) => { setError(e.message); setLista([]); }), []);
  useEffect(() => { cargar(); }, [cargar]);

  const crear = async (e) => {
    e.preventDefault(); setError(""); setAviso("");
    try {
      await apiFetch("/auth/register", { method: "POST", body: JSON.stringify({ ...nuevo, email: nuevo.email.trim() }) });
      setAviso("Usuario creado. Pasale el email y la contraseña."); setNuevo(null); cargar();
    } catch (er) { setError(er.message); }
  };

  return (
    <div className="min-h-screen bg-stone-100 text-stone-900 pb-10">
      <AdminNavbar />
      <main className="max-w-3xl mx-auto px-4 pt-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-black">Usuarios</h1>
            <p className="text-sm font-semibold text-stone-600">Quién puede entrar al sistema. El mecánico no ve la plata (caja, gastos, estadísticas).</p>
          </div>
          <button type="button" onClick={() => { setNuevo(VACIO); setAviso(""); }} className="inline-flex items-center gap-1.5 bg-stone-900 text-amber-400 font-black text-sm rounded-lg px-4 py-2.5 cursor-pointer"><UserPlus className="w-4 h-4" /> Nuevo usuario</button>
        </div>
        {aviso && <p role="status" className="bg-emerald-50 border border-emerald-300 text-emerald-900 font-bold text-sm rounded-lg px-3 py-2">{aviso}</p>}
        {error && <p role="alert" className="bg-red-50 border border-red-300 text-red-900 font-bold text-sm rounded-lg px-3 py-2">{error}</p>}
        {nuevo && (
          <form onSubmit={crear} className="bg-white border border-stone-300 rounded-xl p-4 grid sm:grid-cols-2 gap-3">
            <label className="text-xs font-bold">Nombre<input required minLength={2} value={nuevo.nombre} onChange={(e) => setNuevo({ ...nuevo, nombre: e.target.value })} className={inp} /></label>
            <label className="text-xs font-bold">Email (con el que entra)<input required type="email" value={nuevo.email} onChange={(e) => setNuevo({ ...nuevo, email: e.target.value })} className={inp} /></label>
            <label className="text-xs font-bold">Contraseña (mínimo 8)<input required minLength={8} type="text" autoComplete="off" value={nuevo.password} onChange={(e) => setNuevo({ ...nuevo, password: e.target.value })} className={inp} /></label>
            <label className="text-xs font-bold">Rol
              <select value={nuevo.rol} onChange={(e) => setNuevo({ ...nuevo, rol: e.target.value })} className={inp}>
                <option value="MECANICO">Mecánico</option><option value="ADMIN">Administrador</option>
              </select>
            </label>
            <div className="sm:col-span-2 flex gap-2">
              <button type="submit" className="bg-stone-900 text-amber-400 font-black text-sm rounded-lg px-4 py-2 cursor-pointer">Crear usuario</button>
              <button type="button" onClick={() => setNuevo(null)} className="border border-stone-300 font-bold text-sm rounded-lg px-4 py-2 cursor-pointer">Cancelar</button>
            </div>
          </form>
        )}
        <div className="bg-white border border-stone-300 rounded-xl overflow-hidden">
          {lista === null ? <p className="p-6 text-sm font-semibold text-stone-500"><Cargando /></p>
            : <ul>{lista.map((u) => <Fila key={u.id} u={u} onCambio={cargar} onAviso={(m) => { setAviso(m); setError(""); }} onError={setError} />)}</ul>}
        </div>
      </main>
    </div>
  );
}
