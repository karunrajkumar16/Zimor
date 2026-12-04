import assert from 'node:assert/strict';
import {
  dispatchVerifiedOrderMetaPurchase,
  type MetaPurchaseAuditEntry,
  type MetaPurchaseClaimStore,
  type VerifiedPurchaseOrderInput,
} from './src/services/metaPurchaseService.js';
import {
  sendMetaConversionEvent,
  type SendMetaEventOptions,
} from './src/services/metaConversionsService.js';
import { trackMetaClientEvent } from './src/controllers/metaController.js';
import { verifyPayment } from './src/controllers/paymentController.js';

interface InMemoryOrderState extends VerifiedPurchaseOrderInput {
  _id: string;
  metaPurchaseEventId?: string | null;
  metaPurchaseSentAt?: Date | null;
  metaPurchaseClaimedAt?: Date | null;
  metaPurchaseClaimToken?: string | null;
  auditLogs: MetaPurchaseAuditEntry[];
}

function createOrderState(overrides: Partial<InMemoryOrderState> = {}): InMemoryOrderState {
  return {
    _id: 'ord_test_1',
    orderNumber: `ZMR-TEST-${Math.floor(1000 + Math.random() * 9000)}`,
    status: 'Order Received',
    paymentStatus: 'Paid',
    total: 6598,
    amountPaid: 6598,
    customerEmail: 'buyer.privacy.check@example.com',
    customerId: 'cust_test_99',
    metaTrackingConsentGranted: true,
    metaPurchaseEventId: null,
    metaPurchaseSentAt: null,
    metaPurchaseClaimedAt: null,
    metaPurchaseClaimToken: null,
    shippingAddress: {
      fullName: 'Aarav Mehta',
      phone: '9876543210',
      city: 'Mumbai',
      state: 'Maharashtra',
      pincode: '400001',
    },
    items: [
      {
        productId: 'prod_delo_tote',
        name: 'ZIMOR DELO TOTE',
        price: 3299,
        quantity: 2,
      },
    ],
    auditLogs: [],
    ...overrides,
  };
}

function createInMemoryStore(state: InMemoryOrderState): MetaPurchaseClaimStore {
  return {
    async claimPurchaseLock({ orderId, eventId, claimToken, now, staleBefore }) {
      if (state._id !== orderId) return false;
      if (state.paymentStatus !== 'Paid') return false;
      if (state.status === 'Cancelled' || state.status === 'Failed') return false;
      if (state.metaTrackingConsentGranted === false) return false;
      if (state.metaPurchaseSentAt != null) return false;

      const isClaimed =
        state.metaPurchaseClaimedAt != null && state.metaPurchaseClaimedAt >= staleBefore;
      if (isClaimed) return false;

      state.metaPurchaseEventId = eventId;
      state.metaPurchaseClaimedAt = now;
      state.metaPurchaseClaimToken = claimToken;
      return true;
    },

    async markPurchaseDelivered({ orderId, eventId, claimToken, sentAt, auditEntry }) {
      assert.equal(state._id, orderId);
      assert.equal(state.metaPurchaseSentAt, null);
      assert.equal(state.metaPurchaseClaimToken, claimToken);
      state.metaPurchaseEventId = eventId;
      state.metaPurchaseSentAt = sentAt;
      state.metaPurchaseClaimedAt = null;
      state.metaPurchaseClaimToken = null;
      state.auditLogs.push(auditEntry);
    },

    async releasePurchaseClaim({ orderId, claimToken, auditEntry }) {
      assert.equal(state._id, orderId);
      assert.equal(state.metaPurchaseSentAt, null);
      assert.equal(state.metaPurchaseClaimToken, claimToken);
      state.metaPurchaseClaimedAt = null;
      state.metaPurchaseClaimToken = null;
      state.auditLogs.push(auditEntry);
    },

    async recordSkippedAudit({ orderId, auditEntry }) {
      assert.equal(state._id, orderId);
      state.auditLogs.push(auditEntry);
    },
  };
}

function captureStructuredLogs<T>(fn: () => Promise<T>): Promise<{ result: T; logs: string[] }> {
  const logs: string[] = [];
  const origInfo = console.info;
  const origWarn = console.warn;
  const origError = console.error;
  console.info = (...args: any[]) => logs.push(args.map(String).join(' '));
  console.warn = (...args: any[]) => logs.push(args.map(String).join(' '));
  console.error = (...args: any[]) => logs.push(args.map(String).join(' '));

  return fn().then(
    (result) => {
      console.info = origInfo;
      console.warn = origWarn;
      console.error = origError;
      return { result, logs };
    },
    (err) => {
      console.info = origInfo;
      console.warn = origWarn;
      console.error = origError;
      throw err;
    }
  );
}

async function runTests() {
  const origFetch = globalThis.fetch;
  const origToken = process.env.META_CONVERSIONS_ACCESS_TOKEN;
  const origPixel = process.env.META_PIXEL_ID;
  const origTestCode = process.env.META_TEST_EVENT_CODE;

  try {
    process.env.META_PIXEL_ID = '1565867585601395';
    process.env.META_CONVERSIONS_ACCESS_TOKEN = 'TEST_SECRET_TOKEN_NEVER_LOGGED_12345';
    process.env.META_TEST_EVENT_CODE = 'TEST81066';

    // -----------------------------------------------------------------------
    // 1. Successful delivery + PII/secret-free logs + audit log + testEventCode
    // -----------------------------------------------------------------------
    {
      const state = createOrderState({ orderNumber: 'ZMR-TEST-PASS-01' });
      const store = createInMemoryStore(state);
      let capturedMetaBody: any = null;

      globalThis.fetch = (async (_url: any, init: any) => {
        capturedMetaBody = JSON.parse(String(init?.body || '{}'));
        return new Response(
          JSON.stringify({ events_received: 1, fbtrace_id: 'fbtrace_success_001' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }) as any;

      const { result: outcome, logs } = await captureStructuredLogs(() =>
        dispatchVerifiedOrderMetaPurchase({
          order: state,
          actor: 'SYSTEM_PAYMENT_VERIFIED',
          fbp: 'fb.1.1700000000.123456',
          clientIpAddress: '49.36.128.10',
          clientUserAgent: 'Mozilla/5.0 TestBrowser',
          store,
          sendEvent: sendMetaConversionEvent,
        })
      );

      assert.equal(outcome.sent, true);
      assert.equal(outcome.skipped, false);
      assert.equal(outcome.eventId, 'purchase_ZMR-TEST-PASS-01');
      assert.equal(outcome.eventsReceived, 1);
      assert.equal(outcome.fbtraceId, 'fbtrace_success_001');
      assert.equal(outcome.testEventCodeIncluded, true);
      assert.ok(state.metaPurchaseSentAt instanceof Date, 'metaPurchaseSentAt must be recorded after sent===true');
      assert.equal(state.metaPurchaseClaimedAt, null, 'claim lease must be cleared after completion');
      assert.equal(state.metaPurchaseClaimToken, null);
      assert.equal(capturedMetaBody?.test_event_code, 'TEST81066');
      assert.equal(capturedMetaBody?.data?.[0]?.event_id, 'purchase_ZMR-TEST-PASS-01');
      assert.equal(capturedMetaBody?.data?.[0]?.custom_data?.currency, 'INR');
      assert.equal(capturedMetaBody?.data?.[0]?.custom_data?.value, 6598);
      assert.equal(capturedMetaBody?.data?.[0]?.custom_data?.order_id, 'ZMR-TEST-PASS-01');

      assert.equal(state.auditLogs.length, 1);
      assert.equal(state.auditLogs[0].action, 'META_CAPI_PURCHASE_SENT');
      assert.equal(state.auditLogs[0].metadata.testEventCodeIncluded, true);
      assert.equal(state.auditLogs[0].metadata.eventsReceived, 1);

      const joinedLogs = logs.join('\n');
      assert.ok(joinedLogs.includes('"outcome":"sent"'));
      assert.ok(joinedLogs.includes('"fbtraceId":"fbtrace_success_001"'));
      assert.ok(joinedLogs.includes('"testEventCodeIncluded":true'));
      assert.equal(joinedLogs.includes('TEST_SECRET_TOKEN_NEVER_LOGGED_12345'), false, 'Token leaked in logs');
      assert.equal(joinedLogs.includes('buyer.privacy.check@example.com'), false, 'Email leaked in logs');
      assert.equal(joinedLogs.includes('9876543210'), false, 'Phone leaked in logs');
      assert.equal(joinedLogs.includes('Aarav Mehta'), false, 'Name leaked in logs');
      console.log('TEST_1_SUCCESS_DELIVERY_OK');
    }

    // -----------------------------------------------------------------------
    // 2. Failed delivery keeps metaPurchaseSentAt NULL & releases lock for retry
    // -----------------------------------------------------------------------
    {
      const state = createOrderState({ orderNumber: 'ZMR-TEST-RETRY-02' });
      const store = createInMemoryStore(state);
      let attempt = 0;

      globalThis.fetch = (async () => {
        attempt += 1;
        if (attempt === 1) {
          return new Response(
            JSON.stringify({
              error: {
                message: 'Transient Graph API error',
                error_subcode: 999,
                fbtrace_id: 'fbtrace_fail_002',
              },
            }),
            { status: 500, headers: { 'Content-Type': 'application/json' } }
          );
        }
        return new Response(
          JSON.stringify({ events_received: 1, fbtrace_id: 'fbtrace_retry_ok_002' }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }) as any;

      const { result: failOutcome, logs: failLogs } = await captureStructuredLogs(() =>
        dispatchVerifiedOrderMetaPurchase({
          order: state,
          actor: 'SYSTEM_PAYMENT_VERIFIED',
          clientIpAddress: '49.36.128.10',
          clientUserAgent: 'Mozilla/5.0 TestBrowser',
          store,
          sendEvent: sendMetaConversionEvent,
        })
      );

      assert.equal(failOutcome.sent, false);
      assert.equal(failOutcome.skipped, false);
      assert.equal(failOutcome.reason, 'http_500');
      assert.equal(failOutcome.fbtraceId, 'fbtrace_fail_002');
      assert.equal(state.metaPurchaseSentAt, null, 'Failed send must NOT record metaPurchaseSentAt');
      assert.equal(state.metaPurchaseClaimedAt, null, 'Failed send must release claim lease');
      assert.equal(state.auditLogs.length, 1);
      assert.equal(state.auditLogs[0].action, 'META_CAPI_PURCHASE_FAILED');
      assert.ok(failLogs.join('\n').includes('"outcome":"failed"'));

      // Retry should now succeed because neither MongoDB lock nor in-memory dedup blocked it
      const { result: retryOutcome } = await captureStructuredLogs(() =>
        dispatchVerifiedOrderMetaPurchase({
          order: state,
          actor: 'RAZORPAY_WEBHOOK',
          clientIpAddress: '49.36.128.10',
          clientUserAgent: 'Mozilla/5.0 TestBrowser',
          store,
          sendEvent: sendMetaConversionEvent,
        })
      );

      assert.equal(retryOutcome.sent, true);
      assert.equal(retryOutcome.fbtraceId, 'fbtrace_retry_ok_002');
      assert.ok(state.metaPurchaseSentAt instanceof Date);
      assert.equal(state.auditLogs.length, 2);
      assert.equal(state.auditLogs[1].action, 'META_CAPI_PURCHASE_SENT');
      console.log('TEST_2_FAILURE_RELEASE_AND_RETRY_OK');
    }

    // -----------------------------------------------------------------------
    // 3. Skipped delivery: missing token (retryable) + consent denied (blocked) + pending order
    // -----------------------------------------------------------------------
    {
      const state = createOrderState({ orderNumber: 'ZMR-TEST-SKIP-03' });
      const store = createInMemoryStore(state);
      process.env.META_CONVERSIONS_ACCESS_TOKEN = '';

      const { result: skipMissingToken, logs: skipLogs } = await captureStructuredLogs(() =>
        dispatchVerifiedOrderMetaPurchase({
          order: state,
          actor: 'SYSTEM_PAYMENT_VERIFIED',
          store,
          sendEvent: sendMetaConversionEvent,
        })
      );

      assert.equal(skipMissingToken.sent, false);
      assert.equal(skipMissingToken.skipped, true);
      assert.equal(skipMissingToken.reason, 'meta_capi_not_configured');
      assert.equal(state.metaPurchaseSentAt, null);
      assert.equal(state.metaPurchaseClaimedAt, null);
      assert.equal(state.auditLogs[0].action, 'META_CAPI_PURCHASE_SKIPPED');
      assert.ok(skipLogs.join('\n').includes('"reason":"meta_capi_not_configured"'));

      // Restore token and verify retry now delivers cleanly
      process.env.META_CONVERSIONS_ACCESS_TOKEN = 'TEST_SECRET_TOKEN_NEVER_LOGGED_12345';
      globalThis.fetch = (async () =>
        new Response(JSON.stringify({ events_received: 1, fbtrace_id: 'fbtrace_recovered_003' }), {
          status: 200,
        })) as any;

      const { result: recovered } = await captureStructuredLogs(() =>
        dispatchVerifiedOrderMetaPurchase({
          order: state,
          actor: 'SYSTEM_PAYMENT_RETRY',
          store,
          sendEvent: sendMetaConversionEvent,
        })
      );
      assert.equal(recovered.sent, true);
      assert.ok(state.metaPurchaseSentAt instanceof Date);

      // Consent denied must never send or mark sent
      const deniedState = createOrderState({
        orderNumber: 'ZMR-TEST-DENY-03',
        metaTrackingConsentGranted: false,
      });
      const deniedStore = createInMemoryStore(deniedState);
      let calledWhenDenied = false;
      const { result: deniedOutcome } = await captureStructuredLogs(() =>
        dispatchVerifiedOrderMetaPurchase({
          order: deniedState,
          actor: 'SYSTEM_PAYMENT_VERIFIED',
          consentDenied: true,
          store: deniedStore,
          sendEvent: async () => {
            calledWhenDenied = true;
            return {
              sent: true,
              eventId: 'unexpected',
              eventName: 'Purchase',
            };
          },
        })
      );
      assert.equal(calledWhenDenied, false);
      assert.equal(deniedOutcome.skipped, true);
      assert.equal(deniedOutcome.reason, 'consent_denied');
      assert.equal(deniedState.metaPurchaseSentAt, null);
      assert.equal(deniedState.auditLogs[0].action, 'META_CAPI_PURCHASE_SKIPPED');

      // Pending/Unpaid order must never send
      const pendingState = createOrderState({
        orderNumber: 'ZMR-TEST-PEND-03',
        paymentStatus: 'Pending',
      });
      const { result: pendingOutcome } = await captureStructuredLogs(() =>
        dispatchVerifiedOrderMetaPurchase({
          order: pendingState,
          actor: 'SYSTEM_PAYMENT_VERIFIED',
          store: createInMemoryStore(pendingState),
          sendEvent: async () => {
            throw new Error('Must not call sendEvent for Pending order');
          },
        })
      );
      assert.equal(pendingOutcome.skipped, true);
      assert.equal(pendingOutcome.reason, 'order_not_paid');
      console.log('TEST_3_SKIPPED_AND_CONSENT_GUARDS_OK');
    }

    // -----------------------------------------------------------------------
    // 4. Concurrent verifyPayment + webhook race sends Purchase strictly ONCE
    // -----------------------------------------------------------------------
    {
      const state = createOrderState({ orderNumber: 'ZMR-TEST-RACE-04' });
      const store = createInMemoryStore(state);
      let sendCount = 0;

      const slowSendEvent = async (opts: SendMetaEventOptions) => {
        sendCount += 1;
        await new Promise((r) => setTimeout(r, 80));
        return {
          sent: true,
          eventId: opts.eventId,
          eventName: opts.eventName,
          eventsReceived: 1,
          fbtraceId: 'fbtrace_race_004',
          testEventCodeIncluded: true,
        };
      };

      const { result: both } = await captureStructuredLogs(() =>
        Promise.all([
          dispatchVerifiedOrderMetaPurchase({
            order: state,
            actor: 'SYSTEM_PAYMENT_VERIFIED',
            store,
            sendEvent: slowSendEvent,
          }),
          dispatchVerifiedOrderMetaPurchase({
            order: state,
            actor: 'RAZORPAY_WEBHOOK',
            store,
            sendEvent: slowSendEvent,
          }),
        ])
      );

      assert.equal(sendCount, 1, 'Concurrent verifyPayment + webhook must call sendEvent at most once');
      assert.equal(both.filter((o) => o.sent).length, 1);
      assert.equal(both.filter((o) => o.skipped && o.reason === 'claim_conflict_or_already_sent').length, 1);
      assert.ok(state.metaPurchaseSentAt instanceof Date);

      // ---------------------------------------------------------------------
      // 5. Duplicate webhook after completion must NOT resend Purchase
      // ---------------------------------------------------------------------
      const { result: dupWebhook } = await captureStructuredLogs(() =>
        dispatchVerifiedOrderMetaPurchase({
          order: state,
          actor: 'RAZORPAY_WEBHOOK',
          store,
          sendEvent: slowSendEvent,
        })
      );
      assert.equal(dupWebhook.sent, false);
      assert.equal(dupWebhook.skipped, true);
      assert.equal(dupWebhook.reason, 'already_sent');
      assert.equal(sendCount, 1, 'Duplicate webhook must not increment sendCount');
      console.log('TEST_4_AND_5_CONCURRENCY_AND_DUP_WEBHOOK_OK');
    }

    // -----------------------------------------------------------------------
    // 6. Stale claim lease recovery (crashed worker > lease TTL recovers cleanly)
    // -----------------------------------------------------------------------
    {
      const staleTime = new Date(Date.now() - 30_000);
      const state = createOrderState({
        orderNumber: 'ZMR-TEST-STALE-06',
        metaPurchaseClaimedAt: staleTime,
        metaPurchaseClaimToken: 'dead-worker-token',
        metaPurchaseSentAt: null,
      });
      const store = createInMemoryStore(state);

      const { result: recovered } = await captureStructuredLogs(() =>
        dispatchVerifiedOrderMetaPurchase({
          order: state,
          actor: 'RAZORPAY_WEBHOOK',
          claimLeaseMs: 15_000,
          store,
          sendEvent: async (opts) => ({
            sent: true,
            eventId: opts.eventId,
            eventName: opts.eventName,
            eventsReceived: 1,
            fbtraceId: 'fbtrace_stale_recovered_006',
            testEventCodeIncluded: false,
          }),
        })
      );
      assert.equal(recovered.sent, true);
      assert.ok(state.metaPurchaseSentAt instanceof Date);
      assert.equal(state.metaPurchaseClaimedAt, null);
      console.log('TEST_6_STALE_CLAIM_RECOVERY_OK');
    }

    // -----------------------------------------------------------------------
    // 7. Security guards: browser Purchase relay blocked + invalid Razorpay sig rejected
    // -----------------------------------------------------------------------
    {
      const makeMockRes = () => {
        const resState = { statusCode: 200, body: null as any };
        return {
          resState,
          res: {
            status(code: number) {
              resState.statusCode = code;
              return this;
            },
            json(payload: any) {
              resState.body = payload;
              return this;
            },
          } as any,
        };
      };

      const browserPurchaseMock = makeMockRes();
      await trackMetaClientEvent(
        { body: { eventName: 'Purchase', eventId: 'spoof_1' }, headers: {}, cookies: {} } as any,
        browserPurchaseMock.res
      );
      assert.equal(browserPurchaseMock.resState.statusCode, 400);
      assert.equal(browserPurchaseMock.resState.body?.success, false);

      process.env.RAZORPAY_KEY_SECRET = process.env.RAZORPAY_KEY_SECRET || 'dummy_rzp_secret_for_unit_test';
      const invalidVerifyMock = makeMockRes();
      await verifyPayment(
        {
          body: {
            razorpayOrderId: 'order_unit_1',
            razorpayPaymentId: 'pay_unit_1',
            razorpaySignature: 'invalid_sig',
          },
          headers: {},
          cookies: {},
        } as any,
        invalidVerifyMock.res
      );
      assert.equal(invalidVerifyMock.resState.statusCode, 400);
      assert.equal(invalidVerifyMock.resState.body?.success, false);
      console.log('TEST_7_SECURITY_GUARDS_OK');
    }

    console.log('ALL_META_CAPI_PURCHASE_RELIABILITY_TESTS_PASSED');
  } finally {
    globalThis.fetch = origFetch;
    if (origToken === undefined) delete process.env.META_CONVERSIONS_ACCESS_TOKEN;
    else process.env.META_CONVERSIONS_ACCESS_TOKEN = origToken;
    if (origPixel === undefined) delete process.env.META_PIXEL_ID;
    else process.env.META_PIXEL_ID = origPixel;
    if (origTestCode === undefined) delete process.env.META_TEST_EVENT_CODE;
    else process.env.META_TEST_EVENT_CODE = origTestCode;
  }
}

runTests().catch((err) => {
  console.error('[META CAPI PURCHASE TEST FAILED]', err);
  process.exit(1);
});
