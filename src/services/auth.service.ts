import AsyncStorage from '@react-native-async-storage/async-storage';
import { gql } from 'graphql-request';
import type { Usuario } from '../types';
import { createEmpresarialClient } from './graphql-client';

const TOKEN_KEY = 'erp_token';
const USER_KEY = 'erp_user';

const LOGIN_MUTATION = gql`
  mutation Login($correo: String!, $password: String!) {
    login(correo: $correo, password: $password) {
      token
      usuario {
        id
        nombre
        rol
      }
    }
  }
`;

export function isTecnico(usuario: Usuario | null | undefined): boolean {
  return usuario?.rol === 'tecnico';
}

export async function login(correo: string, password: string): Promise<Usuario> {
  const client = await createEmpresarialClient();
  const data = await client.request<{
    login: { token: string; usuario: Usuario };
  }>(LOGIN_MUTATION, { correo, password });

  const usuario = data.login.usuario;
  if (!isTecnico(usuario)) {
    throw new Error('La app móvil es exclusiva para técnicos de campo.');
  }

  await AsyncStorage.setItem(TOKEN_KEY, data.login.token);
  await AsyncStorage.setItem(USER_KEY, JSON.stringify(usuario));
  return usuario;
}

export async function getStoredUser(): Promise<Usuario | null> {
  const raw = await AsyncStorage.getItem(USER_KEY);
  if (!raw) return null;
  const usuario = JSON.parse(raw) as Usuario;
  return isTecnico(usuario) ? usuario : null;
}

export async function logout(): Promise<void> {
  await AsyncStorage.multiRemove([TOKEN_KEY, USER_KEY]);
}
