// Debe cargarse primero: valida variables obligatorias (JWT_SECRET) antes de arrancar.
require("./src/config/env");
const app = require("./src/app");
const pool = require("./src/config/db");
const whatsapp = require("./src/services/whatsapp.service");

const { avisarError } = require("./src/services/alertas.service");

// Igual que sin este control, el proceso termina (el hosting lo levanta de nuevo), pero antes avisa.
for (const evento of ["uncaughtException", "unhandledRejection"]) {
  process.on(evento, async (err) => {
    console.error(`[${evento}]`, err);
    await avisarError(evento, err);
    process.exit(1);
  });
}

const PORT = process.env.PORT || 3000;

async function startServer() {
  try {
    const connection = await pool.getConnection();
    console.log("Conectado exitosamente a la base de datos de Talleres.");
    connection.release();

    app.listen(PORT, () => {
      console.log(`Servidor corriendo en el puerto ${PORT}`);
      if (whatsapp.iniciarRecordatoriosAutomaticos()) {
        console.log("Recordatorios de service por WhatsApp: activados.");
      }
    });
  } catch (error) {
    console.error("Error al conectar con MySQL:", error.message);
    process.exit(1);
  }
}

startServer();
