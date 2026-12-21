import { apiFetch } from "./client";
import { obtenerTokenTurnstile } from "../lib/turnstile";

// Consultas del portal público. Hay tres formas de acceso:
//  1) Solo la patente            -> únicamente el estado (completo: false)
//  2) Link único de la orden     -> detalle completo
//  3) Patente + últimos 4 dígitos del celular registrado -> detalle completo
// El backend decide qué datos devuelve en cada caso; acá solo se normaliza la forma.

const enc = encodeURIComponent;

function armarResultado(raw = {}, patenteFallback = "") {
  const orden = raw.orden || {};
  const vehiculo = raw.vehiculo || {};

  return {
    completo: Boolean(raw.detalle_completo),
    historialToken: raw.historial_token || null,
    vehiculo: {
      patente: vehiculo.patente || patenteFallback,
      marca: vehiculo.marca || "",
      modelo: vehiculo.modelo || "",
      foto_url: vehiculo.foto_url || null,
    },
    orden: {
      id: orden.id || null,
      estado: orden.estado || "INGRESADO",
      falla_declarada: orden.falla_declarada || "En revisión técnica",
      fecha_ingreso: orden.fecha_ingreso || null,
      fecha_entrega: orden.fecha_entrega || null,
      trabajos: Array.isArray(orden.trabajos) ? orden.trabajos : [],
      fotos: Array.isArray(orden.fotos) ? orden.fotos : [],
      total: Number(orden.total ?? 0),
      total_pagado: Number(orden.total_pagado ?? 0),
      saldo_pendiente: Number(orden.saldo_pendiente ?? 0),
    },
  };
}

export async function consultarEstadoBasico(slug, patente) {
  const token = await obtenerTokenTurnstile();
  const res = await apiFetch(`/public/${enc(slug)}/patente/${enc(patente)}`, {
    headers: token ? { "x-turnstile-token": token } : {},
  });
  return armarResultado(res.data, patente);
}

export async function consultarDetallePorPatente(slug, patente, ultimos4) {
  const res = await apiFetch(
    `/public/${enc(slug)}/patente/${enc(patente)}/detalle`,
    { method: "POST", body: JSON.stringify({ ultimos4 }) },
  );
  return armarResultado(res.data, patente);
}

export async function consultarDetallePorToken(slug, token) {
  const res = await apiFetch(`/public/${enc(slug)}/seguimiento/${enc(token)}`);
  return armarResultado(res.data);
}

// Presupuesto con link único: el cliente lo ve y lo acepta o rechaza.
export async function obtenerPresupuestoPublico(slug, token) {
  const res = await apiFetch(`/public/${enc(slug)}/presupuesto/${enc(token)}`);
  return res.data;
}

export async function responderPresupuestoPublico(
  slug,
  token,
  respuesta,
  comentario,
) {
  const res = await apiFetch(
    `/public/${enc(slug)}/presupuesto/${enc(token)}/respuesta`,
    {
      method: "POST",
      body: JSON.stringify({ respuesta, comentario: comentario || null }),
    },
  );
  return res;
}
