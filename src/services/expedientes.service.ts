import { gql } from 'graphql-request';
import type { Expediente, Usuario } from '../types';
import type { EstadoExpedienteBackend } from '../utils/estados-expediente';
import { createHurtosClient } from './graphql-client';
import type { CoordenadasGps } from './ubicacion.service';

const EXPEDIENTE_FRAGMENT = `
  id
  codigo
  estado
  prioridad
  numero_cuenta
  nombre_cliente
  direccion
  sector
  tecnico_asignado
  observaciones
  fecha_apertura
  fecha_inspeccion
  fecha_cierre
  coordenadas_lat
  coordenadas_lng
  google_maps_url
  codigo_catastral
  ubicacion_tecnico_lat
  ubicacion_tecnico_lng
  ubicacion_tecnico_fecha
  ubicacion_tecnico_maps_url
  cuenta {
    numero_cuenta
    nombre_cliente
    direccion
    sector
    nivel_riesgo
  }
`;

const EXPEDIENTES_QUERY = gql`
  query ExpedientesTecnico($filtro: FiltroExpedientes, $pagina: Int, $por_pagina: Int) {
    expedientes(filtro: $filtro, pagina: $pagina, por_pagina: $por_pagina) {
      total
      data {
        ${EXPEDIENTE_FRAGMENT}
      }
    }
  }
`;

const EXPEDIENTE_QUERY = gql`
  query ExpedienteDetalle($id: ID!) {
    expediente(id: $id) {
      ${EXPEDIENTE_FRAGMENT}
    }
  }
`;

const ACTUALIZAR_EXPEDIENTE = gql`
  mutation ActualizarExpedienteTecnico($id: ID!, $input: ActualizarExpedienteInput!) {
    actualizarExpediente(id: $id, input: $input) {
      ${EXPEDIENTE_FRAGMENT}
    }
  }
`;

const CERRAR_EXPEDIENTE = gql`
  mutation CerrarExpedienteTecnico(
    $id: ID!
    $observaciones: String
    $usuario: String
    $ubicacion_tecnico_lat: Float
    $ubicacion_tecnico_lng: Float
  ) {
    cerrarExpediente(
      id: $id
      observaciones: $observaciones
      usuario: $usuario
      ubicacion_tecnico_lat: $ubicacion_tecnico_lat
      ubicacion_tecnico_lng: $ubicacion_tecnico_lng
    ) {
      ${EXPEDIENTE_FRAGMENT}
    }
  }
`;

export async function fetchExpedientesTecnico(usuario: Usuario): Promise<Expediente[]> {
  const client = await createHurtosClient();
  const data = await client.request<{
    expedientes: { total: number; data: Expediente[] };
  }>(EXPEDIENTES_QUERY, {
    filtro: { tecnico: usuario.nombre, solo_jornada_activa: true },
    pagina: 1,
    por_pagina: 50,
  });

  return data.expedientes.data;
}

export async function fetchExpediente(id: string): Promise<Expediente | null> {
  const client = await createHurtosClient();
  const data = await client.request<{ expediente: Expediente | null }>(EXPEDIENTE_QUERY, { id });
  return data.expediente;
}

export async function marcarEnProceso(
  id: string,
  usuarioNombre: string,
  notas?: string,
  gps?: CoordenadasGps
): Promise<Expediente> {
  return actualizarEstado(id, 'EN_INVESTIGACION', usuarioNombre, notas, gps);
}

export async function marcarRealizado(
  id: string,
  usuarioNombre: string,
  notas?: string,
  gps?: CoordenadasGps
): Promise<Expediente> {
  const client = await createHurtosClient();
  const hoy = new Date().toISOString();
  const data = await client.request<{ actualizarExpediente: Expediente }>(ACTUALIZAR_EXPEDIENTE, {
    id,
    input: {
      estado: 'INSPECCION_REALIZADA',
      fecha_inspeccion: hoy,
      observaciones: notas || 'Inspección de campo realizada.',
      usuario: usuarioNombre,
      ...coordsInput(gps),
    },
  });
  return data.actualizarExpediente;
}

export async function marcarTerminado(
  id: string,
  usuarioNombre: string,
  notas?: string,
  gps?: CoordenadasGps
): Promise<Expediente> {
  const client = await createHurtosClient();
  const data = await client.request<{ cerrarExpediente: Expediente }>(CERRAR_EXPEDIENTE, {
    id,
    observaciones: notas || 'Inspección terminada por técnico de campo.',
    usuario: usuarioNombre,
    ...coordsInput(gps),
  });
  return data.cerrarExpediente;
}

export async function guardarUbicacionTecnico(
  id: string,
  usuarioNombre: string,
  gps: CoordenadasGps
): Promise<Expediente> {
  const client = await createHurtosClient();
  const data = await client.request<{ actualizarExpediente: Expediente }>(ACTUALIZAR_EXPEDIENTE, {
    id,
    input: {
      usuario: usuarioNombre,
      ...coordsInput(gps),
    },
  });
  return data.actualizarExpediente;
}

async function actualizarEstado(
  id: string,
  estado: EstadoExpedienteBackend,
  usuarioNombre: string,
  notas?: string,
  gps?: CoordenadasGps
): Promise<Expediente> {
  const client = await createHurtosClient();
  const data = await client.request<{ actualizarExpediente: Expediente }>(ACTUALIZAR_EXPEDIENTE, {
    id,
    input: {
      estado,
      observaciones: notas,
      usuario: usuarioNombre,
      ...coordsInput(gps),
    },
  });
  return data.actualizarExpediente;
}

function coordsInput(gps?: CoordenadasGps) {
  if (!gps) return {};
  return {
    ubicacion_tecnico_lat: gps.lat,
    ubicacion_tecnico_lng: gps.lng,
  };
}
