export type UrlMeta = {
  ownerId: string;
  createdAt: string;
  updatedAt: string;
  clickCount: number;
  isPrivate: boolean;
};

import type { CreateUrlInput } from '@url-shortener/shared';

export type { CreateUrlInput };

export type CreateUrlResult = {
  code: string;
  originalUrl: string;
  expiresInSeconds?: number;
  meta: UrlMeta;
};

export type UpdateUrlMetaInput = {
  isPrivate: boolean;
};

export type UrlRecord = {
  code: string;
  originalUrl: string;
  ttlSeconds: number;
  meta: UrlMeta;
};
