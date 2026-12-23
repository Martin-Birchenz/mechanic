// WhatsApp automático con la API oficial de Meta (WhatsApp Cloud API).
// Un solo número de MB Software envía en nombre de cada taller (el mensaje dice el nombre del taller).
//
// Variables (Render):
//   WHATSAPP_TOKEN            token permanente de un usuario del sistema de Meta Business
//   WHATSAPP_PHONE_NUMBER_ID  id del número que envía (no es el teléfono)
// Plantillas a crear y aprobar en Meta (idioma es_AR, categoría "Utilidad"):
//   auto_listo:           "Hola {{1}}, tu {{2}} (patente {{3}}) ya está listo para retirar en {{4}}. Podés ver el detalle del trabajo en este link: {{5}}\nGracias por confiar en nosotros."
//   recordatorio_service: "Hola {{1}}, desde {{2}} te recordamos que a tu {{3}} (patente {{4}}) le toca el service: {{5}}. Respondé este mensaje para sacar turno."
// Meta rechaza las plantillas que empiezan o terminan con una variable.
// Sin las variables no se envía nada y el panel sigue ofreciendo el botón de WhatsApp manual.
const pool = require("../config/db");

const API = "https://graph.facebook.com/v21.0";
const configurado = () => Boolean(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID);

// Celular argentino a formato internacional de WhatsApp (549 + característica + número, 10 dígitos).
// Acepta cómo lo escribe la gente: 0341 15-512-3456, 11 2345-6789, +54 9 11...
function normalizarCelular(tel) {
  let d = String(tel || "").replace(/\D/g, "");
  if (!d) return null;
  if (d.startsWith("549")) return d.length === 13 ? d : null;
  if (d.startsWith("54")) d = d.slice(2);
  d = d.replace(/^0/, "");
  // El "15" va después de la característica (2, 3 o 4 dígitos) y sobra en el formato internacional.
  if (d.length === 12) {
    const a = [2, 3, 4].find((n) => d.slice(n, n + 2) === "15");
    if (a) d = d.slice(0, a) + d.slice(a + 2);
  }
  return d.length === 10 ? `549${d}` : null;
}

async function enviarPlantilla(telefono, plantilla, parametros) {
  if (!configurado()) return { enviado: false, motivo: "WhatsApp automático no configurado" };
  const to = normalizarCelular(telefono);
  if (!to) return { enviado: false, motivo: "El cliente no tiene un celular válido" };

  const res = await fetch(`${API}/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to,
      type: "template",
      template: {
        name: plantilla,
        language: { code: "es_AR" },
        components: [
          { type: "body", parameters: parametros.map((p) => ({ type: "text", text: String(p ?? "-").slice(0, 200) || "-" })) },
        ],
      },
    }),
    signal: AbortSignal.timeout(15000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) return { enviado: false, motivo: json?.error?.message || `Meta respondió HTTP ${res.status}` };
  return { enviado: true, id: json?.messages?.[0]?.id || null };
}

// Nunca tira error: avisar por WhatsApp no puede frenar el cambio de estado de una orden.
async function avisarAutoListo({ orden, tallerNombre, linkSeguimiento }) {
  try {
    const r = await enviarPlantilla(orden.cliente_telefono, "auto_listo", [
      orden.cliente_nombre,
      `${orden.marca || ""} ${orden.modelo || ""}`.trim() || "vehículo",
      orden.patente,
      tallerNombre,
      linkSeguimiento,
    ]);
    if (!r.enviado && configurado()) console.warn(`[whatsapp] orden ${orden.id}: ${r.motivo}`);
    return r;
  } catch (err) {
    console.error(`[whatsapp] orden ${orden.id}:`, err.message);
    return { enviado: false, motivo: err.message };
  }
}

// Recordatorios de service vencidos en los últimos 30 días que nunca se enviaron (los más viejos
// no se mandan: un aviso de hace meses confunde más de lo que ayuda). Cada uno se "reserva"
// con un UPDATE antes de mandarlo, así dos servidores a la vez no mandan el mismo dos veces.
async function enviarRecordatoriosPendientes() {
  if (!configurado()) return { enviados: 0 };
  const [pendientes] = await pool.query(
    `SELECT r.id, r.motivo, r.km_proximo, v.patente, v.marca, v.modelo,
            c.nombre_completo AS cliente_nombre, c.telefono, t.nombre AS taller_nombre
     FROM recordatorios_service r
     JOIN vehiculos v ON v.id = r.vehiculo_id
     JOIN clientes c ON c.id = v.cliente_id
     JOIN talleres t ON t.id = r.taller_id
     WHERE r.contactado = 0 AND r.whatsapp_enviado_at IS NULL AND r.fecha_recordatorio <= CURDATE()
       AND r.fecha_recordatorio >= CURDATE() - INTERVAL 30 DAY
       AND t.deleted_at IS NULL
     LIMIT 200`,
  );
  let enviados = 0;
  for (const r of pendientes) {
    const [claim] = await pool.query(
      `UPDATE recordatorios_service SET whatsapp_enviado_at = NOW() WHERE id = ? AND whatsapp_enviado_at IS NULL`,
      [r.id],
    );
    if (!claim.affectedRows) continue;
    try {
      const res = await enviarPlantilla(r.telefono, "recordatorio_service", [
        r.cliente_nombre,
        r.taller_nombre,
        `${r.marca || ""} ${r.modelo || ""}`.trim() || "vehículo",
        r.patente,
        r.motivo || (r.km_proximo ? `a los ${r.km_proximo} km` : "service general"),
      ]);
      if (res.enviado) {
        enviados += 1;
        await pool.query(`UPDATE recordatorios_service SET contactado = 1 WHERE id = ?`, [r.id]);
      } else {
        console.warn(`[whatsapp] recordatorio ${r.id}: ${res.motivo}`);
      }
    } catch (err) {
      console.error(`[whatsapp] recordatorio ${r.id}:`, err.message);
    }
  }
  return { enviados };
}

// Revisa una vez por hora, solo de 9 a 20 (hora argentina) para no escribirle a nadie de noche.
// Corre dentro del servidor: no hace falta un cron aparte.
function iniciarRecordatoriosAutomaticos() {
  if (!configurado()) return null;
  const correr = () => {
    const horaAR = (new Date().getUTCHours() + 21) % 24;
    if (horaAR < 9 || horaAR >= 20) return;
    return enviarRecordatoriosPendientes().catch((err) => console.error("[whatsapp] recordatorios:", err.message));
  };
  setTimeout(correr, 60 * 1000);
  return setInterval(correr, 60 * 60 * 1000);
}

module.exports = {
  configurado,
  normalizarCelular,
  enviarPlantilla,
  avisarAutoListo,
  enviarRecordatoriosPendientes,
  iniciarRecordatoriosAutomaticos,
};
