// Definición de los trámites que el taller completa desde "Mi Taller".
// El formulario del frontend se arma a partir de estas definiciones: para agregar un trámite
// nuevo (o un campo) se edita solo este archivo.
//
// Regla: NUNCA se pide la clave fiscal ni contraseñas. Solo datos y confirmaciones.

const soloDigitos = (v) => String(v ?? "").replace(/\D/g, "");

// CUIT válido: 11 dígitos y dígito verificador (módulo 11).
function cuitValido(valor) {
  const d = soloDigitos(valor);
  if (d.length !== 11) return false;
  const pesos = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  const suma = pesos.reduce((acc, p, i) => acc + p * Number(d[i]), 0);
  let dv = 11 - (suma % 11);
  if (dv === 11) dv = 0;
  if (dv === 10) dv = 9;
  return dv === Number(d[10]);
}

const TIPOS_CAMPO = {
  text: { limpiar: (v) => String(v ?? "").trim().slice(0, 200) },
  textarea: { limpiar: (v) => String(v ?? "").trim().slice(0, 500) },
  cuit: {
    limpiar: (v) => soloDigitos(v),
    validar: (v) => (cuitValido(v) ? null : "El CUIT no es válido. Revisá los 11 números."),
  },
  telefono: {
    limpiar: (v) => soloDigitos(v),
    validar: (v) => (v.length >= 10 && v.length <= 13 ? null : "Poné el teléfono con característica, sin 0 ni 15 (ej: 3435409192)."),
  },
  numero: {
    limpiar: (v) => soloDigitos(v),
    validar: (v) => (Number(v) >= 1 && Number(v) <= 99999 ? null : "Tiene que ser un número entre 1 y 99999."),
  },
  email: {
    limpiar: (v) => String(v ?? "").trim().toLowerCase().slice(0, 120),
    validar: (v) => (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? null : "El email no parece válido."),
  },
  fecha: {
    limpiar: (v) => String(v ?? "").trim(),
    validar: (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? null : "Poné una fecha válida."),
  },
  boolean: { limpiar: (v) => v === true || v === "true" || v === 1 || v === "1" },
  select: { limpiar: (v) => String(v ?? "").trim() },
  multi: { limpiar: (v) => (Array.isArray(v) ? v.map((x) => String(x)) : []) },
};

const TRAMITES = {
  FACTURACION: {
    titulo: "Facturación electrónica (ARCA)",
    ayuda: "Con estos datos y dos pasos que hacés en ARCA, el taller puede emitir facturas desde GestoCar. Nunca te vamos a pedir tu clave fiscal.",
    pasos: [
      {
        quien: "CLIENTE",
        titulo: "Entrá a ARCA con tu clave fiscal",
        detalle: [
          "Ingresá a arca.gob.ar y tocá \"Iniciar sesión\" con tu CUIT y tu clave fiscal.",
          "Tu clave fiscal tiene que ser nivel 3 o más. Si no sabés qué nivel tenés, entrá a \"Mi Perfil\" o consultalo en ARCA.",
          "La clave la escribís vos en la página de ARCA. No se la des a nadie, ni a nosotros.",
        ],
      },
      {
        quien: "CLIENTE",
        titulo: "Creá el punto de venta para facturar desde sistemas",
        detalle: [
          "Dentro de ARCA buscá el servicio \"Administración de puntos de venta y domicilios\". Si no aparece, agregalo desde \"Administrador de Relaciones de Clave Fiscal\" con \"Adherir Servicio\".",
          "Elegí tu CUIT y entrá a \"A/B/M de Puntos de Venta\", después \"Agregar\".",
          "Número: dejá el que te sugiere ARCA (el siguiente libre). Anotalo, lo vas a cargar acá abajo.",
          "Sistema: elegí la opción que diga \"Web Services\". Si sos Monotributista es \"Factura Electrónica - Monotributo - Web Services\". Si sos Responsable Inscripto es \"RECE para aplicativo y web services\".",
          "Domicilio: elegí el del taller. Guardá.",
        ],
      },
      {
        quien: "CLIENTE",
        titulo: "Autorizá a GestoCar a facturar por vos (delegación)",
        detalle: [
          "Volvé al inicio de ARCA y entrá a \"Administrador de Relaciones de Clave Fiscal\".",
          "Tocá \"Nueva Relación\". Ojo: \"Adherir Servicio\" NO sirve para este paso.",
          "En \"Servicio\" tocá \"Buscar\" y elegí: ARCA > WebServices > Facturación Electrónica.",
          "En \"Representante\" tocá \"Buscar\" y escribí el CUIT {CUIT_GESTOCAR}. Ese es el CUIT de GestoCar.",
          "Tocá \"Confirmar\". Las pantallas de ARCA pueden cambiar un poco los nombres: si algo no coincide, mandanos una captura.",
        ],
      },
      {
        quien: "CLIENTE",
        titulo: "Cargá tus datos acá abajo y tildá las dos confirmaciones",
        detalle: [
          "Completá razón social, CUIT, condición frente al IVA, domicilio fiscal y el número del punto de venta.",
          "Tildá \"Ya creé el punto de venta\" y \"Ya autoricé a GestoCar\" solo cuando lo hayas hecho de verdad.",
          "Tocá Guardar. Nosotros recibimos el aviso y hacemos las pruebas.",
        ],
      },
      {
        quien: "EQUIPO",
        titulo: "Probamos la facturación sin facturas reales",
        detalle: [
          "Hacemos pruebas en el ambiente de pruebas de ARCA.",
          "Si sale todo bien, pasamos a producción y te avisamos que ya podés facturar desde GestoCar.",
        ],
      },
    ],
    campos: [
      { clave: "razon_social", tipo: "text", etiqueta: "Razón social o nombre y apellido", requerido: true, ayuda: "Tal cual figura en ARCA." },
      { clave: "cuit", tipo: "cuit", etiqueta: "CUIT", requerido: true, ayuda: "11 números, con o sin guiones." },
      {
        clave: "condicion_iva", tipo: "select", etiqueta: "Condición frente al IVA", requerido: true,
        opciones: [
          { valor: "MONOTRIBUTO", etiqueta: "Monotributo (factura C)" },
          { valor: "RESPONSABLE_INSCRIPTO", etiqueta: "Responsable Inscripto (factura A/B)" },
          { valor: "EXENTO", etiqueta: "Exento" },
        ],
      },
      { clave: "domicilio_fiscal", tipo: "text", etiqueta: "Domicilio fiscal", requerido: true },
      { clave: "pto_vta", tipo: "numero", etiqueta: "Número de punto de venta", requerido: true, ayuda: "Tiene que ser de tipo \"Factura electrónica – Web Services\"." },
      { clave: "pto_vta_creado", tipo: "boolean", etiqueta: "Ya creé el punto de venta en ARCA (tipo Web Services)", requerido: true, confirmar: true },
      { clave: "delegacion_hecha", tipo: "boolean", etiqueta: "Ya autoricé a GestoCar en \"Administrador de Relaciones\" para Facturación Electrónica", requerido: true, confirmar: true },
      { clave: "ingresos_brutos", tipo: "text", etiqueta: "Número de Ingresos Brutos (opcional)", ayuda: "Sale en la factura. Si no tenés, dejalo vacío." },
      { clave: "inicio_actividades", tipo: "fecha", etiqueta: "Fecha de inicio de actividades (opcional)", ayuda: "Sale en la factura. La encontrás en tu constancia de inscripción." },
      { clave: "contador_nombre", tipo: "text", etiqueta: "Contador o contadora (opcional)" },
      { clave: "contador_telefono", tipo: "telefono", etiqueta: "Teléfono del contador (opcional)" },
    ],
    // Lo que se copia a la ficha del taller cuando el trámite se completa.
    sincronizar: (d) => ({ cuit: d.cuit, condicion_iva: d.condicion_iva, pto_vta: Number(d.pto_vta) }),
  },
  WHATSAPP: {
    titulo: "Asistente de WhatsApp",
    ayuda: "Responde a tus clientes por WhatsApp (estado de su auto, turnos, presupuestos) y te avisa cuando hace falta una persona.",
    pasos: [
      {
        quien: "CLIENTE",
        titulo: "Elegí el número de WhatsApp del taller",
        detalle: [
          "Tiene que ser un número que reciba un SMS o una llamada (para validarlo una vez).",
          "Importante: un número no puede estar a la vez en WhatsApp común o WhatsApp Business y en el asistente. Lo ideal es un chip nuevo o un número fijo que no use WhatsApp.",
          "Si ya lo usás en WhatsApp, antes hay que borrar esa cuenta (Ajustes > Cuenta > Eliminar cuenta) y perdés los chats de ese número. Si no querés perderlos, usá otro número.",
        ],
      },
      {
        quien: "CLIENTE",
        titulo: "Definí cómo se va a llamar y qué va a resolver",
        detalle: [
          "El nombre visible tiene que ser el real del taller (ej: Mecánica Fischer). Meta lo revisa y rechaza nombres genéricos.",
          "Elegí qué puede resolver el asistente: estado del auto por patente, turnos, presupuestos, avisos de service.",
          "Indicá quién atiende lo que el asistente no sabe y su teléfono.",
        ],
      },
      {
        quien: "CLIENTE",
        titulo: "Cargá los datos acá abajo y guardá",
        detalle: [
          "Completá número, nombre visible, horario, funciones y la persona de contacto.",
          "Tildá la confirmación del número solo si ya está libre o aceptás dejar de usar la app en ese número.",
        ],
      },
      {
        quien: "CLIENTE",
        titulo: "Cuando te avisemos, pasanos el código de verificación",
        detalle: [
          "Nosotros registramos el número y WhatsApp te manda un código de 6 dígitos por SMS o llamada a ese número.",
          "Pasaselo a Martín en ese momento, y solo cuando te lo avise. Dura pocos minutos y sirve una sola vez.",
          "Nunca compartas códigos que no hayas pedido vos o que no te hayamos avisado.",
        ],
      },
      {
        quien: "EQUIPO",
        titulo: "Dejamos el asistente funcionando",
        detalle: [
          "Registramos el número en la cuenta de empresa de Meta (ya verificada) y cargamos los mensajes.",
          "Conectamos el asistente con los datos del taller, probamos con un número real y te avisamos.",
        ],
      },
    ],
    campos: [
      { clave: "numero", tipo: "telefono", etiqueta: "Número de WhatsApp del taller", requerido: true, ayuda: "El que van a usar tus clientes, con característica y sin 0 ni 15." },
      { clave: "numero_libre", tipo: "boolean", etiqueta: "Ese número NO está registrado en WhatsApp ni WhatsApp Business (o acepto dejar de usar la app en ese número)", requerido: true, confirmar: true },
      { clave: "nombre_visible", tipo: "text", etiqueta: "Nombre que ven tus clientes", requerido: true, ayuda: "Ej: Mecánica Fischer. Meta lo revisa." },
      { clave: "horario_atencion", tipo: "text", etiqueta: "Horario de atención", requerido: true },
      {
        clave: "funciones", tipo: "multi", etiqueta: "Qué puede resolver el asistente", requerido: true,
        opciones: [
          { valor: "ESTADO_PATENTE", etiqueta: "Estado del auto por patente" },
          { valor: "TURNOS", etiqueta: "Pedir turno" },
          { valor: "PRESUPUESTOS", etiqueta: "Pedir presupuesto" },
          { valor: "RECORDATORIOS", etiqueta: "Avisar del próximo service" },
        ],
      },
      { clave: "derivar_nombre", tipo: "text", etiqueta: "Persona que atiende lo que el asistente no sabe", requerido: true },
      { clave: "derivar_telefono", tipo: "telefono", etiqueta: "Teléfono de esa persona", requerido: true },
      { clave: "meta_business", tipo: "boolean", etiqueta: "Ya tenemos cuenta de Meta Business (Facebook empresas)" },
    ],
  },
};

// CUIT de GestoCar (el que recibe la delegación en ARCA). Se puede cambiar con la variable GESTOCAR_CUIT.
const CUIT_GESTOCAR = () => {
  const d = soloDigitos(process.env.GESTOCAR_CUIT || "27451689482");
  return `${d.slice(0, 2)}-${d.slice(2, 10)}-${d.slice(10)}`;
};

const ESTADOS = ["PENDIENTE", "COMPLETO", "EN_PROCESO", "ACTIVO"];

// Limpia y valida lo que mandó el cliente. Devuelve { datos, errores, completo }.
// Guardar de a partes está permitido: solo se marca COMPLETO si todo lo requerido está bien.
function procesar(tipo, entrada = {}) {
  const def = TRAMITES[tipo];
  const datos = {};
  const errores = {};
  let completo = true;
  for (const c of def.campos) {
    const t = TIPOS_CAMPO[c.tipo];
    const valor = t.limpiar(entrada[c.clave]);
    const vacio = c.tipo === "boolean" ? valor !== true : c.tipo === "multi" ? valor.length === 0 : valor === "";
    if (c.tipo === "select" && valor !== "" && !c.opciones.some((o) => o.valor === valor)) {
      errores[c.clave] = "Elegí una de las opciones.";
    } else if (c.tipo === "multi") {
      const validas = c.opciones.map((o) => o.valor);
      valor.splice(0, valor.length, ...valor.filter((x) => validas.includes(x)));
    } else if (!vacio && t.validar) {
      const m = t.validar(valor);
      if (m) errores[c.clave] = m;
    }
    datos[c.clave] = valor;
    if (c.requerido && (vacio || errores[c.clave])) completo = false;
  }
  return { datos, errores, completo: completo && Object.keys(errores).length === 0 };
}

module.exports = { CUIT_GESTOCAR, TRAMITES, ESTADOS, procesar, cuitValido };
