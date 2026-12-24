// Paso a paso de cada pantalla del panel. Se muestra con el botón "Paso a paso" (abajo a la derecha).
// Cada guía: para qué sirve la pantalla, qué hacer en orden, consejos y a dónde ir después.

export const GUIAS = {
  "/admin/ordenes": {
    titulo: "Tablero de órdenes",
    para: "Ver y mover todos los trabajos del taller, del ingreso hasta la entrega.",
    pasos: [
      "Tocá «Recibir auto» (arriba a la derecha) cuando entra un auto.",
      "Poné la patente (si es nuevo, completás los datos del cliente ahí mismo) y escribí la falla que cuenta el cliente.",
      "Sumá repuestos del stock y mano de obra. Si falta stock, el sistema te avisa pero guarda igual la orden.",
      "A medida que avanza el trabajo, cambiá el estado con el desplegable de la fila: Ingresado → En diagnóstico → Esperando repuesto → En reparación → Listo para retirar.",
      "Cuando queda «Listo para retirar», tocá el botón verde para avisarle al cliente por WhatsApp.",
      "Cobrá desde el detalle de la orden (botón «Det.»): podés registrar pagos parciales y ver el saldo.",
      "Imprimí el comprobante con el botón de la impresora y marcá la orden como Entregado cuando el cliente se lleva el auto.",
    ],
    tips: [
      "Las pestañas «En taller», «Listos», «Te deben» y «Todas» filtran la lista; la búsqueda encuentra por patente, cliente o falla.",
      "«Fotos» sirve para dejar registro del estado del auto al ingresar.",
    ],
    siguiente: ["/admin/caja", "/admin/clientes"],
  },
  "/admin/facturas": {
    titulo: "Facturas",
    para: "Ver lo que facturaste con ARCA en el mes, corregir errores y pasarle todo al contador.",
    pasos: [
      "Elegí el mes. Aparecen las facturas y las notas de crédito, con los totales arriba.",
      "Tocá «PDF» para bajar cualquiera y mandársela al cliente.",
      "Si una factura salió mal, tocá «Anular»: se emite la nota de crédito por el total.",
      "Después corregí la orden o la venta y facturala de nuevo.",
      "A fin de mes tocá «Planilla para el contador» y mandale el archivo.",
    ],
    tips: [
      "Las notas de crédito restan en los totales y en la planilla.",
      "Las facturas de prueba no entran en la planilla.",
    ],
    siguiente: ["/admin/caja", "/admin/estadisticas"],
  },
  "/admin/mostrador": {
    titulo: "Recibir auto",
    para: "Abrir una orden en pocos pasos cuando el auto está llegando.",
    pasos: [
      "Paso 1: escribí la patente y tocá el vehículo. Si es nuevo, completá los datos del cliente ahí mismo.",
      "Paso 2: escribí qué falla trae o qué trabajo se pidió.",
      "Paso 3: tocá «Recibir auto». Se crea la orden y la ves en el Tablero.",
      "Repuestos y mano de obra son opcionales: los agregás ahí o después, con «Editar» en el detalle de la orden.",
    ],
    tips: ["Es la forma más rápida de no olvidarte de ningún ingreso. El detalle lo completás después."],
    siguiente: ["/admin/ordenes"],
  },
  "/admin/venta-mostrador": {
    titulo: "Venta mostrador",
    para: "Vender repuestos sin abrir una orden de trabajo.",
    pasos: [
      "Buscá el artículo por nombre o escaneá su código de barras.",
      "Indicá la cantidad. Los líquidos se venden por litro y las garrafas por kilo.",
      "Elegí cómo paga: contado (efectivo, transferencia, tarjeta) o a cuenta corriente de un cliente.",
      "Confirmá la venta: baja el stock y se registra en la Caja.",
    ],
    tips: ["Si el cliente se lleva a cuenta, queda su deuda en «Cuentas de clientes»."],
    siguiente: ["/admin/caja", "/admin/compras-ventas"],
  },
  "/admin/presupuestos": {
    titulo: "Presupuestos",
    para: "Armar un presupuesto, mandarlo por link y que el cliente lo acepte desde su celular.",
    pasos: [
      "Creá un presupuesto nuevo y elegí el cliente y el vehículo.",
      "Agregá repuestos y mano de obra con sus precios.",
      "Guardalo y mandá el link por WhatsApp: el cliente lo abre sin instalar nada.",
      "El cliente acepta o rechaza; el sistema te muestra su respuesta.",
      "Si aceptó, convertilo en orden de trabajo y seguí desde el Tablero.",
    ],
    tips: ["También podés imprimir el presupuesto en papel."],
    siguiente: ["/admin/ordenes"],
  },
  "/admin/solicitudes-whatsapp": {
    titulo: "Solicitudes de WhatsApp",
    para: "Pedidos de turno o consultas que llegan por el bot de WhatsApp.",
    pasos: [
      "Mirá la lista de solicitudes nuevas (también te avisa la campanita).",
      "Abrí cada una y revisá qué pide el cliente.",
      "Respondé por WhatsApp desde el botón y marcá la solicitud como atendida.",
      "Si va a traer el auto, creá la orden desde el Tablero.",
    ],
    tips: ["Mantené la lista vacía: lo atendido se archiva solo."],
    siguiente: ["/admin/ordenes"],
  },
  "/admin/clientes": {
    titulo: "Clientes y vehículos",
    para: "La ficha de cada cliente y de cada auto, con todo su historial.",
    pasos: [
      "Buscá por nombre, teléfono o patente.",
      "Abrí la ficha para ver los autos, las órdenes anteriores y lo que gastó.",
      "Para un cliente nuevo, cargá nombre, teléfono y después sus vehículos.",
      "Desde la ficha del auto podés ver el historial de mantenimiento y compartirlo por link con el dueño.",
    ],
    tips: ["Cargá siempre el teléfono: lo necesitan los avisos por WhatsApp y los recordatorios."],
    siguiente: ["/admin/recordatorios"],
  },
  "/admin/recordatorios": {
    titulo: "Recordatorios de service",
    para: "Avisarles a los clientes cuándo les toca el próximo service.",
    pasos: [
      "Mirá la lista de vehículos que ya les toca (por fecha o por kilómetros).",
      "Tocá el botón de WhatsApp para mandar el aviso al cliente.",
      "Si el cliente reservó, marcá el recordatorio como hecho.",
      "Al marcar una orden como Entregada, el sistema te propone el próximo service: confirmalo y aparece acá.",
    ],
    tips: ["Es la forma más barata de que los clientes vuelvan."],
    siguiente: ["/admin/calendario"],
  },
  "/admin/calendario": {
    titulo: "Calendario operativo",
    para: "Ver de un vistazo qué se entrega, qué vence y qué turnos hay cada día.",
    pasos: [
      "Elegí el mes y tocá un día para ver su detalle.",
      "Revisá entregas previstas, services próximos y vencimientos.",
      "Usalo cada mañana para ordenar el día.",
    ],
    tips: ["Lo que ves acá sale de las órdenes y recordatorios: no hay que cargarlo dos veces."],
    siguiente: ["/admin/ordenes"],
  },
  "/admin/stock": {
    titulo: "Stock de repuestos",
    para: "Tener cargado qué hay, a qué precio, y que el sistema avise antes de quedarte sin nada.",
    pasos: [
      "Tocá «Nuevo» y cargá nombre, código, costo, precio de venta y cantidad. Si importás desde Excel, usá «Importar datos».",
      "Poné un «stock mínimo» en lo importante: cuando llega a ese número, aparece en la campanita.",
      "Para aceite, refrigerante o gas tildá «Se mide a granel» y elegí litros o kilos; cargá lo que tiene el tambor o la garrafa.",
      "Vinculá el artículo con la lista de precios de tu proveedor para actualizar costos solo.",
      "Imprimí etiquetas con código de barras para escanear al vender.",
      "Revisá los artículos «bajos» una vez por semana y pedí a tu proveedor.",
    ],
    tips: [
      "El stock baja solo al cargar repuestos en una orden o al vender en el mostrador.",
      "Si algo sobra o falta de verdad, ajustalo editando la cantidad.",
    ],
    siguiente: ["/admin/proveedores", "/admin/paquetes"],
  },
  "/admin/paquetes": {
    titulo: "Paquetes de servicio",
    para: "Combos listos (por ejemplo «Service completo») para cargar rápido en las órdenes.",
    pasos: [
      "Tocá «Nuevo paquete» y ponele un nombre claro.",
      "Agregá los repuestos y la mano de obra que lleva siempre ese servicio.",
      "Guardalo. Al armar una orden, elegís el paquete y se cargan todos los ítems de una vez.",
      "Revisá los precios de vez en cuando para que sigan al día.",
    ],
    tips: ["Un paquete con repuestos en litros (aceite) descuenta los litros del tambor."],
    siguiente: ["/admin/ordenes"],
  },
  "/admin/mano-de-obra": {
    titulo: "Mano de obra",
    para: "La lista de trabajos que hacés y cuánto cobrás por cada uno.",
    pasos: [
      "Tocá «Agregar servicio» y escribí el trabajo (ej. «Cambio de pastillas»).",
      "Poné el precio de mano de obra.",
      "Guardalo: aparece al armar órdenes y presupuestos.",
      "Actualizá los precios cuando suban tus costos.",
    ],
    tips: ["Tener esta lista evita improvisar precios y cobrar distinto lo mismo."],
    siguiente: ["/admin/paquetes"],
  },
  "/admin/caja": {
    titulo: "Caja diaria",
    para: "Saber cuánta plata entró y salió hoy.",
    pasos: [
      "Al empezar el día, revisá que la caja esté vacía o con el saldo inicial correcto.",
      "Los cobros de órdenes y ventas se registran solos.",
      "Anotá cada gasto del día como egreso (compras chicas, retiros, etc.).",
      "Al cerrar, compará lo que dice el sistema con la plata real.",
    ],
    tips: ["Separá bien efectivo, transferencia y tarjeta: así te cierra el arqueo."],
    siguiente: ["/admin/estadisticas"],
  },
  "/admin/gastos-fijos": {
    titulo: "Gastos fijos",
    para: "Los gastos mensuales que tenés que pagar sí o sí (alquiler, luz, internet).",
    pasos: [
      "Tocá «Agregar» y cargá el nombre y el monto mensual.",
      "Dejá activos solo los que seguís pagando.",
      "Mirá el total: es lo que tu taller tiene que ganar cada mes para no perder.",
    ],
    tips: ["Los sueldos no van acá: se cargan en «Empleados»."],
    siguiente: ["/admin/empleados", "/admin/estadisticas"],
  },
  "/admin/estadisticas": {
    titulo: "Estadísticas",
    para: "Entender cómo le va al taller en el mes.",
    pasos: [
      "Elegí el mes que querés ver.",
      "Mirá cuánto vendiste, cuánto fue mano de obra y cuánto repuestos.",
      "Revisá «Cómo te pagan» para ver el reparto entre efectivo, transferencia y tarjeta.",
      "Fijate en los mejores clientes y en los trabajos que más dejan.",
      "Compará la ganancia con tus gastos fijos y sueldos.",
    ],
    tips: ["Mirala una vez por semana, no solo a fin de mes."],
    siguiente: ["/admin/gastos-fijos"],
  },
  "/admin/proveedores": {
    titulo: "Proveedores",
    para: "A quién le comprás, cuánto le debés y qué pagos vencen.",
    pasos: [
      "Cargá cada proveedor con teléfono y rubro.",
      "Registrá cada compra con su condición de pago y fecha de vencimiento.",
      "Revisá arriba los «pagos que vencen o ya vencieron» y pagalos a tiempo.",
      "Cuando pagues, registralo en la ficha del proveedor: baja el saldo que le debés.",
      "Importá la lista de precios de cada proveedor para vincularla con tu stock.",
      "Usá «Comparar precios entre proveedores» para ver quién tiene más barato cada artículo.",
    ],
    tips: ["Cargá el IVA de cada lista para que la comparación sea justa."],
    siguiente: ["/admin/lista-proveedores", "/admin/comparar-precios"],
  },
  "/admin/lista-proveedores": {
    titulo: "Listas de precios de proveedores",
    para: "Tener los precios de tus proveedores en el sistema y conectarlos con tu stock.",
    pasos: [
      "Importá la lista (Excel o CSV) de cada proveedor.",
      "Indicá si los precios incluyen IVA.",
      "Vinculá cada línea con un artículo de tu stock; el sistema te sugiere coincidencias.",
      "Aplicá los costos al stock para actualizar tu costo de compra.",
    ],
    tips: ["Cada artículo se vincula con una sola línea de lista; para comparar proveedores usá «Comparar precios»."],
    siguiente: ["/admin/comparar-precios", "/admin/stock"],
  },
  "/admin/comparar-precios": {
    titulo: "Comparar precios",
    para: "Ver qué proveedor vende más barato un artículo.",
    pasos: [
      "Escribí el artículo o su código (por ejemplo «aceite 5w30»).",
      "Mirá la tabla: está ordenada del más barato al más caro, todos con IVA incluido.",
      "Fijate abajo cuánto pagaste la última vez a cada proveedor.",
      "Pedí al más barato (o al que tenga mejor plazo de pago).",
    ],
    tips: ["Si una lista dice «IVA sin definir», editá la lista para que la comparación sea correcta."],
    siguiente: ["/admin/proveedores"],
  },
  "/admin/compras-ventas": {
    titulo: "Cuentas de clientes",
    para: "Lo que te deben tus clientes (cuenta corriente) y las cobranzas.",
    pasos: [
      "Buscá al cliente que tiene saldo pendiente.",
      "Revisá cuánto debe y de qué operaciones viene.",
      "Registrá el pago cuando te paga (total o parcial).",
      "Recordale la deuda por WhatsApp si hace falta.",
    ],
    tips: ["Revisalo a fin de semana para no dejar vencer cobros."],
    siguiente: ["/admin/caja"],
  },
  "/admin/importar": {
    titulo: "Importar datos",
    para: "Cargar de golpe clientes, stock o listas desde un Excel.",
    pasos: [
      "Elegí qué querés importar (clientes y vehículos, stock, etc.).",
      "Descargá la planilla modelo y completala con tus datos.",
      "Subí el archivo y revisá la vista previa.",
      "Confirmá. Si hay filas con error, el sistema te dice cuáles corregir.",
    ],
    tips: ["Probá primero con pocas filas para ver que las columnas coincidan."],
    siguiente: ["/admin/stock", "/admin/clientes"],
  },
  "/admin/empleados": {
    titulo: "Empleados",
    para: "Registrar sueldos, adelantos y pagos al personal.",
    pasos: [
      "Tocá «Nuevo empleado» y cargá nombre y sueldo.",
      "Cuando le pagás o le das un adelanto, registralo en su ficha.",
      "Revisá el total del mes: entra en tus gastos.",
    ],
    tips: ["Esto no es lo mismo que «Usuarios»: acá se paga, allá se da acceso al sistema."],
    siguiente: ["/admin/usuarios"],
  },
  "/admin/usuarios": {
    titulo: "Usuarios",
    para: "Quién puede entrar al sistema y qué puede hacer.",
    pasos: [
      "Creá un usuario para cada persona que usa el sistema.",
      "Elegí el rol: Administrador (ve todo) o Mecánico (ve solo lo operativo).",
      "Si alguien se va, desactivá su usuario: no puede entrar más, pero se conserva su historial.",
      "Si olvidó la clave, cambiásela desde su fila.",
    ],
    tips: ["Dale a cada persona su propio usuario: así la Auditoría muestra quién hizo cada cosa."],
    siguiente: ["/admin/auditoria"],
  },
  "/admin/auditoria": {
    titulo: "Auditoría",
    para: "El registro de quién hizo qué y cuándo.",
    pasos: [
      "Filtrá por usuario, acción o fecha.",
      "Revisá cambios importantes: precios, borrados, cobros.",
      "Si algo no cierra, acá ves quién lo tocó.",
    ],
    tips: ["Es solo para mirar: no se puede editar ni borrar."],
    siguiente: ["/admin/papelera"],
  },
  "/admin/papelera": {
    titulo: "Papelera",
    para: "Recuperar lo que se eliminó por error.",
    pasos: [
      "Buscá lo que borraste (clientes, vehículos, órdenes).",
      "Tocá «Restaurar» y vuelve a su lugar con todo su historial.",
    ],
    tips: ["Lo borrado no se pierde enseguida: revisá la papelera antes de volver a cargarlo."],
    siguiente: ["/admin/auditoria"],
  },
  "/admin/mi-abono": {
    titulo: "Mi abono",
    para: "Ver el estado del abono mensual del sistema y pagarlo.",
    pasos: [
      "Mirá el monto y la fecha de vencimiento.",
      "Pagá con Mercado Pago desde el botón: se acredita solo.",
      "Revisá abajo los pagos registrados como comprobante.",
    ],
    tips: ["Un aviso te recuerda antes de que venza: pagá a tiempo para no tener cortes."],
    siguiente: ["/admin/mi-taller"],
  },
  "/admin/mi-taller": {
    titulo: "Mi taller",
    para: "Los datos de tu taller y tu página pública.",
    pasos: [
      "Completá nombre, teléfono, dirección y horarios.",
      "Subí tu logo y fotos de trabajos para las novedades.",
      "Copiá el link de tu página pública y compartilo con tus clientes: ahí consultan el estado de su auto por patente.",
      "Si usás ARCA, cargá acá los datos de facturación.",
    ],
    tips: ["Un taller con los datos al día genera más confianza."],
    siguiente: ["/admin/ordenes"],
  },
};

// Recorrido recomendado para ordenar el taller de punta a punta.
export const RECORRIDO = [
  { ruta: "/admin/mi-taller", titulo: "1. Completá los datos de tu taller", detalle: "Nombre, teléfono, logo y horarios." },
  { ruta: "/admin/usuarios", titulo: "2. Creá los usuarios", detalle: "Uno por persona, con su rol." },
  { ruta: "/admin/importar", titulo: "3. Importá clientes y stock", detalle: "Desde Excel, para no cargar todo a mano." },
  { ruta: "/admin/proveedores", titulo: "4. Cargá tus proveedores", detalle: "Con sus listas de precios y vencimientos." },
  { ruta: "/admin/stock", titulo: "5. Revisá el stock", detalle: "Poné stock mínimo y marcá lo que se mide a granel." },
  { ruta: "/admin/mano-de-obra", titulo: "6. Armá tu lista de mano de obra", detalle: "Y los paquetes de servicio más usados." },
  { ruta: "/admin/ordenes", titulo: "7. Trabajá con órdenes", detalle: "Ingreso, estados, aviso por WhatsApp y entrega." },
  { ruta: "/admin/caja", titulo: "8. Cobrá y cerrá la caja", detalle: "Todos los días." },
  { ruta: "/admin/recordatorios", titulo: "9. Hacé volver a los clientes", detalle: "Recordatorios de service." },
  { ruta: "/admin/estadisticas", titulo: "10. Revisá cómo te va", detalle: "Una vez por semana." },
];

export function guiaDeRuta(pathname) {
  const ruta = pathname.replace(/\/+$/, "");
  if (ruta === "/admin/tablero") return GUIAS["/admin/ordenes"];
  return GUIAS[ruta] || null;
}
