import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OVERDRIVE_ALL_OR_NOTHING_PENALTY,
  OVERDRIVE_LONG_WORD_BONUS,
  OVERDRIVE_PANIC_SECONDS,
  computeMatchAwards,
  computeOverdriveAnswerScore,
  computePanicDeadline,
  getOverdriveInvalidReason,
  normalizeLettersOnly,
  pickGoldenCategory,
  pickRoundMutator
} from '../lib/overdrive.js';

test('normalizeLettersOnly strips accents, spaces and punctuation cleanly', () => {
  assert.equal(normalizeLettersOnly('São Paulo!'), 'SAOPAULO');
  assert.equal(normalizeLettersOnly('  Pão-de-Queijo 2 '), 'PAODEQUEIJO');
});

test('pickGoldenCategory avoids repeating the previous golden category when multiple exist', () => {
  const categories = ['Nome', 'Animal'];
  for (let i = 0; i < 10; i++) {
    assert.equal(pickGoldenCategory(categories, 'Nome', () => 0), 'Animal');
  }
  assert.equal(pickGoldenCategory(['Nome'], 'Nome', () => 0), 'Nome');
});

test('pickRoundMutator never bans the active round letter', () => {
  for (const roundLetter of ['A', 'E', 'I', 'O', 'R', 'S', 'T', 'N']) {
    const mutator = pickRoundMutator(roundLetter, null, () => 0.6);
    assert.equal(mutator.id, 'letra_banida');
    assert.ok(mutator.bannedLetter);
    assert.notEqual(mutator.bannedLetter, roundLetter);
  }
});

test('getOverdriveInvalidReason enforces curto_e_grosso and letra_banida rules', () => {
  const shortMutator = { id: 'curto_e_grosso', bannedLetter: null };
  assert.equal(getOverdriveInvalidReason(shortMutator, 'Gato'), null);
  assert.equal(getOverdriveInvalidReason(shortMutator, 'Cavalo'), null);
  assert.match(getOverdriveInvalidReason(shortMutator, 'Elefante') || '', /máximo de 6 letras/i);

  const bannedMutator = { id: 'letra_banida', bannedLetter: 'R' };
  assert.equal(getOverdriveInvalidReason(bannedMutator, 'Bola'), null);
  assert.match(getOverdriveInvalidReason(bannedMutator, 'Cadeira') || '', /contém a letra "R"/i);
});

test('computeOverdriveAnswerScore doubles golden category and applies mutator bonuses/penalties', () => {
  const goldenUnique = computeOverdriveAnswerScore({
    basePoints: 10,
    status: 'valid',
    category: 'Animal',
    goldenCategory: 'Animal',
    mutator: { id: 'palavra_longa' },
    value: 'Elefante'
  });
  assert.equal(goldenUnique.points, 20 + OVERDRIVE_LONG_WORD_BONUS);
  assert.equal(goldenUnique.goldenBonus, 10);
  assert.equal(goldenUnique.longWordBonus, OVERDRIVE_LONG_WORD_BONUS);
  assert.equal(goldenUnique.penalty, 0);

  const repeatedGolden = computeOverdriveAnswerScore({
    basePoints: 5,
    status: 'repeated',
    category: 'Animal',
    goldenCategory: 'Animal',
    mutator: null,
    value: 'Ema'
  });
  assert.equal(repeatedGolden.points, 10);
  assert.equal(repeatedGolden.goldenBonus, 5);

  const penaltyBlank = computeOverdriveAnswerScore({
    basePoints: 0,
    status: 'blank',
    category: 'Nome',
    goldenCategory: 'Animal',
    mutator: { id: 'tudo_ou_nada' },
    value: ''
  });
  assert.equal(penaltyBlank.points, 0);
  assert.equal(penaltyBlank.penalty, OVERDRIVE_ALL_OR_NOTHING_PENALTY);
});

test('computePanicDeadline caps panic at the remaining round deadline and skips when almost expired', () => {
  const now = 1_000_000;
  const normal = computePanicDeadline(now + 45_000, now, OVERDRIVE_PANIC_SECONDS);
  assert.equal(normal.shouldTriggerPanic, true);
  assert.equal(normal.panicEndsAt, now + 10_000);
  assert.equal(normal.remainingMs, 10_000);

  const shorter = computePanicDeadline(now + 4_000, now, OVERDRIVE_PANIC_SECONDS);
  assert.equal(shorter.shouldTriggerPanic, true);
  assert.equal(shorter.panicEndsAt, now + 4_000);

  const almostDone = computePanicDeadline(now + 800, now, OVERDRIVE_PANIC_SECONDS);
  assert.equal(almostDone.shouldTriggerPanic, false);
});

test('computeMatchAwards selects winners for each category including overdrive master', () => {
  const players = [
    { id: 'p1', name: 'Ana', avatar: 'bird.png' },
    { id: 'p2', name: 'Bruno', avatar: 'cat.png' }
  ];
  const stats = {
    p1: { stops: 3, uniqueAnswers: 12, bestRoundPoints: 90, overdriveBonusPoints: 25 },
    p2: { stops: 1, uniqueAnswers: 18, bestRoundPoints: 115, overdriveBonusPoints: 40 }
  };
  const awards = computeMatchAwards(players, stats, 'sobrecarga');
  assert.equal(awards.length, 4);
  assert.equal(awards.find(a => a.id === 'fastest-stop')?.playerId, 'p1');
  assert.equal(awards.find(a => a.id === 'unique-mind')?.playerId, 'p2');
  assert.equal(awards.find(a => a.id === 'best-round')?.playerId, 'p2');
  assert.equal(awards.find(a => a.id === 'overdrive-master')?.playerId, 'p2');
});
