export type RedisInfoSummary = {
  redisVersion: string;
  uptimeSeconds: number;
  connectedClients: number;
  usedMemoryHuman: string;
  totalKeysEstimate: number;
};

export type KeyspaceSummary = {
  prefix: string;
  scannedKeys: number;
  patterns: Array<{ pattern: string; count: number }>;
};

export type ReadinessResult = {
  status: 'ready' | 'degraded';
  redis: 'connected' | 'disconnected';
  checks: {
    ping: boolean;
    memoryUnderLimit: boolean;
  };
  info?: RedisInfoSummary;
};
