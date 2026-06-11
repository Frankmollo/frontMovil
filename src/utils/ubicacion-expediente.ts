import type { Expediente } from '../types';
import { extraerCodigoCatastral } from './geolocalizacion';

export type UbicacionReal = {
  lat: number;
  lng: number;
  googleMapsUrl: string;
  codigo: string | null;
};

/** Coordenadas reales del expediente (BD o cuenta vinculada), sin simulación catastral. */
export function coordenadasClienteExpediente(exp: Expediente): UbicacionReal | null {
  const lat = exp.coordenadas_lat;
  const lng = exp.coordenadas_lng;

  if (lat == null || lng == null) return null;
  const latN = Number(lat);
  const lngN = Number(lng);
  if (!Number.isFinite(latN) || !Number.isFinite(lngN)) return null;

  return {
    lat: latN,
    lng: lngN,
    googleMapsUrl:
      exp.google_maps_url ?? `https://www.google.com/maps?q=${latN},${lngN}`,
    codigo: exp.codigo_catastral ?? extraerCodigoCatastral(exp.sector, exp.direccion),
  };
}
