const auditService = require("../services/audit.service");

// Uso en una ruta, DESPUÉS de authenticate:
//   router.patch("/:id/estado", auditar("CAMBIAR_ESTADO", "orden", {
//     detalle: (req) => ({ estado: req.body.estado }),
//   }), controller...)
//
// Escribe el evento recién cuando la respuesta salió con éxito (status < 400), así que un
// intento rechazado (validación, permisos, error) no queda registrado como si hubiera pasado.
// Nunca demora ni rompe la respuesta: el registro se hace después de enviarla.
//
// opciones.detalle(req, body): datos útiles del evento. Pasan por una limpieza que descarta
// claves sensibles (password, token, pem, etc.), así que nunca se guardan por error.
// opciones.entidadId(req, body): id afectado; por defecto req.params.id o el id de la respuesta.

function idDeRespuesta(body) {
  const d = body?.data;
  if (!d || typeof d !== "object") return null;
  return d.id ?? d.ordenId ?? d.orden_id ?? d.insertId ?? null;
}

function auditar(accion, entidad, opciones = {}) {
  return (req, res, next) => {
    const jsonOriginal = res.json.bind(res);
    let cuerpo = null;
    res.json = (body) => {
      cuerpo = body;
      return jsonOriginal(body);
    };

    res.on("finish", () => {
      if (res.statusCode >= 400) return;
      try {
        const entidadId = opciones.entidadId
          ? opciones.entidadId(req, cuerpo)
          : (req.params?.id ?? idDeRespuesta(cuerpo));
        auditService.registrar({
          tallerId: req.tallerId,
          usuario: req.user,
          accion,
          entidad,
          entidadId,
          detalle: opciones.detalle ? opciones.detalle(req, cuerpo) : null,
          ip: req.ip,
        });
      } catch (err) {
        console.error("[auditoria] Error armando el evento:", err.message);
      }
    });

    next();
  };
}

module.exports = { auditar };
