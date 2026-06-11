export type EstadoExpedienteBackend =
  | 'ABIERTO'
  | 'EN_INVESTIGACION'
  | 'INSPECCION_REALIZADA'
  | 'CONFIRMADO'
  | 'DESESTIMADO'
  | 'CERRADO';

export const ESTADOS_ACTIVOS: EstadoExpedienteBackend[] = ['ABIERTO', 'EN_INVESTIGACION'];

export const ESTADOS_TERMINADOS: EstadoExpedienteBackend[] = [
  'INSPECCION_REALIZADA',
  'CONFIRMADO',
  'CERRADO',
  'DESESTIMADO',
];

export function etiquetaEstado(estado: string): string {
  const mapa: Record<string, string> = {
    ABIERTO: 'Abierto',
    EN_INVESTIGACION: 'En proceso',
    INSPECCION_REALIZADA: 'Realizado',
    CONFIRMADO: 'Confirmado',
    DESESTIMADO: 'Desestimado',
    CERRADO: 'Terminado',
  };
  return mapa[estado] ?? estado.replace(/_/g, ' ');
}

export function esExpedienteActivo(estado: string): boolean {
  return ESTADOS_ACTIVOS.includes(estado as EstadoExpedienteBackend);
}
