import { getDevHost, getDmsApiUrl, rewriteS3UrlForMobile } from '../config/host';
import type {
  ArchivoMovil,
  DocumentoDms,
  PresignedUrlResponse,
  SpringPage,
  UploadLinkOptions,
} from '../types/dms';

async function getFileSystem() {
  return import('expo-file-system/legacy');
}

function dmsHeaders(userId: string): Record<string, string> {
  return { 'X-User-Id': String(userId) };
}

function nombreArchivoSeguro(name: string): string {
  const base = name.split(/[/\\]/).pop() || 'archivo.jpg';
  const limpio = base.replace(/[^\w.\-]/g, '_');
  return limpio || 'archivo.jpg';
}

async function fetchConReintento(url: string, init: RequestInit, intentos = 2): Promise<Response> {
  let ultimo: unknown;
  for (let i = 0; i < intentos; i += 1) {
    try {
      return await fetch(url, init);
    } catch (err) {
      ultimo = err;
      if (!esErrorRed(err) || i === intentos - 1) throw err;
      await new Promise((r) => setTimeout(r, 600));
    }
  }
  throw ultimo;
}

function esErrorRed(err: unknown): boolean {
  const msg = String((err as Error)?.message ?? err).toLowerCase();
  return msg.includes('network request failed') || msg.includes('failed to fetch');
}

async function parseError(res: Response): Promise<string> {
  try {
    const body = await res.json();
    return body?.message || body?.error || `Error ${res.status}`;
  } catch {
    return `Error ${res.status}`;
  }
}

export async function normalizarArchivo(archivo: ArchivoMovil): Promise<ArchivoMovil> {
  if (archivo.size > 0) return archivo;
  const FileSystem = await getFileSystem();
  const info = await FileSystem.getInfoAsync(archivo.uri);
  if (info.exists && 'size' in info && typeof info.size === 'number') {
    return { ...archivo, size: info.size };
  }
  return archivo;
}

export async function listarDocumentosExpediente(
  userId: string,
  link: UploadLinkOptions
): Promise<DocumentoDms[]> {
  const params = new URLSearchParams({
    page: '0',
    size: '20',
    sort: 'uploadedAt,desc',
    status: 'AVAILABLE',
  });
  if (link.meterId) params.set('meterId', link.meterId);
  if (link.tecnicoAsignado) params.set('tecnicoAsignado', link.tecnicoAsignado);

  const url = `${getDmsApiUrl()}/documents?${params}`;
  let res: Response;
  try {
    res = await fetchConReintento(url, { headers: dmsHeaders(userId) });
  } catch (err) {
    if (esErrorRed(err)) {
      throw new Error(
        `Sin conexión al DMS (${url}). Misma Wi‑Fi; IP .env: ${getDevHost()}; backend hurtos :4000 activo.`
      );
    }
    throw err;
  }
  if (!res.ok) throw new Error(await parseError(res));

  const data = (await res.json()) as SpringPage<DocumentoDms>;
  return data.content ?? [];
}

async function obtenerUploadUrl(
  userId: string,
  fileName: string,
  contentType: string,
  link?: UploadLinkOptions | null
): Promise<PresignedUrlResponse> {
  const params = new URLSearchParams({
    fileName: nombreArchivoSeguro(fileName),
    contentType,
  });
  if (link?.meterId) params.set('meterId', link.meterId);
  if (link?.tecnicoAsignado) params.set('tecnicoAsignado', link.tecnicoAsignado);

  const url = `${getDmsApiUrl()}/documents/upload-url?${params}`;
  let res: Response;
  try {
    res = await fetchConReintento(url, { headers: dmsHeaders(userId) });
  } catch (err) {
    if (esErrorRed(err)) {
      throw new Error(
        `Paso 1/3: sin conexión al proxy DMS (${getDevHost()}:4000). ` +
          'Misma Wi‑Fi y backend hurtos activo.'
      );
    }
    throw err;
  }
  if (!res.ok) throw new Error(await parseError(res));
  return res.json() as Promise<PresignedUrlResponse>;
}

async function subirAS3(presignedUrl: string, archivo: ArchivoMovil): Promise<void> {
  const FileSystem = await getFileSystem();
  const uploadUrl = rewriteS3UrlForMobile(presignedUrl);

  const result = await FileSystem.uploadAsync(uploadUrl, archivo.uri, {
    httpMethod: 'PUT',
    uploadType: FileSystem.FileSystemUploadType.BINARY_CONTENT,
    headers: { 'Content-Type': archivo.mimeType },
  });

  if (result.status < 200 || result.status >= 300) {
    throw new Error(
      `Paso 2/3: falló la subida a almacenamiento (HTTP ${result.status}). ` +
        `Proxy S3: http://${getDevHost()}:4000/api/s3`
    );
  }
}

async function confirmarSubida(
  userId: string,
  archivo: ArchivoMovil,
  s3Key: string,
  link?: UploadLinkOptions | null
): Promise<DocumentoDms> {
  const url = `${getDmsApiUrl()}/documents/confirm-upload`;
  let res: Response;
  try {
    res = await fetchConReintento(url, {
      method: 'POST',
      headers: {
        ...dmsHeaders(userId),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        fileName: nombreArchivoSeguro(archivo.name),
        s3Key,
        meterId: link?.meterId ?? null,
        contentType: archivo.mimeType,
        sizeBytes: archivo.size > 0 ? archivo.size : 1,
      }),
    });
  } catch (err) {
    if (esErrorRed(err)) {
      throw new Error(`Paso 3/3: no se alcanza el DMS para confirmar en ${url}.`);
    }
    throw err;
  }
  if (!res.ok) throw new Error(await parseError(res));
  return res.json() as Promise<DocumentoDms>;
}

export async function subirDocumentoDms(
  userId: string,
  archivo: ArchivoMovil,
  link?: UploadLinkOptions | null
): Promise<DocumentoDms> {
  const archivoNorm = await normalizarArchivo(archivo);
  const presigned = await obtenerUploadUrl(
    userId,
    archivoNorm.name,
    archivoNorm.mimeType,
    link
  );
  await subirAS3(presigned.url, archivoNorm);
  return confirmarSubida(userId, archivoNorm, presigned.s3Key, link);
}

/** Fecha/hora del DMS (ya en hora Bolivia tras AppClock). */
export function formatFechaDocumento(iso?: string | null): string {
  if (!iso) return '—';
  const normalizado = iso.includes('T') ? iso : iso.replace(' ', 'T');
  const fecha = new Date(normalizado);
  if (Number.isNaN(fecha.getTime())) return iso.slice(0, 16).replace('T', ' ');
  return fecha.toLocaleString('es-BO', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function formatTamano(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
