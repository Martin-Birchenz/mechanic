import { useState } from "react";
import { useAuth } from "../../context/AuthContext";
import AdminNavbar from "../../components/AdminNavbar";
import ImportarContactos from "../../components/ImportarContactos";
import { FileSpreadsheet } from "lucide-react";

export default function ImportarDatos() {
  const { user } = useAuth();
  const esAdmin = user?.rol === "ADMIN" || user?.rol === "SUPERADMIN";
  const [pestana, setPestana] = useState("clientes");
  return (
    <div className="min-h-screen bg-stone-100 text-stone-900 pb-12">
      <AdminNavbar />
      <div className="max-w-3xl mx-auto px-4 pt-6 space-y-4">
        <div>
          <h1 className="text-xl font-black flex items-center gap-2"><FileSpreadsheet className="w-5 h-5" /> Importar datos</h1>
          <p className="text-xs text-stone-500 font-semibold">Cargá clientes y proveedores desde un Excel. El stock se importa desde la pantalla de Stock y las listas de precios desde Lista de proveedores.</p>
        </div>
        {!esAdmin ? (
          <p className="text-sm font-bold text-stone-600">Esta sección es solo para administradores.</p>
        ) : (
          <>
            <div className="flex gap-1" role="tablist" aria-label="Qué importar">
              {[["clientes", "Clientes y vehículos"], ["proveedores", "Proveedores"]].map(([k, t]) => (
                <button key={k} type="button" role="tab" aria-selected={pestana === k} onClick={() => setPestana(k)} className={`px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer ${pestana === k ? "bg-stone-900 text-amber-400" : "bg-white border border-stone-300 text-stone-700"}`}>{t}</button>
              ))}
            </div>
            <ImportarContactos key={pestana} tipo={pestana} />
          </>
        )}
      </div>
    </div>
  );
}
