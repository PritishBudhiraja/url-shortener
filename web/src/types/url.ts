export type UrlMeta = {
  ownerId: string;
  createdAt: string;
  updatedAt: string;
  clickCount: number;
  isPrivate: boolean;
};

export type CreateUrlInput = {
  url: string;
  expiresInSeconds?: number;
  ownerId?: string;
  isPrivate?: boolean;
  latitude?: number;
  longitude?: number;
};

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
