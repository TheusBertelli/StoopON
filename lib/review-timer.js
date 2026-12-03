/**
 * Shared review timer: every player in a room sees the same category and
 * deadline. Categories advance together when the room-wide deadline expires.
 */
export const REVIEW_CATEGORY_MIN_SECONDS = 10;
export const REVIEW_CATEGORY_MAX_SECONDS = 30;
export const REVIEW_SECONDS_PER_OTHER_PLAYER = 3;

export function getReviewCategoryDuration(connectedPlayers) {
  const playerCount = Math.max(2, Number(connectedPlayers) || 2);
  return Math.min(
    REVIEW_CATEGORY_MAX_SECONDS,
    Math.max(REVIEW_CATEGORY_MIN_SECONDS, (playerCount - 1) * REVIEW_SECONDS_PER_OTHER_PLAYER)
  );
}

export function createSharedReviewProgress(categories, durationSeconds, now = Date.now()) {
  const duration = Math.max(1, Number(durationSeconds) || REVIEW_CATEGORY_MIN_SECONDS);
  const normalizedCategories = (Array.isArray(categories) ? categories : []).map(String);
  return {
    categories: normalizedCategories,
    currentIndex: 0,
    duration,
    startedAt: normalizedCategories.length ? now : null,
    endsAt: normalizedCategories.length ? now + duration * 1000 : null,
    readyPlayerIds: [],
    completed: normalizedCategories.length === 0
  };
}

/**
 * Advances the shared room clock only after its current deadline. The caller
 * is responsible for broadcasting the resulting state to every participant.
 */
export function advanceSharedReviewProgress(progress, now = Date.now(), options = {}) {
  if (!progress || progress.completed || !progress.categories.length) {
    return { status: 'completed', currentIndex: progress?.currentIndex ?? -1 };
  }

  const remainingMs = Number(progress.endsAt) - now;
  if (remainingMs > 0 && !options.force) return { status: 'waiting', remainingMs };

  if (progress.currentIndex >= progress.categories.length - 1) {
    progress.completed = true;
    return { status: 'finished', currentIndex: progress.currentIndex };
  }

  progress.currentIndex += 1;
  progress.startedAt = now;
  progress.endsAt = now + progress.duration * 1000;
  progress.readyPlayerIds = [];
  return {
    status: 'advanced',
    currentIndex: progress.currentIndex,
    category: progress.categories[progress.currentIndex],
    startedAt: progress.startedAt,
    endsAt: progress.endsAt
  };
}

export function snapshotSharedReviewProgress(progress) {
  if (!progress) return null;
  return {
    categories: [...progress.categories],
    currentIndex: progress.currentIndex,
    duration: progress.duration,
    startedAt: progress.startedAt,
    endsAt: progress.endsAt,
    readyPlayerIds: [...(progress.readyPlayerIds || [])],
    completed: Boolean(progress.completed)
  };
}
