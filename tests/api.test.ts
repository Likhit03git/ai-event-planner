import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import type { AiCaller, StructuredCallParams } from '../src/services/geminiClient.js';
import { PlanCache } from '../src/services/planCache.js';

class MockAiCaller implements AiCaller {
  callCount = 0;

  getModelName(): string {
    return 'mock-gemini';
  }

  generateStructured<T>(params: StructuredCallParams<T>): Promise<T> {
    this.callCount += 1;
    if (params.agentName === 'Mastermind') {
      return Promise.resolve(
        params.zodSchema.parse({
          steps: [
            { id: 's1', section: 'schedule', instructions: 'Build schedule' },
            { id: 's2', section: 'budget', instructions: 'Build budget' },
            { id: 's3', section: 'checklist', instructions: 'Build checklist' },
          ],
        })
      );
    }
    if (params.agentName === 'Workhorse') {
      const m = /"budgetInr":\s*(\d+)/.exec(params.userContent);
      const budget = m?.[1] ? Number(m[1]) : 50000;
      const contingency = Math.round(budget * 0.1);
      const main = budget - contingency;
      return Promise.resolve(
        params.zodSchema.parse({
          schedule: [
            {
              id: 'sched-1',
              startTime: '10:00',
              endTime: '17:00',
              title: 'Main Event',
              description: 'All day event',
              owner: 'Team',
              needsPrep: true,
              outdoor: false,
              backupPlan: '',
            },
          ],
          budget: [
            {
              id: 'bud-1',
              category: 'Venue',
              description: 'Hall',
              amountInr: main,
              isContingency: false,
              perGuest: false,
            },
            {
              id: 'bud-2',
              category: 'Contingency Reserve',
              description: '10% reserve',
              amountInr: contingency,
              isContingency: true,
              perGuest: false,
            },
          ],
          checklist: [
            {
              id: 'chk-1',
              task: 'Book hall',
              category: 'Venue',
              dueBefore: '1 week before',
              owner: 'Lead',
              relatedScheduleId: 'sched-1',
            },
          ],
        })
      );
    }
    return Promise.resolve(params.zodSchema.parse({ issues: [] }));
  }
}

describe('Express API & Security headers', () => {
  it('serves health check and HTML with strict CSP and no X-Frame-Options', async () => {
    const app = createApp({ ai: new MockAiCaller() });

    const healthRes = await request(app).get('/api/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.body).toEqual({ status: 'ok' });

    const pageRes = await request(app).get('/');
    expect(pageRes.status).toBe(200);
    expect(pageRes.headers['x-frame-options']).toBeUndefined();
    const csp = pageRes.headers['content-security-policy'];
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("style-src 'self'");
    expect(csp).toContain('frame-ancestors');
    expect(csp).toContain('https://aistudio.google.com');
    expect(csp).toContain('https://*.google.com');
  });

  it('rejects invalid inputs with 400 and generic error message', async () => {
    const app = createApp({ ai: new MockAiCaller() });
    const res = await request(app).post('/api/plan').send({
      eventType: 'Other',
      otherEventType: '',
      date: '2020-01-01',
      budgetInr: 50000,
      guests: 9000,
      startTime: '10:00',
      endTime: '10:00',
    });

    expect(res.status).toBe(400);
    expect(res.body).toHaveProperty('error');
    expect(res.body).toHaveProperty('fieldErrors');
  });

  it('streams SSE without compression and caches identical requests', async () => {
    const mockAi = new MockAiCaller();
    const app = createApp({ ai: mockAi, cache: new PlanCache(10) });

    const payload = {
      eventType: 'Workshop',
      date: '2027-02-15',
      budgetInr: 50000,
      guests: 100,
      startTime: '10:00',
      endTime: '17:00',
      city: 'Pune',
      notes: 'Test event',
    };

    const first = await request(app).post('/api/plan').send(payload);
    expect(first.status).toBe(200);
    expect(first.headers['content-type']).toContain('text/event-stream');
    expect(first.headers['content-encoding']).toBeUndefined();
    expect(first.text).toContain('event: plan_complete');
    expect(mockAi.callCount).toBe(3);

    const second = await request(app).post('/api/plan').send(payload);
    expect(second.status).toBe(200);
    expect(second.text).toContain('"cached":true');
    expect(mockAi.callCount).toBe(3);
  });

  it('rate limits /api/plan', async () => {
    const app = createApp({
      ai: new MockAiCaller(),
      rateLimitMax: 1,
      rateLimitWindowMs: 60_000,
    });

    const payload = {
      eventType: 'Birthday',
      date: '2027-03-01',
      budgetInr: 20000,
      guests: 30,
      startTime: '18:00',
      endTime: '22:00',
    };

    const okRes = await request(app).post('/api/plan').send(payload);
    expect(okRes.status).toBe(200);

    const limitedRes = await request(app).post('/api/plan').send(payload);
    expect(limitedRes.status).toBe(429);
    expect(limitedRes.body).toHaveProperty('error');
  });

  it('warns when budget is INR 500 for 1000 guests and enforces 20kb limit & 404 API isolation', async () => {
    const app = createApp({ ai: new MockAiCaller() });

    const lowBudgetRes = await request(app).post('/api/plan').send({
      eventType: 'Workshop',
      date: '2027-04-01',
      budgetInr: 500,
      guests: 1000,
      startTime: '10:00',
      endTime: '17:00',
    });
    expect(lowBudgetRes.status).toBe(200);
    expect(lowBudgetRes.text).toContain('LOW_PER_GUEST_BUDGET');

    const hugeNotes = 'x'.repeat(22_000);
    const largeRes = await request(app).post('/api/plan').send({
      eventType: 'Workshop',
      date: '2027-04-01',
      budgetInr: 50000,
      guests: 50,
      notes: hugeNotes,
    });
    expect(largeRes.status).toBe(413);
    expect(largeRes.body).toEqual({ error: 'Request payload is too large.' });

    const notFoundApi = await request(app).get('/api/does-not-exist');
    expect(notFoundApi.status).toBe(404);
    expect(notFoundApi.body).toEqual({ error: 'API endpoint not found.' });
  });
});
