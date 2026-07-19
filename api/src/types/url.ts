import type { CreateUrlInput as SharedCreateUrlInput } from '@url-shortener/shared';

export type CreateUrlInput = SharedCreateUrlInput;

export type CreateUrlResult = {
  code: string;
  originalUrl: string;
  expiresInSeconds?: number | undefined;
  meta: UrlMeta;
};

export type UrlMeta = {
  ownerId: string;
  createdAt: string;
  updatedAt: string;
  clickCount: number;
  isPrivate: boolean;
};

export type UrlRecord = {
  code: string;
  originalUrl: string;
  ttlSeconds: number;
  meta: UrlMeta;
};

export type UrlMetaWriteInput = {
  ownerId: string;
  isPrivate: boolean;
};

export type UpdateUrlMetaInput = {
  isPrivate: boolean;
};
