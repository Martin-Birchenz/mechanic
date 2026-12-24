import { useState } from "react";
import { Link } from "react-router-dom";
import { KeyRound } from "lucide-react";
import { apiFetch } from "../../api/client";
import Cargando from "../../components/Cargando";

const campo = "mt-1.5 w-full bg-stone-100 border-2 border-stone-300 rounded-xl px-4 py-3 text-stone-900 text-sm font-semibold focus:outline-none focus:border-amber-500";

// Sin enlace pide el correo; con el enlace del correo (#token) pide la contraseña nueva.
export default function Contrasena({ conEnlace = false }) {
  const [token] = useState(() => window.location.hash.slice(1));
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [repetida, setRepetida] = useState("");
  const [error, setError] = useState(conEnlace && !token ? "El enlace está incompleto. Abrilo de nuevo desde el correo o pedí otro." : "");
  const [listo, setListo] = useState("");
  const [enviando, setEnviando] = useState(false);

  const enviar = async (e) => {
    e.preventDefault();
    if (conEnlace && password !== repetida) return setError("Las contraseñas no coinciden.");
    setError("");
    setEnviando(true);
    try {
      const r = await apiFetch(conEnlace ? "/auth/restablecer" : "/auth/olvide", {
        method: "POST",
        body: JSON.stringify(conEnlace ? { token, password } : { email }),
      });
      setListo(r.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <main className="min-h-screen bg-stone-200 flex flex-col justify-center items-center p-4">
      <div className="max-w-md w-full bg-white border-2 border-stone-300 rounded-2xl p-8 shadow-xl space-y-5">
        <div className="flex flex-col items-center text-center">
          <div className="w-14 h-14 bg-amber-500 border-2 border-stone-900 rounded-2xl flex items-center justify-center mb-3 shadow">
            <KeyRound className="w-7 h-7 text-stone-950" aria-hidden="true" />
          </div>
          <h1 className="text-2xl font-black text-stone-900 tracking-tight">{conEnlace ? "Contraseña nueva" : "Olvidé mi contraseña"}</h1>
          {!conEnlace && !listo && <p className="text-sm font-semibold text-stone-600 mt-1">Te mandamos un enlace para elegir otra.</p>}
        </div>

        {error && (
          <p role="alert" className="bg-red-100 border-l-4 border-red-600 text-red-900 p-3.5 rounded-r-xl text-sm font-bold">
            {error}
          </p>
        )}

        {listo ? (
          <p role="status" className="text-sm font-semibold text-stone-800 text-center">
            {listo}
          </p>
        ) : (
          <form onSubmit={enviar} className="space-y-4">
            {conEnlace ? (
              <>
                <label className="block text-sm font-bold text-stone-700">
                  Contraseña nueva (8 caracteres o más)
                  <input type="password" required minLength={8} maxLength={72} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={campo} />
                </label>
                <label className="block text-sm font-bold text-stone-700">
                  Repetila
                  <input type="password" required maxLength={72} autoComplete="new-password" value={repetida} onChange={(e) => setRepetida(e.target.value)} className={campo} />
                </label>
              </>
            ) : (
              <label className="block text-sm font-bold text-stone-700">
                Tu correo electrónico
                <input type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className={campo} />
              </label>
            )}
            <button
              type="submit"
              disabled={enviando || (conEnlace && !token)}
              className="w-full bg-stone-900 hover:bg-stone-800 disabled:bg-stone-500 text-white font-extrabold py-3.5 rounded-xl transition-colors text-sm cursor-pointer"
            >
              {enviando ? <Cargando texto="Un momento..." /> : conEnlace ? "Guardar contraseña" : "Mandarme el enlace"}
            </button>
          </form>
        )}

        <div className="flex justify-between text-sm font-bold text-amber-800">
          <Link to="/login" className="hover:underline">Volver al ingreso</Link>
          {conEnlace && !listo && <Link to="/olvide" className="hover:underline">Pedir otro enlace</Link>}
        </div>
      </div>
    </main>
  );
}
