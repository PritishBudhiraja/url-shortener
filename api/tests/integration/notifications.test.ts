import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createRedisSubscriber,
  disconnectRedisSubscriber,
} from '../../src/redis/subscriber-client.js';
import {
  buildGlobalClicksChannel,
  buildUrlNotificationChannel,
  buildUserNotificationChannel,
} from '../../src/repositories/notifications-repository.js';
import type { ClickNotificationPayload } from '../../src/types/notification.js';
import { hashIpAddress } from '../../src/utils/ip-hash.js';
import {
  cleanupTestKeys,
  createTestApp,
  destroyTestApp,
  type TestAppContext,
} from '../helpers/test-app.js';

function waitForSubscribeMessage(
  subscriber: Awaited<ReturnType<typeof createRedisSubscriber>>,
  channel: string,
  timeoutMs = 2000,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('Timed out waiting for pub/sub message'));
    }, timeoutMs);

    void subscriber.subscribe(channel, (message) => {
      clearTimeout(timer);
      resolve(message);
    });
  });
}

describe('Notifications (Phase 7)', () => {
  let context: TestAppContext;
  let app: FastifyInstance;
  let keyPrefix: string;

  beforeEach(async () => {
    context = await createTestApp();
    app = context.app;
    keyPrefix = context.keyPrefix;
  });

  afterEach(async () => {
    await cleanupTestKeys(keyPrefix);
    await destroyTestApp(app);
  });

  it('PUBLISHes click notifications on redirect to global, url, and user channels', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: {
        url: 'https://example.com/notify',
        ownerId: 'user-notify-1',
      },
    });

    const { code } = createResponse.json<{ code: string }>();

    const urlChannel = buildUrlNotificationChannel(code, keyPrefix);
    const subscriber = await createRedisSubscriber();

    const messagePromise = waitForSubscribeMessage(subscriber, urlChannel);

    await app.inject({
      method: 'GET',
      url: `/${code}`,
      headers: { 'user-agent': 'NotifyAgent/1.0', referer: 'https://ref.example' },
    });

    const rawMessage = await messagePromise;
    const payload = JSON.parse(rawMessage) as ClickNotificationPayload;

    expect(payload).toMatchObject({
      type: 'click',
      code,
      ownerId: 'user-notify-1',
      clickCount: 1,
      userAgent: 'NotifyAgent/1.0',
      referrer: 'https://ref.example',
      ipHash: hashIpAddress('127.0.0.1'),
    });

    await subscriber.unsubscribe(urlChannel);
    await disconnectRedisSubscriber(subscriber);
  });

  it('GET /notifications/subscribers returns PUBSUB NUMSUB', async () => {
    const urlChannel = buildUrlNotificationChannel('abc123NotReal', keyPrefix);
    const subscriber = await createRedisSubscriber();
    await subscriber.subscribe(urlChannel, () => undefined);

    const response = await app.inject({
      method: 'GET',
      url: `/notifications/subscribers?scope=url&code=${'a1B2c3D4'}`,
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      channels: [
        {
          scope: 'url',
          channel: buildUrlNotificationChannel('a1B2c3D4', keyPrefix),
          subscriberCount: 0,
        },
      ],
    });

    await subscriber.unsubscribe(urlChannel);
    await disconnectRedisSubscriber(subscriber);
  });

  it('subscribers on global channel receive published clicks', async () => {
    const createResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: { url: 'https://example.com/global-notify' },
    });

    const { code } = createResponse.json<{ code: string }>();
    const globalChannel = buildGlobalClicksChannel(keyPrefix);
    const subscriber = await createRedisSubscriber();

    const messagePromise = waitForSubscribeMessage(subscriber, globalChannel);

    await app.inject({ method: 'GET', url: `/${code}` });

    const rawMessage = await messagePromise;
    expect(JSON.parse(rawMessage)).toMatchObject({ type: 'click', code });

    await subscriber.unsubscribe(globalChannel);
    await disconnectRedisSubscriber(subscriber);
  });

  it('user channel receives notification for owner', async () => {
    const ownerId = 'user-live-demo';
    const createResponse = await app.inject({
      method: 'POST',
      url: '/urls',
      payload: { url: 'https://example.com/user-notify', ownerId },
    });

    const { code } = createResponse.json<{ code: string }>();
    const userChannel = buildUserNotificationChannel(ownerId, keyPrefix);
    const subscriber = await createRedisSubscriber();

    const messagePromise = waitForSubscribeMessage(subscriber, userChannel);

    await app.inject({ method: 'GET', url: `/${code}` });

    const payload = JSON.parse(await messagePromise) as ClickNotificationPayload;
    expect(payload.ownerId).toBe(ownerId);
    expect(payload.code).toBe(code);

    await subscriber.unsubscribe(userChannel);
    await disconnectRedisSubscriber(subscriber);
  });
});
