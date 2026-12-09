const { z } = require("zod");

const loginSchema = z.object({
  email: z
    .string({ required_error: "El email es requerido" })
    .email("Formato de email inválido")
    .trim(),
  password: z
    .string({ required_error: "La contraseña es requerida" })
    .min(1, "La contraseña no puede estar vacía"),
});

const registerUsuarioSchema = z.object({
  // Opcional: un ADMIN siempre crea usuarios en su propio taller (sale del token).
  // Solo un SUPERADMIN puede apuntar a otro taller con este campo.
  taller_id: z.number().int().positive("ID de taller inválido").optional(),
  nombre: z.string().trim().min(2, "El nombre es requerido"),
  email: z.string().trim().toLowerCase().email("Formato de email inválido"),
  password: z.string().min(8, "La contraseña debe tener al menos 8 caracteres"),
  rol: z.enum(["ADMIN", "MECANICO"]).default("MECANICO"),
});

module.exports = {
  loginSchema,
  registerUsuarioSchema,
};
