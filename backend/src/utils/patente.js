// Patentes argentinas: auto vieja (ABC123), auto Mercosur (AB123CD),
// moto vieja (123ABC) y moto Mercosur (A123BCD).
const PATENTE_REGEX = /^(?:[A-Z]{3}\d{3}|[A-Z]{2}\d{3}[A-Z]{2}|\d{3}[A-Z]{3}|[A-Z]\d{3}[A-Z]{3})$/;

// Para buscar una patente dentro de un mensaje de texto libre (chatbot).
const PATENTE_EN_TEXTO = /[A-Z]{3}\d{3}|[A-Z]{2}\d{3}[A-Z]{2}|\b\d{3}[A-Z]{3}\b|\b[A-Z]\d{3}[A-Z]{3}\b/i;

const MENSAJE_PATENTE = "Formato de patente inválido (ej: AB123CD, ABC123, A123BCD, 123ABC)";

// Mayúsculas y sin espacios, guiones ni puntos: "ab 123-cd" -> "AB123CD"
function normalizarPatente(valor) {
  return String(valor ?? "").toUpperCase().replace(/[\s.\-]/g, "");
}

module.exports = { PATENTE_REGEX, PATENTE_EN_TEXTO, MENSAJE_PATENTE, normalizarPatente };
