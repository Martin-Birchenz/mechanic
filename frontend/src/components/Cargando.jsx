import { Loader2 } from "lucide-react";

// Aviso de carga. Hereda color y tamaño del texto de donde se lo ponga.
export default function Cargando({ texto = "Cargando..." }) {
  return (
    <span role="status" className="inline-flex items-center gap-2">
      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
      {texto}
    </span>
  );
}
