import {describe, expect, it} from 'vitest';
import type {PetSummary} from '../shared/types';
import {
  MAX_PET_HISTORY,
  parsePetHistory,
  popPetHistory,
  pushPetHistory,
} from '../src/lib/pet-history';
import {
  BACKGROUND_DISCONNECT_MS,
  createStreamLifecycle,
} from '../src/lib/stream-lifecycle';
import {locationById, resolveCoarseLocation} from '../worker/locations';

function createFakeClock() {
  let now = 0;
  let nextId = 1;
  const tasks = new Map<number, {at: number; fn: () => void}>();
  return {
    setTimer(fn: () => void, ms: number) {
      const id = nextId++;
      tasks.set(id, {at: now + ms, fn});
      return id;
    },
    clearTimer(id: number) {
      tasks.delete(id);
    },
    advance(ms: number) {
      const target = now + ms;
      while (true) {
        let soonestId: number | null = null;
        let soonestAt = Infinity;
        for (const [id, task] of tasks) {
          if (task.at <= target && task.at < soonestAt) {
            soonestAt = task.at;
            soonestId = id;
          }
        }
        if (soonestId === null) break;
        const task = tasks.get(soonestId)!;
        tasks.delete(soonestId);
        now = task.at;
        task.fn();
      }
      now = target;
    },
    pendingCount() {
      return tasks.size;
    },
  };
}

function samplePet(index: number, petCount = index): PetSummary {
  const hex = String(index).padStart(12, '0');
  return {
    id: `11111111-1111-4111-8111-${hex}`,
    nickname: `Pet ${index}`,
    bio: '',
    imageUrl: `/api/pets/11111111-1111-4111-8111-${hex}/image`,
    petCount,
    expiresAt: null,
    location: null,
  };
}

describe('createStreamLifecycle', () => {
  it('stays paused when started in a hidden tab and connects once visible', () => {
    const clock = createFakeClock();
    let hidden = true;
    let connects = 0;
    let disconnects = 0;
    const statuses: string[] = [];

    const lifecycle = createStreamLifecycle({
      connect: () => {
        connects += 1;
      },
      disconnect: () => {
        disconnects += 1;
      },
      isHidden: () => hidden,
      onStatus: (status) => statuses.push(status),
      setTimer: clock.setTimer,
      clearTimer: clock.clearTimer,
    });

    lifecycle.start();
    expect(connects).toBe(0);
    expect(disconnects).toBe(0);

    hidden = false;
    lifecycle.onVisibilityChange(false);
    expect(connects).toBe(1);
    expect(statuses).toEqual(['reconnecting']);
  });

  it('keeps the socket open across brief tab switches and disconnects after the grace period', () => {
    const clock = createFakeClock();
    let hidden = false;
    let connects = 0;
    let disconnects = 0;
    const statuses: string[] = [];

    const lifecycle = createStreamLifecycle({
      connect: () => {
        connects += 1;
      },
      disconnect: () => {
        disconnects += 1;
      },
      isHidden: () => hidden,
      onStatus: (status) => statuses.push(status),
      delayForAttempt: (attempt) => (attempt + 1) * 1_000,
      setTimer: clock.setTimer,
      clearTimer: clock.clearTimer,
    });

    lifecycle.start();
    lifecycle.onOpen();
    expect(connects).toBe(1);

    // Brief hide (10s) must not disconnect.
    hidden = true;
    lifecycle.onVisibilityChange(true);
    clock.advance(10_000);
    hidden = false;
    lifecycle.onVisibilityChange(false);
    expect(disconnects).toBe(0);
    expect(connects).toBe(1);

    // Sustained hide (>= 45s) disconnects cleanly and does not retry while hidden.
    hidden = true;
    lifecycle.onVisibilityChange(true);
    clock.advance(BACKGROUND_DISCONNECT_MS);
    expect(disconnects).toBe(1);
    lifecycle.onClose();
    clock.advance(60_000);
    expect(connects).toBe(1);
    expect(clock.pendingCount()).toBe(0);

    // Returning to the tab reconnects immediately.
    hidden = false;
    lifecycle.onVisibilityChange(false);
    expect(connects).toBe(2);
    expect(statuses.at(-1)).toBe('reconnecting');
  });

  it('halts retries if the socket drops while hidden and resets backoff on return', () => {
    const clock = createFakeClock();
    let hidden = false;
    let connects = 0;
    const delays: number[] = [];

    const lifecycle = createStreamLifecycle({
      connect: () => {
        connects += 1;
      },
      disconnect: () => undefined,
      isHidden: () => hidden,
      onStatus: () => undefined,
      delayForAttempt: (attempt) => {
        delays.push(attempt);
        return (attempt + 1) * 1_000;
      },
      setTimer: clock.setTimer,
      clearTimer: clock.clearTimer,
    });

    lifecycle.start();
    expect(connects).toBe(1);

    // Visible drop schedules attempt 0.
    lifecycle.onClose();
    expect(delays).toEqual([0]);
    clock.advance(1_000);
    expect(connects).toBe(2);

    // Hide before the next close; no retry should run in the background.
    hidden = true;
    lifecycle.onVisibilityChange(true);
    lifecycle.onClose();
    clock.advance(120_000);
    expect(connects).toBe(2);

    // Becoming visible connects immediately and resets retry attempt to 0.
    hidden = false;
    lifecycle.onVisibilityChange(false);
    expect(connects).toBe(3);
    lifecycle.onClose();
    expect(delays).toEqual([0, 0]);

    lifecycle.dispose();
    expect(clock.pendingCount()).toBe(0);
  });
});

describe('pet-history', () => {
  it('pushes, deduplicates consecutive pets, enforces max length, and pops LIFO', () => {
    let history: PetSummary[] = [];
    const first = samplePet(1, 10);
    const updatedFirst = samplePet(1, 15);
    const second = samplePet(2, 20);

    history = pushPetHistory(history, first);
    history = pushPetHistory(history, updatedFirst);
    expect(history).toHaveLength(1);
    expect(history[0].petCount).toBe(15);

    history = pushPetHistory(history, second);
    expect(history.map((pet) => pet.id)).toEqual([first.id, second.id]);

    const popped = popPetHistory(history);
    expect(popped.pet?.id).toBe(second.id);
    expect(popped.rest.map((pet) => pet.id)).toEqual([first.id]);

    const empty = popPetHistory([]);
    expect(empty).toEqual({pet: null, rest: []});

    let capped: PetSummary[] = [];
    for (let i = 1; i <= MAX_PET_HISTORY + 5; i += 1) {
      capped = pushPetHistory(capped, samplePet(i));
    }
    expect(capped).toHaveLength(MAX_PET_HISTORY);
    expect(capped[0].nickname).toBe('Pet 6');
    expect(capped.at(-1)?.nickname).toBe(`Pet ${MAX_PET_HISTORY + 5}`);
  });

  it('drops malformed entries when parsing stored history', () => {
    const valid = samplePet(1);
    expect(parsePetHistory('not-an-array')).toEqual([]);
    expect(parsePetHistory([null, {id: 'bad'}, valid, valid])).toEqual([valid]);
  });
});

describe('compact location lookup', () => {
  it('reconstructs country and region labels identically after table deduplication', () => {
    expect(locationById('5128581')).toEqual({
      id: '5128581',
      label: 'New York City, New York, United States',
      city: 'New York City',
      region: 'New York',
      countryCode: 'US',
      lat: 40.71427,
      lng: -74.00597,
    });

    // Tokyo's city and region share the same name, so the label should not repeat it.
    expect(locationById('1850147')).toMatchObject({
      id: '1850147',
      label: 'Tokyo, Japan',
      city: 'Tokyo',
      region: 'Tokyo',
      countryCode: 'JP',
    });

    expect(resolveCoarseLocation(40.5, -74)?.countryCode).toBe('US');
    expect(resolveCoarseLocation(35.5, 139.5)?.countryCode).toBe('JP');
    expect(locationById('nonexistent-city-id')).toBeNull();
  });
});
