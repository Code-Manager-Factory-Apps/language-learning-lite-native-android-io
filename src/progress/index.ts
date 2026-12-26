import type { Attempt, ClockPort, FeedbackMode, Lesson, StorageAdapter } from "../core/contracts";

export const ATTEMPTS_COLLECTION = "attempts";
export const REVIEW_LIMIT = 8;

export interface PhraseProgress {
  phraseId: string;
  attempts: number;
  successes: number;
  misses: number;
  learned: boolean;
  lastPracticedAt: string;
  lastFailureAt?: string;
  recentMisses: number;
}

export interface ProgressSummary {
  learnedCount: number;
  practicedPhraseCount: number;
  streakDays: number;
  phrases: PhraseProgress[];
}

export interface ReviewPlan {
  phraseIds: string[];
  firstLesson: boolean;
}

function isSuccess(attempt: Attempt): boolean {
  if (attempt.feedbackMode === "self-check") {
    return "confirmed" in attempt.result && attempt.result.confirmed;
  }
  if (!("matchedWords" in attempt.result)) return false;
  return attempt.result.targetWords > 0 && attempt.result.matchedWords >= attempt.result.targetWords;
}

function byTimeThenId(left: Attempt, right: Attempt): number {
  const timeOrder = Date.parse(left.timestamp) - Date.parse(right.timestamp);
  return timeOrder || left.id.localeCompare(right.id);
}

function validDay(day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const parsed = new Date(`${day}T00:00:00.000Z`);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === day;
}

function shiftDay(day: string, offset: number): string {
  const date = new Date(`${day}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

/** Deduplicate imported/retried records by immutable attempt ID. */
export function uniqueAttempts(attempts: readonly Attempt[]): Attempt[] {
  const byId = new Map<string, Attempt>();
  for (const attempt of attempts) {
    if (attempt.id && attempt.phraseId && Number.isFinite(Date.parse(attempt.timestamp)) && validDay(attempt.localDay)) {
      if (!byId.has(attempt.id)) byId.set(attempt.id, attempt);
    }
  }
  return [...byId.values()].sort(byTimeThenId);
}

export function countStreak(attempts: readonly Attempt[], today: string): number {
  if (!validDay(today)) return 0;
  const days = new Set(uniqueAttempts(attempts).map((attempt) => attempt.localDay));
  let cursor = days.has(today) ? today : shiftDay(today, -1);
  if (!days.has(cursor)) return 0;
  let count = 0;
  while (days.has(cursor)) {
    count += 1;
    cursor = shiftDay(cursor, -1);
  }
  return count;
}

export function reduceAttempts(attempts: readonly Attempt[], today: string): ProgressSummary {
  const grouped = new Map<string, Attempt[]>();
  for (const attempt of uniqueAttempts(attempts)) {
    const records = grouped.get(attempt.phraseId) ?? [];
    records.push(attempt);
    grouped.set(attempt.phraseId, records);
  }

  const phrases = [...grouped.entries()].map(([phraseId, records]): PhraseProgress => {
    const lastFive = records.slice(-5);
    const last = records[records.length - 1];
    const failures = records.filter((attempt) => !isSuccess(attempt));
    return {
      phraseId,
      attempts: records.length,
      successes: records.filter(isSuccess).length,
      misses: failures.length,
      learned: isSuccess(last),
      lastPracticedAt: last.timestamp,
      ...(failures.length ? { lastFailureAt: failures[failures.length - 1].timestamp } : {}),
      recentMisses: lastFive.filter((attempt) => !isSuccess(attempt)).length,
    };
  });
  return {
    learnedCount: phrases.filter((phrase) => phrase.learned).length,
    practicedPhraseCount: phrases.length,
    streakDays: countStreak(attempts, today),
    phrases,
  };
}

/** Order seen phrases by repeated recent misses, latest miss, then oldest practice. */
export function buildReviewPlan(
  attempts: readonly Attempt[],
  today: string,
  activePhraseIds: readonly string[],
  limit = REVIEW_LIMIT,
): ReviewPlan {
  const active = new Set(activePhraseIds);
  const summary = reduceAttempts(attempts, today);
  const ranked = summary.phrases
    .filter((phrase) => active.has(phrase.phraseId))
    .sort((left, right) =>
      right.recentMisses - left.recentMisses ||
      (right.lastFailureAt ? Date.parse(right.lastFailureAt) : -Infinity) - (left.lastFailureAt ? Date.parse(left.lastFailureAt) : -Infinity) ||
      Date.parse(left.lastPracticedAt) - Date.parse(right.lastPracticedAt) ||
      left.phraseId.localeCompare(right.phraseId))
    .slice(0, Math.max(0, limit));
  return { phraseIds: ranked.map((phrase) => phrase.phraseId), firstLesson: ranked.length === 0 };
}

/** Feed a review selection through the existing lesson practice route and controls. */
export function lessonForReview(lesson: Lesson, plan: ReviewPlan): Lesson | undefined {
  if (plan.firstLesson || plan.phraseIds.length === 0) return undefined;
  const phraseIds = new Set(plan.phraseIds);
  return {
    ...lesson,
    id: `${lesson.id}:review`,
    phraseIds: [...plan.phraseIds],
    turns: lesson.turns
      .map((turn) => ({ ...turn, allowedReplyIds: turn.allowedReplyIds.filter((id) => phraseIds.has(id)) }))
      .filter((turn) => turn.allowedReplyIds.length > 0),
  };
}

/** Create a fully dated immutable attempt using the app's local calendar clock. */
export function createAttempt(
  clock: ClockPort,
  input: Omit<Attempt, "timestamp" | "localDay">,
): Attempt {
  const now = clock.now();
  return { ...input, timestamp: now.toISOString(), localDay: clock.localDay(now) };
}

/** A small persistence facade; repeated submissions/import retries stay idempotent. */
export function createProgressHistory(storage: StorageAdapter, clock: ClockPort) {
  return {
    async record(input: Omit<Attempt, "timestamp" | "localDay">): Promise<Attempt> {
      const attempt = createAttempt(clock, input);
      const existing = await storage.get<Attempt>(ATTEMPTS_COLLECTION, attempt.id);
      if (!existing) await storage.upsert(ATTEMPTS_COLLECTION, attempt);
      return existing ?? attempt;
    },
    async attempts(): Promise<Attempt[]> {
      return uniqueAttempts(await storage.list<Attempt>(ATTEMPTS_COLLECTION));
    },
    async summary(): Promise<ProgressSummary> {
      const records = await this.attempts();
      return reduceAttempts(records, clock.localDay(clock.now()));
    },
    async review(activePhraseIds: readonly string[], limit = REVIEW_LIMIT): Promise<ReviewPlan> {
      return buildReviewPlan(await this.attempts(), clock.localDay(clock.now()), activePhraseIds, limit);
    },
  };
}

export type NewAttempt = Omit<Attempt, "timestamp" | "localDay">;
export type { Attempt, FeedbackMode };
