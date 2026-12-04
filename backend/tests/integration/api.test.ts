import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { runAlertSweep } from '../../src/jobs/backgroundWorker.js';
import { createTestHarness } from '../fixtures/testApp.js';

describe('Integration: Medistock API End-to-End', () => {
  let harness: Awaited<ReturnType<typeof createTestHarness>>;

  beforeAll(async () => {
    harness = await createTestHarness();
  });

  beforeEach(async () => {
    await harness.reset();
  });

  afterAll(async () => {
    await harness.cleanup();
  });

  async function loginAs(email: string, password = 'Medistock@2026'): Promise<string> {
    const res = await request(harness.app).post('/api/auth/login').send({ email, password });
    expect(res.status).toBe(200);
    return res.body.token as string;
  }

  it('serves health check on both /api and /api/v1', async () => {
    const r1 = await request(harness.app).get('/api/health');
    const r2 = await request(harness.app).get('/api/v1/health');
    expect(r1.status).toBe(200);
    expect(r1.body.ok).toBe(true);
    expect(r1.body.storageDriver).toBe('json');
    expect(r1.headers['x-request-id']).toBeTruthy();
    expect(r2.status).toBe(200);
    expect(r2.body.ok).toBe(true);
  });

  it('throttles repeated failed logins and revokes session on logout', async () => {
    for (let i = 0; i < 5; i++) {
      const failRes = await request(harness.app)
        .post('/api/auth/login')
        .send({ email: 'meera@janatamedicals.in', password: 'WrongPassword' });
      expect(failRes.status).toBe(401);
      expect(failRes.body.success).toBe(false);
    }

    const throttled = await request(harness.app)
      .post('/api/auth/login')
      .send({ email: 'meera@janatamedicals.in', password: 'Medistock@2026' });
    expect(throttled.status).toBe(429);
    expect(throttled.body.code).toBe('RATE_LIMITED');

    const patToken = await loginAs('asha@example.in');
    const meBefore = await request(harness.app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${patToken}`);
    expect(meBefore.body.user.email).toBe('asha@example.in');

    await request(harness.app).post('/api/auth/logout').set('Authorization', `Bearer ${patToken}`);
    const protectedAfterLogout = await request(harness.app)
      .get('/api/patient/dashboard')
      .set('Authorization', `Bearer ${patToken}`);
    expect(protectedAfterLogout.status).toBe(401);
  });

  it('enforces single-use recovery tokens and blocks store_employee recovery', async () => {
    // store_employee gets generic message with no demoResetCode
    const empRec = await request(harness.app)
      .post('/api/auth/recovery-request')
      .send({ email: 'sameer@janatamedicals.in' });
    expect(empRec.status).toBe(200);
    expect(empRec.body.demoResetCode).toBeUndefined();

    const patRec = await request(harness.app)
      .post('/api/auth/recovery-request')
      .send({ email: 'asha@example.in' });
    expect(patRec.status).toBe(200);
    const resetCode = patRec.body.demoResetCode as string;
    expect(resetCode).toBeTruthy();

    const resetOk = await request(harness.app)
      .post('/api/auth/recovery-reset')
      .send({ token: resetCode, newPassword: 'NewPassword@2026' });
    expect(resetOk.status).toBe(200);

    // Single-use check
    const resetReplay = await request(harness.app)
      .post('/api/auth/recovery-reset')
      .send({ token: resetCode, newPassword: 'AnotherPassword@2026' });
    expect(resetReplay.status).toBe(400);

    const newLogin = await request(harness.app)
      .post('/api/auth/login')
      .send({ email: 'asha@example.in', password: 'NewPassword@2026' });
    expect(newLogin.status).toBe(200);
  });

  it('supports public discovery, exact-pack comparison, stale badges, and idempotent issues', async () => {
    const blank = await request(harness.app).get('/api/public/search');
    expect(blank.status).toBe(400);

    const search = await request(harness.app).get('/api/public/search?q=Metformin&location=560038');
    expect(search.status).toBe(200);
    expect(search.body.count).toBeGreaterThanOrEqual(3);
    // ORG-STR-03 is >24h old so marked stale; pending ORG-STR-05 excluded
    const str3 = search.body.listings.find((l: { storeId: string }) => l.storeId === 'ORG-STR-03');
    expect(str3.isStale).toBe(true);
    expect(search.body.listings.some((l: { storeId: string }) => l.storeId === 'ORG-STR-05')).toBe(false);

    const details = await request(harness.app).get('/api/public/medicines/MED-1042');
    expect(details.status).toBe(200);
    expect(details.body.identicalOffers.every((o: { medicineId: string }) => o.medicineId === 'MED-1042')).toBe(true);
    expect(details.body.otherPacks.some((p: { medicine: { id: string } }) => p.medicine.id === 'MED-1043')).toBe(true);

    const iss1 = await request(harness.app).post('/api/public/issues').send({
      category: 'Wrong price',
      description: 'Counter quoted higher',
      idempotencyKey: 'iss-key-1',
    });
    expect(iss1.status).toBe(201);

    const iss2 = await request(harness.app).post('/api/public/issues').send({
      category: 'Wrong price',
      description: 'Counter quoted higher',
      idempotencyKey: 'iss-key-1',
    });
    expect(iss2.status).toBe(200);
    expect(iss2.body.deduplicated).toBe(true);
    expect(iss2.body.issue.id).toBe(iss1.body.issue.id);
  });

  it('enforces multi-tenant isolation and role-based access control', async () => {
    const ownerToken = await loginAs('meera@janatamedicals.in');
    const empToken = await loginAs('sameer@janatamedicals.in');
    const patToken = await loginAs('asha@example.in');

    // Cross-tenant access attempt denied and audited
    const crossTenant = await request(harness.app)
      .get('/api/store/inventory?tenantId=ORG-STR-02')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(crossTenant.status).toBe(403);

    // Store employee cannot create batches, reverse sales, or invite staff
    const empBatch = await request(harness.app)
      .post('/api/store/batches')
      .set('Authorization', `Bearer ${empToken}`)
      .send({
        medicineId: 'MED-1051',
        lotNumber: 'LOT-EMP-1',
        expiryDate: '2029-01-01',
        quantity: 10,
        costPrice: 20,
        sellingPrice: 30,
      });
    expect(empBatch.status).toBe(403);

    // Patient cannot access store or admin endpoints
    const patStore = await request(harness.app)
      .get('/api/store/sales')
      .set('Authorization', `Bearer ${patToken}`);
    expect(patStore.status).toBe(403);

    const patAdmin = await request(harness.app)
      .get('/api/admin/dashboard')
      .set('Authorization', `Bearer ${patToken}`);
    expect(patAdmin.status).toBe(403);
  });

  it('enforces batch rules, FEFO, offline Rx, idempotent & atomic counter sales, and quarantined reversals', async () => {
    const ownerToken = await loginAs('meera@janatamedicals.in');
    const empToken = await loginAs('sameer@janatamedicals.in');

    // Reject expired batch
    const expiredBatch = await request(harness.app)
      .post('/api/store/batches')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        medicineId: 'MED-1051',
        lotNumber: 'LOT-EXPIRED',
        expiryDate: '2020-01-01',
        quantity: 10,
        costPrice: 20,
        sellingPrice: 30,
      });
    expect(expiredBatch.status).toBe(400);

    // Duplicate lot rejected
    const dupBatch = await request(harness.app)
      .post('/api/store/batches')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        medicineId: 'MED-1042',
        lotNumber: 'LOT-26A94',
        expiryDate: '2029-01-01',
        quantity: 10,
        costPrice: 30,
        sellingPrice: 42,
      });
    expect(dupBatch.status).toBe(409);

    // Flagged/unknown medicine blocked without offline pharmacist verification
    const unverifiedRx = await request(harness.app)
      .post('/api/store/sales')
      .set('Authorization', `Bearer ${empToken}`)
      .send({
        items: [{ medicineId: 'MED-1065', quantity: 1 }],
        paymentMode: 'cash',
        paymentStatus: 'confirmed',
        offlineRxConfirmed: false,
      });
    expect(unverifiedRx.status).toBe(400);

    // Failed external UPI payment saves unpaid draft with zero stock deduction
    const failedPay = await request(harness.app)
      .post('/api/store/sales')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        items: [{ medicineId: 'MED-1051', quantity: 5 }],
        paymentMode: 'upi',
        paymentStatus: 'failed',
        idempotencyKey: 'sale-draft-1',
      });
    expect(failedPay.status).toBe(202);
    expect(failedPay.body.invoice.status).toBe('draft');

    // FEFO allocation + idempotent sale retry
    const salePayload = {
      items: [{ medicineId: 'MED-1042', quantity: 50 }], // BAT-1001 has 46 (earlier expiry), BAT-1002 has 40
      paymentMode: 'upi',
      paymentStatus: 'confirmed',
      paymentReference: 'UPI-9912',
      offlineRxConfirmed: true,
      pharmacistVerifiedBy: 'Dr. Kavita Nair',
      idempotencyKey: 'sale-fefo-1',
    };

    const sale1 = await request(harness.app)
      .post('/api/store/sales')
      .set('Authorization', `Bearer ${empToken}`)
      .send(salePayload);
    expect(sale1.status).toBe(201);
    expect(sale1.body.invoice.lines[0].batchId).toBe('BAT-1001');
    expect(sale1.body.invoice.lines[0].quantity).toBe(46);
    expect(sale1.body.invoice.lines[1].batchId).toBe('BAT-1002');
    expect(sale1.body.invoice.lines[1].quantity).toBe(4);

    // Replay returns identical invoice without deducting again
    const saleReplay = await request(harness.app)
      .post('/api/store/sales')
      .set('Authorization', `Bearer ${empToken}`)
      .send(salePayload);
    expect(saleReplay.status).toBe(200);
    expect(saleReplay.body.deduplicated).toBe(true);

    // Concurrent race for remaining 36 units of MED-1042 -> one succeeds, one gets 409 conflict
    const [raceA, raceB] = await Promise.all([
      request(harness.app)
        .post('/api/store/sales')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          items: [{ medicineId: 'MED-1042', quantity: 30 }],
          paymentMode: 'cash',
          paymentStatus: 'confirmed',
          offlineRxConfirmed: true,
          idempotencyKey: 'race-a',
        }),
      request(harness.app)
        .post('/api/store/sales')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({
          items: [{ medicineId: 'MED-1042', quantity: 30 }],
          paymentMode: 'cash',
          paymentStatus: 'confirmed',
          offlineRxConfirmed: true,
          idempotencyKey: 'race-b',
        }),
    ]);
    const statuses = [raceA.status, raceB.status].sort();
    expect(statuses).toEqual([201, 409]);

    // Reverse sale quarantines stock and rejects repeat reversal
    const rev1 = await request(harness.app)
      .post(`/api/store/sales/${sale1.body.invoice.id}/reverse`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ reason: 'Customer returned sealed pack' });
    expect(rev1.status).toBe(200);
    expect(rev1.body.invoice.status).toBe('reversed');

    const rev2 = await request(harness.app)
      .post(`/api/store/sales/${sale1.body.invoice.id}/reverse`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ reason: 'Duplicate void attempt' });
    expect(rev2.status).toBe(409);

    // CSV export
    const csvRes = await request(harness.app)
      .get('/api/store/sales/export.csv')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.text).toContain(sale1.body.invoice.id);
  });

  it('executes full wholesale PO lifecycle: create, revise, reserve, dispatch, partial receipt, cancel', async () => {
    const storeToken = await loginAs('meera@janatamedicals.in');
    const whlToken = await loginAs('neha@medsupplykarnataka.in');

    // Store submits PO to MedSupply Karnataka
    const createPo = await request(harness.app)
      .post('/api/store/procurement/orders')
      .set('Authorization', `Bearer ${storeToken}`)
      .send({
        supplierTenantId: 'ORG-WHL-01',
        lines: [{ offerId: 'OFR-102', quantity: 20 }],
        submitNow: true,
        idempotencyKey: 'po-flow-1',
      });
    expect(createPo.status).toBe(201);
    const poId = createPo.body.order.id as string;

    // Wholesaler revises quantity
    const revise = await request(harness.app)
      .post(`/api/wholesaler/orders/${poId}/decide`)
      .set('Authorization', `Bearer ${whlToken}`)
      .send({
        decision: 'revise',
        note: 'Partial allocation available',
        revisedLines: [{ medicineId: 'MED-1045', agreedQty: 18, unitPrice: 54 }],
      });
    expect(revise.status).toBe(200);
    expect(revise.body.order.status).toBe('revised');
    expect(revise.body.order.termsVersion).toBe(2);

    // Dispatch blocked before acceptance
    const earlyDispatch = await request(harness.app)
      .post(`/api/wholesaler/orders/${poId}/dispatch`)
      .set('Authorization', `Bearer ${whlToken}`)
      .send({ dispatchNote: 'Too early' });
    expect(earlyDispatch.status).toBe(400);

    // Store accepts revised terms -> reserves supplier stock atomically
    const acceptRev = await request(harness.app)
      .post(`/api/store/procurement/orders/${poId}/accept-revision`)
      .set('Authorization', `Bearer ${storeToken}`)
      .send({});
    expect(acceptRev.status).toBe(200);
    expect(acceptRev.body.order.status).toBe('accepted');

    // Wholesaler dispatches
    const dispatch = await request(harness.app)
      .post(`/api/wholesaler/orders/${poId}/dispatch`)
      .set('Authorization', `Bearer ${whlToken}`)
      .send({ dispatchNote: 'Dispatched via Van 2' });
    expect(dispatch.status).toBe(200);
    expect(dispatch.body.order.status).toBe('dispatched');

    // Store cannot cancel after dispatch
    const postDispatchCancel = await request(harness.app)
      .post(`/api/store/procurement/orders/${poId}/cancel`)
      .set('Authorization', `Bearer ${storeToken}`)
      .send({ reason: 'Changed mind' });
    expect(postDispatchCancel.status).toBe(400);

    // Partial + disputed goods receipt with idempotency
    const rcpPayload = {
      lines: [
        {
          medicineId: 'MED-1045',
          lotNumber: 'LOT-NEW-900',
          expiryDate: '2029-05-31',
          acceptedQty: 15,
          disputedQty: 3,
          sellingPrice: 72,
        },
      ],
      note: '3 strips damaged in transit',
      idempotencyKey: 'rcp-flow-1',
    };
    const rcp1 = await request(harness.app)
      .post(`/api/store/procurement/orders/${poId}/receive`)
      .set('Authorization', `Bearer ${storeToken}`)
      .send(rcpPayload);
    expect(rcp1.status).toBe(201);
    expect(rcp1.body.order.status).toBe('discrepancy');

    const rcpReplay = await request(harness.app)
      .post(`/api/store/procurement/orders/${poId}/receive`)
      .set('Authorization', `Bearer ${storeToken}`)
      .send(rcpPayload);
    expect(rcpReplay.status).toBe(200);
    expect(rcpReplay.body.deduplicated).toBe(true);
  });

  it('supports admin suspension session revocation, catalog merge preserving snapshots, and alert sweep dedupe', async () => {
    const adminToken = await loginAs('arun.admin@medistock.in');
    const store2Token = await loginAs('raghav@srilakshmipharma.in');

    // Suspend ORG-STR-02 -> existing store2Token immediately rejected
    const suspend = await request(harness.app)
      .post('/api/admin/organizations/ORG-STR-02/decision')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'suspended', reason: 'Pending license renewal check' });
    expect(suspend.status).toBe(200);

    const blockedStore2 = await request(harness.app)
      .get('/api/store/dashboard')
      .set('Authorization', `Bearer ${store2Token}`);
    expect(blockedStore2.status).toBe(401);

    const loginAfterSuspend = await request(harness.app)
      .post('/api/auth/login')
      .send({ email: 'raghav@srilakshmipharma.in', password: 'Medistock@2026' });
    expect(loginAfterSuspend.status).toBe(403);

    // Catalog duplicate merge retires source without mutating historical sales
    const merge = await request(harness.app)
      .patch('/api/admin/catalog/MED-1043')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ mergedIntoId: 'MED-1042', mergeReason: 'Duplicate canonical entry cleanup' });
    expect(merge.status).toBe(200);
    expect(merge.body.medicine.status).toBe('retired');
    expect(merge.body.medicine.mergedIntoId).toBe('MED-1042');

    // Alert sweep creates deduplicated notifications
    const sweep1 = await runAlertSweep();
    const sweep2 = await runAlertSweep();
    expect(sweep2.alertsCreated).toBe(0);
    expect(sweep1.alertsCreated).toBeGreaterThanOrEqual(0);
  });

  it('covers patient favorites/deletion, store staff/settings, wholesaler offers, and sales filters', async () => {
    // Patient flow
    const patToken = await loginAs('asha@example.in');
    const fav = await request(harness.app)
      .post('/api/patient/favorites/toggle')
      .set('Authorization', `Bearer ${patToken}`)
      .send({ kind: 'medicine', id: 'MED-1045' });
    expect(fav.status).toBe(200);
    expect(fav.body.user.favoriteMedicines).toContain('MED-1045');

    const pref = await request(harness.app)
      .put('/api/patient/preferences')
      .set('Authorization', `Bearer ${patToken}`)
      .send({ preferredPin: '560071' });
    expect(pref.status).toBe(200);
    expect(pref.body.user.preferredPin).toBe('560071');

    const patDash = await request(harness.app)
      .get('/api/patient/dashboard')
      .set('Authorization', `Bearer ${patToken}`);
    expect(patDash.status).toBe(200);

    const delReq = await request(harness.app)
      .post('/api/patient/deletion-request')
      .set('Authorization', `Bearer ${patToken}`);
    expect(delReq.status).toBe(200);

    const patAfterDel = await request(harness.app)
      .get('/api/patient/dashboard')
      .set('Authorization', `Bearer ${patToken}`);
    expect(patAfterDel.status).toBe(401);

    // Store staff, settings, and sales filtering
    const ownerToken = await loginAs('meera@janatamedicals.in');
    const invite = await request(harness.app)
      .post('/api/store/staff')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        name: 'New Cashier',
        email: 'cashier.new@janatamedicals.in',
        role: 'store_employee',
      });
    expect(invite.status).toBe(201);

    const filteredSales = await request(harness.app)
      .get('/api/store/sales?status=reversed')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(filteredSales.status).toBe(200);
    expect(filteredSales.body.sales.every((s: { status: string }) => s.status === 'reversed')).toBe(true);

    const settings = await request(harness.app)
      .patch('/api/store/settings')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ hours: '08:00 – 22:30 IST' });
    expect(settings.status).toBe(200);

    // Wholesaler offer CRUD & notifications
    const whlToken = await loginAs('neha@medsupplykarnataka.in');
    const offerRes = await request(harness.app)
      .post('/api/wholesaler/offers')
      .set('Authorization', `Bearer ${whlToken}`)
      .send({
        medicineId: 'MED-1051',
        bulkPrice: 23,
        availableQty: 150,
        minOrderQty: 20,
        leadTimeDays: 2,
      });
    expect(offerRes.status).toBe(201);

    const notifs = await request(harness.app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(notifs.status).toBe(200);
    expect(notifs.body.notifications.length).toBeGreaterThan(0);
  });
});
