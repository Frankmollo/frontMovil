export type DocumentStatus = 'PENDING' | 'AVAILABLE' | 'ARCHIVED' | 'EXPIRED';

export type DocumentoDms = {
  id: string;
  fileName: string;
  meterId: string | null;
  tecnicoAsignado: string | null;
  status: DocumentStatus;
  contentType: string;
  sizeBytes: number;
  uploadedBy: string;
  uploadedAt: string;
};

export type PresignedUrlResponse = {
  url: string;
  s3Key: string;
  documentId: string;
};

export type UploadLinkOptions = {
  meterId?: string | null;
  tecnicoAsignado?: string | null;
};

export type ArchivoMovil = {
  uri: string;
  name: string;
  mimeType: string;
  size: number;
};

export type SpringPage<T> = {
  content: T[];
  totalElements: number;
};
