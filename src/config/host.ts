import Constants from 'expo-constants';
import { Platform } from 'react-native';

/**
 * Host de los backends. En producción use variables EXPO_PUBLIC_*_URL completas.
 */
export function getDevHost(): string {
  const configured = Constants.expoConfig?.extra?.apiHost as string | undefined;
  if (configured) {
    return configured;
  }

  const hostUri = Constants.expoGoConfig?.debuggerHost ?? Constants.expoConfig?.hostUri;
  if (hostUri) {
    const host = hostUri.split(':')[0];
    if (!host.includes('exp.direct') && !host.includes('ngrok')) {
      return host;
    }
  }

  if (Platform.OS === 'android') {
    return '10.0.2.2';
  }
  return 'localhost';
}

function buildServiceUrl(explicit: string | undefined, port: number, path: string): string {
  if (explicit?.trim()) {
    return explicit.trim();
  }
  const scheme = process.env.EXPO_PUBLIC_USE_HTTPS === 'true' ? 'https' : 'http';
  return `${scheme}://${getDevHost()}:${port}${path}`;
}

export function getEmpresarialGraphqlUrl(): string {
  return buildServiceUrl(process.env.EXPO_PUBLIC_EMPRESARIAL_GRAPHQL_URL, 4000, '/graphql');
}

export function getHurtosGraphqlUrl(): string {
  return buildServiceUrl(process.env.EXPO_PUBLIC_HURTOS_GRAPHQL_URL, 4000, '/graphql');
}

/** DMS conexión a través del proxy del backend en puerto 4000. */
export function getDmsApiUrl(): string {
  const explicit = process.env.EXPO_PUBLIC_DMS_API_URL?.trim();
  if (explicit) return explicit;
  return `${process.env.EXPO_PUBLIC_USE_HTTPS === 'true' ? 'https' : 'http'}://${getDevHost()}:4000/api/dms`;
}

/** Reescribe URL pre-firmada S3 → proxy Hurtos /api/s3 (→ LocalStack :4566). */
export function rewriteS3UrlForMobile(url: string): string {
  const host = getDevHost();
  try {
    const parsed = new URL(url);
    const isLocal =
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname.endsWith('.localhost') ||
      parsed.port === '4566';

    if (isLocal) {
      if (parsed.hostname.endsWith('.localhost')) {
        const bucket = parsed.hostname.replace('.localhost', '');
        return `http://${host}:4000/api/s3/${bucket}${parsed.pathname}${parsed.search}`;
      }
      return `http://${host}:4000/api/s3${parsed.pathname}${parsed.search}`;
    }
  } catch {
    return url;
  }
  return url;
}
