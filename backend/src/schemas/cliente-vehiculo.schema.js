const { z } = require("zod");

const { PATENTE_REGEX, MENSAJE_PATENTE, normalizarPatente } = require("../utils/patente");

const enteroOpcionalSchema = z.preprocess((val) => {
  if (val === undefined || val === null || val === "") return undefined;
  if (typeof val === "number")
    return Number.isFinite(val) ? Math.round(val) : NaN;
  const limpio = String(val).trim().replace(/\s+/g, "").replace(/[.,]/g, "");
  if (!limpio) return undefined;
  return Number.parseInt(limpio, 10);
}, z.number().int().min(1950, "Año inválido").max(2030, "Año inválido").optional());

const kilometrajeSchema = z.preprocess((val) => {
  if (val === undefined || val === null || val === "") return 0;
  if (typeof val === "number")
    return Number.isFinite(val) ? Math.round(val) : NaN;
  const limpio = String(val).trim().replace(/\s+/g, "").replace(/[.,]/g, "");
  if (!limpio) return 0;
  return Number.parseInt(limpio, 10);
}, z.number().int().nonnegative("El kilometraje no puede ser negativo").default(0));

const vehiculoNuevo = {
  patente: z
    .string({ required_error: "La patente es obligatoria" })
    .transform(normalizarPatente)
    .refine((v) => PATENTE_REGEX.test(v), MENSAJE_PATENTE),
  marca: z.string().trim().min(2, "La marca es requerida"),
  modelo: z.string().trim().min(1, "El modelo es requerido"),
  anio: enteroOpcionalSchema,
  kilometraje: kilometrajeSchema,
};

const conClienteExistente = z.object({
  cliente_id: z.coerce.number().int().positive("Cliente inválido"),
  ...vehiculoNuevo,
});

const conClienteNuevo = z.object({
  nombre_completo: z
    .string({ required_error: "El nombre del cliente es obligatorio" })
    .trim()
    .min(3, "Mínimo 3 caracteres"),
  telefono: z
    .string({ required_error: "El teléfono es obligatorio" })
    .trim()
    .min(6, "Teléfono inválido"),
  email: z.string().email("Email inválido").trim().optional().or(z.literal("")),
  ...vehiculoNuevo,
});

// Con cliente_id el vehículo se suma a un cliente que ya existe y sus datos no se tocan.
// No es z.union porque ahí se pierden los mensajes de cada campo.
const crearClienteVehiculoSchema = z.any().transform((datos, ctx) => {
  const r = (datos?.cliente_id ? conClienteExistente : conClienteNuevo).safeParse(datos);
  if (r.success) return r.data;
  for (const { message, path } of r.error.issues) ctx.addIssue({ code: "custom", message, path });
  return z.NEVER;
});

const actualizarClienteVehiculoSchema = z.object({
  nombre_completo: z.string().trim().min(3, "Mínimo 3 caracteres").optional(),
  telefono: z.string().trim().min(6, "Teléfono inválido").optional(),
  email: z
    .string()
    .email("Email inválido")
    .trim()
    .optional()
    .or(z.literal(""))
    .nullable(),
  patente: z
    .string()
    .transform(normalizarPatente)
    .refine((v) => PATENTE_REGEX.test(v), MENSAJE_PATENTE)
    .optional(),
  marca: z.string().trim().min(2, "La marca es requerida").optional(),
  modelo: z.string().trim().min(1, "El modelo es requerido").optional(),
  anio: enteroOpcionalSchema.nullable(),
  kilometraje: kilometrajeSchema.optional(),
});

module.exports = {
  crearClienteVehiculoSchema,
  actualizarClienteVehiculoSchema,
};
