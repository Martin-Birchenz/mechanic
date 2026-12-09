const { normalizarPatente } = require("../utils/patente");
const repository = require("../repositories/cliente-vehiculo.repository");

class ClienteVehiculoService {
  async obtenerFichaClinica(tallerId, patente) {
    const vehiculo = await repository.findByPatente(
      tallerId,
      normalizarPatente(patente),
    );
    if (!vehiculo) {
      const error = new Error(
        `No se encontró ningún vehículo con la patente ${patente}`,
      );
      error.statusCode = 404;
      throw error;
    }

    const historial = await repository.findHistorialByVehiculoId(
      tallerId,
      vehiculo.vehiculo_id,
    );
    return { vehiculo, historial };
  }

  async registrarIngresoInicial(tallerId, data) {
    const existe = await repository.findByPatente(tallerId, data.patente);
    if (existe) {
      const error = new Error(
        `El vehículo con patente ${data.patente} ya está registrado`,
      );
      error.statusCode = 409;
      throw error;
    }
    return await repository.createClienteVehiculoTransaccional(tallerId, data);
  }

  // Totales de la cuenta del cliente. Se calculan acá (no en SQL) para que sean fáciles de probar.
  async obtenerCuentaCliente(tallerId, clienteId) {
    const datos = await repository.resumenEconomicoCliente(tallerId, clienteId);
    if (!datos) {
      const error = new Error("Cliente no encontrado");
      error.statusCode = 404;
      throw error;
    }
    const redondear = (n) => Math.round(Number(n) * 100) / 100;
    const ordenes = datos.ordenes.map((o) => {
      const total = Number(o.total_final) || 0;
      const pagado = Number(o.pagado) || 0;
      return { ...o, total_final: total, pagado, saldo: redondear(total - pagado) };
    });
    const facturado = redondear(ordenes.reduce((a, o) => a + o.total_final, 0));
    const pagado = redondear(ordenes.reduce((a, o) => a + o.pagado, 0));
    const conSaldo = ordenes.filter((o) => o.saldo > 0.009);
    return {
      cliente: datos.cliente,
      totales: {
        ordenes: ordenes.length,
        facturado,
        pagado,
        deuda: redondear(conSaldo.reduce((a, o) => a + o.saldo, 0)),
        ordenes_con_saldo: conSaldo.length,
        ultima_visita: ordenes[0]?.fecha_ingreso || null,
      },
      ordenes,
      pagos: datos.pagos.map((p) => ({ ...p, monto: Number(p.monto) })),
      proximos_services: datos.servicios,
    };
  }
}

module.exports = new ClienteVehiculoService();
