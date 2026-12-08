import express from 'express';
import http from 'node:http';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import { randomInt, randomUUID } from 'node:crypto';
import {
  advanceSharedReviewProgress,
  createSharedReviewProgress,
  getReviewCategoryDuration,
  snapshotSharedReviewProgress
} from './lib/review-timer.js';
import {
  GAME_MODES,
  OVERDRIVE_PANIC_SECONDS,
  OVERDRIVE_STOP_PERFECT_BONUS,
  computeMatchAwards,
  computeOverdriveAnswerScore,
  computePanicDeadline,
  getOverdriveInvalidReason,
  pickGoldenCategory,
  pickRoundMutator
} from './lib/overdrive.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const app = express();
const httpServer = http.createServer(app);
const io = new Server(httpServer, {
  maxHttpBufferSize: 1e6,
  pingInterval: 25000,
  pingTimeout: 20000
});

const PORT = Number(process.env.PORT) || 3000;
const APP_VERSION = '2.0.1';
const MAX_PLAYERS = 50;
const MAX_LOBBY_CATEGORIES = 16;
const MAX_MATCH_CATEGORIES = 12;
const ROOM_CODE_LENGTH = 5;
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const DEFAULT_CATEGORIES = [
  'Nome', 'Animal', 'Cidade', 'Objeto', 'Comida', 'Cor',
  'Profissão', 'Filme ou série', 'Marca', 'Pessoa famosa',
  'Verbo', 'Palavra em Inglês'
];
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
const RARE_LETTERS = new Set(['K', 'W', 'Y']);
const DEFAULT_ALLOWED_LETTERS = ALPHABET.filter(letter => !RARE_LETTERS.has(letter));
const AVATARS = ['bird.png', 'cat.png', 'chicken.png', 'dog-1.png', 'dog-2.png', 'dog.png', 'hamster.png', 'mouse-toy.png', 'poop.png'];
const rooms = new Map();

app.use('/assets', express.static(path.join(__dirname, 'public', 'assets'), { maxAge: 0 }));
app.use('/pt/assets', express.static(path.join(__dirname, 'public', 'assets'), { maxAge: 0 }));
app.use(express.static(path.join(__dirname, 'public'), {
  etag: true,
  maxAge: 0,
  setHeaders(res, filePath) {
    if (/\.(?:html|js|css|svg)$/.test(filePath)) res.setHeader('Cache-Control', 'no-store, max-age=0');
  }
}));
app.get('/health', (_req, res) => res.json({ ok: true, service: 'stoopon-lan', version: APP_VERSION, rooms: rooms.size }));
app.get('/api/rooms', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.json({ ok: true, rooms: getPublicRooms() });
});
app.get('/api/lan-info', (req, res) => {
  const addresses = getLanAddresses();
  const requestedHost = String(req.hostname || '').replace(/^\[|\]$/g, '');
  const address = addresses.includes(requestedHost)
    ? requestedHost
    : addresses[0] || (requestedHost && !['localhost', '127.0.0.1', '::1'].includes(requestedHost) ? requestedHost : '');
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.json({ ok: true, addresses, address, port: httpServer.address()?.port || PORT });
});
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/socket.io/')) return next();
  res.setHeader('Cache-Control', 'no-store, max-age=0');
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

function cleanText(value, max = 32) {
  return String(value ?? '').replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, max);
}

function cleanAnswerValue(value, max = 80) {
  // Preserve spaces while a player is typing. Trimming here used to erase a
  // just-entered trailing space on the next room update. Scoring trims later.
  return String(value ?? '').replace(/[<>\u0000-\u001f]/g, '').slice(0, max);
}

function normalizeWord(value) {
  return String(value ?? '')
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR')
    .replace(/[^a-z0-9]/g, '');
}

function startsWithLetter(value, letter) {
  const normalized = String(value ?? '').trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const first = normalized.match(/[a-z]/i)?.[0]?.toUpperCase();
  return Boolean(first && first === letter);
}

function shuffle(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function getLanAddresses() {
  const addresses = [];
  for (const entries of Object.values(os.networkInterfaces())) {
    for (const entry of entries || []) {
      if ((entry.family === 'IPv4' || entry.family === 4) && !entry.internal && entry.address) addresses.push(entry.address);
    }
  }
  const priority = address => {
    const parts = address.split('.').map(Number);
    if (parts[0] === 192 && parts[1] === 168) return 0;
    if (parts[0] === 10) return 1;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return 2;
    return 3;
  };
  return [...new Set(addresses)].sort((a, b) => priority(a) - priority(b));
}

function getPublicRooms() {
  return [...rooms.values()]
    .filter(room => room.phase === 'lobby')
    .map(room => {
      const host = room.players.find(player => player.id === room.hostId);
      const playerCount = room.players.filter(player => player.connected !== false).length;
      const maxPlayers = Math.max(2, Math.min(MAX_PLAYERS, Number(room.settings.maxPlayers) || 10));
      const hostConnected = Boolean(host && host.connected !== false);
      return {
        id: room.id,
        hostName: host?.name || 'Anfitrião',
        hostAvatar: host?.avatar || AVATARS[0],
        playerCount,
        reservedCount: room.players.length,
        maxPlayers,
        rounds: room.settings.rounds,
        duration: room.settings.duration,
        gameMode: room.settings.gameMode || 'classico',
        categoryCount: room.settings.categories.length,
        createdAt: room.createdAt,
        canJoin: hostConnected && room.players.length < maxPlayers
      };
    })
    .sort((a, b) => b.createdAt - a.createdAt);
}

function broadcastPublicRooms() {
  io.emit('publicRoomsUpdated', getPublicRooms());
}

function findRoomById(roomId) {
  if (!roomId) return null;
  for (const room of rooms.values()) if (room.id === roomId) return room;
  return null;
}

function makeCode() {
  let code;
  do {
    code = Array.from({ length: ROOM_CODE_LENGTH }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join('');
  } while (rooms.has(code));
  return code;
}

function defaultSettings() {
  return {
    gameMode: 'classico',
    rounds: 8,
    duration: 90,
    maxPlayers: 10,
    stopMode: 'padrao',
    categories: [...DEFAULT_CATEGORIES],
    allowedLetters: [...DEFAULT_ALLOWED_LETTERS],
    includeRareLetters: false,
    compoundWords: true,
    noRepeatWords: true
  };
}

function ensurePlayerStats(room, playerId) {
  room.matchStats ??= {};
  if (!room.matchStats[playerId]) {
    room.matchStats[playerId] = {
      stops: 0,
      uniqueAnswers: 0,
      bestRoundPoints: 0,
      overdriveBonusPoints: 0
    };
  }
  return room.matchStats[playerId];
}

function resetMatchStats(room) {
  room.matchStats = {};
  for (const player of room.players) {
    ensurePlayerStats(room, player.id);
  }
}

function makeRoom(hostSocket, name, preferredAvatar = null) {
  const code = makeCode();
  const player = makePlayer(hostSocket.id, name, true, preferredAvatar);
  const initialSettings = defaultSettings();
  const room = {
    id: randomUUID(),
    code,
    gameId: randomUUID(),
    hostId: hostSocket.id,
    createdAt: Date.now(),
    settings: initialSettings,
    lobbyCategories: [...initialSettings.categories],
    players: [player],
    phase: 'lobby',
    round: 0,
    letter: null,
    letterQueue: [],
    roundEndsAt: null,
    answerSyncGraceUntil: 0,
    reviewEndsAt: null,
    reviewDuration: 12,
    reviewCategoryDuration: 12,
    reviewProgress: null,
    goldenCategory: null,
    lastGoldenCategory: null,
    mutator: null,
    lastMutatorId: null,
    panicActive: false,
    panicEndsAt: null,
    panicTriggeredBy: null,
    timer: null,
    chat: [{ id: randomUUID(), system: true, text: `${player.name} criou a sala.`, at: Date.now() }],
    lastRound: null,
    finalRanking: null,
    matchAwards: [],
    matchStats: {},
    stoppedBy: null
  };
  ensurePlayerStats(room, player.id);
  rooms.set(code, room);
  return room;
}

function makePlayer(id, name, isHost = false, preferredAvatar = null) {
  const chosenAvatar = preferredAvatar && AVATARS.includes(preferredAvatar)
    ? preferredAvatar
    : AVATARS[randomInt(AVATARS.length)];
  return {
    id,
    name: cleanText(name, 20) || 'Jogador',
    avatar: chosenAvatar,
    score: 0,
    answers: {},
    joinedAt: Date.now(),
    isHost,
    sessionToken: randomUUID(),
    connected: true,
    disconnectTimer: null
  };
}

function getPlayer(room, socketId) {
  return room?.players.find(player => player.id === socketId);
}

function detachSocketFromOtherRooms(socket, keepCode = null) {
  for (const existingRoom of [...rooms.values()]) {
    if (keepCode && existingRoom.code === keepCode) continue;
    if (getPlayer(existingRoom, socket.id)) {
      socket.leave(existingRoom.code);
      removePlayer(existingRoom, socket.id);
    }
  }
}

function addChat(room, text, system = false, player = null, extra = {}) {
  room.chat.push({
    id: randomUUID(),
    text: cleanText(text, 240),
    system,
    playerName: player?.name ?? extra.playerName ?? null,
    avatar: player?.avatar ?? extra.avatar ?? null,
    isStopAlert: Boolean(extra.isStopAlert),
    at: Date.now()
  });
  if (room.chat.length > 60) room.chat.splice(0, room.chat.length - 60);
}

function automaticInvalidReason(room, player, category) {
  const value = String(player.answers[category] ?? '').trim();
  if (!value) return 'Sem resposta';
  if (!startsWithLetter(value, room.letter)) return 'Não começa com a letra sorteada';
  if (!room.settings.compoundWords && /[\s-]/.test(value)) return 'Nomes compostos não são permitidos';
  if (room.settings.noRepeatWords) {
    const normalized = normalizeWord(value);
    const repeatedInOtherCategory = room.settings.categories.some(otherCategory =>
      otherCategory !== category && normalizeWord(player.answers[otherCategory]) === normalized &&
      String(player.answers[otherCategory] ?? '').trim()
    );
    if (repeatedInOtherCategory) return 'Palavra repetida em outra categoria';
  }
  if (room.settings.gameMode === 'sobrecarga' && room.mutator) {
    const overdriveReason = getOverdriveInvalidReason(room.mutator, value);
    if (overdriveReason) return overdriveReason;
  }
  return null;
}

function roomSnapshot(room, viewerId) {
  const viewer = getPlayer(room, viewerId);
  const revealAnswers = ['review', 'results', 'finished'].includes(room.phase);
  const players = room.players.map(player => ({
    id: player.id,
    name: player.name,
    avatar: player.avatar,
    score: player.score,
    isHost: player.id === room.hostId,
    connected: player.connected !== false,
    filledCount: Object.values(player.answers).filter(value => String(value).trim()).length,
    answers: revealAnswers || player.id === viewerId ? { ...player.answers } : undefined
  }));

  let answerCards = [];
  if (revealAnswers) {
    answerCards = room.players.flatMap(player => room.settings.categories.map(category => {
      const value = String(player.answers[category] ?? '').trim();
      const votes = room.phase === 'results' || room.phase === 'finished'
        ? (room.lastRound?.votes?.[player.id]?.[category] ?? {})
        : (room.votes?.[player.id]?.[category] ?? {});
      const invalidReason = automaticInvalidReason(room, player, category);
      return {
        playerId: player.id,
        playerName: player.name,
        avatar: player.avatar,
        category,
        value,
        structuralValid: !invalidReason,
        invalidReason,
        isGolden: Boolean(room.settings.gameMode === 'sobrecarga' && room.goldenCategory === category),
        validVotes: Object.values(votes).filter(Boolean).length,
        invalidVotes: Object.values(votes).filter(vote => vote === false).length,
        myVote: votes[viewerId] ?? null
      };
    }));
  }

  const effectiveMaxPlayers = Math.max(2, Math.min(MAX_PLAYERS, Number(room.settings.maxPlayers) || 10));
  const sharedReviewProgress = room.phase === 'review'
    ? snapshotSharedReviewProgress(room.reviewProgress)
    : null;

  return {
    serverTime: Date.now(),
    roomId: room.id,
    code: room.code,
    gameId: room.gameId,
    phase: room.phase,
    hostId: room.hostId,
    isHost: Boolean(viewer && viewer.id === room.hostId),
    hostConnected: Boolean(room.players.find(player => player.id === room.hostId)?.connected),
    connectedPlayers: room.players.filter(player => player.connected !== false).length,
    me: viewer ? { id: viewer.id, name: viewer.name, avatar: viewer.avatar } : null,
    players,
    settings: {
      ...room.settings,
      gameMode: room.settings.gameMode || 'classico',
      maxPlayers: effectiveMaxPlayers,
      categories: [...room.settings.categories],
      lobbyCategoryCount: (room.lobbyCategories || room.settings.categories).length,
      allowedLetters: Array.isArray(room.settings.allowedLetters) && room.settings.allowedLetters.length
        ? [...room.settings.allowedLetters]
        : [...DEFAULT_ALLOWED_LETTERS]
    },
    round: room.round,
    letter: room.letter,
    goldenCategory: room.settings.gameMode === 'sobrecarga' ? room.goldenCategory : null,
    mutator: room.settings.gameMode === 'sobrecarga' ? room.mutator : null,
    panicActive: Boolean(room.panicActive),
    panicEndsAt: room.panicActive ? room.panicEndsAt : null,
    panicTriggeredBy: room.panicActive ? room.panicTriggeredBy : null,
    roundEndsAt: room.roundEndsAt,
    answerSyncGraceUntil: room.answerSyncGraceUntil,
    reviewEndsAt: room.phase === 'review' ? sharedReviewProgress?.endsAt ?? null : null,
    reviewStartedAt: room.phase === 'review' ? sharedReviewProgress?.startedAt ?? null : null,
    reviewCategoryIndex: room.phase === 'review' ? sharedReviewProgress?.currentIndex ?? 0 : null,
    reviewDuration: room.reviewCategoryDuration || room.reviewDuration,
    reviewCategoryDuration: room.reviewCategoryDuration || room.reviewDuration,
    reviewProgress: sharedReviewProgress,
    reviewReadyPlayerIds: sharedReviewProgress?.readyPlayerIds ?? [],
    chat: room.chat,
    answerCards,
    lastRound: room.lastRound,
    finalRanking: room.finalRanking,
    matchAwards: room.matchAwards || [],
    stoppedBy: room.stoppedBy,
    maxPlayers: effectiveMaxPlayers
  };
}

function broadcastRoom(room, excludeId = null) {
  for (const player of room.players) {
    if (player.id === excludeId) continue;
    io.to(player.id).emit('roomState', roomSnapshot(room, player.id));
  }
}

function clearRoomTimer(room) {
  if (room.timer) clearTimeout(room.timer);
  room.timer = null;
}

function scheduleSharedReviewTimer(room) {
  if (room.phase !== 'review' || !room.reviewProgress || room.reviewProgress.completed) return;
  clearRoomTimer(room);
  const expectedIndex = room.reviewProgress.currentIndex;
  const expectedEndsAt = room.reviewProgress.endsAt;
  const delay = Math.max(0, Number(expectedEndsAt) - Date.now());
  room.timer = setTimeout(() => advanceSharedReviewCategory(room, expectedIndex, expectedEndsAt), delay);
  room.timer.unref?.();
}

function advanceSharedReviewCategory(room, expectedIndex, expectedEndsAt) {
  if (room.phase !== 'review' || !room.reviewProgress) return false;
  if (room.reviewProgress.currentIndex !== expectedIndex || room.reviewProgress.endsAt !== expectedEndsAt) return false;

  const transition = advanceSharedReviewProgress(room.reviewProgress, Date.now(), { force: true });
  if (transition.status === 'waiting') {
    scheduleSharedReviewTimer(room);
    return false;
  }
  if (transition.status === 'finished' || transition.status === 'completed') {
    finishRound(room);
    return true;
  }

  room.reviewEndsAt = room.reviewProgress.endsAt;
  addChat(room, `Tempo encerrado! Próximo tema: ${transition.category}.`, true);
  broadcastRoom(room);
  scheduleSharedReviewTimer(room);
  return true;
}

function finishRound(room) {
  if (room.phase !== 'review') return;
  clearRoomTimer(room);
  room.lastRound = evaluateRound(room);
  room.phase = 'results';
  room.reviewEndsAt = null;
  room.reviewProgress = null;
  room.panicActive = false;
  room.panicEndsAt = null;
  addChat(room, `Pontuação da rodada ${room.round} calculada.`, true);
  broadcastRoom(room);
}

function getReviewEligiblePlayers(room) {
  return room.players.filter(player => player.connected !== false);
}

function playerHasReviewedCurrentCategory(room, player) {
  if (!room?.reviewProgress || !player) return false;
  const category = room.settings.categories[room.reviewProgress.currentIndex];
  if (!category) return false;
  const cards = room.players.filter(owner => owner.id !== player.id && String(owner.answers?.[category] ?? '').trim());
  return cards.every(owner => Object.prototype.hasOwnProperty.call(room.votes?.[owner.id]?.[category] ?? {}, player.id));
}

function tryAdvanceSharedReviewWhenReady(room) {
  if (room.phase !== 'review' || !room.reviewProgress || room.reviewProgress.completed) return false;
  const eligible = getReviewEligiblePlayers(room);
  const ready = new Set(room.reviewProgress.readyPlayerIds || []);
  if (!eligible.length || eligible.some(player => !ready.has(player.id))) return false;

  const expectedIndex = room.reviewProgress.currentIndex;
  const expectedEndsAt = room.reviewProgress.endsAt;
  const transition = advanceSharedReviewProgress(room.reviewProgress, Date.now(), { force: true });
  if (transition.status === 'finished' || transition.status === 'completed') {
    finishRound(room);
    return true;
  }
  room.reviewEndsAt = room.reviewProgress.endsAt;
  addChat(room, `Todos concluíram o tema! Próximo tema: ${transition.category}.`, true);
  broadcastRoom(room);
  scheduleSharedReviewTimer(room);
  return expectedIndex !== room.reviewProgress.currentIndex || expectedEndsAt !== room.reviewProgress.endsAt;
}

function categoryIsCurrentForReview(room, category) {
  return room.phase === 'review' &&
    room.reviewProgress &&
    room.settings.categories[room.reviewProgress.currentIndex] === category;
}

function expireSharedReviewCategoryIfNeeded(room) {
  if (room.phase !== 'review' || !room.reviewProgress) return false;
  if (Date.now() < Number(room.reviewProgress.endsAt)) return false;
  advanceSharedReviewCategory(room, room.reviewProgress.currentIndex, room.reviewProgress.endsAt);
  return true;
}

function getRoomLetterPool(room) {
  if (Array.isArray(room.settings.allowedLetters) && room.settings.allowedLetters.length > 0) {
    const valid = room.settings.allowedLetters.filter(l => ALPHABET.includes(l));
    if (valid.length > 0) return valid;
  }
  return ALPHABET.filter(letter => room.settings.includeRareLetters || !RARE_LETTERS.has(letter));
}

function drawLetter(room) {
  if (!room.letterQueue.length) {
    const letters = getRoomLetterPool(room);
    room.letterQueue = shuffle(letters);
  }
  return room.letterQueue.pop();
}

function drawMatchCategories(room) {
  const pool = Array.isArray(room.lobbyCategories) && room.lobbyCategories.length >= 3
    ? [...room.lobbyCategories]
    : [...room.settings.categories];
  room.lobbyCategories = [...pool];
  if (pool.length > MAX_MATCH_CATEGORIES) {
    room.settings.categories = shuffle(pool).slice(0, MAX_MATCH_CATEGORIES);
    addChat(room, `Sorteados ${MAX_MATCH_CATEGORIES} temas entre os ${pool.length} escolhidos pelo anfitrião!`, true);
  } else {
    room.settings.categories = [...pool];
  }
}

function cryptoRng() {
  return randomInt(0, 1_000_000) / 1_000_000;
}

function startRound(room) {
  clearRoomTimer(room);
  room.reviewProgress = null;
  room.round += 1;
  room.phase = 'playing';
  room.letter = drawLetter(room);
  room.roundEndsAt = Date.now() + room.settings.duration * 1000;
  room.answerSyncGraceUntil = 0;
  room.reviewEndsAt = null;
  room.lastRound = null;
  room.stoppedBy = null;
  room.panicActive = false;
  room.panicEndsAt = null;
  room.panicTriggeredBy = null;
  room.votes = {};

  if (room.settings.gameMode === 'sobrecarga') {
    room.goldenCategory = pickGoldenCategory(room.settings.categories, room.lastGoldenCategory, cryptoRng);
    room.lastGoldenCategory = room.goldenCategory;
    room.mutator = pickRoundMutator(room.letter, room.lastMutatorId, cryptoRng);
    room.lastMutatorId = room.mutator?.id || null;
  } else {
    room.goldenCategory = null;
    room.mutator = null;
  }

  for (const player of room.players) {
    player.answers = {};
    ensurePlayerStats(room, player.id);
  }

  if (room.settings.gameMode === 'sobrecarga' && room.mutator) {
    addChat(
      room,
      `Rodada ${room.round} (Sobrecarga)! Letra ${room.letter} · Dourada 2x: ${room.goldenCategory} · Mutador: ${room.mutator.name}.`,
      true
    );
  } else {
    addChat(room, `Rodada ${room.round} começou! A letra é ${room.letter}.`, true);
  }

  // A half-second grace lets the last debounced input batch reach the server at zero.
  room.timer = setTimeout(() => endRound(room, 'tempo'), room.settings.duration * 1000 + 500);
  room.timer.unref?.();
  broadcastRoom(room);
  broadcastPublicRooms();
}

function initializeDefaultReviewVotes(room) {
  room.votes = {};
  for (const owner of room.players) {
    room.votes[owner.id] = {};
    for (const category of room.settings.categories) {
      room.votes[owner.id][category] = {};
      const value = String(owner.answers[category] ?? '').trim();
      if (!value) continue;
      const defaultValid = !automaticInvalidReason(room, owner, category);
      for (const voter of room.players) {
        if (voter.id === owner.id) continue;
        room.votes[owner.id][category][voter.id] = defaultValid;
      }
    }
  }
}

function syncDefaultReviewVotesForPlayer(room, owner) {
  room.votes ??= {};
  room.votes[owner.id] ??= {};
  for (const category of room.settings.categories) {
    const value = String(owner.answers[category] ?? '').trim();
    const existingVotes = room.votes[owner.id][category] ?? {};
    if (!value) {
      room.votes[owner.id][category] = {};
      continue;
    }
    const defaultValid = !automaticInvalidReason(room, owner, category);
    room.votes[owner.id][category] = { ...existingVotes };
    for (const voter of room.players) {
      if (voter.id === owner.id) continue;
      if (!Object.prototype.hasOwnProperty.call(room.votes[owner.id][category], voter.id)) {
        room.votes[owner.id][category][voter.id] = defaultValid;
      }
    }
  }
}

function endRound(room, reason = 'stop', stopperPlayer = null) {
  if (room.phase !== 'playing') return;
  const wasPanic = Boolean(room.panicActive);
  clearRoomTimer(room);
  room.phase = 'review';
  room.roundEndsAt = null;
  room.panicActive = false;
  room.panicEndsAt = null;
  // On timeout or post-STOP panic end, accept a short network grace for the final debounced answer batch.
  room.answerSyncGraceUntil = (reason === 'tempo' || wasPanic) ? Date.now() + 1500 : 0;
  const connectedCount = Math.max(2, room.players.filter(player => player.connected !== false).length);
  room.reviewCategoryDuration = getReviewCategoryDuration(connectedCount);
  room.reviewDuration = room.reviewCategoryDuration;
  room.reviewProgress = createSharedReviewProgress(room.settings.categories, room.reviewCategoryDuration);
  room.reviewEndsAt = room.reviewProgress.endsAt;
  initializeDefaultReviewVotes(room);
  scheduleSharedReviewTimer(room);

  const effectiveStopper = stopperPlayer || room.panicTriggeredBy || null;
  if (reason === 'stop' && effectiveStopper) {
    room.stoppedBy = { id: effectiveStopper.id, name: effectiveStopper.name, avatar: effectiveStopper.avatar };
    if (!wasPanic) {
      const stats = ensurePlayerStats(room, effectiveStopper.id);
      stats.stops += 1;
    }
    addChat(room, `${effectiveStopper.name} gritou STOP!`, true, effectiveStopper, { isStopAlert: true });
  } else {
    room.stoppedBy = null;
    addChat(room, reason === 'tempo' ? 'O tempo acabou! Hora de conferir as respostas.' : 'STOP! Rodada encerrada. Hora de conferir as respostas.', true);
  }
  room.panicTriggeredBy = null;
  broadcastRoom(room);
}

function evaluateRound(room) {
  const isOverdrive = room.settings.gameMode === 'sobrecarga';
  const invalidByRule = new Set();
  for (const player of room.players) {
    for (const category of room.settings.categories) {
      if (automaticInvalidReason(room, player, category)) {
        invalidByRule.add(`${player.id}::${category}`);
      }
    }
  }

  const results = [];
  const voteSnapshot = {};
  for (const player of room.players) {
    const cells = {};
    let positivePoints = 0;
    let penaltyTotal = 0;
    let goldenBonusTotal = 0;
    let longWordBonusTotal = 0;
    let uniqueCount = 0;
    let approvedCount = 0;

    for (const category of room.settings.categories) {
      const value = String(player.answers[category] ?? '').trim();
      const key = `${player.id}::${category}`;
      const normalized = normalizeWord(value);
      const votes = room.votes?.[player.id]?.[category] ?? {};
      const invalidVotes = Object.values(votes).filter(vote => vote === false).length;
      const validVotes = Object.values(votes).filter(Boolean).length;
      let basePoints = 0;
      let status = 'blank';

      if (value) {
        if (invalidByRule.has(key)) {
          status = 'invalid';
        } else if (invalidVotes > validVotes) {
          status = 'rejected';
        } else {
          const matches = room.players.filter(other => normalizeWord(other.answers[category]) === normalized &&
            !invalidByRule.has(`${other.id}::${category}`) && String(other.answers[category] ?? '').trim() &&
            !(Object.values(room.votes?.[other.id]?.[category] ?? {}).filter(vote => vote === false).length >
              Object.values(room.votes?.[other.id]?.[category] ?? {}).filter(Boolean).length));
          basePoints = matches.length > 1 ? 5 : 10;
          status = matches.length > 1 ? 'repeated' : 'valid';
          approvedCount += 1;
          if (status === 'valid') uniqueCount += 1;
        }
      }

      let points = basePoints;
      let isGolden = false;
      let goldenBonus = 0;
      let longWordBonus = 0;
      let penalty = 0;

      if (isOverdrive) {
        const overdriveCell = computeOverdriveAnswerScore({
          basePoints,
          status,
          category,
          goldenCategory: room.goldenCategory,
          mutator: room.mutator,
          value
        });
        points = overdriveCell.points;
        isGolden = overdriveCell.isGolden;
        goldenBonus = overdriveCell.goldenBonus;
        longWordBonus = overdriveCell.longWordBonus;
        penalty = overdriveCell.penalty;
        goldenBonusTotal += goldenBonus;
        longWordBonusTotal += longWordBonus;
        penaltyTotal += penalty;
      }

      positivePoints += points;
      cells[category] = {
        value,
        points,
        basePoints,
        status,
        isGolden,
        goldenBonus,
        longWordBonus,
        penalty,
        validVotes,
        invalidVotes
      };
    }

    const stopPerfectBonus = isOverdrive &&
      room.stoppedBy?.id === player.id &&
      room.settings.categories.length > 0 &&
      approvedCount === room.settings.categories.length
      ? OVERDRIVE_STOP_PERFECT_BONUS
      : 0;

    const total = Math.max(0, positivePoints + stopPerfectBonus - penaltyTotal);
    player.score += total;

    const stats = ensurePlayerStats(room, player.id);
    stats.uniqueAnswers += uniqueCount;
    stats.bestRoundPoints = Math.max(stats.bestRoundPoints, total);
    stats.overdriveBonusPoints += goldenBonusTotal + longWordBonusTotal + stopPerfectBonus;

    results.push({
      id: player.id,
      name: player.name,
      avatar: player.avatar,
      roundPoints: total,
      totalScore: player.score,
      overdriveSummary: isOverdrive
        ? {
            stopPerfectBonus,
            goldenBonus: goldenBonusTotal,
            longWordBonus: longWordBonusTotal,
            penaltyTotal
          }
        : null,
      answers: cells
    });
  }

  for (const [playerId, categories] of Object.entries(room.votes ?? {})) {
    voteSnapshot[playerId] = {};
    for (const [category, votes] of Object.entries(categories)) voteSnapshot[playerId][category] = { ...votes };
  }
  results.sort((a, b) => b.roundPoints - a.roundPoints || b.totalScore - a.totalScore || a.name.localeCompare(b.name, 'pt-BR'));
  return {
    letter: room.letter,
    round: room.round,
    gameMode: room.settings.gameMode || 'classico',
    goldenCategory: isOverdrive ? room.goldenCategory : null,
    mutator: isOverdrive ? room.mutator : null,
    results,
    votes: voteSnapshot,
    completedAt: Date.now()
  };
}

function validateSettings(input, current, currentPlayersCount = 1) {
  const source = input && typeof input === 'object' ? input : {};
  const categories = Array.isArray(source.categories)
    ? source.categories.map(value => cleanText(value, 26)).filter(Boolean).slice(0, MAX_LOBBY_CATEGORIES)
    : current.categories;
  const uniqueCategories = [...new Map(categories.map(category => [category.toLocaleLowerCase('pt-BR'), category])).values()];

  let allowedLetters = Array.isArray(current.allowedLetters) && current.allowedLetters.length
    ? [...current.allowedLetters]
    : [...DEFAULT_ALLOWED_LETTERS];

  if (Array.isArray(source.allowedLetters)) {
    const cleanedLetters = [...new Set(
      source.allowedLetters
        .map(l => String(l ?? '').trim().toUpperCase())
        .filter(l => ALPHABET.includes(l))
    )];
    if (cleanedLetters.length >= 1) {
      allowedLetters = cleanedLetters;
    }
  } else if (source.includeRareLetters !== undefined) {
    const wantRare = Boolean(source.includeRareLetters);
    if (wantRare) {
      allowedLetters = [...new Set([...allowedLetters, 'K', 'W', 'Y'])];
    } else {
      const filtered = allowedLetters.filter(l => !RARE_LETTERS.has(l));
      if (filtered.length >= 1) allowedLetters = filtered;
    }
  }

  allowedLetters.sort((a, b) => a.localeCompare(b));
  const includeRareLetters = ['K', 'W', 'Y'].every(l => allowedLetters.includes(l));

  const requestedMaxPlayers = Number.parseInt(source.maxPlayers, 10) || current.maxPlayers || 10;
  const maxPlayers = Math.max(Math.max(2, currentPlayersCount), Math.min(MAX_PLAYERS, requestedMaxPlayers));

  const validStopModes = ['padrao', 'rigoroso', 'livre'];
  const stopMode = validStopModes.includes(source.stopMode) ? source.stopMode : (current.stopMode || 'padrao');
  const gameMode = GAME_MODES.includes(source.gameMode) ? source.gameMode : (current.gameMode || 'classico');

  let compoundWords = source.compoundWords === undefined ? current.compoundWords : Boolean(source.compoundWords);
  let noRepeatWords = source.noRepeatWords === undefined ? current.noRepeatWords : Boolean(source.noRepeatWords);
  if (source.stopMode && source.compoundWords === undefined && source.noRepeatWords === undefined) {
    if (stopMode === 'rigoroso') {
      compoundWords = false;
      noRepeatWords = true;
    } else if (stopMode === 'livre') {
      compoundWords = true;
      noRepeatWords = false;
    } else {
      compoundWords = true;
      noRepeatWords = true;
    }
  }

  return {
    gameMode,
    rounds: Math.max(1, Math.min(20, Number.parseInt(source.rounds, 10) || current.rounds)),
    duration: Math.max(30, Math.min(180, Number.parseInt(source.duration, 10) || current.duration)),
    maxPlayers,
    stopMode,
    categories: uniqueCategories.length >= 3 ? uniqueCategories : current.categories,
    allowedLetters,
    includeRareLetters,
    compoundWords,
    noRepeatWords
  };
}

function removePlayer(room, socketId) {
  const index = room.players.findIndex(player => player.id === socketId);
  if (index < 0) return;
  const [player] = room.players.splice(index, 1);
  if (player.disconnectTimer) clearTimeout(player.disconnectTimer);
  addChat(room, `${player.name} saiu da sala.`, true);
  if (room.hostId === socketId && room.players.length) {
    room.players.sort((a, b) => Number(b.connected !== false) - Number(a.connected !== false) || a.joinedAt - b.joinedAt);
    room.hostId = room.players[0].id;
    addChat(room, `${room.players[0].name} agora é o anfitrião.`, true);
  }
  if (!room.players.length) {
    clearRoomTimer(room);
    rooms.delete(room.code);
    broadcastPublicRooms();
    return;
  }
  if (room.reviewProgress?.readyPlayerIds) {
    room.reviewProgress.readyPlayerIds = room.reviewProgress.readyPlayerIds.filter(id => id !== socketId);
  }
  const advanced = tryAdvanceSharedReviewWhenReady(room);
  if (!advanced) broadcastRoom(room);
  broadcastPublicRooms();
}

function markPlayerDisconnected(room, socketId) {
  const player = getPlayer(room, socketId);
  if (!player) return;
  player.connected = false;
  addChat(room, `${player.name} perdeu a conexão. A vaga ficará reservada por 45 segundos.`, true);
  const advanced = tryAdvanceSharedReviewWhenReady(room);
  if (!advanced) broadcastRoom(room);
  broadcastPublicRooms();
  player.disconnectTimer = setTimeout(() => {
    const current = room.players.find(item => item.sessionToken === player.sessionToken);
    if (current && !current.connected) removePlayer(room, current.id);
  }, 45000);
  player.disconnectTimer.unref?.();
}

function migratePlayerIdentity(room, oldId, newId) {
  if (oldId === newId) return;
  if (room.hostId === oldId) room.hostId = newId;
  if (room.stoppedBy?.id === oldId) room.stoppedBy.id = newId;
  if (room.panicTriggeredBy?.id === oldId) room.panicTriggeredBy.id = newId;
  if (room.matchStats?.[oldId]) {
    room.matchStats[newId] = room.matchStats[oldId];
    delete room.matchStats[oldId];
  }
  if (room.votes?.[oldId]) {
    room.votes[newId] = room.votes[oldId];
    delete room.votes[oldId];
  }
  for (const byCategory of Object.values(room.votes ?? {})) {
    for (const votes of Object.values(byCategory ?? {})) {
      if (Object.prototype.hasOwnProperty.call(votes, oldId)) {
        votes[newId] = votes[oldId];
        delete votes[oldId];
      }
    }
  }
  if (room.lastRound?.votes?.[oldId]) {
    room.lastRound.votes[newId] = room.lastRound.votes[oldId];
    delete room.lastRound.votes[oldId];
  }
  for (const byCategory of Object.values(room.lastRound?.votes ?? {})) {
    for (const votes of Object.values(byCategory ?? {})) {
      if (Object.prototype.hasOwnProperty.call(votes, oldId)) {
        votes[newId] = votes[oldId];
        delete votes[oldId];
      }
    }
  }
  for (const entry of room.lastRound?.results ?? []) {
    if (entry.id === oldId) entry.id = newId;
  }
  if (room.reviewProgress?.readyPlayerIds) {
    room.reviewProgress.readyPlayerIds = room.reviewProgress.readyPlayerIds.map(id => id === oldId ? newId : id);
  }
  for (const entry of room.finalRanking ?? []) if (entry.id === oldId) entry.id = newId;
  for (const award of room.matchAwards ?? []) if (award.playerId === oldId) award.playerId = newId;
}

io.on('connection', socket => {
  socket.on('resumeRoom', (payload = {}, callback = () => {}) => {
    const code = cleanText(payload.code, ROOM_CODE_LENGTH).toUpperCase();
    const roomId = cleanText(payload.roomId, 64);
    const token = cleanText(payload.token, 80);
    const room = roomId ? findRoomById(roomId) : rooms.get(code);
    if (!room || !token) return callback({ ok: false, error: 'Não foi possível recuperar essa sala. Procure uma sala pública e entre novamente.' });
    const player = room.players.find(item => item.sessionToken === token);
    if (!player) return callback({ ok: false, error: 'Sua sessão não está mais na sala. Procure uma sala pública e entre novamente.' });
    const previousId = player.id;
    if (previousId !== socket.id) io.sockets.sockets.get(previousId)?.disconnect(true);
    if (player.disconnectTimer) clearTimeout(player.disconnectTimer);
    player.disconnectTimer = null;
    player.id = socket.id;
    player.connected = true;
    migratePlayerIdentity(room, previousId, socket.id);
    socket.join(room.code);
    addChat(room, `${player.name} voltou à sala.`, true);
    callback({ ok: true, code: room.code, roomId: room.id, token: player.sessionToken });
    broadcastRoom(room);
    broadcastPublicRooms();
  });

  socket.on('createRoom', (payload = {}, callback = () => {}) => {
    const name = cleanText(payload.name, 20);
    if (!name) return callback({ ok: false, error: 'Digite seu apelido para continuar.' });
    detachSocketFromOtherRooms(socket);
    const room = makeRoom(socket, name, cleanText(payload.avatar, 32));
    socket.join(room.code);
    callback({ ok: true, code: room.code, roomId: room.id, token: room.players[0].sessionToken });
    broadcastRoom(room);
    broadcastPublicRooms();
  });

  socket.on('joinRoom', (payload = {}, callback = () => {}) => {
    const code = cleanText(payload.code, ROOM_CODE_LENGTH).toUpperCase();
    const roomId = cleanText(payload.roomId, 64);
    const name = cleanText(payload.name, 20);
    const room = roomId ? findRoomById(roomId) : rooms.get(code);
    if (!name) return callback({ ok: false, error: 'Digite seu apelido para continuar.' });
    if (!room) return callback({ ok: false, error: 'Essa sala pública não está mais disponível.' });
    const roomMax = Math.max(2, Math.min(MAX_PLAYERS, Number(room.settings.maxPlayers) || 10));
    if (room.players.length >= roomMax) return callback({ ok: false, error: 'Essa sala já está cheia.' });
    if (room.phase !== 'lobby') return callback({ ok: false, error: 'Essa partida já começou. Entre em outra sala.' });
    detachSocketFromOtherRooms(socket, room.code);
    const player = makePlayer(socket.id, name, false, cleanText(payload.avatar, 32));
    room.players.push(player);
    ensurePlayerStats(room, player.id);
    socket.join(room.code);
    addChat(room, `${player.name} entrou na sala.`, true);
    callback({ ok: true, code: room.code, roomId: room.id, token: player.sessionToken });
    broadcastRoom(room);
    broadcastPublicRooms();
  });

  socket.on('updateSettings', (payload = {}, callback = () => {}) => {
    const room = rooms.get(cleanText(payload.code, ROOM_CODE_LENGTH).toUpperCase());
    if (!room) return callback({ ok: false, error: 'Sala não encontrada.' });
    if (room.hostId !== socket.id || !getPlayer(room, socket.id)?.connected) return callback({ ok: false, error: 'Somente o anfitrião conectado pode alterar as configurações.' });
    if (room.phase !== 'lobby') return callback({ ok: false, error: 'As configurações estão bloqueadas durante a partida.' });
    room.settings = validateSettings(payload.settings, room.settings, room.players.length);
    room.lobbyCategories = [...room.settings.categories];
    room.letterQueue = [];
    callback({ ok: true });
    broadcastRoom(room);
    broadcastPublicRooms();
  });

  socket.on('startGame', (payload = {}, callback = () => {}) => {
    const room = rooms.get(cleanText(payload.code, ROOM_CODE_LENGTH).toUpperCase());
    if (!room) return callback({ ok: false, error: 'Sala não encontrada.' });
    if (room.hostId !== socket.id || !getPlayer(room, socket.id)?.connected) return callback({ ok: false, error: 'Somente o anfitrião conectado pode iniciar.' });
    if (room.phase !== 'lobby') return callback({ ok: false, error: 'A partida já foi iniciada.' });
    if (room.players.filter(player => player.connected !== false).length < 2) return callback({ ok: false, error: 'É preciso ter pelo menos 2 jogadores conectados na sala.' });
    if (room.settings.categories.length < 3) return callback({ ok: false, error: 'Adicione pelo menos 3 categorias.' });
    if (getRoomLetterPool(room).length < 1) return callback({ ok: false, error: 'Selecione pelo menos 1 letra para o sorteio.' });
    room.gameId = randomUUID();
    room.round = 0;
    room.letterQueue = [];
    room.lastGoldenCategory = null;
    room.lastMutatorId = null;
    for (const player of room.players) player.score = 0;
    room.finalRanking = null;
    room.matchAwards = [];
    resetMatchStats(room);
    drawMatchCategories(room);
    callback({ ok: true });
    startRound(room);
  });

  socket.on('syncAnswers', (payload = {}, callback = () => {}) => {
    const room = rooms.get(cleanText(payload.code, ROOM_CODE_LENGTH).toUpperCase());
    const player = getPlayer(room, socket.id);
    if (!room || !player) return callback({ ok: false, error: 'Você não está nessa sala.' });
    const canSyncFinalBatch = room.phase === 'review' && Date.now() <= room.answerSyncGraceUntil && Number(payload.round) === room.round;
    if (room.phase !== 'playing' && !canSyncFinalBatch) return callback({ ok: false, error: 'A rodada já foi encerrada.' });
    if (payload.gameId && payload.gameId !== room.gameId) return callback({ ok: false, error: 'Essa resposta pertence a outra partida.' });
    if (payload.round !== undefined && Number(payload.round) !== room.round) return callback({ ok: false, error: 'Essa resposta pertence a outra rodada.' });
    const incoming = payload.answers && typeof payload.answers === 'object' ? payload.answers : {};
    for (const category of room.settings.categories) {
      if (Object.prototype.hasOwnProperty.call(incoming, category)) {
        player.answers[category] = cleanAnswerValue(incoming[category], 80);
      }
    }
    const filledCount = Object.values(player.answers).filter(value => String(value).trim()).length;
    callback({ ok: true, filledCount });
    if (canSyncFinalBatch) {
      syncDefaultReviewVotesForPlayer(room, player);
      broadcastRoom(room);
    } else {
      socket.to(room.code).emit('playerProgress', { code: room.code, playerId: player.id, filledCount });
    }
  });

  socket.on('updateAnswer', (payload = {}, callback = () => {}) => {
    const room = rooms.get(cleanText(payload.code, ROOM_CODE_LENGTH).toUpperCase());
    const player = getPlayer(room, socket.id);
    if (!room || !player) return callback({ ok: false, error: 'Você não está nessa sala.' });
    if (room.phase !== 'playing') return callback({ ok: false, error: 'A rodada já foi encerrada.' });
    const category = cleanText(payload.category, 26);
    if (!room.settings.categories.includes(category)) return callback({ ok: false, error: 'Categoria inválida.' });
    player.answers[category] = cleanAnswerValue(payload.value, 80);
    const filledCount = Object.values(player.answers).filter(value => String(value).trim()).length;
    callback({ ok: true, filledCount });
    socket.to(room.code).emit('playerProgress', { code: room.code, playerId: player.id, filledCount });
  });

  socket.on('stopRound', (payload = {}, callback = () => {}) => {
    const room = rooms.get(cleanText(payload.code, ROOM_CODE_LENGTH).toUpperCase());
    const player = getPlayer(room, socket.id);
    if (!room || !player) return callback({ ok: false, error: 'Você não está nessa sala.' });
    if (room.phase !== 'playing') return callback({ ok: false, error: 'A rodada já foi encerrada.' });
    if (room.panicActive) return callback({ ok: false, error: 'A contagem final de Pânico Pós-STOP já está ativa!' });

    const missingCategories = room.settings.categories.filter(category =>
      !String(player.answers[category] ?? '').trim()
    );
    if (missingCategories.length) {
      return callback({
        ok: false,
        error: `Complete todas as categorias antes de apertar STOP! (${missingCategories.length} faltando).`,
        missingCategories
      });
    }

    if (room.settings.gameMode === 'sobrecarga') {
      const panic = computePanicDeadline(room.roundEndsAt, Date.now(), OVERDRIVE_PANIC_SECONDS);
      if (panic.shouldTriggerPanic) {
        room.panicActive = true;
        room.panicEndsAt = panic.panicEndsAt;
        room.roundEndsAt = panic.panicEndsAt;
        room.panicTriggeredBy = { id: player.id, name: player.name, avatar: player.avatar };
        room.stoppedBy = { id: player.id, name: player.name, avatar: player.avatar };
        const stats = ensurePlayerStats(room, player.id);
        stats.stops += 1;
        clearRoomTimer(room);
        room.timer = setTimeout(() => {
          const currentStopper = getPlayer(room, room.panicTriggeredBy?.id) || room.panicTriggeredBy;
          endRound(room, 'stop', currentStopper);
        }, panic.remainingMs + 450);
        room.timer.unref?.();
        addChat(
          room,
          `PÂNICO PÓS-STOP! ${player.name} completou tudo — ${Math.ceil(panic.remainingMs / 1000)}s finais para salvar respostas!`,
          true,
          player
        );
        callback({ ok: true, panicActive: true, panicEndsAt: panic.panicEndsAt });
        broadcastRoom(room);
        return;
      }
    }

    callback({ ok: true });
    endRound(room, 'stop', player);
  });

  // Older browser tabs may still send these events. Shared review no longer
  // allows manual navigation or per-player completion.
  socket.on('changeReviewCategory', (_payload = {}, callback = () => {}) => {
    callback({ ok: false, error: 'Os temas avançam automaticamente para todos quando o tempo termina.' });
  });

  socket.on('castVote', (payload = {}, callback = () => {}) => {
    const room = rooms.get(cleanText(payload.code, ROOM_CODE_LENGTH).toUpperCase());
    const voter = getPlayer(room, socket.id);
    if (!room || !voter) return callback({ ok: false, error: 'Você não está nessa sala.' });
    if (room.phase !== 'review' || !room.reviewProgress) return callback({ ok: false, error: 'A votação não está aberta.' });

    if (expireSharedReviewCategoryIfNeeded(room)) {
      return callback({ ok: false, error: 'O tempo deste tema terminou. Todos avançaram para a próxima categoria.' });
    }

    const answerPlayerId = cleanText(payload.playerId, 80);
    const category = cleanText(payload.category, 26);
    const owner = getPlayer(room, answerPlayerId);
    if (!owner || owner.id === voter.id) return callback({ ok: false, error: 'Você não pode votar na própria resposta.' });
    if (!room.settings.categories.includes(category)) return callback({ ok: false, error: 'Categoria inválida.' });
    if (!categoryIsCurrentForReview(room, category)) {
      const activeCategory = room.settings.categories[room.reviewProgress.currentIndex];
      return callback({ ok: false, error: `A votação atual é do tema ${activeCategory}.` });
    }
    if (!String(owner.answers[category] ?? '').trim()) return callback({ ok: false, error: 'Não há resposta para avaliar.' });
    if (typeof payload.valid !== 'boolean') return callback({ ok: false, error: 'Voto inválido.' });
    room.votes ??= {};
    room.votes[owner.id] ??= {};
    room.votes[owner.id][category] ??= {};
    room.votes[owner.id][category][voter.id] = payload.valid;
    const votes = Object.values(room.votes[owner.id][category]);
    const voteUpdate = {
      code: room.code,
      playerId: owner.id,
      category,
      voterId: voter.id,
      valid: payload.valid,
      validVotes: votes.filter(Boolean).length,
      invalidVotes: votes.filter(value => value === false).length
    };
    callback({
      ok: true,
      validVotes: voteUpdate.validVotes,
      invalidVotes: voteUpdate.invalidVotes
    });
    io.to(room.code).emit('voteUpdate', voteUpdate);
  });

  socket.on('advanceReview', (payload = {}, callback = () => {}) => {
    const room = rooms.get(cleanText(payload.code, ROOM_CODE_LENGTH).toUpperCase());
    const voter = getPlayer(room, socket.id);
    if (!room || !voter) return callback({ ok: false, error: 'Você não está nessa sala.' });
    if (room.phase !== 'review' || !room.reviewProgress) return callback({ ok: false, error: 'A votação não está aberta.' });
    if (expireSharedReviewCategoryIfNeeded(room)) return callback({ ok: false, error: 'O tempo deste tema terminou. Todos avançaram para a próxima categoria.' });
    if (!playerHasReviewedCurrentCategory(room, voter)) return callback({ ok: false, error: 'Vote em todas as respostas antes de avançar.' });
    room.reviewProgress.readyPlayerIds ??= [];
    if (!room.reviewProgress.readyPlayerIds.includes(voter.id)) room.reviewProgress.readyPlayerIds.push(voter.id);
    const eligible = getReviewEligiblePlayers(room);
    const readyCount = room.reviewProgress.readyPlayerIds.filter(id => eligible.some(player => player.id === id)).length;
    const allReady = readyCount === eligible.length;
    callback({ ok: true, waiting: !allReady, readyCount, totalPlayers: eligible.length });
    if (allReady) {
      const advanced = tryAdvanceSharedReviewWhenReady(room);
      if (!advanced) broadcastRoom(room);
    } else {
      broadcastRoom(room);
    }
  });

  // Finalization is controlled exclusively by the room-wide timer.
  socket.on('finishReview', (_payload = {}, callback = () => {}) => {
    callback({ ok: false, error: 'A conferência termina automaticamente após o último tema.' });
  });

  socket.on('continueGame', (payload = {}, callback = () => {}) => {
    const room = rooms.get(cleanText(payload.code, ROOM_CODE_LENGTH).toUpperCase());
    if (!room || !getPlayer(room, socket.id)) return callback({ ok: false, error: 'Você não está nessa sala.' });
    if (room.hostId !== socket.id) return callback({ ok: false, error: 'Somente o anfitrião pode continuar.' });
    if (room.phase !== 'results') return callback({ ok: false, error: 'Aguarde o resultado da rodada.' });
    if (room.round >= room.settings.rounds) {
      room.phase = 'finished';
      room.finalRanking = [...room.players]
        .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'pt-BR'))
        .map((player, index) => ({ position: index + 1, id: player.id, name: player.name, avatar: player.avatar, score: player.score }));
      room.matchAwards = computeMatchAwards(room.players, room.matchStats, room.settings.gameMode || 'classico');
      addChat(room, 'Partida finalizada! Confira a classificação e os destaques.', true);
      broadcastRoom(room);
    } else {
      callback({ ok: true });
      startRound(room);
      return;
    }
    callback({ ok: true });
  });

  socket.on('newGame', (payload = {}, callback = () => {}) => {
    const room = rooms.get(cleanText(payload.code, ROOM_CODE_LENGTH).toUpperCase());
    if (!room || !getPlayer(room, socket.id)) return callback({ ok: false, error: 'Você não está nessa sala.' });
    if (room.hostId !== socket.id) return callback({ ok: false, error: 'Somente o anfitrião pode iniciar outra partida.' });
    if (room.phase !== 'finished') return callback({ ok: false, error: 'A partida ainda não terminou.' });
    if (room.players.filter(player => player.connected !== false).length < 2) return callback({ ok: false, error: 'São necessários pelo menos 2 jogadores conectados para jogar novamente.' });
    room.gameId = randomUUID();
    room.round = 0;
    room.letterQueue = [];
    room.lastGoldenCategory = null;
    room.lastMutatorId = null;
    room.finalRanking = null;
    room.matchAwards = [];
    room.lastRound = null;
    for (const player of room.players) player.score = 0;
    resetMatchStats(room);
    drawMatchCategories(room);
    callback({ ok: true });
    startRound(room);
  });

  socket.on('returnToLobby', (payload = {}, callback = () => {}) => {
    const room = rooms.get(cleanText(payload.code, ROOM_CODE_LENGTH).toUpperCase());
    if (!room || !getPlayer(room, socket.id)) return callback({ ok: false, error: 'Você não está nessa sala.' });
    if (room.hostId !== socket.id) return callback({ ok: false, error: 'Somente o anfitrião pode voltar ao lobby.' });
    if (room.phase !== 'finished') return callback({ ok: false, error: 'Só é possível voltar ao lobby após o término da partida.' });
    clearRoomTimer(room);
    room.phase = 'lobby';
    room.round = 0;
    room.letter = null;
    room.letterQueue = [];
    room.roundEndsAt = null;
    room.reviewEndsAt = null;
    room.reviewProgress = null;
    room.goldenCategory = null;
    room.mutator = null;
    room.panicActive = false;
    room.panicEndsAt = null;
    room.panicTriggeredBy = null;
    room.stoppedBy = null;
    room.lastRound = null;
    room.finalRanking = null;
    room.matchAwards = [];
    room.votes = {};
    if (Array.isArray(room.lobbyCategories) && room.lobbyCategories.length >= 3) {
      room.settings.categories = [...room.lobbyCategories];
    }
    for (const player of room.players) {
      player.score = 0;
      player.answers = {};
    }
    resetMatchStats(room);
    addChat(room, 'A sala voltou para o lobby de configurações.', true);
    callback({ ok: true });
    broadcastRoom(room);
    broadcastPublicRooms();
  });

  socket.on('chatMessage', (payload = {}, callback = () => {}) => {
    const room = rooms.get(cleanText(payload.code, ROOM_CODE_LENGTH).toUpperCase());
    const player = getPlayer(room, socket.id);
    const message = cleanText(payload.message, 240);
    if (!room || !player) return callback({ ok: false, error: 'Você não está nessa sala.' });
    if (!message) return callback({ ok: false, error: 'Digite uma mensagem.' });
    addChat(room, message, false, player);
    callback({ ok: true });
    io.to(room.code).emit('newChatMessage', room.chat[room.chat.length - 1]);
  });

  socket.on('leaveRoom', (payload = {}) => {
    const code = cleanText(payload.code, ROOM_CODE_LENGTH).toUpperCase();
    const room = rooms.get(code);
    if (!room) return;
    socket.leave(code);
    removePlayer(room, socket.id);
  });

  socket.on('disconnect', () => {
    for (const room of rooms.values()) {
      if (getPlayer(room, socket.id)) {
        markPlayerDisconnected(room, socket.id);
        break;
      }
    }
  });
});

// Escuta explicitamente em todas as interfaces IPv4.
// Isso mantém o loopback (127.0.0.1) e permite que outros dispositivos
// alcancem o mesmo servidor pelo IP LAN do computador anfitrião.
httpServer.on('error', error => {
  if (error.code === 'EADDRINUSE') {
    console.error(`\nA porta ${PORT} já está em uso. Feche outra instância do StoopON! ou defina PORT=3001 e tente novamente.\n`);
  } else if (error.code === 'EACCES') {
    console.error(`\nO sistema não permitiu abrir a porta ${PORT}. Escolha outra porta acima de 1024.\n`);
  } else {
    console.error('Não foi possível iniciar o servidor StoopON!:', error);
  }
  process.exitCode = 1;
});

httpServer.listen(PORT, '0.0.0.0', () => {
  const addressInfo = httpServer.address();
  const activePort = typeof addressInfo === 'object' && addressInfo ? addressInfo.port : PORT;
  console.log(`\nStoopON! v${APP_VERSION} iniciado com sucesso.`);
  console.log(`Acesso neste computador: http://127.0.0.1:${activePort}`);
  console.log(`Verificação do servidor: http://127.0.0.1:${activePort}/health`);
  const lanAddresses = getLanAddresses();
  if (lanAddresses.length) {
    console.log('Endereços para outros dispositivos da rede local:');
    for (const address of lanAddresses) console.log(`  http://${address}:${activePort}`);
  } else {
    console.log('Nenhum endereço IPv4 LAN foi detectado; verifique sua conexão de rede.');
  }
  console.log('Mantenha esta janela aberta durante a partida.\n');
});
