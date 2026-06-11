import { gql } from 'graphql-request';
import { createEmpresarialClient } from './graphql-client';

export type ClienteEmpresarial = {
  id: string;
  nombre: string;
  cedula?: string | null;
  direccion?: string | null;
  medidores?: { codigo: string; tipo?: string | null; estado?: string | null }[];
};

const CLIENTE_POR_MEDIDOR = gql`
  query ClientePorMedidor($codigo: String!) {
    clientePorMedidor(codigo: $codigo) {
      id
      nombre
      cedula
      direccion
      medidores {
        codigo
        tipo
        estado
      }
    }
  }
`;

const BUSCAR_GLOBAL = gql`
  query BuscarClienteGlobal($termino: String!) {
    buscarGlobal(termino: $termino) {
      id
      nombre
      cedula
      direccion
      medidores {
        codigo
        tipo
        estado
      }
    }
  }
`;

function variantesCodigo(codigo: string): string[] {
  const raw = codigo.trim().toUpperCase();
  const sinMed = raw.replace(/^MED-/i, '');
  return [...new Set([raw, sinMed, `MED-${sinMed}`])];
}

function coincideExacto(cliente: ClienteEmpresarial, variantes: string[]): boolean {
  const cedula = cliente.cedula?.trim().toUpperCase();
  if (cedula && variantes.includes(cedula)) return true;
  return (
    cliente.medidores?.some((m) => variantes.includes(m.codigo?.trim().toUpperCase() ?? '')) ??
    false
  );
}

function seleccionarExacto(lista: ClienteEmpresarial[], codigo: string): ClienteEmpresarial | null {
  const variantes = variantesCodigo(codigo);
  return lista.find((c) => coincideExacto(c, variantes)) ?? null;
}

/** Busca el cliente en ms-gestion-empresarial por N° cuenta o código de medidor (ej. US-111). */
export async function buscarClientePorCuenta(
  numeroCuentaOMedidor: string
): Promise<ClienteEmpresarial | null> {
  const codigo = numeroCuentaOMedidor?.trim();
  if (!codigo) return null;

  const client = await createEmpresarialClient();

  try {
    const dedicada = await client.request<{ clientePorMedidor: ClienteEmpresarial | null }>(
      CLIENTE_POR_MEDIDOR,
      { codigo }
    );
    if (dedicada.clientePorMedidor) return dedicada.clientePorMedidor;
  } catch (err) {
    const msg = String((err as Error).message ?? '');
    const schemaViejo =
      msg.includes('clientePorMedidor') || msg.includes('GRAPHQL_VALIDATION_FAILED');
    if (!schemaViejo) throw err;
  }

  const global = await client.request<{ buscarGlobal: ClienteEmpresarial[] }>(BUSCAR_GLOBAL, {
    termino: codigo,
  });
  return seleccionarExacto(global.buscarGlobal ?? [], codigo);
}
