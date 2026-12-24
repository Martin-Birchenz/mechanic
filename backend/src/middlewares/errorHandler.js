const { avisarError } = require("../services/alertas.service");

const errorHandler = (err, req, res, next) => {
  console.error(">>> Error capturado en errorHandler:", err);

  // Error de validación Zod
  if (err.name === "ZodError" || err.issues) {
    const issues = err.issues || err.errors || [];
    return res.status(400).json({
      status: "error",
      message: issues.map((e) => e.message).join(", ") || "Datos inválidos",
    });
  }

  // Clave foránea que no existe (ej: vehículo_id inexistente)
  if (err.code === "ER_NO_REFERENCED_ROW_2") {
    return res.status(404).json({
      status: "error",
      message:
        "El vehículo indicado no existe en la base de datos. Verificá la solapa Clientes y Fichas.",
    });
  }

  // Clave única duplicada (ej: patente duplicada)
  if (err.code === "ER_DUP_ENTRY") {
    return res.status(409).json({
      status: "error",
      message:
        "Ya existe un registro con esos datos clave (ej: patente o email ya registrado).",
    });
  }

  if (err.name === "MulterError") {
    return res.status(400).json({
      status: "error",
      message: err.code === "LIMIT_FILE_SIZE" ? "La imagen supera el máximo de 5 MB." : "No se pudo procesar el archivo subido.",
    });
  }

  // Los errores nuestros llevan statusCode y un mensaje pensado para el usuario. El resto son fallas internas
  // (base de datos, servicios externos): el detalle queda en los registros, no en la pantalla.
  if (!err.statusCode || err.statusCode === 500) {
    // La ruta sin valores: la dirección completa puede traer datos o links privados
    avisarError(`${req.method} ${req.route?.path || "ruta sin identificar"}`, err);
  }
  return res.status(err.statusCode || 500).json({
    status: "error",
    message: (err.statusCode && err.message) || "Error interno del servidor. Probá de nuevo en unos minutos.",
  });
};

module.exports = errorHandler;
