import { createHash } from 'node:crypto';
import type { EventInput } from '../schemas/eventInput.js';
import type { FinalPlanResult } from '../schemas/plan.js';
import { getTodayInKolkata } from '../validators/dateTime.js';

export class PlanCache {
  private readonly store = new Map<string, FinalPlanResult>();
  private readonly maxEntries: number;

  constructor(maxEntries = 50) {
    this.maxEntries = Math.max(1, maxEntries);
  }

  static buildKey(input: EventInput, modelName: string, now: Date = new Date()): string {
    const normalized = {
      todayKolkata: getTodayInKolkata(now),
      modelName,
      eventType: input.eventType,
      otherEventType: input.otherEventType.trim().toLowerCase(),
      date: input.date,
      budgetInr: input.budgetInr,
      guests: input.guests,
      startTime: input.startTime,
      endTime: input.endTime,
      city: input.city.trim().toLowerCase(),
      notes: input.notes.trim(),
    };
    return createHash('sha256').update(JSON.stringify(normalized)).digest('hex');
  }

  get(key: string): FinalPlanResult | undefined {
    const found = this.store.get(key);
    if (!found) {
      return undefined;
    }
    // Refresh insertion order for LRU behavior
    this.store.delete(key);
    this.store.set(key, found);
    return found;
  }

  set(key: string, value: FinalPlanResult): void {
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, value);
  }

  size(): number {
    return this.store.size;
  }

  clear(): void {
    this.store.clear();
  }
}
