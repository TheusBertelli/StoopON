import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceSharedReviewProgress,
  createSharedReviewProgress,
  getReviewCategoryDuration,
  snapshotSharedReviewProgress
} from '../lib/review-timer.js';

test('shared category duration scales reasonably with the number of players', () => {
  assert.equal(getReviewCategoryDuration(2), 10);
  assert.equal(getReviewCategoryDuration(3), 10);
  assert.equal(getReviewCategoryDuration(5), 12);
  assert.equal(getReviewCategoryDuration(10), 27);
  assert.equal(getReviewCategoryDuration(50), 30);
});

test('every player shares one active category index and one deadline for the whole room', () => {
  const startedAt = 1_000_000;
  const progress = createSharedReviewProgress(['Nome', 'Animal', 'Cidade'], 12, startedAt);

  assert.deepEqual(progress.categories, ['Nome', 'Animal', 'Cidade']);
  assert.equal(progress.currentIndex, 0);
  assert.equal(progress.startedAt, startedAt);
  assert.equal(progress.endsAt, startedAt + 12_000);
  assert.equal(progress.duration, 12);
});

test('the shared timer does not advance early, and advances everyone together at the deadline', () => {
  const startedAt = 5_000_000;
  const progress = createSharedReviewProgress(['Nome', 'Animal', 'Cidade'], 15, startedAt);

  const early = advanceSharedReviewProgress(progress, startedAt + 14_999);
  assert.equal(early.status, 'waiting');
  assert.equal(progress.currentIndex, 0, 'the category remains the same while the shared clock is running');
  assert.equal(progress.endsAt, startedAt + 15_000, 'the shared deadline is not reset by a player action');

  const next = advanceSharedReviewProgress(progress, startedAt + 15_000);
  assert.equal(next.status, 'advanced');
  assert.equal(next.currentIndex, 1);
  assert.equal(next.category, 'Animal');
  assert.equal(next.startedAt, startedAt + 15_000);
  assert.equal(next.endsAt, startedAt + 30_000);
});

test('the shared deadline moves forward once per category and completes after the final theme', () => {
  const startedAt = 9_000_000;
  const progress = createSharedReviewProgress(['Nome', 'Animal'], 12, startedAt);

  assert.equal(advanceSharedReviewProgress(progress, startedAt + 12_000).status, 'advanced');
  assert.equal(progress.currentIndex, 1);
  assert.equal(progress.endsAt, startedAt + 24_000);

  const finish = advanceSharedReviewProgress(progress, startedAt + 24_000);
  assert.equal(finish.status, 'finished');
  assert.equal(progress.completed, true);
  assert.equal(advanceSharedReviewProgress(progress, startedAt + 30_000).status, 'completed');
});

test('shared timer snapshots contain one authoritative category and deadline', () => {
  const progress = createSharedReviewProgress(['Comida', 'Cor'], 12, 9_000_000);
  const snapshot = snapshotSharedReviewProgress(progress);
  assert.deepEqual(snapshot, {
    categories: ['Comida', 'Cor'],
    currentIndex: 0,
    duration: 12,
    startedAt: 9_000_000,
    endsAt: 9_012_000,
    readyPlayerIds: [],
    completed: false
  });
});


test('forced shared advancement resets readiness for the next theme', () => {
  const startedAt = 10_000_000;
  const progress = createSharedReviewProgress(['Nome', 'Animal'], 10, startedAt);
  progress.readyPlayerIds = ['a', 'b'];
  const next = advanceSharedReviewProgress(progress, startedAt + 1000, { force: true });
  assert.equal(next.status, 'advanced');
  assert.deepEqual(progress.readyPlayerIds, []);
});
