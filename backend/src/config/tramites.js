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
  boolean: { limpiar: (v) => v === true || v === "true" || v === 1 || v === "1" },
  select: { limpiar: (v) => String(v ?? "").trim() },
  multi: { limpiar: (v) => (Array.isArray(v) ? v.map((x) => String(x)) : []) },
};

const TRAMITES = {
  FACTURACION: {
    titulo: "Facturación electrónica (ARCA)",
    ayuda: "Con estos datos y dos pasos que hacés en ARCA, el taller puede emitir facturas desde GestoCar. Nunca te vamos a pedir tu clave fiscal.",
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
      { clave: "contador_nombre", tipo: "text", etiqueta: "Contador o contadora (opcional)" },
      { clave: "contador_telefono", tipo: "telefono", etiqueta: "Teléfono del contador (opcional)" },
    ],
    // Lo que se copia a la ficha del taller cuando el trámite se completa.
    sincronizar: (d) => ({ cuit: d.cuit, condicion_iva: d.condicion_iva, pto_vta: Number(d.pto_vta) }),
  },
  WHATSAPP: {
    titulo: "Asistente de WhatsApp",
    ayuda: "Responde a tus clientes por WhatsApp (estado de su auto, turnos, presupuestos) y te avisa cuando hace falta una persona.",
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

module.exports = { TRAMITES, ESTADOS, procesar, cuitValido };
