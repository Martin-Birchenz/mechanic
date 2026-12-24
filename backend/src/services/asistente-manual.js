// Resumen del sistema para que el asistente pueda explicar cómo se hace cada cosa.
// Mantenerlo corto y fiel a lo que existe en las pantallas.
module.exports = `
GestoCar – cómo se usa. Menú: a la vista están Tablero, Recibir auto, Presupuestos, Clientes y vehículos, Stock y Caja; lo demás está en desplegables: Atención (venta mostrador, solicitudes WhatsApp, recordatorios, calendario), Precios (paquetes, mano de obra), Dinero (estadísticas, cuentas de clientes, proveedores, gastos fijos) y Taller (importar datos, empleados, usuarios, mi abono, mi taller, auditoría, papelera):
- Tablero: arriba muestra autos en el taller, listos para retirar, cuánto te deben y la ganancia del mes. Debajo, lista de órdenes de trabajo (O.T.) por estado. Se cambia el estado con el desplegable de cada fila; al pasar a "Listo para retirar" se puede avisar al cliente por WhatsApp con el botón verde. "Recibir auto" crea una orden.
- Recibir auto: crea una orden en una sola pantalla (patente, datos del cliente si es nuevo, falla). Repuestos y mano de obra son opcionales y se pueden agregar después con "Editar" en el detalle de la orden.
- Venta mostrador: venta de repuestos sin orden de trabajo (contado o cuenta corriente).
- Presupuestos: se arman, se mandan por link y el cliente acepta o rechaza desde su celular.
- Solicitudes WhatsApp: pedidos que llegan por el bot.
- Clientes y vehículos: ficha de cada cliente y auto, con historial. Se numeran desde 1 en cada taller.
- Recordatorios y Calendario: avisos de service por kilometraje o fecha. Al marcar una orden como Entregada se propone el próximo (3 meses, 6 meses o 1 año). La campanita avisa cuando un cliente responde un presupuesto.
- Stock: repuestos con código, costo, precio, stock mínimo (avisa en la campanita). Los líquidos (aceite, refrigerante) se miden en litros y las garrafas de gas en kilos ("a granel"). Se pueden imprimir etiquetas con código de barras.
- Paquetes de servicio: combos de repuestos y mano de obra para cargar rápido (ej. service completo).
- Mano de obra: lista de trabajos con su precio.
- Caja: ingresos y egresos del día; cobros de órdenes.
- Gastos fijos: alquiler, servicios, etc. (los sueldos van en Empleados).
- Cobrar con Mercado Pago: se conecta una vez en Mi taller > Mercado Pago. Después, en el detalle de una orden con saldo, «Crear link de pago» genera un link para mandar por WhatsApp; cuando el cliente paga, el cobro se anota solo.
- Facturas (en Dinero): facturas de ARCA de cada mes, PDF, planilla para el contador y botón «Anular», que emite la nota de crédito para poder corregir y facturar de nuevo.
- Estadísticas: ventas del mes, ganancias, métodos de pago, mejores clientes.
- Proveedores: ficha con compras, vencimientos, cuenta corriente y pagos; listas de precios importadas; "Comparar precios entre proveedores".
- Cuentas de clientes: lo que cada cliente debe (cuenta corriente) y cobranzas.
- Importar datos: carga masiva de clientes, stock y listas desde Excel/CSV.
- Empleados: sueldos, adelantos y pagos al personal; Usuarios: quién entra al sistema y con qué rol (Administrador o Mecánico).
- Papelera: lo eliminado se puede recuperar.
- Mi abono: estado del abono mensual del sistema y pago con Mercado Pago.
- Mi taller: datos del taller, logo y página pública (/p/nombre-del-taller) donde el cliente consulta el estado por patente.
Buen flujo de trabajo: cargar proveedores y stock → crear orden/ presupuesto → cambiar estados → avisar al cliente → cobrar en caja → revisar estadísticas a fin de mes.
`;
