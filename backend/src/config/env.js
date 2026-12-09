require("dotenv").config();

// El secreto de los tokens es obligatorio y no tiene valor por defecto:
// con un secreto conocido cualquiera podría fabricar un token de SUPERADMIN.
const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET || !JWT_SECRET.trim()) {
  console.error(
    [
      "",
      "ERROR DE CONFIGURACION: falta la variable de entorno JWT_SECRET.",
      "El servidor no arranca sin ella para no firmar tokens con un secreto conocido.",
      "Generá uno con:",
      "  node -e \"console.log(require('crypto').randomBytes(48).toString('hex'))\"",
      "y cargalo como JWT_SECRET en el .env local y en el panel de tu hosting (Render).",
      "",
    ].join("\n"),
  );
  process.exit(1);
}

if (JWT_SECRET.length < 32) {
  console.warn(
    "[env] AVISO: JWT_SECRET tiene menos de 32 caracteres. Usá uno largo y aleatorio.",
  );
}

module.exports = {
  JWT_SECRET,
  JWT_ALGORITHM: "HS256",
  JWT_EXPIRES_IN: "12h",
};
