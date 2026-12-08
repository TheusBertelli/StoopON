/**
 * Overdrive ("Sobrecarga") game mode rules, mutators, golden category,
 * post-STOP panic deadline and end-of-match awards.
 */

export const GAME_MODES = ['classico', 'sobrecarga'];
export const OVERDRIVE_PANIC_SECONDS = 10;
export const OVERDRIVE_STOP_PERFECT_BONUS = 5;
export const OVERDRIVE_LONG_WORD_MIN_LETTERS = 7;
export const OVERDRIVE_LONG_WORD_BONUS = 3;
export const OVERDRIVE_SHORT_WORD_MAX_LETTERS = 6;
export const OVERDRIVE_ALL_OR_NOTHING_PENALTY = 3;
export const BANNED_LETTER_CANDIDATES = ['A', 'E', 'I', 'O', 'R', 'S', 'T', 'N'];

export const OVERDRIVE_MUTATORS = [
  {
    id: 'palavra_longa',
    name: 'Palavra Longa',
    shortTag: '7+ LETRAS = +3 PTS',
    description: 'Respostas válidas com 7 ou mais letras ganham +3 pontos extras.'
  },
  {
    id: 'curto_e_grosso',
    name: 'Curto e Grosso',
    shortTag: 'MÁX. 6 LETRAS',
    description: 'Cada resposta pode ter no máximo 6 letras. Palavras maiores são invalidadas.'
  },
  {
    id: 'letra_banida',
    name: 'Letra Banida',
    shortTag: 'LETRA PROIBIDA',
    description: 'Uma letra secundária está proibida e não pode aparecer em nenhuma resposta.'
  },
  {
    id: 'tudo_ou_nada',
    name: 'Tudo ou Nada',
    shortTag: 'ERRO = -3 PTS',
    description: 'Cada categoria vazia ou inválida desconta -3 pontos (mínimo 0 na rodada).'
  }
];

export function normalizeLettersOnly(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[^A-Z]/g, '');
}

export function pickGoldenCategory(categories, previousGolden = null, rng = Math.random) {
  const list = Array.isArray(categories) ? categories.filter(Boolean) : [];
  if (!list.length) return null;
  const pool = list.length > 1 && previousGolden
    ? list.filter(category => category !== previousGolden)
    : list;
  const effectivePool = pool.length ? pool : list;
  const index = Math.min(effectivePool.length - 1, Math.floor(rng() * effectivePool.length));
  return effectivePool[index];
}

export function pickRoundMutator(roundLetter, previousMutatorId = null, rng = Math.random) {
  const safeRoundLetter = normalizeLettersOnly(roundLetter).slice(0, 1);
  const pool = OVERDRIVE_MUTATORS.length > 1 && previousMutatorId
    ? OVERDRIVE_MUTATORS.filter(mutator => mutator.id !== previousMutatorId)
    : OVERDRIVE_MUTATORS;
  const chosen = pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))] || OVERDRIVE_MUTATORS[0];

  if (chosen.id === 'letra_banida') {
    const candidates = BANNED_LETTER_CANDIDATES.filter(letter => letter !== safeRoundLetter);
    const bannedLetter = candidates[Math.min(candidates.length - 1, Math.floor(rng() * candidates.length))] || 'R';
    return {
      ...chosen,
      bannedLetter,
      shortTag: `SEM A LETRA "${bannedLetter}"`,
      description: `A letra "${bannedLetter}" está banida nesta rodada e não pode aparecer em nenhuma resposta.`
    };
  }

  return { ...chosen, bannedLetter: null };
}

export function getOverdriveInvalidReason(mutator, value) {
  if (!mutator || !mutator.id) return null;
  const letters = normalizeLettersOnly(value);
  if (!letters) return null;

  if (mutator.id === 'curto_e_grosso' && letters.length > OVERDRIVE_SHORT_WORD_MAX_LETTERS) {
    return `Mutador Curto e Grosso: máximo de ${OVERDRIVE_SHORT_WORD_MAX_LETTERS} letras`;
  }
  if (mutator.id === 'letra_banida' && mutator.bannedLetter && letters.includes(mutator.bannedLetter)) {
    return `Mutador Letra Banida: contém a letra "${mutator.bannedLetter}"`;
  }
  return null;
}

export function computeOverdriveAnswerScore({
  basePoints,
  status,
  category,
  goldenCategory,
  mutator,
  value
}) {
  const isApproved = status === 'valid' || status === 'repeated';
  const isGolden = Boolean(goldenCategory && category === goldenCategory);

  if (!isApproved) {
    const penalty = mutator?.id === 'tudo_ou_nada' ? OVERDRIVE_ALL_OR_NOTHING_PENALTY : 0;
    return {
      points: 0,
      isGolden,
      goldenBonus: 0,
      longWordBonus: 0,
      penalty
    };
  }

  const base = Number(basePoints) || 0;
  const goldenBonus = isGolden ? base : 0;
  let longWordBonus = 0;
  if (mutator?.id === 'palavra_longa') {
    const letterCount = normalizeLettersOnly(value).length;
    if (letterCount >= OVERDRIVE_LONG_WORD_MIN_LETTERS) {
      longWordBonus = OVERDRIVE_LONG_WORD_BONUS;
    }
  }

  return {
    points: base + goldenBonus + longWordBonus,
    isGolden,
    goldenBonus,
    longWordBonus,
    penalty: 0
  };
}

export function computePanicDeadline(roundEndsAt, now = Date.now(), panicSeconds = OVERDRIVE_PANIC_SECONDS) {
  const currentEndsAt = Number(roundEndsAt) || now;
  const panicCap = now + Math.max(1, Number(panicSeconds) || OVERDRIVE_PANIC_SECONDS) * 1000;
  const panicEndsAt = Math.min(currentEndsAt, panicCap);
  const remainingMs = Math.max(0, panicEndsAt - now);
  return {
    panicEndsAt,
    remainingMs,
    shouldTriggerPanic: remainingMs > 1200
  };
}

export function computeMatchAwards(players, matchStats = {}, gameMode = 'classico') {
  if (!Array.isArray(players) || !players.length) return [];
  const awards = [];

  const pickTop = (metricFn, minVal = 1) => {
    let best = null;
    let bestVal = minVal - 1;
    for (const player of players) {
      const stats = matchStats[player.id] || {};
      const val = Number(metricFn(stats, player)) || 0;
      if (val > bestVal) {
        bestVal = val;
        best = player;
      }
    }
    return best && bestVal >= minVal ? { player: best, value: bestVal } : null;
  };

  const fastest = pickTop(s => s.stops, 1);
  if (fastest) {
    awards.push({
      id: 'fastest-stop',
      title: 'Dedo Mais Rápido',
      subtitle: `${fastest.value} ${fastest.value === 1 ? 'vez' : 'vezes'} gritando STOP!`,
      playerId: fastest.player.id,
      playerName: fastest.player.name,
      avatar: fastest.player.avatar
    });
  }

  const uniqueMind = pickTop(s => s.uniqueAnswers, 1);
  if (uniqueMind) {
    awards.push({
      id: 'unique-mind',
      title: 'Mente Única',
      subtitle: `${uniqueMind.value} respostas exclusivas aprovadas`,
      playerId: uniqueMind.player.id,
      playerName: uniqueMind.player.name,
      avatar: uniqueMind.player.avatar
    });
  }

  const bestRound = pickTop(s => s.bestRoundPoints, 10);
  if (bestRound) {
    awards.push({
      id: 'best-round',
      title: 'Rodada Explosiva',
      subtitle: `${bestRound.value} pts em uma única rodada`,
      playerId: bestRound.player.id,
      playerName: bestRound.player.name,
      avatar: bestRound.player.avatar
    });
  }

  if (gameMode === 'sobrecarga') {
    const overdriveMaster = pickTop(s => s.overdriveBonusPoints, 1);
    if (overdriveMaster) {
      awards.push({
        id: 'overdrive-master',
        title: 'Mestre da Sobrecarga',
        subtitle: `+${overdriveMaster.value} pts em bônus Sobrecarga`,
        playerId: overdriveMaster.player.id,
        playerName: overdriveMaster.player.name,
        avatar: overdriveMaster.player.avatar
      });
    }
  }

  return awards;
}
