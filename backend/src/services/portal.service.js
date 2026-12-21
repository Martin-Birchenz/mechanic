const portalRepository = require("../repositories/portal.repository");
const { PATENTE_EN_TEXTO } = require("../utils/patente");
const publicLinkService = require("./public-link.service");
const { GoogleGenAI, Type } = require("@google/genai");

const { TOKEN_REGEX } = publicLinkService;

const MENSAJE_LINK_INVALIDO =
  "Link inválido o vencido. Pedile al taller que te envíe uno nuevo.";

function httpError(message, statusCode) {
  const error = new Error(message);
  error.statusCode = statusCode;
  return error;
}

const soloDigitos = (valor) => String(valor || "").replace(/\D/g, "");

// ¿El celular guardado en el taller termina en estos 4 dígitos?
function telefonoTerminaEn(telefonoGuardado, ultimos4) {
  const digitos = soloDigitos(telefonoGuardado);
  return (
    digitos.length >= 8 &&
    /^\d{4}$/.test(String(ultimos4 || "")) &&
    digitos.slice(-4) === String(ultimos4)
  );
}

// ¿El mensaje de WhatsApp llegó desde el celular registrado del cliente?
function mismoTelefono(a, b) {
  const x = soloDigitos(a);
  const y = soloDigitos(b);
  return x.length >= 8 && y.length >= 8 && x.slice(-8) === y.slice(-8);
}

// Texto del bot: nombre y saldo solo si el mensaje viene del celular registrado.
function textoEstadoVehiculo(orden, telefonoRemitente) {
  const verificado = mismoTelefono(telefonoRemitente, orden.cliente_telefono);
  const auto = `${orden.marca} ${orden.modelo} (${orden.patente})`;

  if (!verificado) {
    let texto = `El ${auto} está en estado: *${orden.estado}*.`;
    if (orden.estado === "LISTO") {
      texto += " Ya puede pasar a retirarlo.";
    }
    return `${texto} Para ver el detalle de importes escribinos desde el celular registrado en el taller.`;
  }

  let texto = `Hola ${orden.cliente_nombre}! Tu ${auto} está en estado: *${orden.estado}*.`;
  if (orden.estado === "LISTO") {
    texto += ` Ya podés pasar a retirarlo. Saldo pendiente: $${orden.saldo_pendiente}.`;
  }
  return texto;
}

// Días que una orden ENTREGADA sigue visible en la consulta pública por patente.
const DIAS_VISIBLE_ENTREGADA = 30;

class PortalService {
  constructor() {
    this.ai = new GoogleGenAI();
  }

  async _tallerPublico(slug) {
    const taller = await portalRepository.findTallerBySlug(slug);
    if (!taller) {
      throw httpError("Taller no encontrado o inactivo", 404);
    }
    return taller;
  }

  async _ordenPorPatente(taller, patente) {
    const limpia = String(patente || "")
      .trim()
      .toUpperCase()
      .replace(/\s+/g, "");
    if (!/^[A-Z0-9]{5,10}$/.test(limpia)) {
      throw httpError("Formato de patente inválido", 400);
    }
    const orden = await portalRepository.findEstadoVehiculoPublico(
      taller.id,
      limpia,
    );
    if (!orden) {
      throw httpError(
        `No se encontró ninguna orden para la patente ${limpia}`,
        404,
      );
    }
    return orden;
  }

  _datosTaller(taller) {
    return {
      nombre: taller.nombre,
      telefono: taller.telefono,
      direccion: taller.direccion,
    };
  }

  // Detalle completo: solo se arma después de verificar el token o los 4 dígitos.
  async _armarDetalle(taller, orden) {
    const historialToken = await publicLinkService.obtenerTokenVehiculo(
      taller.id,
      orden.vehiculo_id,
    );

    return {
      taller: this._datosTaller(taller),
      vehiculo: {
        patente: orden.patente,
        marca: orden.marca,
        modelo: orden.modelo,
        foto_url: orden.foto_url || null,
      },
      orden: {
        id: orden.orden_id,
        estado: orden.estado,
        falla_declarada: orden.falla_declarada,
        fecha_ingreso: orden.fecha_ingreso,
        total: Number(orden.total_final),
        total_pagado: Number(orden.total_pagado),
        saldo_pendiente: Number(orden.saldo_pendiente),
        trabajos: orden.trabajos_realizados,
        fotos: orden.fotos || [],
      },
      historial_token: historialToken,
      detalle_completo: true,
    };
  }

  // Consulta pública SOLO por patente: únicamente el estado. Sin importes, fotos,
  // repuestos ni datos del cliente (las patentes se pueden adivinar).
  async consultarEstadoBasico(slug, patente) {
    const taller = await this._tallerPublico(slug);
    const orden = await this._ordenPorPatente(taller, patente);

    // Una orden entregada hace mucho ya no se muestra por patente: así no se puede
    // averiguar quiénes fueron clientes del taller en el pasado.
    if (String(orden.estado).toUpperCase() === "ENTREGADO") {
      const ref = new Date(orden.fecha_entrega || orden.fecha_ingreso);
      const dias = (Date.now() - ref.getTime()) / 86400000;
      if (Number.isFinite(dias) && dias > DIAS_VISIBLE_ENTREGADA) {
        throw httpError(`No se encontró ninguna orden para la patente ${String(patente).toUpperCase().replace(/\s+/g, "")}`, 404);
      }
    }

    return {
      taller: this._datosTaller(taller),
      vehiculo: {
        patente: orden.patente,
        marca: orden.marca,
        modelo: orden.modelo,
      },
      orden: {
        estado: orden.estado,
        fecha_ingreso: orden.fecha_ingreso,
        fecha_entrega: orden.fecha_entrega,
      },
      detalle_completo: false,
    };
  }

  // Detalle completo con patente + últimos 4 dígitos del celular registrado.
  // DESACTIVADO por defecto: son solo 10.000 combinaciones y el celular de un cliente
  // lo conoce mucha gente. El detalle se ve con el link personal que manda el taller.
  // Se puede reactivar con PORTAL_DETALLE_POR_CELULAR=true (no recomendado).
  async consultarDetallePorPatente(slug, patente, ultimos4) {
    if (process.env.PORTAL_DETALLE_POR_CELULAR !== "true") {
      throw httpError(
        "El detalle se ve con el link personal que te manda el taller por WhatsApp. Pedilo y te lo enviamos.",
        403,
      );
    }
    const taller = await this._tallerPublico(slug);
    const orden = await this._ordenPorPatente(taller, patente);

    if (!telefonoTerminaEn(orden.cliente_telefono, ultimos4)) {
      throw httpError(
        "Los datos no coinciden. Si no tenés tu celular cargado en el taller, pedí el link de seguimiento por WhatsApp.",
        403,
      );
    }
    return this._armarDetalle(taller, orden);
  }

  // Detalle completo con el link único de la orden.
  async consultarDetallePorToken(slug, token) {
    const taller = await this._tallerPublico(slug);

    if (!TOKEN_REGEX.test(String(token || ""))) {
      throw httpError(MENSAJE_LINK_INVALIDO, 404);
    }
    const orden = await portalRepository.findOrdenPorToken(taller.id, token);
    if (!orden) {
      throw httpError(MENSAJE_LINK_INVALIDO, 404);
    }
    return this._armarDetalle(taller, orden);
  }

  async procesarMensajeWhatsApp(slug, { telefono, mensaje }) {
    const taller = await portalRepository.findTallerBySlug(slug);
    if (!taller) {
      const error = new Error("Taller no registrado");
      error.statusCode = 404;
      throw error;
    }

    // Si no configuraste GEMINI_API_KEY todavía, fallback automático por Regex
    if (!process.env.GEMINI_API_KEY) {
      const regexPatente = PATENTE_EN_TEXTO;
      const match = mensaje.toUpperCase().match(regexPatente);

      if (!match) {
        return {
          reply: `¡Hola! Bienvenido a ${taller.nombre}. Para consultar el estado de tu vehículo, envianos únicamente tu número de patente (ejemplo: AF123JK).`,
        };
      }

      const orden = await portalRepository.findEstadoVehiculoPublico(
        taller.id,
        match[0],
      );
      if (!orden) {
        return {
          reply: `No registramos reparaciones activas para la patente ${match[0]} en ${taller.nombre}.`,
        };
      }

      return {
        reply: textoEstadoVehiculo(orden, telefono),
        estado: orden.estado,
      };
    }

    // Tool Definition para Gemini Flash
    const consultarEstadoVehiculoTool = {
      name: "consultarEstadoVehiculo",
      description:
        "Consulta el estado actual de reparación, trabajos hechos y saldo pendiente de un vehículo mediante su patente.",
      parameters: {
        type: Type.OBJECT,
        properties: {
          patente: {
            type: Type.STRING,
            description:
              "La patente o dominio del vehículo en mayúsculas (ej: AF123JK o AB123CD)",
          },
        },
        required: ["patente"],
      },
    };

    const systemInstruction = `
Sos el asistente virtual inteligente de "${taller.nombre}".
Ubicación: ${taller.direccion || "Nogoyá, Entre Ríos"}.
Teléfono: ${taller.telefono}.
Horario: Lunes a Viernes de 08:00 a 18:00 hs.
Respondé de forma educada, concisa y con lenguaje claro de taller mecánico.
Si el usuario pregunta por un vehículo o menciona una patente, usá la herramienta 'consultarEstadoVehiculo'.
Nunca inventes estados de reparación que no provengan de la herramienta.
`;

    // Helper interno para llamar a Gemini con margen de 15s y 1 reintento rápido
    const llamarGeminiConReintento = async (params, intentos = 2) => {
      for (let i = 0; i < intentos; i++) {
        try {
          const timeoutPromise = new Promise((_, reject) =>
            setTimeout(() => reject(new Error("Timeout de IA")), 15000),
          );
          return await Promise.race([
            this.ai.models.generateContent({
              model: "gemini-3.8-flash",
              ...params,
            }),
            timeoutPromise,
          ]);
        } catch (err) {
          const esSaturacion =
            err?.status === 503 || String(err?.message).includes("503");
          if (esSaturacion && i < intentos - 1) {
            await new Promise((res) => setTimeout(res, 1000));
            continue;
          }
          throw err;
        }
      }
    };

    try {
      // 1. Llamada inicial con Function Calling
      const response = await llamarGeminiConReintento({
        contents: mensaje,
        config: {
          systemInstruction,
          tools: [{ functionDeclarations: [consultarEstadoVehiculoTool] }],
        },
      });

      // 2. Verificar si la IA solicitó consultar una patente en MySQL
      const functionCall = response.functionCalls?.[0];

      if (functionCall && functionCall.name === "consultarEstadoVehiculo") {
        const { patente } = functionCall.args;
        const orden = await portalRepository.findEstadoVehiculoPublico(
          taller.id,
          String(patente).toUpperCase(),
        );

        const toolResult = !orden
          ? {
              encontrado: false,
              mensaje: `No hay reparaciones registradas para la patente ${patente}`,
            }
          : mismoTelefono(telefono, orden.cliente_telefono)
            ? {
                encontrado: true,
                cliente: orden.cliente_nombre,
                vehiculo: `${orden.marca} ${orden.modelo}`,
                patente: orden.patente,
                estado: orden.estado,
                falla: orden.falla_declarada,
                total: Number(orden.total_final),
                saldo_pendiente: Number(orden.saldo_pendiente),
              }
            : {
                encontrado: true,
                vehiculo: `${orden.marca} ${orden.modelo}`,
                patente: orden.patente,
                estado: orden.estado,
                nota: "No compartas nombre del cliente, importes ni saldo: el mensaje no llegó desde el celular registrado en el taller. Informá solo el estado y sugerí escribir desde el celular registrado.",
              };

        // 3. Devolver los datos de MySQL al modelo para redactar la respuesta
        const followUp = await llamarGeminiConReintento({
          contents: [
            { role: "user", parts: [{ text: mensaje }] },
            { role: "model", parts: [{ functionCall }] },
            {
              role: "user",
              parts: [
                {
                  functionResponse: {
                    name: "consultarEstadoVehiculo",
                    response: toolResult,
                  },
                },
              ],
            },
          ],
          config: { systemInstruction },
        });

        return { reply: followUp.text };
      }

      // Respuesta directa a preguntas generales (horarios, ubicación, servicios)
      return { reply: response.text };
    } catch (err) {
      console.error("Fallback activado en el bot:", err.message);

      // 1. Si menciona una patente, consulta directo a MySQL
      const regexPatente = PATENTE_EN_TEXTO;
      const match = mensaje.toUpperCase().match(regexPatente);

      if (match) {
        const orden = await portalRepository.findEstadoVehiculoPublico(
          taller.id,
          match[0],
        );
        if (orden) {
          return { reply: textoEstadoVehiculo(orden, telefono) };
        }
        return {
          reply: `No encontramos órdenes activas para la patente ${match[0]} en ${taller.nombre}.`,
        };
      }

      // 2. Respuestas rápidas por palabras clave si la API de IA demoró
      const textoLower = mensaje.toLowerCase();
      if (
        textoLower.includes("hora") ||
        textoLower.includes("abierto") ||
        textoLower.includes("abren")
      ) {
        return {
          reply: `Nuestro horario de atención en ${taller.nombre} es de Lunes a Viernes de 08:00 a 18:00 hs.`,
        };
      }
      if (
        textoLower.includes("donde") ||
        textoLower.includes("direccion") ||
        textoLower.includes("ubicacion")
      ) {
        return {
          reply: `Estamos ubicados en ${taller.direccion || "Nogoyá, Entre Ríos"}.`,
        };
      }
      if (
        textoLower.includes("pago") ||
        textoLower.includes("transferencia") ||
        textoLower.includes("tarjeta")
      ) {
        return {
          reply: `Aceptamos efectivo, transferencias bancarias y tarjetas.`,
        };
      }

      return {
        reply: `¡Hola! Soy el asistente de ${taller.nombre}. Podés consultarme horarios, ubicación, medios de pago o escribir tu patente (ej: AF123JK) para ver el estado de tu auto.`,
      };
    }
  }
}

module.exports = new PortalService();
