import type { Expediente } from '../types';

export type RootStackParamList = {
  Login: undefined;
  TecnicoHome: undefined;
  ExpedienteDetalle: { expediente: Expediente };
};
