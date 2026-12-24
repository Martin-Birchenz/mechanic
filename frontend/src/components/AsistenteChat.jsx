import { useEffect, useRef, useState } from "react";
import { MessageCircleQuestion, X, Send, Sparkles } from "lucide-react";
import { apiFetch } from "../api/client";
import Cargando from "./Cargando";
import { useAuth } from "../context/AuthContext";

// Una charla por usuario y por taller: al cambiar de taller desde la consola no se ve la del anterior.
const claveDe = (user) => `asistente_historial:${user?.id}:${localStorage.getItem("superadmin_taller_id") || user?.taller_id}`;
const SUGERENCIAS = [
  "¿Quién me debe más plata?",
  "¿Cuánto vendí esta semana?",
  "¿Qué repuestos se están acabando?",
  "¿Qué órdenes están listas para retirar?",
  "¿A qué proveedores les debo plata?",
  "¿Cómo cargo una orden de trabajo?",
];

const leer = (clave) => {
  try { return JSON.parse(sessionStorage.getItem(clave)) || []; } catch { return []; }
};

// Asistente del panel: el administrador pregunta lo que quiera sobre su taller o sobre cómo usar el sistema.
export default function AsistenteChat() {
  const { user } = useAuth();
  const [clave] = useState(() => claveDe(user));
  const [abierto, setAbierto] = useState(false);
  const [mensajes, setMensajes] = useState(() => leer(clave));
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const fin = useRef(null);

  useEffect(() => {
    try { sessionStorage.setItem(clave, JSON.stringify(mensajes.slice(-30))); } catch { /* sin almacenamiento */ }
    fin.current?.scrollIntoView({ block: "end" });
  }, [clave, mensajes, abierto, enviando]);

  useEffect(() => {
    if (!abierto) return undefined;
    const esc = (e) => { if (e.key === "Escape") setAbierto(false); };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [abierto]);

  const enviar = async (pregunta) => {
    const t = String(pregunta ?? texto).trim();
    if (!t || enviando) return;
    const historial = mensajes.slice(-6).map((m) => ({ rol: m.rol, texto: m.texto }));
    setMensajes((p) => [...p, { rol: "user", texto: t }]);
    setTexto("");
    setEnviando(true);
    try {
      const res = await apiFetch("/gestion/asistente", { method: "POST", body: JSON.stringify({ mensaje: t, historial }) });
      setMensajes((p) => [...p, { rol: "assistant", texto: res?.data?.respuesta || "No tengo respuesta para eso." }]);
    } catch (e) {
      setMensajes((p) => [...p, { rol: "assistant", texto: e.message || "No pude responder ahora.", error: true }]);
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="print:hidden">
      {!abierto && (
        <button
          type="button"
          onClick={() => setAbierto(true)}
          aria-label="Abrir el asistente"
          className="fixed bottom-4 right-4 z-[60] flex items-center gap-2 bg-stone-900 text-white rounded-full pl-3.5 pr-4 py-3 shadow-lg hover:bg-stone-800 cursor-pointer"
        >
          <MessageCircleQuestion className="w-5 h-5 text-amber-400" />
          <span className="text-xs font-extrabold hidden sm:inline">Preguntale al asistente</span>
        </button>
      )}

      {abierto && (
        <section
          role="dialog"
          aria-label="Asistente"
          className="fixed z-[65] bottom-0 right-0 sm:bottom-4 sm:right-4 w-full sm:w-[400px] h-[78vh] sm:h-[560px] bg-white border border-stone-200 sm:rounded-2xl shadow-2xl flex flex-col"
        >
          <header className="flex items-center justify-between px-4 py-3 border-b border-stone-200 bg-stone-900 text-white sm:rounded-t-2xl">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-400" />
              <div>
                <p className="text-sm font-black leading-tight">Asistente de tu taller</p>
                <p className="text-[10px] font-semibold text-stone-300">Solo consulta: no modifica nada</p>
              </div>
            </div>
            <button type="button" onClick={() => setAbierto(false)} aria-label="Cerrar" className="p-1 rounded-lg hover:bg-stone-700 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </header>

          <div className="flex-1 overflow-y-auto p-3 space-y-2.5 bg-stone-50">
            {mensajes.length === 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-stone-600">
                  Preguntame lo que quieras sobre tu taller o sobre cómo usar el sistema. Por ejemplo:
                </p>
                {SUGERENCIAS.map((s) => (
                  <button key={s} type="button" onClick={() => enviar(s)} className="block w-full text-left text-xs font-bold bg-white border border-stone-200 rounded-xl px-3 py-2 hover:border-amber-400 cursor-pointer">
                    {s}
                  </button>
                ))}
              </div>
            )}
            {mensajes.map((m, i) => (
              <div key={i} className={`flex ${m.rol === "user" ? "justify-end" : "justify-start"}`}>
                <p className={`max-w-[85%] whitespace-pre-wrap text-[13px] leading-snug font-semibold rounded-2xl px-3 py-2 ${
                  m.rol === "user" ? "bg-stone-900 text-white rounded-br-sm" : m.error ? "bg-red-50 text-red-800 border border-red-200 rounded-bl-sm" : "bg-white text-stone-800 border border-stone-200 rounded-bl-sm"
                }`}>{m.texto}</p>
              </div>
            ))}
            {enviando && <p className="text-xs font-bold text-stone-500"><Cargando texto="Pensando…" /></p>}
            <div ref={fin} />
          </div>

          <form onSubmit={(e) => { e.preventDefault(); enviar(); }} className="flex items-center gap-2 p-3 border-t border-stone-200">
            <input
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              maxLength={1000}
              placeholder="Escribí tu pregunta…"
              aria-label="Tu pregunta"
              className="flex-1 border border-stone-300 rounded-xl px-3 py-2 text-sm font-semibold"
            />
            <button type="submit" disabled={enviando || !texto.trim()} aria-label="Enviar" className="p-2.5 rounded-xl bg-amber-500 text-stone-900 disabled:opacity-40 cursor-pointer">
              <Send className="w-4 h-4" />
            </button>
          </form>
          {mensajes.length > 0 && (
            <button type="button" onClick={() => setMensajes([])} className="text-[11px] font-bold text-stone-500 hover:text-stone-800 pb-2 cursor-pointer">
              Empezar una conversación nueva
            </button>
          )}
        </section>
      )}
    </div>
  );
}
