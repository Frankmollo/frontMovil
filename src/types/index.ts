export type RolUsuario = 'maestro' | 'analista' | 'tecnico';

export type Usuario = {
  id: string;
  nombre: string;
  rol: RolUsuario;
};

export type Expediente = {
  id: string;
  codigo: string;
  estado: string;
  prioridad: string;
  numero_cuenta?: string;
  nombre_cliente?: string;
  direccion?: string;
  sector?: string;
  tecnico_asignado?: string;
  observaciones?: string;
  fecha_apertura?: string;
  fecha_inspeccion?: string;
  fecha_cierre?: string;
  coordenadas_lat?: number | null;
  coordenadas_lng?: number | null;
  google_maps_url?: string | null;
  codigo_catastral?: string | null;
  ubicacion_tecnico_lat?: number | null;
  ubicacion_tecnico_lng?: number | null;
  ubicacion_tecnico_fecha?: string | null;
  ubicacion_tecnico_maps_url?: string | null;
  cuenta?: {
    numero_cuenta?: string | null;
    nombre_cliente?: string | null;
    direccion?: string | null;
    sector?: string | null;
    nivel_riesgo?: string | null;
  } | null;
};
