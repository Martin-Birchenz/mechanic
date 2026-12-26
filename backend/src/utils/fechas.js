// La base guarda la hora en UTC: de 21 a 24 h ya es "mañana". Acá se pasa todo a hora argentina.
const hoyAR = () => new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
// Fragmento SQL: columna o NOW() en hora argentina, sin importar la zona de la conexión.
const enAR = (sql) => `CONVERT_TZ(${sql}, @@session.time_zone, '-03:00')`;

module.exports = { hoyAR, enAR };
