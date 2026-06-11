import AsyncStorage from '@react-native-async-storage/async-storage';
import { GraphQLClient } from 'graphql-request';
import { getEmpresarialGraphqlUrl, getHurtosGraphqlUrl } from '../config/host';

const TOKEN_KEY = 'erp_token';

export async function getAuthToken(): Promise<string | null> {
  return AsyncStorage.getItem(TOKEN_KEY);
}

async function authHeaders(): Promise<Record<string, string>> {
  const token = await getAuthToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function createHurtosClient(): Promise<GraphQLClient> {
  return new GraphQLClient(getHurtosGraphqlUrl(), { headers: await authHeaders() });
}

export async function createEmpresarialClient(): Promise<GraphQLClient> {
  return new GraphQLClient(getEmpresarialGraphqlUrl(), { headers: await authHeaders() });
}
