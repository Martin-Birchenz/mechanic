const { z } = require("zod");

const repuestoItemSchema = z.object({
  stock_item_id: z.number().int().positive().optional().nullable(),
  codigo: z.string().trim().max(80).optional().nullable(),
  descripcion: z
    .string()
    .trim()
    .min(2, "La descripción del repuesto es requerida"),
  cantidad: z.number().positive("La cantidad debe ser mayor a 0").default(1),
  costo_unitario: z.number().nonnegative().default(0),
  precio_unitario: z
    .number()
    .nonnegative("El precio de venta no puede ser negativo"),
});

const crearOTSchema = z.object({
  vehiculo_id: z.number().int().positive("Vehículo inválido"),
  falla_declarada: z.string().trim().min(4, "Detallá la falla reportada"),
  diagnostico_tecnico: z.string().trim().optional().nullable(),
  kilometraje_ingreso: z.number().int().nonnegative("Kilometraje inválido"),
  total_mano_obra: z.number().nonnegative().default(0),
  repuestos: z.array(repuestoItemSchema).default([]),
  pago_inicial: z
    .object({
      monto: z.number().positive("El anticipo debe ser mayor a 0"),
      metodo_pago: z
        .enum(["EFECTIVO", "TRANSFERENCIA", "TARJETA", "MERCADO_PAGO", "OTRO"])
        .default("EFECTIVO"),
      notas: z.string().trim().max(150).optional().nullable(),
    })
    .optional()
    .nullable(),
});

// Edición de una orden ya creada: todo es opcional, solo se cambia lo que llega.
const editarOTSchema = z.object({
  falla_declarada: z.string().trim().min(4, "Detallá la falla reportada").optional(),
  diagnostico_tecnico: z.string().trim().optional().nullable(),
  kilometraje_ingreso: z.number().int().nonnegative("Kilometraje inválido").optional(),
  total_mano_obra: z.number().nonnegative().optional(),
  repuestos: z.array(repuestoItemSchema).optional(),
});

const cambiarEstadoSchema = z.object({
  estado: z.enum(
    [
      "INGRESADO",
      "EN_DIAGNOSTICO",
      "ESPERANDO_REPUESTO",
      "EN_REPARACION",
      "LISTO",
      "ENTREGADO",
    ],
    {
      errorMap: () => ({ message: "Estado de orden inválido" }),
    },
  ),
});

const registrarPagoSchema = z.object({
  monto: z.number().positive("El monto a registrar debe ser mayor a 0"),
  metodo_pago: z
    .enum(["EFECTIVO", "TRANSFERENCIA", "TARJETA", "MERCADO_PAGO", "OTRO"])
    .default("EFECTIVO"),
  notas: z.string().trim().max(150).optional().nullable(),
});

module.exports = {
  crearOTSchema,
  editarOTSchema,
  cambiarEstadoSchema,
  registrarPagoSchema,
};
