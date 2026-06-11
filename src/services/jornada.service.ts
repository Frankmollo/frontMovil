import { gql } from 'graphql-request';
import { createHurtosClient } from './graphql-client';

export type ResumenMensualTecnico = {
  mes: string;
  asignados: number;
  urgentes: number;
  inspeccionesRealizadas: number;
  ultimoCierre: string | null;
};

const ESTADISTICAS_TECNICO = gql`
  query EstadisticasTecnico($tecnico: String!, $mes: Int, $anio: Int) {
    estadisticasTecnico(tecnico: $tecnico, mes: $mes, anio: $anio) {
      mes
      asignados
      urgentes
      inspecciones_realizadas
      ultimo_cierre
    }
  }
`;

const CERRAR_JORNADA = gql`
  mutation CerrarJornadaTecnico($tecnico: String!, $usuario: String) {
    cerrarJornadaTecnico(tecnico: $tecnico, usuario: $usuario) {
      realizadas_en_cierre
      mes
      asignados
      urgentes
      inspecciones_realizadas
      ultimo_cierre
    }
  }
`;

type StatsBackend = {
  mes: string;
  asignados: number;
  urgentes: number;
  inspecciones_realizadas: number;
  ultimo_cierre: string | null;
};

function mapResumen(stats: StatsBackend): ResumenMensualTecnico {
  return {
    mes: stats.mes,
    asignados: stats.asignados,
    urgentes: stats.urgentes,
    inspeccionesRealizadas: stats.inspecciones_realizadas,
    ultimoCierre: stats.ultimo_cierre,
  };
}

export async function obtenerResumenMensual(tecnicoNombre: string): Promise<ResumenMensualTecnico> {
  const client = await createHurtosClient();
  const hoy = new Date();
  const data = await client.request<{ estadisticasTecnico: StatsBackend }>(ESTADISTICAS_TECNICO, {
    tecnico: tecnicoNombre,
    mes: hoy.getMonth() + 1,
    anio: hoy.getFullYear(),
  });
  return mapResumen(data.estadisticasTecnico);
}

export async function obtenerUltimoCierreJornada(tecnicoNombre: string): Promise<string | null> {
  const resumen = await obtenerResumenMensual(tecnicoNombre);
  return resumen.ultimoCierre;
}

/** Cierra la jornada en el backend: archiva expedientes visibles del técnico. */
export async function finalizarJornadaLaboral(
  tecnicoNombre: string,
  usuarioNombre?: string
): Promise<{ realizadasHoy: number; resumen: ResumenMensualTecnico }> {
  const client = await createHurtosClient();
  const data = await client.request<{ cerrarJornadaTecnico: StatsBackend & { realizadas_en_cierre: number } }>(
    CERRAR_JORNADA,
    { tecnico: tecnicoNombre, usuario: usuarioNombre ?? tecnicoNombre }
  );
  const resultado = data.cerrarJornadaTecnico;
  return {
    realizadasHoy: resultado.realizadas_en_cierre,
    resumen: mapResumen(resultado),
  };
}

export function etiquetaMes(mesIso: string): string {
  const [y, m] = mesIso.split('-');
  const nombres = [
    'Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun',
    'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic',
  ];
  const idx = parseInt(m, 10) - 1;
  return `${nombres[idx] ?? m} ${y}`;
}
