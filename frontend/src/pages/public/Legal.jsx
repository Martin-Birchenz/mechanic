import { Link } from "react-router-dom";
import { Wrench } from "lucide-react";
import { EMAIL_CONTACTO } from "../../lib/contacto";

const ACTUALIZADO = "diciembre de 2026";

const TERMINOS = {
  titulo: "Términos y condiciones",
  secciones: [
    ["Qué es", ["GestoCar es un sistema de gestión para talleres mecánicos, ofrecido por MB Software desde Argentina. Al usarlo, el taller acepta estos términos."]],
    ["Tu cuenta", ["El taller decide quién entra y con qué permisos, y responde por lo que hagan sus usuarios.", "Cada persona tiene que usar su propio usuario y cuidar su contraseña. Si sospechás de un acceso indebido, cambiala y avisanos."]],
    ["Abono", ["El precio es el acordado con cada taller. Cuando el abono está por vencer o vence, el sistema lo avisa. Si queda impago, podemos pausar la cuenta."]],
    ["Tus datos son tuyos", ["La información que carga el taller le pertenece. MB Software la usa solo para prestar el servicio, dar soporte y cumplir la ley.", "Si dejás de usar el sistema, podés pedir una copia de tus datos o que se eliminen."]],
    ["Relación con tus clientes", ["Los trabajos, presupuestos, precios y garantías son un acuerdo entre el taller y su cliente. GestoCar solo es la herramienta para registrarlos y mostrarlos."]],
    ["Facturación electrónica", ["Los comprobantes se autorizan en ARCA con los datos que carga el taller, que es el responsable de que sean correctos y de sus obligaciones impositivas. Ante la duda, consultá a tu contador."]],
    ["Inteligencia artificial", ["Los asistentes pueden equivocarse. Son una ayuda: revisá los datos importantes antes de decidir."]],
    ["Disponibilidad", ["Trabajamos para que el sistema esté siempre disponible, pero puede haber cortes por mantenimiento o por fallas de servicios de terceros, como ARCA, Mercado Pago, WhatsApp o los proveedores de internet y alojamiento."]],
    ["Uso indebido", ["No se puede usar el sistema para actividades ilegales, intentar entrar a datos de otros talleres ni afectar su funcionamiento. En esos casos podemos suspender la cuenta."]],
    ["Cambios y ley aplicable", ["Si cambiamos algo importante de estos términos, lo vamos a avisar. Se rigen por las leyes de la República Argentina."]],
  ],
};

const PRIVACIDAD = {
  titulo: "Política de privacidad",
  secciones: [
    ["Quién es responsable", ["Cada taller es responsable de los datos de sus clientes, proveedores y empleados. MB Software los trata por cuenta del taller, para que el sistema funcione."]],
    [
      "Qué datos se guardan",
      [
        "De los usuarios del sistema: nombre, correo, rol, contraseña cifrada y un registro de las acciones importantes, con la dirección de internet desde donde se hicieron.",
        "De los clientes del taller: nombre, teléfono y demás datos de contacto, datos para facturar, pagos y saldo.",
        "De los vehículos: patente, marca, modelo, kilometraje, trabajos hechos, presupuestos y fotos.",
        "Del taller: datos fiscales, stock, precios, ventas, empleados y movimientos de dinero.",
      ],
    ],
    ["Para qué se usan", ["Para gestionar los trabajos, avisarle al cliente cómo va su auto, recordarle el service, cobrar, facturar, dar soporte y mantener la seguridad. No vendemos datos ni los usamos para publicidad."]],
    [
      "Qué se ve con la patente",
      [
        "En la página del taller, quien escribe una patente ve solo el estado del vehículo: nunca importes, fotos ni datos personales.",
        "Para ver el detalle hace falta el enlace privado que manda el taller, o la patente más los últimos 4 números del celular registrado. No compartas ese enlace; si se filtró, el taller lo puede anular.",
      ],
    ],
    [
      "Con quién se comparten",
      [
        "Solo con los servicios necesarios para que el sistema funcione, y según lo que use cada taller:",
        "• Alojamiento del sistema y de la base de datos: Vercel, Render y Aiven.",
        "• Fotos y logos: Cloudinary.",
        "• Facturación electrónica: ARCA.",
        "• Mensajes de WhatsApp: Meta.",
        "• Cobros: Mercado Pago.",
        "• Funciones de inteligencia artificial: Google (Gemini) recibe la pregunta y los datos necesarios para responderla, que pueden incluir nombres, teléfonos, patentes, trabajos y saldos.",
        "• Control contra robots en las consultas por patente: Cloudflare.",
        "• Correos del sistema: Resend.",
        "Algunos de estos proveedores pueden procesar los datos fuera de Argentina.",
      ],
    ],
    ["En tu navegador", ["Guardamos tu sesión y, mientras la pestaña está abierta, tu charla con el asistente. No usamos cookies de publicidad ni de seguimiento."]],
    ["Seguridad", ["Las conexiones van cifradas, cada taller ve solo sus datos y cada usuario solo lo que permite su rol. Ningún sistema es infalible: si un incidente afecta tus datos, te vamos a avisar."]],
    ["Cuánto tiempo se guardan", ["Mientras la cuenta esté activa y el tiempo que exijan las leyes, por ejemplo para los comprobantes fiscales."]],
    [
      "Tus derechos",
      [
        "Podés pedir acceder a tus datos personales, corregirlos o eliminarlos (Ley 25.326). Si sos cliente de un taller, pedíselo primero al taller.",
        "La Agencia de Acceso a la Información Pública, órgano de control de la Ley 25.326, recibe las denuncias y reclamos de quienes vean afectados sus derechos por incumplimiento de las normas de protección de datos personales.",
      ],
    ],
  ],
};

export default function Legal({ tipo }) {
  const doc = tipo === "privacidad" ? PRIVACIDAD : TERMINOS;
  const otro = tipo === "privacidad" ? ["/terminos", TERMINOS.titulo] : ["/privacidad", PRIVACIDAD.titulo];
  return (
    <div className="min-h-screen bg-stone-200 text-stone-800">
      <header className="bg-stone-900 px-4 sm:px-6 py-3.5 flex items-center justify-between gap-4">
        <Link to="/promo" className="flex items-center gap-2 text-white font-black">
          <Wrench className="w-5 h-5 text-amber-400" aria-hidden="true" /> GestoCar
        </Link>
        <Link to={otro[0]} className="text-sm font-bold text-stone-300 hover:text-amber-400">
          {otro[1]}
        </Link>
      </header>
      <main className="max-w-2xl mx-auto sm:my-8 bg-white sm:border-2 border-stone-300 sm:rounded-2xl p-6 sm:p-8 space-y-6 text-[15px] leading-relaxed">
        <div>
          <h1 className="text-2xl font-black text-stone-900 tracking-tight">{doc.titulo}</h1>
          <p className="text-sm font-semibold text-stone-500 mt-1">Última actualización: {ACTUALIZADO}</p>
        </div>
        {doc.secciones.map(([titulo, parrafos]) => (
          <section key={titulo} className="space-y-1.5">
            <h2 className="font-black text-stone-900">{titulo}</h2>
            {parrafos.map((p) => (
              <p key={p}>{p}</p>
            ))}
          </section>
        ))}
        <section className="space-y-1.5">
          <h2 className="font-black text-stone-900">Contacto</h2>
          <p>
            Por cualquier consulta, escribinos a{" "}
            <a href={`mailto:${EMAIL_CONTACTO}`} className="font-bold text-amber-800 underline">
              {EMAIL_CONTACTO}
            </a>
            .
          </p>
        </section>
      </main>
    </div>
  );
}
