const { z } = require("zod");

// Respuesta del cliente desde el link público del presupuesto.
const respuestaPresupuestoSchema = z.object({
  respuesta: z.enum(["ACEPTADO", "RECHAZADO"], {
    message: "La respuesta debe ser ACEPTADO o RECHAZADO",
  }),
  comentario: z
    .string()
    .trim()
    .max(300, "El comentario puede tener hasta 300 caracteres")
    .optional()
    .nullable(),
});

module.exports = { respuestaPresupuestoSchema };
