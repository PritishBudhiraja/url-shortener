export type CreateUrlInput = {
  url: string;
  expiresInSeconds?: number | undefined;
  ownerId?: string | undefined;
  isPrivate?: boolean | undefined;
  latitude?: number | undefined;
  longitude?: number | undefined;
};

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
