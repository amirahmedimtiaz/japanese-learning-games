export interface ProgressData {
  correct: number;
  total: number;
  lastSeen: number;
  firstSeen: number;
  streak: number;
  lapses: number;
  ease: number;
  interval: number;
  nextReview: number;
}

export type LearningHistory = Record<string, ProgressData>;

export interface SelectionKey {
  key: string;
  legacyKey?: string;
}

type SelectionKeyInput = string | SelectionKey | SelectionKey[];

export const STORAGE_KEY = 'kana_quest_progress';

const SECOND_IN_MS = 1000;
const MINUTE_IN_MS = 60 * SECOND_IN_MS;
const HOUR_IN_MS = 60 * MINUTE_IN_MS;
const DAY_IN_MS = 24 * HOUR_IN_MS;
const MAX_INTERVAL = 30 * DAY_IN_MS;
const DEFAULT_EASE = 2;
const MIN_EASE = 1.3;
const MAX_EASE = 2.8;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const readNumber = (value: unknown, fallback: number) => (
  typeof value === 'number' && Number.isFinite(value) ? value : fallback
);

const normalizeProgressData = (value: unknown): ProgressData => {
  const stored = value && typeof value === 'object' ? value as Partial<ProgressData> : {};
  const total = Math.max(0, Math.floor(readNumber(stored.total, 0)));
  const correct = clamp(Math.floor(readNumber(stored.correct, 0)), 0, total);
  const lastSeen = Math.max(0, readNumber(stored.lastSeen, 0));
  const firstSeen = Math.max(0, readNumber(stored.firstSeen, lastSeen));
  const streak = Math.max(0, Math.floor(readNumber(stored.streak, 0)));
  const lapses = Math.max(0, Math.floor(readNumber(stored.lapses, total - correct)));
  const ease = clamp(readNumber(stored.ease, DEFAULT_EASE), MIN_EASE, MAX_EASE);
  const interval = clamp(readNumber(stored.interval, 0), 0, MAX_INTERVAL);
  const nextReview = Math.max(0, readNumber(stored.nextReview, lastSeen));

  return {
    correct,
    total,
    lastSeen,
    firstSeen,
    streak,
    lapses,
    ease,
    interval,
    nextReview,
  };
};

const getInitialProgress = (): ProgressData => ({
  correct: 0,
  total: 0,
  lastSeen: 0,
  firstSeen: 0,
  streak: 0,
  lapses: 0,
  ease: DEFAULT_EASE,
  interval: 0,
  nextReview: 0,
});

export const getKanaProgressKey = (kana: string) => `kana:${kana}`;

export const getVocabReadingProgressKey = (japanese: string) => `vocab:${japanese}:reading`;

export const getVocabMeaningProgressKey = (japanese: string) => `vocab:${japanese}:meaning`;

export const getSentenceReadingProgressKey = (id: number) => `sentence:${id}:reading`;

export const getSentenceMeaningProgressKey = (id: number) => `sentence:${id}:meaning`;


export const getProgressEntry = (
  history: LearningHistory,
  key: string,
  legacyKey?: string
) => history[key] || (legacyKey ? history[legacyKey] : undefined);

const getNextInterval = (current: ProgressData, nextStreak: number, isCorrect: boolean) => {
  if (!isCorrect) return 0;
  if (nextStreak === 1) return 2 * MINUTE_IN_MS;
  if (nextStreak === 2) return 10 * MINUTE_IN_MS;
  if (nextStreak === 3) return DAY_IN_MS;

  const previousInterval = Math.max(current.interval, DAY_IN_MS);
  return Math.min(Math.round(previousInterval * current.ease), MAX_INTERVAL);
};

const getItemKey = <T extends { kana?: string; japanese?: string }>(item: T) => (
  item.kana || item.japanese || ''
);

const normalizeSelectionKeys = (input: SelectionKeyInput): SelectionKey[] => {
  const entries = Array.isArray(input) ? input : [input];

  return entries.map(entry => (
    typeof entry === 'string' ? { key: entry } : entry
  ));
};

const getRecencyPenalty = (lastSeen: number, now: number) => {
  if (lastSeen === 0) return 0;

  const timeSinceSeen = now - lastSeen;
  if (timeSinceSeen < 20 * SECOND_IN_MS) return 350;
  if (timeSinceSeen < MINUTE_IN_MS) return 90;
  if (timeSinceSeen < 5 * MINUTE_IN_MS) return 25;
  return 0;
};

const getSelectionScore = (stats: ProgressData, now: number) => {
  if (stats.total === 0) {
    return Math.random();
  }

  const accuracy = stats.correct / stats.total;
  const dueIn = stats.nextReview - now;
  const overdueMinutes = Math.min(Math.max(-dueIn, 0) / MINUTE_IN_MS, 180);
  const weakItemBonus = ((1 - accuracy) * 80) + (stats.lapses * 12) + (stats.streak === 0 ? 40 : 0);
  const recencyPenalty = getRecencyPenalty(stats.lastSeen, now);
  const tieBreaker = Math.random();

  if (dueIn <= 0) {
    return -160 - weakItemBonus - overdueMinutes + recencyPenalty + tieBreaker;
  }

  const waitMinutes = Math.min(dueIn / MINUTE_IN_MS, 7 * 24 * 60);
  return 100 + waitMinutes - (weakItemBonus * 0.3) + recencyPenalty + tieBreaker;
};

export const getLearningHistory = (): LearningHistory => {
  const stored = localStorage.getItem(STORAGE_KEY);
  if (!stored) return {};

  try {
    const parsed = JSON.parse(stored);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};

    return Object.fromEntries(
      Object.entries(parsed).map(([key, value]) => [key, normalizeProgressData(value)])
    );
  } catch {
    return {};
  }
};

export const updateLearningProgress = (key: string, isCorrect: boolean, legacyKey?: string) => {
  const history = getLearningHistory();
  const current = getProgressEntry(history, key, legacyKey) || getInitialProgress();
  const now = Date.now();
  const nextStreak = isCorrect ? current.streak + 1 : 0;
  const ease = clamp(current.ease + (isCorrect ? 0.1 : -0.35), MIN_EASE, MAX_EASE);
  const interval = getNextInterval({ ...current, ease }, nextStreak, isCorrect);
  
  history[key] = {
    correct: current.correct + (isCorrect ? 1 : 0),
    total: current.total + 1,
    lastSeen: now,
    firstSeen: current.firstSeen || now,
    streak: nextStreak,
    lapses: current.lapses + (isCorrect ? 0 : 1),
    ease,
    interval,
    nextReview: now + interval,
  };
  
  localStorage.setItem(STORAGE_KEY, JSON.stringify(history));
};

export const getSmartSelection = <T extends { kana?: string; japanese?: string }>(
  data: T[],
  getSelectionKeys?: (item: T) => SelectionKeyInput
): T => {
  const history = getLearningHistory();
  const now = Date.now();
  
  const scoredData = data.map(item => {
    const selectionKeys = normalizeSelectionKeys(getSelectionKeys ? getSelectionKeys(item) : getItemKey(item));
    const score = Math.min(
      ...selectionKeys.map(({ key, legacyKey }) => {
        const stats = getProgressEntry(history, key, legacyKey) || getInitialProgress();
        return getSelectionScore(stats, now);
      })
    );

    return { item, score };
  });

  // Sort by score: Lower score = higher priority
  scoredData.sort((a, b) => a.score - b.score);
  
  // Pick from a small priority pool so lessons vary without ignoring due reviews.
  const poolSize = Math.max(1, Math.min(5, Math.ceil(scoredData.length * 0.08)));
  const randomIndex = Math.floor(Math.random() * poolSize);
  
  return scoredData[randomIndex].item;
};
