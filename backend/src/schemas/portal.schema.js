const { z } = require("zod");
const { PATENTE_REGEX, normalizarPatente } = require("../utils/patente");

const consultaPublicaSchema = z.object({
  patente: z
    .string({ required_error: "La patente es obligatoria" })
    .transform(normalizarPatente)
    .refine((v) => PATENTE_REGEX.test(v), "Formato de patente inválido"),
});

const webhookWhatsAppSchema = z.object({
  telefono: z.string().trim().min(8),
  mensaje: z.string().trim().min(1),
});

const detallePorPatenteSchema = z.object({
  ultimos4: z
    .string({ required_error: "Ingresá los últimos 4 dígitos de tu celular" })
    .trim()
    .regex(/^\d{4}$/, "Ingresá los últimos 4 dígitos de tu celular"),
});

module.exports = {
  consultaPublicaSchema,
  webhookWhatsAppSchema,
  detallePorPatenteSchema,
};
