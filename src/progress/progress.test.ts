import type { Attempt, ClockPort, StorageAdapter, StorageBundle } from "../core/contracts";
import { buildReviewPlan, countStreak, createProgressHistory } from "./index";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`Progress test failed: ${message}`);
}

function attempt(id: string, phraseId: string, localDay: string, hour: number, success: boolean): Attempt {
  const timestamp = `${localDay}T${String(hour).padStart(2, "0")}:30:00.000Z`;
  return {
    id, phraseId, phraseRevision: 1, timestamp, localDay,
    feedbackMode: "self-check", result: { confirmed: success },
  };
}

function memoryStorage(initial: Attempt[] = []): StorageAdapter {
  const records = new Map(initial.map((record) => [record.id, record]));
  return {
    async list<T>(collection: string) { return (collection === "attempts" ? [...records.values()] : []) as T[]; },
    async get<T>(collection: string, id: string) { return (collection === "attempts" ? records.get(id) : undefined) as T | undefined; },
    async upsert<T extends { id: string }>(collection: string, value: T) { if (collection === "attempts") records.set(value.id, value as unknown as Attempt); },
    async remove(collection: string, id: string) { if (collection === "attempts") records.delete(id); },
    subscribe<T>(_collection: string, listener: (values: T[]) => void) { void listener; return () => undefined; },
    async exportBundle() { return { schemaVersion: 1, preferences: {}, packs: [], attempts: [...records.values()], grants: [], peerMetadata: [] }; },
    async importBundle(bundle: StorageBundle) { for (const record of bundle.attempts) records.set(record.id, record); },
  };
}

/** Run with a controlled local clock; no wall-clock or timezone assumptions are made. */
export async function runProgressTests(): Promise<void> {
  const repeatedDays = [
    attempt("a1", "coffee", "2026-03-07", 10, false),
    attempt("a2", "coffee", "2026-03-07", 22, true),
    attempt("a3", "directions", "2026-03-08", 0, false),
    attempt("a4", "coffee", "2026-03-09", 1, true),
  ];
  assert(countStreak(repeatedDays, "2026-03-09") === 3, "multiple attempts in a day count as one day");
  assert(countStreak(repeatedDays, "2026-03-10") === 3, "yesterday keeps the current streak");
  assert(countStreak(repeatedDays, "2026-03-11") === 0, "a two day gap ends the streak");
  assert(countStreak(repeatedDays, "2026-03-08") === 2, "a streak ending today is counted");

  // Local day keys cross the spring DST boundary without requiring a 24-hour duration.
  const dstDays = [attempt("d1", "a", "2026-03-07", 23, true), attempt("d2", "b", "2026-03-08", 3, true), attempt("d3", "c", "2026-03-09", 2, true)];
  assert(countStreak(dstDays, "2026-03-09") === 3, "DST calendar dates remain consecutive");

  const misses = [
    attempt("m1", "often-missed", "2026-04-01", 9, false),
    attempt("m2", "often-missed", "2026-04-02", 9, false),
    attempt("m3", "often-missed", "2026-04-03", 9, true),
    attempt("m4", "recent-miss", "2026-04-04", 9, false),
    attempt("m5", "successful", "2026-04-05", 9, true),
  ];
  const plan = buildReviewPlan(misses, "2026-04-05", ["successful", "unseen", "recent-miss", "often-missed"]);
  assert(plan.phraseIds.join(",") === "often-missed,recent-miss,successful", "misses rank first, seen successes follow, unseen are excluded");
  assert(!plan.firstLesson, "review plan with history is not a first lesson");
  const empty = buildReviewPlan([], "2026-04-05", ["unseen"]);
  assert(empty.firstLesson && empty.phraseIds.length === 0, "empty history points to a first lesson");

  const saved = memoryStorage();
  let now = new Date("2026-05-01T23:59:00.000Z");
  const clock: ClockPort = { now: () => new Date(now), localDay: (date = now) => date.toISOString().slice(0, 10) };
  const history = createProgressHistory(saved, clock);
  const first = await history.record({ id: "retry-id", phraseId: "one", phraseRevision: 1, feedbackMode: "self-check", result: { confirmed: true } });
  now = new Date("2026-05-02T00:01:00.000Z");
  const retry = await history.record({ id: "retry-id", phraseId: "changed-on-retry", phraseRevision: 1, feedbackMode: "self-check", result: { confirmed: false } });
  assert(retry.localDay === "2026-05-01" && retry.phraseId === first.phraseId, "retry keeps the original attempt across midnight");
  assert((await history.attempts()).length === 1, "retry ID is stored once");
  assert((await history.summary()).learnedCount === 1, "reloaded history reduces to learned state");
  const restarted = createProgressHistory(saved, clock);
  const afterRestart = await restarted.summary();
  assert(afterRestart.learnedCount === 1 && afterRestart.streakDays === 1, "learned state and streak survive service restart");
}
