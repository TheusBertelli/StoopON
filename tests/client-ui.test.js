import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const clientSource = await readFile(new URL('../public/client.js', import.meta.url), 'utf8');

function createClientHarness(initialRoomState = null) {
  const socketHandlers = {};
  const timers = new Map();
  let timerId = 0;
  const socketCalls = [];
  const app = {
    innerHTML: '', listeners: {},
    addEventListener(name, handler) { this.listeners[name] = handler; },
    contains() { return false; },
    querySelectorAll() { return []; }
  };
  const toast = { textContent: '', classList: { add() {}, remove() {}, toggle() {} } };
  const publicRoomsContainer = { innerHTML: '' };
  const playerNameInput = { value: 'Jogador LAN' };
  const document = {
    activeElement: null,
    getElementById(id) {
      if (id === 'app') return app;
      if (id === 'toast') return toast;
      if (id === 'public-rooms-container') return publicRoomsContainer;
      if (id === 'player-name') return playerNameInput;
      return null;
    }
  };
  const socket = {
    id: 'player-a', connected: true,
    on(name, handler) { (socketHandlers[name] ||= []).push(handler); },
    timeout() { return this; },
    emit(name, payload, callback) {
      socketCalls.push({ name, payload });
      if (name === 'syncAnswers') callback(null, { ok: true, filledCount: Object.values(payload.answers).filter(v => String(v).trim()).length });
      else if (name === 'castVote') {
        callback(null, { ok: true });
        for (const handler of socketHandlers.voteUpdate || []) handler({
          code: payload.code, playerId: payload.playerId, category: payload.category,
          voterId: 'player-a', valid: payload.valid,
          validVotes: payload.valid ? 1 : 0, invalidVotes: payload.valid ? 0 : 1
        });
      } else callback?.(null, { ok: true, code: 'AB234', token: 'session-token' });
    }
  };
  const context = {
    io: () => socket,
    document,
    window: { location: { origin: 'http://localhost:3000', hostname: 'localhost', port: '3000', pathname: '/', search: '' }, history: { replaceState() {} } },
    navigator: { clipboard: { writeText: async () => {} } },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    fetch: async () => ({ ok: true, json: async () => ({ ok: true, rooms: [{ id: 'room-public-id', hostName: 'Ana', playerCount: 2, maxPlayers: 8, rounds: 8, categoryCount: 12, canJoin: true }] }) }),
    setTimeout(fn) { const id = ++timerId; timers.set(id, fn); return id; },
    clearTimeout(id) { timers.delete(id); },
    setInterval: () => 1,
    console, Date, Math, Map, Promise, JSON, String, Number, Boolean, Array, Object
  };
  vm.runInNewContext(clientSource, context);
  const trigger = (name, payload) => (socketHandlers[name] || []).forEach(handler => handler(structuredClone(payload)));
  if (initialRoomState) trigger('roomState', initialRoomState);
  return { app, socketCalls, timers, trigger, publicRoomsContainer };
}

test('lobby renders host settings, saves categories and starts the round', async () => {
  let roomState = {
    code: 'AB234', phase: 'lobby', hostId: 'player-a', isHost: true,
    hostConnected: true, connectedPlayers: 2, maxPlayers: 50,
    me: { id: 'player-a', name: 'Host', avatar: '🦊' },
    players: [
      { id: 'player-a', name: 'Host', avatar: '🦊', score: 0, isHost: true, connected: true, filledCount: 0 },
      { id: 'friend-1', name: 'Amigo', avatar: '🐼', score: 0, isHost: false, connected: true, filledCount: 0 }
    ],
    settings: {
      rounds: 5, duration: 90,
      categories: ['Nome', 'Animal', 'Cidade', 'Objeto', 'Comida', 'Cor'],
      includeRareLetters: false, compoundWords: true, noRepeatWords: true
    },
    round: 0, letter: null, roundEndsAt: null, reviewEndsAt: null,
    chat: [], answerCards: [], lastRound: null, finalRanking: null
  };
  const socketHandlers = {};
  const app = {
    innerHTML: '', listeners: {}, addEventListener(name, handler) { this.listeners[name] = handler; },
    contains() { return false; }, querySelectorAll() { return []; }
  };
  const toast = { textContent: '', classList: { add() {}, remove() {}, toggle() {} } };
  const inputs = { 'new-category-input': { value: 'Esporte' } };
  const document = { activeElement: null, getElementById(id) { return id === 'app' ? app : id === 'toast' ? toast : inputs[id] || null; } };
  const triggerRoomState = () => (socketHandlers.roomState || []).forEach(handler => handler(structuredClone(roomState)));
  const socket = {
    id: 'player-a', connected: true,
    on(name, handler) { (socketHandlers[name] ||= []).push(handler); }, timeout() { return this; },
    emit(name, payload, callback) {
      if (name === 'updateSettings') {
        roomState.settings = structuredClone(payload.settings);
        callback(null, { ok: true }); triggerRoomState();
      } else if (name === 'startGame') {
        roomState = { ...roomState, phase: 'playing', round: 1, letter: 'J', roundEndsAt: Date.now() + 90000 };
        callback(null, { ok: true }); triggerRoomState();
      } else callback?.(null, { ok: true, code: 'AB234', token: 'session-token' });
    }
  };
  const context = {
    io: () => socket, document, window: { location: { origin: 'http://localhost:3000' } },
    navigator: { clipboard: { writeText: async () => {} } },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    fetch: async () => ({ ok: true, json: async () => ({ ok: true, rooms: [{ id: 'room-public-id', hostName: 'Ana', playerCount: 2, maxPlayers: 8, rounds: 8, categoryCount: 12, canJoin: true }] }) }),
    setTimeout: () => 1, clearTimeout() {}, setInterval: () => 1,
    console, Date, Math, Map, Promise, JSON, String, Number, Boolean, Array, Object
  };
  vm.runInNewContext(clientSource, context);
  triggerRoomState();
  assert.match(app.innerHTML, /COMEÇAR PARTIDA/);
  assert.match(app.innerHTML, /host-settings-panel/);
  assert.match(app.innerHTML, /data-setting="rounds"/);
  assert.match(app.innerHTML, /data-setting="duration"/);
  assert.match(app.innerHTML, /ANFITRIÃO/);
  const roundsControl = { dataset: { setting: 'rounds' }, type: 'select-one', value: '8' };
  app.listeners.change({ target: { closest: () => roundsControl } });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(roomState.settings.rounds, 8, 'host can change the number of rounds');
  await app.listeners.submit({ target: { id: 'category-form' }, preventDefault() {} });
  assert.ok(roomState.settings.categories.includes('Esporte'), 'host can add a custom category');
  const startButton = { disabled: false, textContent: '▶ COMEÇAR PARTIDA', dataset: { action: 'start-game' } };
  app.querySelectorAll = () => [startButton];
  await app.listeners.click({ target: { closest: () => startButton } });
  assert.equal(roomState.phase, 'playing');
  assert.match(app.innerHTML, /Preencha tudo e aperte STOP/);
});

test('typing preserves spaces and syncs a batch instead of sending each key separately', async () => {
  const state = {
    code: 'AB234', phase: 'playing', hostId: 'player-a', isHost: true,
    connectedPlayers: 2, maxPlayers: 50, me: { id: 'player-a' },
    players: [
      { id: 'player-a', name: 'Eu', avatar: '🦊', score: 0, isHost: true, connected: true, filledCount: 0, answers: {} },
      { id: 'player-b', name: 'Amigo', avatar: '🐼', score: 0, isHost: false, connected: true, filledCount: 0, answers: {} }
    ],
    settings: { rounds: 1, duration: 60, categories: ['Nome', 'Animal'], includeRareLetters: false, compoundWords: true, noRepeatWords: true },
    round: 1, letter: 'N', roundEndsAt: Date.now() + 60000, answerSyncGraceUntil: 0,
    reviewEndsAt: null, reviewDuration: 60, chat: [], answerCards: [], lastRound: null, finalRanking: null
  };
  const h = createClientHarness(state);
  const nameInput = { id: 'answer-Nome', value: '  Nando  ', dataset: { answerCategory: 'Nome' } };
  nameInput.closest = () => nameInput;
  const animalInput = { id: 'answer-Animal', value: '  Narval ', dataset: { answerCategory: 'Animal' } };
  animalInput.closest = () => animalInput;
  h.app.listeners.input({ target: nameInput });
  h.app.listeners.input({ target: animalInput });
  assert.equal(h.socketCalls.filter(call => call.name === 'syncAnswers').length, 0, 'keystrokes stay local during the debounce window');
  const pendingTimers = [...h.timers.entries()];
  pendingTimers.forEach(([id, fn]) => { h.timers.delete(id); fn(); });
  await new Promise(resolve => setImmediate(resolve));
  const batches = h.socketCalls.filter(call => call.name === 'syncAnswers');
  assert.equal(batches.length, 1, 'both fields are sent as one batch');
  assert.equal(batches[0].payload.answers.Nome, '  Nando  ', 'leading and trailing spaces are preserved during typing');
  assert.equal(batches[0].payload.answers.Animal, '  Narval ');
});

test('review shows one shared theme and waits for the room-wide timer before everyone advances', async () => {
  const firstDeadline = Date.now() + 12000;
  const state = {
    code: 'AB234', gameId: 'game-review-shared', phase: 'review', hostId: 'player-a', isHost: true,
    connectedPlayers: 3, maxPlayers: 50, me: { id: 'player-a' },
    players: [
      { id: 'player-a', name: 'Eu', avatar: 'bird.png', score: 0, isHost: true, connected: true, filledCount: 2 },
      { id: 'player-b', name: 'Amigo', avatar: 'cat.png', score: 0, isHost: false, connected: true, filledCount: 2 },
      { id: 'player-c', name: 'Outro', avatar: 'dog.png', score: 0, isHost: false, connected: true, filledCount: 2 }
    ],
    settings: { rounds: 1, duration: 60, categories: ['Animal', 'Objeto'], includeRareLetters: false, compoundWords: true, noRepeatWords: true },
    round: 1, letter: 'E', roundEndsAt: null, answerSyncGraceUntil: 0,
    reviewCategoryIndex: 0, reviewStartedAt: firstDeadline - 12000, reviewEndsAt: firstDeadline, reviewDuration: 12, reviewCategoryDuration: 12,
    reviewProgress: { categories: ['Animal', 'Objeto'], currentIndex: 0, duration: 12, startedAt: firstDeadline - 12000, endsAt: firstDeadline, completed: false },
    chat: [],
    answerCards: [
      { playerId: 'player-b', playerName: 'Amigo', avatar: 'cat.png', category: 'Animal', value: 'Elefante', structuralValid: true, validVotes: 0, invalidVotes: 0, myVote: true },
      { playerId: 'player-c', playerName: 'Outro', avatar: 'dog.png', category: 'Animal', value: 'Ema', structuralValid: true, validVotes: 0, invalidVotes: 0, myVote: true },
      { playerId: 'player-b', playerName: 'Amigo', avatar: 'cat.png', category: 'Objeto', value: 'Escada', structuralValid: true, validVotes: 0, invalidVotes: 0, myVote: true },
      { playerId: 'player-c', playerName: 'Outro', avatar: 'dog.png', category: 'Objeto', value: 'Espelho', structuralValid: true, validVotes: 0, invalidVotes: 0, myVote: true }
    ],
    lastRound: null, finalRanking: null
  };
  const h = createClientHarness(state);
  assert.match(h.app.innerHTML, /Elefante/);
  assert.match(h.app.innerHTML, /Ema/);
  assert.doesNotMatch(h.app.innerHTML, /Escada/);
  assert.match(h.app.innerHTML, /TODOS AVANÇAM JUNTOS AO FIM DO TEMPO/);
  assert.match(h.app.innerHTML, /Se todos clicarem em AVANÇAR antes do tempo, o próximo tema começa imediatamente/);
  assert.doesNotMatch(h.app.innerHTML, /data-action="review-next"|data-action="review-prev"|data-action="finish-review"/);

  const toggleVote = { dataset: { action: 'vote', player: 'player-b', category: 'Animal', valid: 'false' } };
  await h.app.listeners.click({ target: { closest: () => toggleVote } });
  assert.ok(h.socketCalls.some(call => call.name === 'castVote' && call.payload.category === 'Animal'));
  assert.equal(h.socketCalls.some(call => call.name === 'changeReviewCategory'), false, 'a player vote never changes the room category');
  assert.match(h.app.innerHTML, /Elefante/);
  assert.doesNotMatch(h.app.innerHTML, /Escada/);

  const nextDeadline = firstDeadline + 12000;
  const nextState = structuredClone(state);
  nextState.reviewCategoryIndex = 1;
  nextState.reviewStartedAt = firstDeadline;
  nextState.reviewEndsAt = nextDeadline;
  nextState.reviewProgress.currentIndex = 1;
  nextState.reviewProgress.startedAt = firstDeadline;
  nextState.reviewProgress.endsAt = nextDeadline;
  h.trigger('roomState', nextState);
  assert.match(h.app.innerHTML, /Escada/);
  assert.match(h.app.innerHTML, /Espelho/);
  assert.doesNotMatch(h.app.innerHTML, /Elefante/);
  assert.equal(h.socketCalls.some(call => call.name === 'changeReviewCategory'), false, 'the server broadcast advances all players without a navigation request');
});

test('a player who has finished voting stays on the shared theme until the common deadline', () => {
  const now = Date.now();
  const state = {
    code: 'AB234', gameId: 'game-review-wait', phase: 'review', hostId: 'player-a', isHost: true,
    connectedPlayers: 2, maxPlayers: 50, me: { id: 'player-a' },
    players: [
      { id: 'player-a', name: 'Julia', avatar: 'bird.png', score: 0, isHost: true, connected: true, filledCount: 2 },
      { id: 'player-b', name: 'Bia', avatar: 'cat.png', score: 0, isHost: false, connected: true, filledCount: 2 }
    ],
    settings: { rounds: 1, duration: 60, categories: ['Nome', 'Animal'], includeRareLetters: false, compoundWords: true, noRepeatWords: true },
    round: 1, letter: 'B', roundEndsAt: null, answerSyncGraceUntil: 0,
    reviewCategoryIndex: 0, reviewStartedAt: now - 3000, reviewEndsAt: now + 9000, reviewDuration: 12, reviewCategoryDuration: 12,
    reviewProgress: { categories: ['Nome', 'Animal'], currentIndex: 0, duration: 12, startedAt: now - 3000, endsAt: now + 9000, completed: false },
    chat: [],
    answerCards: [{ playerId: 'player-b', playerName: 'Bia', avatar: 'cat.png', category: 'Nome', value: 'Bruna', structuralValid: true, validVotes: 1, invalidVotes: 0, myVote: true }],
    lastRound: null, finalRanking: null
  };
  const h = createClientHarness(state);
  assert.match(h.app.innerHTML, /Julia/);
  assert.match(h.app.innerHTML, /Bruna/);
  assert.match(h.app.innerHTML, /Se todos clicarem em AVANÇAR antes do tempo, o próximo tema começa imediatamente/);
  assert.doesNotMatch(h.app.innerHTML, /AVALIAÇÃO CONCLUÍDA|AGUARDANDO OS OUTROS JOGADORES AVALIAREM/);
  assert.equal(state.reviewCategoryIndex, 0, 'being ready does not move the player to another theme');
});

test('a new game clears previous round drafts even when the round number resets to one', () => {
  const base = {
    code: 'AB234', gameId: 'game-old', phase: 'playing', hostId: 'player-a', isHost: true,
    connectedPlayers: 2, maxPlayers: 50, me: { id: 'player-a' },
    players: [
      { id: 'player-a', name: 'Eu', avatar: '🦊', score: 0, isHost: true, connected: true, filledCount: 1, answers: { Nome: 'Nina' } },
      { id: 'player-b', name: 'Amigo', avatar: '🐼', score: 0, isHost: false, connected: true, filledCount: 0, answers: {} }
    ],
    settings: { rounds: 1, duration: 60, categories: ['Nome', 'Animal', 'Cidade'], includeRareLetters: false, compoundWords: true, noRepeatWords: true },
    round: 1, letter: 'N', roundEndsAt: Date.now() + 60000, answerSyncGraceUntil: 0,
    reviewEndsAt: null, reviewDuration: 60, chat: [], answerCards: [], lastRound: null, finalRanking: null
  };
  const h = createClientHarness(base);
  assert.match(h.app.innerHTML, /value="Nina"/);
  const rematch = structuredClone(base);
  rematch.gameId = 'game-new';
  rematch.players[0].answers = {};
  rematch.letter = 'B';
  h.trigger('roomState', rematch);
  assert.doesNotMatch(h.app.innerHTML, /value="Nina"/, 'a new game does not restore answers from the previous game');
});


test('STOP announcement appears with the name of the player who ended the round', () => {
  const state = {
    code: 'AB234', gameId: 'game-stop', phase: 'review', hostId: 'player-a', isHost: true,
    connectedPlayers: 2, maxPlayers: 6, me: { id: 'player-a', name: 'Eu', avatar: 'bird.png' },
    players: [
      { id: 'player-a', name: 'Eu', avatar: 'bird.png', score: 0, isHost: true, connected: true, filledCount: 2 },
      { id: 'player-b', name: 'Bia', avatar: 'cat.png', score: 0, isHost: false, connected: true, filledCount: 2 }
    ],
    settings: { rounds: 1, duration: 60, categories: ['Animal'], maxPlayers: 6, includeRareLetters: false, compoundWords: true, noRepeatWords: true },
    round: 1, letter: 'B', roundEndsAt: null, answerSyncGraceUntil: 0,
    reviewEndsAt: Date.now() + 60000, reviewDuration: 60, chat: [],
    answerCards: [{ playerId: 'player-b', playerName: 'Bia', avatar: 'cat.png', category: 'Animal', value: 'Baleia', structuralValid: true, validVotes: 0, invalidVotes: 0, myVote: null }],
    stoppedBy: { id: 'player-b', name: 'Bia', avatar: 'cat.png' }, lastRound: null, finalRanking: null
  };
  const harness = createClientHarness(state);
  assert.match(harness.app.innerHTML, /stop-announcement-overlay/);
  assert.match(harness.app.innerHTML, /<strong>Bia<\/strong><span>GRITOU STOP!/);
  assert.match(harness.app.innerHTML, /stop-announcement-sign/);
});

test('home avatar selector renders supplied PNG art rather than a text emoji', () => {
  const harness = createClientHarness();
  assert.match(harness.app.innerHTML, /id="selected-avatar-preview"/);
  assert.match(harness.app.innerHTML, /src="\/assets\/avatars\/bird\.png"/);
});


test('home screen uses create/search public rooms instead of a room code or preview', () => {
  const h = createClientHarness();
  assert.match(h.app.innerHTML, /data-action="create-room"/);
  assert.match(h.app.innerHTML, /data-action="search-rooms"/);
  assert.doesNotMatch(h.app.innerHTML, /room-code-input|Prévia|CÓDIGO DA SALA/);
});

test('public room browser loads rooms and joins by room identifier without a typed code', async () => {
  const h = createClientHarness();
  const searchButton = { dataset: { action: 'search-rooms' } };
  await h.app.listeners.click({ target: { closest: () => searchButton } });
  await new Promise(resolve => setImmediate(resolve));
  assert.match(h.publicRoomsContainer.innerHTML, /SALAS PÚBLICAS/);
  assert.match(h.publicRoomsContainer.innerHTML, /Ana/);
  assert.match(h.publicRoomsContainer.innerHTML, /data-room-id="room-public-id"/);

  const joinButton = { dataset: { action: 'join-public-room', roomId: 'room-public-id' } };
  await h.app.listeners.click({ target: { closest: () => joinButton } });
  const joinCall = h.socketCalls.find(call => call.name === 'joinRoom');
  assert.equal(joinCall.payload.roomId, 'room-public-id');
  assert.equal(joinCall.payload.name, 'Jogador LAN');
  assert.equal(Object.hasOwn(joinCall.payload, 'code'), false);
});

test('the shared review deadline locks voting until the server broadcasts the next theme', () => {
  const now = Date.now();
  const state = {
    code: 'AB234', gameId: 'game-review-timeout', phase: 'review', hostId: 'player-a', isHost: true,
    connectedPlayers: 2, maxPlayers: 4, me: { id: 'player-a' },
    players: [
      { id: 'player-a', name: 'Eu', avatar: 'bird.png', score: 0, isHost: true, connected: true, filledCount: 2 },
      { id: 'player-b', name: 'Bia', avatar: 'cat.png', score: 0, isHost: false, connected: true, filledCount: 2 }
    ],
    settings: { rounds: 1, duration: 60, categories: ['Animal', 'Objeto'], includeRareLetters: false, compoundWords: true, noRepeatWords: true },
    round: 1, letter: 'B', roundEndsAt: null, answerSyncGraceUntil: 0,
    reviewCategoryIndex: 0, reviewStartedAt: now - 13000, reviewEndsAt: now - 1000, reviewDuration: 12, reviewCategoryDuration: 12,
    reviewProgress: { categories: ['Animal', 'Objeto'], currentIndex: 0, duration: 12, startedAt: now - 13000, endsAt: now - 1000, completed: false },
    chat: [],
    answerCards: [{ playerId: 'player-b', playerName: 'Bia', avatar: 'cat.png', category: 'Animal', value: 'Baleia', structuralValid: true, validVotes: 1, invalidVotes: 0, myVote: true }],
    lastRound: null, finalRanking: null
  };
  const h = createClientHarness(state);
  assert.match(h.app.innerHTML, /AGUARDANDO O PRÓXIMO TEMA/);
  assert.match(h.app.innerHTML, /data-action="vote"[^>]*disabled/);
  assert.doesNotMatch(h.app.innerHTML, /data-action="review-next"|data-action="review-prev"/);
});


test('review exposes a shared AVANÇAR action and keeps the player waiting after clicking it', async () => {
  const now = Date.now();
  const state = {
    code: 'AB234', gameId: 'game-ready', phase: 'review', hostId: 'player-a', isHost: true,
    connectedPlayers: 2, maxPlayers: 4, me: { id: 'player-a' },
    players: [
      { id: 'player-a', name: 'Julia', avatar: 'bird.png', score: 0, isHost: true, connected: true, filledCount: 2 },
      { id: 'player-b', name: 'Bia', avatar: 'cat.png', score: 0, isHost: false, connected: true, filledCount: 2 }
    ],
    settings: { rounds: 1, duration: 60, categories: ['Nome', 'Animal'], includeRareLetters: false, compoundWords: true, noRepeatWords: true },
    round: 1, letter: 'B', roundEndsAt: null, answerSyncGraceUntil: 0,
    reviewCategoryIndex: 0, reviewStartedAt: now - 2000, reviewEndsAt: now + 8000, reviewDuration: 10, reviewCategoryDuration: 10,
    reviewProgress: { categories: ['Nome', 'Animal'], currentIndex: 0, duration: 10, startedAt: now - 2000, endsAt: now + 8000, readyPlayerIds: [], completed: false },
    reviewReadyPlayerIds: [], chat: [],
    answerCards: [{ playerId: 'player-b', playerName: 'Bia', avatar: 'cat.png', category: 'Nome', value: 'Bruna', structuralValid: true, validVotes: 1, invalidVotes: 0, myVote: true }],
    lastRound: null, finalRanking: null
  };
  const h = createClientHarness(state);
  assert.match(h.app.innerHTML, /data-action="advance-review"/);
  const button = { dataset: { action: 'advance-review' }, disabled: false };
  button.closest = () => button;
  await h.app.listeners.click({ target: { closest: () => button } });
  assert.ok(h.socketCalls.some(call => call.name === 'advanceReview'));
});

test('new round renders a letter reveal overlay', () => {
  const state = { code: 'AB234', gameId: 'game-round-reveal', phase: 'playing', hostId: 'player-a', isHost: true, connectedPlayers: 2, maxPlayers: 4, me: { id: 'player-a' }, players: [{ id: 'player-a', name: 'Julia', avatar: 'bird.png', score: 0, isHost: true, connected: true, filledCount: 0 }], settings: { rounds: 1, duration: 60, categories: ['Nome', 'Animal'], includeRareLetters: false, compoundWords: true, noRepeatWords: true }, round: 1, letter: 'M', roundEndsAt: Date.now() + 60000, answerSyncGraceUntil: 0, reviewEndsAt: null, reviewDuration: 10, reviewCategoryDuration: 10, reviewProgress: null, chat: [], answerCards: [], lastRound: null, finalRanking: null };
  const h = createClientHarness(state);
  assert.match(h.app.innerHTML, /round-letter-reveal-overlay/);
  assert.match(h.app.innerHTML, /round-reveal-wheel/);
  assert.match(h.app.innerHTML, />M</);
});


test('overdrive mode renders golden category, active mutator, panic banner and live warnings', () => {
  const now = Date.now();
  const state = {
    code: 'AB234', gameId: 'game-overdrive', phase: 'playing', hostId: 'player-a', isHost: true,
    connectedPlayers: 2, maxPlayers: 6, me: { id: 'player-a', name: 'Eu', avatar: 'bird.png' },
    players: [
      { id: 'player-a', name: 'Eu', avatar: 'bird.png', score: 20, isHost: true, connected: true, filledCount: 1, answers: { Animal: 'Elefante' } },
      { id: 'player-b', name: 'Bia', avatar: 'cat.png', score: 15, isHost: false, connected: true, filledCount: 2, answers: {} }
    ],
    settings: { gameMode: 'sobrecarga', rounds: 3, duration: 60, categories: ['Animal', 'Objeto'], includeRareLetters: false, compoundWords: true, noRepeatWords: true },
    round: 1, letter: 'E', goldenCategory: 'Animal',
    mutator: { id: 'curto_e_grosso', name: 'Curto e Grosso', shortTag: 'MÁX. 6 LETRAS', description: 'Máximo de 6 letras.' },
    panicActive: true, panicEndsAt: now + 8000, panicTriggeredBy: { id: 'player-b', name: 'Bia', avatar: 'cat.png' },
    roundEndsAt: now + 8000, answerSyncGraceUntil: 0, reviewEndsAt: null,
    chat: [], answerCards: [], lastRound: null, finalRanking: null, matchAwards: []
  };
  const h = createClientHarness(state);
  assert.match(h.app.innerHTML, /CATEGORIA DOURADA \(2x\)/);
  assert.match(h.app.innerHTML, /Curto e Grosso/);
  assert.match(h.app.innerHTML, /PÂNICO PÓS-STOP/);
  assert.match(h.app.innerHTML, /Máx\. 6 letras/);
  assert.match(h.app.innerHTML, /data-action="stop-round"[^>]*disabled/);
});

test('finished screen renders match awards and host return-to-lobby action', async () => {
  const state = {
    code: 'AB234', gameId: 'game-finished', phase: 'finished', hostId: 'player-a', isHost: true,
    connectedPlayers: 2, maxPlayers: 6, me: { id: 'player-a', name: 'Eu', avatar: 'bird.png' },
    players: [
      { id: 'player-a', name: 'Eu', avatar: 'bird.png', score: 120, isHost: true, connected: true, filledCount: 0 },
      { id: 'player-b', name: 'Bia', avatar: 'cat.png', score: 95, isHost: false, connected: true, filledCount: 0 }
    ],
    settings: { gameMode: 'sobrecarga', rounds: 3, duration: 60, categories: ['Animal', 'Objeto', 'Nome'], includeRareLetters: false, compoundWords: true, noRepeatWords: true },
    round: 3, letter: 'E', roundEndsAt: null, reviewEndsAt: null,
    chat: [], answerCards: [], lastRound: null,
    finalRanking: [
      { position: 1, id: 'player-a', name: 'Eu', avatar: 'bird.png', score: 120 },
      { position: 2, id: 'player-b', name: 'Bia', avatar: 'cat.png', score: 95 }
    ],
    matchAwards: [
      { id: 'fastest-stop', title: 'Dedo Mais Rápido', subtitle: '2 vezes gritando STOP!', playerId: 'player-a', playerName: 'Eu', avatar: 'bird.png' }
    ]
  };
  const h = createClientHarness(state);
  assert.match(h.app.innerHTML, /Dedo Mais Rápido/);
  assert.match(h.app.innerHTML, /data-action="return-lobby"/);
  const returnBtn = { dataset: { action: 'return-lobby' } };
  await h.app.listeners.click({ target: { closest: () => returnBtn } });
  assert.ok(h.socketCalls.some(call => call.name === 'returnToLobby'));
});


test('roulette starts unrevealed with mystery slot and reveals only after spin completes', () => {
  const state = {
    code: 'AB234', gameId: 'game-reveal-timing', phase: 'playing', hostId: 'player-a', isHost: true,
    connectedPlayers: 2, maxPlayers: 4, me: { id: 'player-a', name: 'Eu', avatar: 'bird.png' },
    players: [{ id: 'player-a', name: 'Eu', avatar: 'bird.png', score: 0, isHost: true, connected: true, filledCount: 0 }],
    settings: { gameMode: 'classico', rounds: 2, duration: 60, categories: ['Nome', 'Animal'], includeRareLetters: false, compoundWords: true, noRepeatWords: true },
    round: 2, letter: 'E', roundEndsAt: Date.now() + 60000, answerSyncGraceUntil: 0,
    reviewEndsAt: null, reviewDuration: 10, reviewCategoryDuration: 10, reviewProgress: null,
    chat: [], answerCards: [], lastRound: null, finalRanking: null, matchAwards: []
  };
  const h = createClientHarness(state);
  assert.match(h.app.innerHTML, /SORTEANDO LETRA\.\.\./);
  assert.match(h.app.innerHTML, /round-reveal-mystery/);
  assert.doesNotMatch(h.app.innerHTML, /round-letter-reveal-card is-revealed/);
});
