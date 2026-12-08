(() => {
  // Let Socket.IO negotiate the most reliable transport (polling with WebSocket upgrade).
  const socket = io({
    reconnection: true,
    reconnectionDelay: 500,
    reconnectionDelayMax: 4000,
    timeout: 10000
  });
  const app = document.getElementById('app');
  const toastEl = document.getElementById('toast');
  let state = null;
  const SESSION_STORAGE_KEY = 'stop-online-session';
  const CHAT_FONT_STORAGE_KEY = 'stoopon-chat-font-size';
  const CHAT_FONT_SIZES = [12, 14, 16, 18];
  const CHAT_FONT_DEFAULT = 14;
  const MAX_LOBBY_CATEGORIES = 16;
  const MAX_MATCH_CATEGORIES = 12;
  const AVATAR_LIST = ['bird.png', 'cat.png', 'chicken.png', 'dog-1.png', 'dog-2.png', 'dog.png', 'hamster.png', 'mouse-toy.png', 'poop.png'];
  const ALPHABET_LIST = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
  const LETTER_ROWS = [
    ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I'],
    ['J', 'K', 'L', 'M', 'N', 'O', 'P', 'Q', 'R'],
    ['S', 'T', 'U', 'V', 'W', 'X', 'Y', 'Z']
  ];
  const CLASSIC_CATEGORIES = [
    'Nome', 'Animal', 'Cidade', 'Objeto', 'Comida', 'Cor',
    'Profissão', 'Filme ou série', 'Marca', 'Pessoa famosa',
    'Verbo', 'Palavra em Inglês'
  ];
  const STOPOTS_FUN_CATEGORIES = [
    'Verbo', 'Marca', 'Influencer', 'Palavra em Inglês', 'Nome Feminino',
    'Vilão', 'Objeto', 'Série', 'Música', 'Vestuário', 'Game',
    'Tem no churrasco', 'Sabor de Pizza', 'Remédio', 'Super-herói', 'Animal'
  ];
  const CATEGORY_PRESETS = {
    classico: {
      label: 'Clássico',
      categories: CLASSIC_CATEGORIES
    },
    diversao: {
      label: 'Diversão (16)',
      categories: STOPOTS_FUN_CATEGORIES
    },
    pop: {
      label: 'Cultura Pop',
      categories: [
        'Filme ou série', 'Personagem', 'Música', 'Cantor ou banda',
        'Game', 'Anime ou desenho', 'Super-herói', 'Vilão',
        'Youtuber / Streamer', 'Meme', 'Livro', 'Marca famosa'
      ]
    },
    tech: {
      label: 'Tech & Games',
      categories: [
        'Game', 'Personagem de jogo', 'App ou site', 'Linguagem / Tech',
        'Marca de hardware', 'Objeto tech', 'Console ou gadget', 'Profissão tech',
        'Palavra em Inglês', 'Filme sci-fi', 'Superpoder', 'Cidade'
      ]
    }
  };
  const STICKER_REACTIONS = [
    { icon: '👀', text: '👀 Estou de olho!' },
    { icon: '🤪', text: '🤪 Essa foi boa!' },
    { icon: '😡', text: '😡 Ei, nada a ver!' },
    { icon: '🤩', text: '🤩 Mandou muito!' },
    { icon: '🥳', text: '🥳 Boa rodada!' },
    { icon: '😭', text: '😭 Não deu tempo!' }
  ];

  let selectedAvatarIndex = 0;
  let chatFontSize = (() => {
    try {
      const saved = Number(localStorage.getItem(CHAT_FONT_STORAGE_KEY));
      return CHAT_FONT_SIZES.includes(saved) ? saved : CHAT_FONT_DEFAULT;
    } catch { return CHAT_FONT_DEFAULT; }
  })();
  let draftPlayerName = '';
  let soundEnabled = true;
  let audioCtx = null;
  let savedSession = readSavedSession();
  let activeCode = null;
  let publicRooms = [];
  let roomBrowserOpen = false;
  let publicRoomsLoading = false;
  let publicRoomsError = '';
  let lanInfo = null;
  let pendingRoomId = (() => {
    const query = String(window.location?.search || '').replace(/^\?/, '');
    for (const entry of query.split('&')) {
      if (!entry) continue;
      const [key, value = ''] = entry.split('=');
      try {
        if (decodeURIComponent(key) === 'room') return decodeURIComponent(value.replace(/\+/g, ' ')).slice(0, 64);
      } catch { /* ignore malformed query strings */ }
    }
    return '';
  })();
  roomBrowserOpen = Boolean(pendingRoomId);
  activeCode = pendingRoomId ? null : (savedSession?.code || null);
  let toastTimer = null;
  let answerDrafts = Object.create(null);
  let answerDraftRoundKey = null;
  let answerDirty = false;
  let answerSyncTimer = null;
  let answerSyncInFlight = null;
  let answerDraftVersion = 0;
  let answerSyncedVersion = 0;
  let voteInFlight = false;
  let serverClockOffsetMs = 0;
  let stopAnnouncementActive = false;
  let stopAnnouncementKey = null;
  let stopAnnouncementTimer = null;
  let roundRevealActive = false;
  let roundRevealLanded = false;
  let roundRevealKey = null;
  let roundRevealTimer = null;
  let roundRevealLandTimer = null;
  let lastCountdownSecondBeeped = null;
  let lastPanicKey = null;
  let rulesModalOpen = false;
  let lastRenderedScene = 'home';

  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
  const safeId = value => String(value ?? '').replace(/[^a-zA-Z0-9_-]/g, '_');
  const formatTime = seconds => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

  function normalizeWordClient(value) {
    return String(value ?? '')
      .trim()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLocaleLowerCase('pt-BR')
      .replace(/[^a-z0-9]/g, '');
  }

  function normalizeLettersClient(value) {
    return String(value ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toUpperCase()
      .replace(/[^A-Z]/g, '');
  }

  function startsWithLetterClient(value, letter) {
    const normalized = String(value ?? '').trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const first = normalized.match(/[a-z]/i)?.[0]?.toUpperCase();
    return Boolean(first && first === letter);
  }

  function getLiveFieldWarning(category, value) {
    const trimmed = String(value ?? '').trim();
    if (!trimmed || !state || state.phase !== 'playing') return '';
    if (state.letter && !startsWithLetterClient(trimmed, state.letter)) {
      return `Começa com "${state.letter}"`;
    }
    if (state.settings && state.settings.compoundWords === false && /[\s-]/.test(trimmed)) {
      return 'Sem palavra composta';
    }
    if (state.settings && state.settings.noRepeatWords) {
      const norm = normalizeWordClient(trimmed);
      const cats = getMatchCategories();
      const repeated = cats.some(other =>
        other !== category &&
        String(answerDrafts[other] ?? '').trim() &&
        normalizeWordClient(answerDrafts[other]) === norm
      );
      if (repeated) return 'Palavra repetida';
    }
    if (state.settings?.gameMode === 'sobrecarga' && state.mutator) {
      const letters = normalizeLettersClient(trimmed);
      if (state.mutator.id === 'curto_e_grosso' && letters.length > 6) {
        return `Máx. 6 letras (${letters.length})`;
      }
      if (state.mutator.id === 'letra_banida' && state.mutator.bannedLetter && letters.includes(state.mutator.bannedLetter)) {
        return `Contém "${state.mutator.bannedLetter}" banida`;
      }
    }
    return '';
  }

  const CARTOON_ICONS = {
    'chevron-left': '<path d="M19 6 9 16l10 10" fill="none" stroke="#fff8e8" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="M19 6 9 16l10 10" fill="none" stroke="#241735" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    'chevron-right': '<path d="m13 6 10 10-10 10" fill="none" stroke="#fff8e8" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><path d="m13 6 10 10-10 10" fill="none" stroke="#241735" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
    'volume': '<path d="M4 12h5l7-6v20l-7-6H4z" fill="#fff8e8" stroke="#241735" stroke-width="2.5" stroke-linejoin="round"/><path d="M20 11c2 2 2 8 0 10M23 7c4 4 4 14 0 18" fill="none" stroke="#ffd000" stroke-width="3" stroke-linecap="round"/>',
    'volume-off': '<path d="M4 12h5l7-6v20l-7-6H4z" fill="#fff8e8" stroke="#241735" stroke-width="2.5" stroke-linejoin="round"/><path d="m20 12 8 8m0-8-8 8" fill="none" stroke="#ff6b35" stroke-width="3.5" stroke-linecap="round"/>',
    'crown': '<path d="m4 12 6 5 6-9 6 9 6-5-2 13H6z" fill="#ffd000" stroke="#241735" stroke-width="2.5" stroke-linejoin="round"/><path d="M7 20h18" stroke="#fff8e8" stroke-width="2" stroke-linecap="round"/><circle cx="4" cy="10" r="2.4" fill="#ff6b35" stroke="#241735" stroke-width="1.5"/><circle cx="16" cy="7" r="2.4" fill="#ff6b35" stroke="#241735" stroke-width="1.5"/><circle cx="28" cy="10" r="2.4" fill="#ff6b35" stroke="#241735" stroke-width="1.5"/>',
    'coin': '<circle cx="16" cy="16" r="13" fill="#ffd000" stroke="#241735" stroke-width="2.5"/><circle cx="16" cy="16" r="8.5" fill="#fff0a6" stroke="#c28c00" stroke-width="1.5"/><path d="m16 9 2.1 4.2 4.6.7-3.3 3.2.8 4.6-4.2-2.2-4.2 2.2.8-4.6-3.3-3.2 4.6-.7z" fill="#ff9b35" stroke="#8e4d1f" stroke-width="1" stroke-linejoin="round"/>',
    'user': '<circle cx="16" cy="10" r="6" fill="#ffd000" stroke="#241735" stroke-width="2.5"/><path d="M5 28c.8-6 4.7-9 11-9s10.2 3 11 9" fill="#ff9b78" stroke="#241735" stroke-width="2.5" stroke-linecap="round"/><circle cx="14" cy="10" r="1" fill="#241735"/><circle cx="18" cy="10" r="1" fill="#241735"/>',
    'alphabet': '<rect x="3" y="3" width="26" height="26" rx="7" fill="#fff8e8" stroke="#241735" stroke-width="2.5"/><path d="m10 23 6-15 6 15m-10-5h8" fill="none" stroke="#ff6b35" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="25" cy="7" r="2.5" fill="#ffd000" stroke="#241735" stroke-width="1.5"/>',
    'refresh': '<path d="M25 12a10 10 0 0 0-17-4L5 11" fill="none" stroke="#ff6b35" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 5v6h6M7 20a10 10 0 0 0 17 4l3-3" fill="none" stroke="#fff8e8" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/><path d="M27 27v-6h-6" fill="none" stroke="#fff8e8" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>',
    'stop-mode': '<path d="M10 3h12l7 7v12l-7 7H10l-7-7V10z" fill="#ff6b35" stroke="#241735" stroke-width="2.5" stroke-linejoin="round"/><path d="M11 12v8m10-8v8" stroke="#fff8e8" stroke-width="3.5" stroke-linecap="round"/>',
    'clock': '<circle cx="16" cy="16" r="13" fill="#ffd000" stroke="#241735" stroke-width="2.5"/><path d="M16 8v8l6 3" fill="none" stroke="#241735" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="16" cy="16" r="2" fill="#ff6b35"/>',
    'layers': '<rect x="4" y="5" width="19" height="21" rx="3" fill="#fff8e8" stroke="#241735" stroke-width="2.5"/><path d="m10 3 15 1 3 18" fill="#ffd000" stroke="#241735" stroke-width="2.5" stroke-linejoin="round"/><path d="M8 12h11M8 17h9" stroke="#ff6b35" stroke-width="2.5" stroke-linecap="round"/>',
    'dice': '<rect x="3" y="3" width="26" height="26" rx="7" fill="#ff6b35" stroke="#241735" stroke-width="2.5"/><circle cx="10" cy="10" r="2.3" fill="#fff8e8"/><circle cx="22" cy="10" r="2.3" fill="#fff8e8"/><circle cx="16" cy="16" r="2.3" fill="#fff8e8"/><circle cx="10" cy="22" r="2.3" fill="#fff8e8"/><circle cx="22" cy="22" r="2.3" fill="#fff8e8"/>',
    'trash': '<path d="M6 9h20l-1.5 18h-17z" fill="#ff9b78" stroke="#241735" stroke-width="2.5" stroke-linejoin="round"/><path d="M4 6h24M12 6V3h8v3M12 13v9m8-9v9" fill="none" stroke="#fff8e8" stroke-width="2.5" stroke-linecap="round"/>',
    'gamepad': '<path d="M8 10h16c4 0 6 3 5 7l-2 8c-.5 2-3 3-5 1l-4-4h-4l-4 4c-2 2-4 1-5-1l-2-8c-1-4 1-7 5-7z" fill="#ff6b35" stroke="#241735" stroke-width="2.5" stroke-linejoin="round"/><path d="M9 14v7m-3.5-3.5h7" stroke="#fff8e8" stroke-width="2.7" stroke-linecap="round"/><circle cx="22" cy="15" r="1.8" fill="#fff8e8"/><circle cx="25" cy="19" r="1.8" fill="#ffd000"/>',
    'bolt': '<path d="M18 3 6 18h9l-2 11 13-16h-9z" fill="#ffd000" stroke="#241735" stroke-width="2.4" stroke-linejoin="round"/>',
    'star': '<path d="m16 3 3.9 8.1 8.9 1.3-6.4 6.2 1.5 8.9L16 23.3l-7.9 4.2 1.5-8.9-6.4-6.2 8.9-1.3z" fill="#ffd000" stroke="#241735" stroke-width="2.4" stroke-linejoin="round"/>',
    'hand': '<path d="M8 17V9a2 2 0 0 1 4 0v5-8a2 2 0 0 1 4 0v8-6a2 2 0 0 1 4 0v7-4a2 2 0 0 1 4 0v9c0 5-3 8-8 8h-2c-3 0-5-1-7-4l-3-5a2.5 2.5 0 0 1 4-2z" transform="translate(0 -2)" fill="#fff8e8" stroke="#241735" stroke-width="2.2" stroke-linejoin="round"/><path d="M11 17v-4m5 2v-3m4 3v-2" stroke="#ff6b35" stroke-width="2" stroke-linecap="round"/>',
    'check': '<circle cx="16" cy="16" r="13" fill="#7dd69c" stroke="#241735" stroke-width="2.5"/><path d="m9 16 5 5 9-11" fill="none" stroke="#fff8e8" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>',
    'play': '<path d="M8 5a2 2 0 0 1 3-1l17 10a2.5 2.5 0 0 1 0 4L11 28a2 2 0 0 1-3-2z" fill="#fff8e8" stroke="#241735" stroke-width="2.5" stroke-linejoin="round"/>',
    'send': '<path d="M4 5 29 16 4 27l4-9 12-2-12-2z" fill="#fff8e8" stroke="#241735" stroke-width="2.5" stroke-linejoin="round"/><path d="m8 14 12 2" stroke="#ff6b35" stroke-width="2" stroke-linecap="round"/>',
    'target': '<circle cx="15" cy="17" r="11" fill="#fff8e8" stroke="#241735" stroke-width="2.5"/><circle cx="15" cy="17" r="6" fill="#ffd000" stroke="#ff6b35" stroke-width="2"/><circle cx="15" cy="17" r="2" fill="#ff6b35"/><path d="m18 14 9-9m-6 0h6v6" fill="none" stroke="#241735" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>',
    'hex': '<path d="M10 3h12l8 13-8 13H10L2 16z" fill="#ff6b35" stroke="#241735" stroke-width="2.5" stroke-linejoin="round"/><path d="M13 11h6v10h-6z" fill="#fff8e8"/>',
    'chat': '<path d="M5 5h22v16H15l-7 6v-6H5z" fill="#fff8e8" stroke="#241735" stroke-width="2.5" stroke-linejoin="round"/><path d="M10 11h12M10 16h8" stroke="#ff6b35" stroke-width="2.5" stroke-linecap="round"/>',
    'info': '<circle cx="16" cy="16" r="13" fill="#fff8e8" stroke="#241735" stroke-width="2.5"/><circle cx="16" cy="9" r="1.8" fill="#ff6b35"/><path d="M16 14v9" stroke="#ff6b35" stroke-width="3" stroke-linecap="round"/>',
    'settings': '<circle cx="16" cy="16" r="5" fill="#ffd000" stroke="#241735" stroke-width="2.4"/><path d="M16 4v4M16 24v4M4 16h4M24 16h4M7.5 7.5l3 3M21.5 21.5l3 3M24.5 7.5l-3 3M10.5 21.5l-3 3" stroke="#fff8e8" stroke-width="3" stroke-linecap="round"/>',
    'medal-gold': '<path d="m9 4 7 9 7-9 4 2-4 12H9L5 6z" fill="#ffd000" stroke="#241735" stroke-width="2.2" stroke-linejoin="round"/><path d="m11 17-2 12 7-4 7 4-2-12" fill="#ff6b35" stroke="#241735" stroke-width="2" stroke-linejoin="round"/><circle cx="16" cy="14" r="7" fill="#fff0a6" stroke="#241735" stroke-width="2"/><path d="m16 9 1.5 3.2 3.5.5-2.5 2.4.6 3.5-3.1-1.7-3.1 1.7.6-3.5-2.5-2.4 3.5-.5z" fill="#ff9b35"/>',
    'medal-silver': '<path d="m9 4 7 9 7-9 4 2-4 12H9L5 6z" fill="#bfc4d2" stroke="#241735" stroke-width="2.2" stroke-linejoin="round"/><path d="m11 17-2 12 7-4 7 4-2-12" fill="#ff8b64" stroke="#241735" stroke-width="2" stroke-linejoin="round"/><circle cx="16" cy="14" r="7" fill="#eef1f5" stroke="#241735" stroke-width="2"/><path d="m16 9 1.5 3.2 3.5.5-2.5 2.4.6 3.5-3.1-1.7-3.1 1.7.6-3.5-2.5-2.4 3.5-.5z" fill="#9ca8b9"/>',
    'medal-bronze': '<path d="m9 4 7 9 7-9 4 2-4 12H9L5 6z" fill="#c98252" stroke="#241735" stroke-width="2.2" stroke-linejoin="round"/><path d="m11 17-2 12 7-4 7 4-2-12" fill="#ff8b64" stroke="#241735" stroke-width="2" stroke-linejoin="round"/><circle cx="16" cy="14" r="7" fill="#efb083" stroke="#241735" stroke-width="2"/><path d="m16 9 1.5 3.2 3.5.5-2.5 2.4.6 3.5-3.1-1.7-3.1 1.7.6-3.5-2.5-2.4 3.5-.5z" fill="#a85f35"/>'
  };

  function uiIcon(name, size = 18, extraClass = '') {
    const artwork = CARTOON_ICONS[name] || CARTOON_ICONS.info;
    return `<svg class="cartoon-icon ${extraClass}" width="${size}" height="${size}" viewBox="0 0 32 32" aria-hidden="true" focusable="false">${artwork}</svg>`;
  }

  function avatarPath(avatar) {
    const safeAvatar = AVATAR_LIST.includes(avatar) ? avatar : AVATAR_LIST[0];
    return `/assets/avatars/${safeAvatar}`;
  }

  function renderAvatarImage(avatar, alt = '') {
    return `<img class="avatar-art" src="${avatarPath(avatar)}" alt="${escapeHtml(alt)}" draggable="false" decoding="async" />`;
  }

  function playTone(freq = 520, duration = 0.08, type = 'sine', gainVal = 0.05) {
    if (!soundEnabled) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      audioCtx ??= new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
      gain.gain.setValueAtTime(gainVal, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + duration);
    } catch { /* ignore audio restrictions */ }
  }

  function playSequence(notes) {
    if (!soundEnabled || !Array.isArray(notes)) return;
    notes.forEach(note => {
      setTimeout(() => playTone(note.freq, note.dur || 0.09, note.type || 'triangle', note.gain || 0.05), note.delay || 0);
    });
  }

  function getActiveLetters(settings) {
    if (Array.isArray(settings?.allowedLetters) && settings.allowedLetters.length) {
      return settings.allowedLetters;
    }
    const rare = new Set(['K', 'W', 'Y']);
    return ALPHABET_LIST.filter(l => settings?.includeRareLetters || !rare.has(l));
  }

  function getMatchCategories() {
    const list = state?.settings?.categories || [];
    return list.slice(0, MAX_MATCH_CATEGORIES);
  }

  function durationLabel(seconds) {
    const s = Number(seconds) || 90;
    if (s <= 30) return 'Muito Rápido (30s)';
    if (s <= 45) return 'Rápido (45s)';
    if (s <= 60) return 'Curto (60s)';
    if (s <= 75) return 'Normal (75s)';
    if (s === 90) return 'Médio (90s)';
    if (s <= 120) return 'Longo (120s)';
    if (s <= 150) return 'Muito Longo (150s)';
    return 'Máximo (180s)';
  }

  function stopModeLabel(mode) {
    if (mode === 'rigoroso') return 'Rigoroso';
    if (mode === 'livre') return 'Livre';
    return 'Padrão';
  }

  function gameModeLabel(mode) {
    return mode === 'sobrecarga' ? 'Sobrecarga' : 'Clássico';
  }

  function clearOverlayTimers() {
    stopAnnouncementActive = false;
    stopAnnouncementKey = null;
    if (stopAnnouncementTimer) clearTimeout(stopAnnouncementTimer);
    stopAnnouncementTimer = null;
    roundRevealActive = false;
    roundRevealLanded = false;
    roundRevealKey = null;
    if (roundRevealTimer) clearTimeout(roundRevealTimer);
    roundRevealTimer = null;
    if (roundRevealLandTimer) clearTimeout(roundRevealLandTimer);
    roundRevealLandTimer = null;
    rulesModalOpen = false;
    lastPanicKey = null;
    lastCountdownSecondBeeped = null;
  }

  function preparePhaseState(nextState) {
    const prevPhase = state?.phase;
    const stopper = nextState.phase === 'review' ? nextState.stoppedBy : null;
    const nextStopKey = stopper ? `${nextState.code}:${nextState.gameId || 'default'}:${nextState.round}:${stopper.id}` : null;
    if (nextStopKey && nextStopKey !== stopAnnouncementKey) {
      stopAnnouncementKey = nextStopKey;
      stopAnnouncementActive = true;
      if (stopAnnouncementTimer) clearTimeout(stopAnnouncementTimer);
      stopAnnouncementTimer = setTimeout(() => {
        stopAnnouncementActive = false;
        const overlay = app.querySelector?.('.stop-announcement-overlay');
        overlay?.classList?.add('is-leaving');
        setTimeout(() => overlay?.remove?.(), 260);
      }, 2300);
    }
    if (nextState.phase === 'playing') {
      const key = `${nextState.code}:${nextState.gameId || 'default'}:${nextState.round}`;
      if (key !== roundRevealKey) {
        roundRevealKey = key;
        roundRevealActive = true;
        roundRevealLanded = false;
        lastCountdownSecondBeeped = null;
        if (roundRevealTimer) clearTimeout(roundRevealTimer);
        if (roundRevealLandTimer) clearTimeout(roundRevealLandTimer);
        roundRevealLandTimer = setTimeout(() => {
          roundRevealLanded = true;
          const card = app.querySelector?.('.round-letter-reveal-card');
          card?.classList?.add('is-revealed');
          const statusHeading = card?.querySelector?.('.round-reveal-status');
          if (statusHeading) statusHeading.textContent = 'LETRA SORTEADA';
          playSequence([
            { freq: 587, dur: 0.08, type: 'triangle', gain: 0.055, delay: 0 },
            { freq: 880, dur: 0.16, type: 'triangle', gain: 0.065, delay: 80 }
          ]);
        }, 2320);
        roundRevealTimer = setTimeout(() => {
          roundRevealActive = false;
          roundRevealLanded = false;
          app.querySelector?.('.round-letter-reveal-overlay')?.classList?.add('is-leaving');
          setTimeout(() => app.querySelector?.('.round-letter-reveal-overlay')?.remove?.(), 300);
        }, 4200);
      }
      if (nextState.panicActive && nextState.panicEndsAt) {
        const panicKey = `${key}:${nextState.panicEndsAt}`;
        if (panicKey !== lastPanicKey) {
          lastPanicKey = panicKey;
          playSequence([
            { freq: 720, dur: 0.09, type: 'sawtooth', gain: 0.05, delay: 0 },
            { freq: 540, dur: 0.09, type: 'sawtooth', gain: 0.05, delay: 110 },
            { freq: 760, dur: 0.14, type: 'sawtooth', gain: 0.06, delay: 220 }
          ]);
        }
      }
      if (answerDraftRoundKey !== key) {
        const me = nextState.players?.find(player => player.id === nextState.me?.id);
        answerDrafts = { ...(me?.answers || {}) };
        answerDraftRoundKey = key;
        answerDirty = false;
        answerDraftVersion = 0;
        answerSyncedVersion = 0;
        if (answerSyncTimer) clearTimeout(answerSyncTimer);
        answerSyncTimer = null;
        answerSyncInFlight = null;
        playSequence([
          { freq: 520, dur: 0.08, type: 'triangle', gain: 0.05, delay: 0 },
          { freq: 680, dur: 0.11, type: 'triangle', gain: 0.06, delay: 90 }
        ]);
      }
    }
    if (nextState.phase === 'review') {
      if (prevPhase === 'playing') {
        playSequence([
          { freq: 480, dur: 0.12, type: 'sawtooth', gain: 0.05, delay: 0 },
          { freq: 360, dur: 0.16, type: 'sawtooth', gain: 0.05, delay: 110 }
        ]);
      }
    } else {
      voteInFlight = false;
    }
    if (nextState.phase === 'finished' && prevPhase !== 'finished') {
      playSequence([
        { freq: 523, dur: 0.1, type: 'triangle', gain: 0.05, delay: 0 },
        { freq: 659, dur: 0.1, type: 'triangle', gain: 0.05, delay: 110 },
        { freq: 784, dur: 0.18, type: 'triangle', gain: 0.06, delay: 220 }
      ]);
    }
  }

  function scheduleAnswerSync() {
    if (answerSyncTimer) clearTimeout(answerSyncTimer);
    answerSyncTimer = setTimeout(() => {
      answerSyncTimer = null;
      flushAnswerDrafts();
    }, 360);
  }

  function updatePlayerSidebarProgress(playerId, filledCount, score) {
    const row = [...(app.querySelectorAll('[data-player-id]') || [])].find(item => item.dataset.playerId === safeId(playerId));
    if (!row) return;
    const total = getMatchCategories().length || 12;
    const detail = row.querySelector?.('.player-detail');
    if (detail) detail.textContent = `${score} pts · ${filledCount} respostas`;
    const progText = row.querySelector?.('.player-progress-count');
    if (progText) progText.textContent = `${filledCount}/${total}`;
    const progFill = row.querySelector?.('.player-progress-fill');
    if (progFill) progFill.style.width = `${Math.min(100, Math.round((filledCount / total) * 100))}%`;
    row.classList?.toggle('is-complete', filledCount >= total && total > 0);
  }

  async function flushAnswerDrafts() {
    if (answerSyncTimer) clearTimeout(answerSyncTimer);
    answerSyncTimer = null;
    if (!state || !['playing', 'review'].includes(state.phase)) return { ok: true };
    if (state.phase === 'review' && Date.now() > Number(state.answerSyncGraceUntil || 0)) return { ok: true };

    if (answerSyncInFlight) {
      const previous = await answerSyncInFlight;
      if (!previous.ok) return previous;
      if (answerDirty || answerSyncedVersion < answerDraftVersion) return flushAnswerDrafts();
      return previous;
    }
    if (!answerDirty && answerSyncedVersion >= answerDraftVersion) return { ok: true };

    const snapshot = { ...answerDrafts };
    const version = answerDraftVersion;
    answerDirty = false;
    const operation = emitAck('syncAnswers', {
      code: state.code,
      gameId: state.gameId,
      round: state.round,
      answers: snapshot
    });
    answerSyncInFlight = operation;
    const result = await operation;
    if (answerSyncInFlight === operation) answerSyncInFlight = null;
    if (result.ok) {
      answerSyncedVersion = Math.max(answerSyncedVersion, version);
      const me = state.players?.find(player => player.id === state.me?.id);
      if (me && Number.isFinite(result.filledCount)) {
        me.filledCount = result.filledCount;
        updatePlayerSidebarProgress(me.id, me.filledCount, me.score);
      }
    } else {
      answerDirty = true;
      showToast(result.error || 'Não foi possível sincronizar suas respostas.');
      if (state?.phase === 'playing') scheduleAnswerSync();
      return result;
    }
    if (answerDirty || answerDraftVersion > version) return flushAnswerDrafts();
    return result;
  }

  function reviewCategories() {
    const me = state?.me?.id;
    const categories = getMatchCategories();
    return categories.map(category => ({
      category,
      cards: (state?.answerCards || []).filter(card =>
        card.category === category && card.playerId !== me && String(card.value || '').trim()
      )
    }));
  }

  function isCardApproved(card) {
    if (card.myVote === true) return true;
    if (card.myVote === false) return false;
    return card.structuralValid !== false;
  }

  function readSavedSession() {
    try {
      const value = JSON.parse(localStorage.getItem(SESSION_STORAGE_KEY) || 'null');
      return value && value.code && value.token ? value : null;
    } catch {
      return null;
    }
  }

  function saveSession(code, token, roomId = null) {
    savedSession = { code, roomId, token };
    try { localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(savedSession)); } catch { /* storage may be disabled */ }
  }

  function clearSavedSession() {
    savedSession = null;
    try { localStorage.removeItem(SESSION_STORAGE_KEY); } catch { /* storage may be disabled */ }
  }

  function isHost() {
    if (!state) return false;
    const myId = state.me?.id;
    return Boolean(state.isHost || (myId && state.hostId === myId) ||
      state.players?.some(player => player.id === myId && player.isHost));
  }

  function connectedPlayerCount() {
    return state?.connectedPlayers ?? state?.players?.filter(player => player.connected !== false).length ?? 0;
  }

  function getRoomMaxPlayers() {
    return Number(state?.settings?.maxPlayers) || Number(state?.maxPlayers) || 10;
  }

  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('show'), 3200);
  }

  function emitAck(event, payload) {
    return new Promise(resolve => {
      if (!socket.connected) {
        resolve({ ok: false, error: 'Você está desconectado do servidor. Aguarde a conexão e tente novamente.' });
        return;
      }
      socket.timeout(10000).emit(event, payload, (error, result) => {
        if (error) {
          resolve({ ok: false, error: 'O servidor não respondeu. Verifique sua conexão e tente novamente.' });
          return;
        }
        resolve(result ?? { ok: false, error: 'O servidor retornou uma resposta vazia.' });
      });
    });
  }

  function updateConnectionStatus() {
    const status = document.getElementById('connection-status');
    if (!status) return;
    status.textContent = socket.connected ? '● Conectado ao servidor local' : '○ Conectando ao servidor local...';
    status.classList.toggle('is-online', socket.connected);
  }

  function showError(result) {
    if (result && result.ok === false) showToast(result.error || 'Não foi possível concluir a ação.');
    return result;
  }

  function renderLogoMark() {
    return `<div class="stopots-logo-mark" aria-label="StoopON!">
      <div class="logo-sparks logo-sparks-top"><span></span><span></span><span></span></div>
      <div class="logo-word">Stoop<span>ON!</span></div>
      <div class="logo-sparks logo-sparks-bottom"><span></span><span></span><span></span></div>
    </div>`;
  }

  function renderHome() {
    state = null;
    const currentAvatar = AVATAR_LIST[selectedAvatarIndex] || AVATAR_LIST[0];
    const lanHost = lanInfo?.address ? `http://${lanInfo.address}:${lanInfo.port || 3000}` : '';
    app.innerHTML = `
      <section class="home-wrap simple-login-wrap">
        <div class="home-card simple-login-card home-deck-card">
          <div class="home-brand-stage">
            <header class="simple-login-header">
              <div class="home-eyebrow-row">
                <span class="home-version-pill">REDE LOCAL · v2.0.1</span>
                <div id="connection-status" class="connection-status ${socket.connected ? 'is-online' : ''}">${socket.connected ? '● Conectado ao servidor local' : '○ Conectando ao servidor local...'}</div>
              </div>
              ${renderLogoMark()}
              <p class="home-tagline">Stop / Adedonha multiplayer na sua rede local — agora com modo <strong>Sobrecarga</strong>.</p>
            </header>

            <div class="simple-avatar-row">
              <button type="button" class="avatar-nav-btn" data-action="prev-avatar" aria-label="Avatar anterior">${uiIcon('chevron-left', 20)}</button>
              <div class="simple-avatar-circle" title="Seu avatar">
                <span id="selected-avatar-preview" class="selected-avatar-art">${renderAvatarImage(currentAvatar, 'Avatar selecionado')}</span>
              </div>
              <button type="button" class="avatar-nav-btn" data-action="next-avatar" aria-label="Próximo avatar">${uiIcon('chevron-right', 20)}</button>
            </div>

            <div class="avatar-quick-strip" role="group" aria-label="Escolher avatar rapidamente">
              ${AVATAR_LIST.map((av, idx) => `<button type="button" class="avatar-thumb-btn ${idx === selectedAvatarIndex ? 'is-selected' : ''}" data-action="pick-avatar" data-avatar-index="${idx}" aria-label="Selecionar avatar ${idx + 1}">${renderAvatarImage(av, `Avatar ${idx + 1}`)}</button>`).join('')}
            </div>

            ${lanHost ? `<div class="home-lan-chip" title="Endereço na rede local"><span>Rede local:</span><strong>${escapeHtml(lanHost)}</strong></div>` : ''}
          </div>

          <div class="home-entry-stage">
            <div class="home-mode-highlights">
              <div class="mode-highlight-card">
                <span class="mode-highlight-icon">${uiIcon('gamepad', 18)}</span>
                <div><strong>Clássico</strong><small>Regras tradicionais, roleta e votação sincronizada.</small></div>
              </div>
              <div class="mode-highlight-card is-overdrive">
                <span class="mode-highlight-icon">${uiIcon('bolt', 18)}</span>
                <div><strong>Sobrecarga</strong><small>Categoria Dourada 2x, mutadores e Pânico Pós-STOP de 10s.</small></div>
              </div>
            </div>

            <div class="simple-field-block">
              <label class="field-label" for="player-name">SEU APELIDO</label>
              <input id="player-name" class="text-input" maxlength="20" autocomplete="nickname" value="${escapeHtml(draftPlayerName)}" placeholder="Digite seu apelido..." />
            </div>

            <div class="home-actions public-room-actions">
              <button type="button" class="secondary-btn arcade-create-btn" data-action="create-room">＋ CRIAR SALA</button>
              <button type="button" class="outline-btn public-rooms-toggle ${roomBrowserOpen ? 'is-active' : ''}" data-action="search-rooms">${roomBrowserOpen ? `${uiIcon('chevron-left', 17)} OCULTAR SALAS` : `${uiIcon('gamepad', 17)} PROCURAR SALAS`}</button>
            </div>

            <div id="public-rooms-container">${renderPublicRooms()}</div>
          </div>
        </div>
      </section>`;
  }

  function renderPublicRooms() {
    if (!roomBrowserOpen) {
      return '<p class="public-rooms-hint">Crie uma sala ou procure partidas públicas abertas nesta rede local.</p>';
    }
    const inviteBanner = pendingRoomId
      ? '<div class="public-room-invite-banner">Você recebeu um convite para uma sala. Informe seu apelido e clique em ENTRAR.</div>'
      : '';
    if (publicRoomsLoading && !publicRooms.length) {
      return `${inviteBanner}<section class="public-rooms-panel"><div class="public-rooms-header"><strong>SALAS PÚBLICAS</strong><span>Procurando...</span></div><div class="public-rooms-empty">Buscando salas disponíveis nesta rede...</div></section>`;
    }
    const cards = publicRooms.map(room => {
      const isInvited = pendingRoomId && room.id === pendingRoomId;
      const canJoin = Boolean(room.canJoin);
      const status = canJoin ? 'ENTRAR' : Number(room.reservedCount) >= Number(room.maxPlayers) ? 'LOTADA' : 'INDISPONÍVEL';
      const isOverdrive = room.gameMode === 'sobrecarga';
      return `<article class="public-room-card ${isInvited ? 'is-invited' : ''}">
        <div class="public-room-host-avatar">${renderAvatarImage(room.hostAvatar || AVATAR_LIST[0], room.hostName || 'Anfitrião')}</div>
        <div class="public-room-details">
          <div class="public-room-title-row">
            <strong>${escapeHtml(room.hostName || 'Anfitrião')}</strong>
            <span class="room-mode-tag ${isOverdrive ? 'is-overdrive' : ''}">${isOverdrive ? 'SOBRECARGA' : 'CLÁSSICO'}</span>
          </div>
          <span>${Number(room.playerCount) || 0} conectados · ${Number(room.reservedCount ?? room.playerCount) || 0}/${Number(room.maxPlayers) || 10} vagas · ${Number(room.rounds) || 8} rodadas</span>
        </div>
        <button type="button" class="public-room-join" data-action="join-public-room" data-room-id="${escapeHtml(room.id)}" ${canJoin ? '' : 'disabled'}>${status}</button>
      </article>`;
    }).join('');
    return `${inviteBanner}<section class="public-rooms-panel">
      <div class="public-rooms-header"><strong>SALAS PÚBLICAS</strong><button type="button" data-action="refresh-rooms" class="public-rooms-refresh">ATUALIZAR</button></div>
      ${publicRoomsError ? `<p class="public-rooms-empty is-error">${escapeHtml(publicRoomsError)}</p>` : ''}
      ${cards || `<p class="public-rooms-empty">${pendingRoomId ? 'A sala do convite não está mais disponível.' : 'Nenhuma sala aberta no momento. Crie uma e convide seus amigos!'}</p>`}
    </section>`;
  }

  function renderPublicRoomsIntoDom() {
    const container = document.getElementById('public-rooms-container');
    if (container) container.innerHTML = renderPublicRooms();
  }

  async function loadPublicRooms(quiet = false) {
    if (!roomBrowserOpen || state || (quiet && publicRoomsLoading)) return;
    publicRoomsLoading = true;
    if (!quiet) renderPublicRoomsIntoDom();
    try {
      const response = await fetch('/api/rooms', { cache: 'no-store' });
      if (!response.ok) throw new Error('Não foi possível consultar as salas desta rede.');
      const result = await response.json();
      publicRooms = Array.isArray(result.rooms) ? result.rooms : [];
      publicRoomsError = '';
    } catch (error) {
      publicRoomsError = error?.message || 'Não foi possível consultar as salas desta rede.';
    } finally {
      publicRoomsLoading = false;
      renderPublicRoomsIntoDom();
    }
  }

  function renderTopbar() {
    const inLobby = state.phase === 'lobby';
    const isOverdrive = state.settings?.gameMode === 'sobrecarga';
    const leftRibbonContent = inLobby
      ? `<div class="ribbon-room-info">
          <span class="ribbon-room-code">SALA PÚBLICA · ${isOverdrive ? 'SOBRECARGA' : 'CLÁSSICO'}</span>
          <strong class="ribbon-room-title">CONFIGURAÇÕES</strong>
        </div>`
      : `<div class="ribbon-round-info">
          <span class="ribbon-round-label">RODADA</span>
          <strong class="ribbon-round-value">${state.round}/${state.settings.rounds}</strong>
          <span class="ribbon-mode-pill ${isOverdrive ? 'is-overdrive' : ''}">${isOverdrive ? 'SOBRECARGA' : 'CLÁSSICO'}</span>
        </div>`;

    const centerHexInner = inLobby
      ? `<div class="hex-gear-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="52" height="52" aria-hidden="true">
            <path d="M19.14 12.94c.04-.31.06-.62.06-.94s-.02-.63-.06-.94l2.03-1.58a.5.5 0 0 0 .12-.64l-1.92-3.32a.5.5 0 0 0-.61-.22l-2.39.96a7.28 7.28 0 0 0-1.63-.94l-.36-2.54A.49.49 0 0 0 13.89 2h-3.78a.49.49 0 0 0-.49.42L9.26 4.96a7.28 7.28 0 0 0-1.63.94l-2.39-.96a.5.5 0 0 0-.61.22L2.71 8.48a.5.5 0 0 0 .12.64l2.03 1.58c-.04.31-.06.62-.06.94s.02.63.06.94l-2.03 1.58a.5.5 0 0 0-.12.64l1.92 3.32c.12.2.36.29.61.22l2.39-.96c.5.39 1.05.71 1.63.94l.36 2.54c.04.24.25.42.49.42h3.78c.24 0 .45-.18.49-.42l.36-2.54a7.28 7.28 0 0 0 1.63-.94l2.39.96c.23.09.49-.01.61-.22l1.92-3.32a.5.5 0 0 0-.12-.64l-2.03-1.58ZM12 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7Z" fill="#FF6B35"/>
          </svg>
        </div>`
      : `<div class="letter-tile"><strong>${escapeHtml(state.letter || '?')}</strong></div>`;

    return `<header class="topbar stopots-topbar">
      <div class="topbar-brand">
        ${renderLogoMark()}
      </div>

      <div class="stopots-top-ribbon">
        <div class="ribbon-wing ribbon-wing-left">
          ${leftRibbonContent}
        </div>

        <div class="stopots-giant-hex">
          <div class="giant-hex-outer">
            <div class="giant-hex-inner">
              ${centerHexInner}
            </div>
          </div>
        </div>

        <div class="ribbon-wing ribbon-wing-right">
          <button type="button" class="ribbon-circle-btn ${soundEnabled ? '' : 'is-muted'}" data-action="toggle-sound" title="Alternar som" aria-label="Alternar efeitos sonoros">${uiIcon(soundEnabled ? 'volume' : 'volume-off', 20)}</button>
          <button type="button" class="ribbon-circle-btn" data-action="copy-invite" title="Compartilhar sala pela rede local" aria-label="Copiar link de convite">
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">
              <circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/>
              <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/>
            </svg>
          </button>
        </div>
      </div>

      <div class="topbar-right">
        <button type="button" class="outline-btn help-guide-btn" data-action="show-rules" aria-label="Abrir guia de como jogar e configurações da sala" title="Como jogar e configurações da sala">${uiIcon('info', 16)}<span>COMO JOGAR</span></button>
        <button type="button" class="stopots-exit-btn outline-btn" data-action="leave-room">SAIR <span>X</span></button>
      </div>
    </header>`;
  }

  function playerRow(player, rankIndex = 0) {
    const connected = player.connected !== false;
    const isMe = state?.me?.id === player.id;
    const isPlaying = state?.phase === 'playing';
    const total = getMatchCategories().length || 12;
    const filled = Number(player.filledCount) || 0;
    const pct = total ? Math.min(100, Math.round((filled / total) * 100)) : 0;
    const isComplete = isPlaying && filled >= total;
    return `<div class="player-row lobby-player stopots-player-card ${connected ? '' : 'player-offline'} ${isMe ? 'is-me' : ''} ${isComplete ? 'is-complete' : ''}" data-player-id="${safeId(player.id)}">
      <div class="stopots-avatar-wrap">
        <div class="player-avatar">${renderAvatarImage(player.avatar, `Avatar de ${player.name}`)}</div>
        <span class="avatar-mini-badge ${connected ? 'is-online' : 'is-offline'}">${connected ? '●' : '○'}</span>
      </div>
      <div class="player-meta stopots-player-meta">
        <div class="player-name lobby-player-name">${escapeHtml(player.name)}${isMe ? ' <em class="player-you-tag">você</em>' : ''}${connected ? '' : '<small> · reconectando</small>'}</div>
        <div class="player-stats-line">
          <div class="stopots-score-pill">
            <span class="score-star">${uiIcon('coin', 14)}</span>
            <strong class="score-val">${player.score}</strong>
          </div>
          ${isPlaying ? `<span class="player-progress-count" title="Categorias preenchidas">${filled}/${total}</span>` : (state?.phase !== 'lobby' ? `<span class="player-rank-badge">#${rankIndex + 1}</span>` : '')}
        </div>
        ${isPlaying ? `<div class="player-progress-bar" aria-hidden="true"><span class="player-progress-fill" style="width:${pct}%"></span></div>` : ''}
        <div class="player-detail sr-only">${connected ? `${player.score} pts · ${filled} respostas` : 'Desconectado · vaga reservada'}</div>
      </div>
      ${player.isHost ? `<span class="host-crown stopots-crown-badge" title="ANFITRIÃO">${uiIcon('crown', 16)}</span>` : ''}
    </div>`;
  }

  function renderEmptySlot() {
    return `<div class="stopots-empty-slot">
      <div class="empty-slot-avatar">
        <svg viewBox="0 0 36 36" fill="none">
          <circle cx="18" cy="18" r="15" stroke="currentColor" stroke-width="2.2" opacity="0.7"/>
          <circle cx="13" cy="15" r="1.8" fill="currentColor"/>
          <circle cx="23" cy="15" r="1.8" fill="currentColor"/>
          <path d="M13 22.5C14.5 24.5 21.5 24.5 23 22.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>
        </svg>
      </div>
      <span class="empty-slot-label">Aguardando jogador...</span>
    </div>`;
  }

  function renderPlayerSidebar(inLobby = false) {
    const host = isHost();
    const maxPlayers = getRoomMaxPlayers();
    const connected = connectedPlayerCount();
    const playersList = inLobby
      ? [...state.players]
      : [...state.players].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name, 'pt-BR'));

    // Keep sidebar clean: show at most 2 subtle open slots only in the lobby when waiting for players.
    const emptyCount = inLobby ? Math.max(0, Math.min(2, maxPlayers - playersList.length)) : 0;
    const emptySlotsHtml = Array.from({ length: emptyCount }, () => renderEmptySlot()).join('');

    const playerCountsOptions = [4, 6, 8, 10, 15, 20, 30, 50];
    if (!playerCountsOptions.includes(maxPlayers)) playerCountsOptions.push(maxPlayers);
    playerCountsOptions.sort((a, b) => a - b);

    const sidebarHeaderHtml = inLobby ? `
      <div class="stopots-col-header">
        <span class="col-icon">${uiIcon('user', 18)}</span>
        <span class="col-title">JOGADORES <em>${connected}/${maxPlayers}</em></span>
      </div>
      <div class="stopots-capacity-control">
        ${host
          ? `<select class="select-input stopots-select" data-setting="maxPlayers" aria-label="Quantidade de jogadores">
              ${playerCountsOptions.map(val => `<option value="${val}" ${maxPlayers === val ? 'selected' : ''}>Até ${val} jogadores</option>`).join('')}
            </select>`
          : `<div class="stopots-readonly-box">Até ${maxPlayers} jogadores</div>`}
      </div>
    ` : `
      <div class="stopots-col-header">
        <span class="col-icon">${uiIcon('user', 18)}</span>
        <span class="col-title">${state.phase === 'playing' ? 'NA RODADA' : 'PLACAR'} <em>${connected}</em></span>
      </div>
    `;

    return `<aside class="panel side-panel stopots-left-col">
      ${sidebarHeaderHtml}
      <div class="player-list lobby-player-grid stopots-slots-list" id="players-scroll-list">
        ${playersList.map((player, idx) => playerRow(player, idx)).join('')}
        ${emptySlotsHtml}
      </div>
    </aside>`;
  }

  function renderChatMessage(message) {
    const time = new Date(message.at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    if (message.isStopAlert || (message.system && /gritou STOP!/i.test(message.text))) {
      const pName = message.playerName || message.text.replace(/\s*gritou STOP!.*$/i, '');
      const pAvatar = message.avatar || AVATAR_LIST[0];
      return `<div class="chat-message chat-stop-event">
        <div class="chat-stop-avatar">${renderAvatarImage(pAvatar, `Avatar de ${pName}`)}</div>
        <div class="chat-stop-content"><strong>${escapeHtml(pName)}</strong><span>gritou STOP!</span><time>${time}</time></div>
      </div>`;
    }
    if (message.system) {
      return `<div class="chat-system-row"><span class="chat-system-icon" aria-hidden="true">ⓘ</span><span>${escapeHtml(message.text || 'Aviso da sala')}</span><time>${time}</time></div>`;
    }
    const playerName = String(message.playerName || 'Jogador');
    return `<article class="chat-message chat-player-message">
      <div class="chat-message-avatar">${renderAvatarImage(message.avatar, `Avatar de ${playerName}`)}</div>
      <div class="chat-message-main"><div class="chat-message-meta"><strong>${escapeHtml(playerName)}</strong><time>${time}</time></div>
        <div class="chat-message-bubble">${escapeHtml(message.text || '')}</div>
      </div>
    </article>`;
  }

  function renderChat() {
    const messages = (state.chat || []).map(renderChatMessage).join('');
    const canDecrease = chatFontSize > CHAT_FONT_SIZES[0];
    const canIncrease = chatFontSize < CHAT_FONT_SIZES[CHAT_FONT_SIZES.length - 1];
    return `<aside class="panel chat-panel stopots-right-col" style="--chat-font-size:${chatFontSize}px" aria-label="Chat da sala">
      <header class="chat-panel-header">
        <div class="chat-panel-top-row">
          <div class="chat-panel-heading"><span class="chat-header-mark">${uiIcon('chat', 16)}</span><strong>CHAT DA SALA</strong></div>
          <div class="chat-font-controls" role="group" aria-label="Tamanho da fonte do chat">
            <button type="button" class="chat-font-btn" data-action="chat-font-decrease" aria-label="Diminuir fonte do chat" title="Diminuir fonte" ${canDecrease ? '' : 'disabled'}>A−</button>
            <button type="button" class="chat-font-btn chat-font-reset" data-action="chat-font-reset" aria-label="Restaurar fonte padrão do chat" title="Tamanho padrão">A</button>
            <button type="button" class="chat-font-btn" data-action="chat-font-increase" aria-label="Aumentar fonte do chat" title="Aumentar fonte" ${canIncrease ? '' : 'disabled'}>A+</button>
          </div>
        </div>
        <small class="chat-panel-sub">Converse e envie reações em tempo real</small>
      </header>
      <div class="stopots-chat-stage"><div class="chat-list" id="chat-list" role="log" aria-label="Mensagens da sala" aria-live="polite" aria-relevant="additions">${messages || '<div class="chat-empty-state">Ainda não há mensagens. Diga oi para a sala!</div>'}</div></div>
      <div class="stopots-chat-footer">
        <div class="stopots-sticker-bar" aria-label="Enviar figurinha rápida">
          ${STICKER_REACTIONS.map(st => `<button type="button" class="sticker-face-btn" data-action="send-sticker" data-sticker="${escapeHtml(st.text)}" title="${escapeHtml(st.text)}"><span>${st.icon}</span></button>`).join('')}
        </div>
        <form class="chat-form stopots-chat-form" id="chat-form">
          <input id="chat-input" class="chat-input" maxlength="240" placeholder="Escreva uma mensagem..." autocomplete="off" aria-label="Mensagem para o chat" />
          <button class="chat-send" type="submit" aria-label="Enviar mensagem">${uiIcon('send', 18)}</button>
        </form>
      </div>
    </aside>`;
  }

  function renderRulesModal() {
    if (!rulesModalOpen) return '';
    const settings = state.settings || {};
    const host = isHost();
    const letterCount = getActiveLetters(settings).length;
    const categories = Array.isArray(settings.categories) ? settings.categories : [];
    const isOverdrive = settings.gameMode === 'sobrecarga';
    return `<div class="rules-modal-backdrop" role="presentation" data-action="close-rules">
      <section class="rules-modal" role="dialog" aria-modal="true" aria-labelledby="rules-modal-title">
        <header class="rules-modal-header"><div><span class="rules-kicker">GUIA RÁPIDO</span><h2 id="rules-modal-title">Como jogar StoopON!</h2></div><button type="button" class="rules-close-btn" data-action="close-rules" aria-label="Fechar tutorial">×</button></header>
        <div class="rules-modal-content">
          <section class="rules-guide-section"><h3>Como funciona a partida</h3><ol class="rules-steps">
            <li><strong>Entre na sala</strong><span>Espere pelo menos mais um jogador e o anfitrião iniciar.</span></li>
            <li><strong>Veja a letra sorteada</strong><span>Uma letra é escolhida pelo servidor no início de cada rodada.</span></li>
            <li><strong>Preencha as categorias</strong><span>Use Enter para pular para o próximo campo vazio e Ctrl+Enter para apertar STOP!</span></li>
            <li><strong>Grite STOP!</strong><span>O botão só libera quando todas as categorias estiverem preenchidas.</span></li>
            <li><strong>Revise as respostas</strong><span>Na votação, marque cada resposta como válida ou inválida. Use AVANÇAR quando terminar; a sala avança quando todos estiverem prontos.</span></li>
          </ol></section>
          <section class="rules-guide-section"><h3>Pontuação</h3><div class="rules-score-grid"><div><b>10 pts</b><span>Resposta válida e única</span></div><div><b>5 pts</b><span>Resposta válida repetida</span></div><div><b>0 pts</b><span>Resposta inválida ou vazia</span></div></div></section>
          <section class="rules-guide-section"><h3>Modo Sobrecarga (NOVO)</h3><div class="rules-overdrive-box">
            <p>No modo <strong>Sobrecarga</strong>, cada rodada sorteia uma <strong>Categoria Dourada (2x)</strong> e um <strong>Mutador</strong> (Palavra Longa +3 pts, Curto e Grosso máx. 6 letras, Letra Banida ou Tudo ou Nada -3 pts por erro). Além disso, apertar <strong>STOP!</strong> dispara uma contagem de <strong>Pânico Pós-STOP (10s)</strong> para os rivais salvarem respostas — e quem acionou o STOP ganha <strong>+5 pts</strong> se acertar tudo!</p>
          </div></section>
          <section class="rules-guide-section"><h3>${host ? 'Guia do anfitrião · configurações da sala' : 'Configurações desta sala'}</h3><div class="rules-settings-list">
            <div><strong>Modo de jogo</strong><span>${gameModeLabel(settings.gameMode)}${isOverdrive ? ' (Categoria Dourada 2x + Mutadores + Pânico 10s)' : ' (regras tradicionais)'}.</span></div>
            <div><strong>Rodadas</strong><span>${Number(settings.rounds) || 8} no total. Define quantas letras serão sorteadas.</span></div>
            <div><strong>Tempo por rodada</strong><span>${Number(settings.duration) || 90} segundos para preencher as respostas.</span></div>
            <div><strong>Modo STOP</strong><span>${stopModeLabel(settings.stopMode)}. Atualmente, palavras compostas estão ${settings.compoundWords ? 'permitidas' : 'bloqueadas'} e palavras repetidas estão ${settings.noRepeatWords ? 'bloqueadas' : 'permitidas'}.</span></div>
            <div><strong>Jogadores</strong><span>Limite atual de ${Number(settings.maxPlayers) || Number(state.maxPlayers) || 10} participantes.</span></div>
            <div><strong>Categorias</strong><span>${categories.length} temas configurados; até 12 são usados em cada partida.</span></div>
            <div><strong>Letras</strong><span>${letterCount} letras habilitadas para o sorteio${settings.includeRareLetters ? ', incluindo letras raras' : ', sem letras raras por padrão'}. O anfitrião pode ativar ou desativar letras no quadro.</span></div>
            <div><strong>Palavras compostas</strong><span>${settings.compoundWords ? 'Permitidas' : 'Não permitidas'}.</span></div>
            <div><strong>Repetir palavras</strong><span>${settings.noRepeatWords ? 'Uma palavra não deve ser repetida pelo mesmo jogador' : 'Repetições permitidas'}.</span></div>
          </div><div class="rules-category-summary"><strong>Temas configurados:</strong>${categories.map(category => `<span>${escapeHtml(category)}</span>`).join('')}</div>${host ? '<p class="rules-host-tip">Guia do anfitrião: antes de iniciar, defina modo de jogo, número de rodadas, tempo, quantidade máxima de jogadores, categorias e letras disponíveis. Escolha o modo STOP e revise as opções de palavras compostas e repetidas. Inicie quando houver pelo menos dois jogadores conectados. Durante a partida, as configurações ficam bloqueadas para todos.</p>' : '<p class="rules-host-tip">Somente o anfitrião pode alterar as configurações no lobby. Consulte-o caso queira mudar as regras antes do início.</p>'}</section>
        </div>
        <footer class="rules-modal-footer"><button type="button" class="rules-done-btn" data-action="close-rules">ENTENDI, VAMOS JOGAR</button></footer>
      </section>
    </div>`;
  }

  function renderLettersGrid(settings, host) {
    const activeSet = new Set(getActiveLetters(settings));
    return `<div class="stopots-letters-section">
      <div class="stopots-col-header">
        <span class="col-icon">${uiIcon('alphabet', 18)}</span>
        <span class="col-title">LETRAS <em id="active-letters-count">(${activeSet.size})</em></span>
      </div>
      <div class="stopots-letters-grid">
        ${LETTER_ROWS.map(row => `<div class="stopots-letter-row">
          ${row.map(letter => {
            const enabled = activeSet.has(letter);
            return `<button type="button"
              class="stopots-letter-btn ${enabled ? 'is-enabled' : 'is-disabled'}"
              data-action="toggle-letter"
              data-letter="${letter}"
              ${host ? '' : 'disabled'}
              aria-pressed="${enabled}"
              title="${enabled ? `Letra ${letter} ativa` : `Letra ${letter} desativada`}">
              ${letter}
            </button>`;
          }).join('')}
        </div>`).join('')}
      </div>
    </div>`;
  }

  function renderSettings() {
    const host = isHost();
    const settings = state.settings;
    const roundOptions = [1, 2, 3, 5, 8, 10, 12, 15, 20];
    const durationOptions = [
      { value: 30, label: 'Muito Rápido (30s)' },
      { value: 45, label: 'Rápido (45s)' },
      { value: 60, label: 'Curto (60s)' },
      { value: 75, label: 'Normal (75s)' },
      { value: 90, label: 'Médio (90s)' },
      { value: 120, label: 'Longo (120s)' },
      { value: 150, label: 'Muito Longo (150s)' },
      { value: 180, label: 'Máximo (180s)' }
    ];
    const currentStopMode = settings.stopMode || 'padrao';
    const currentGameMode = settings.gameMode || 'classico';
    const isOverdrive = currentGameMode === 'sobrecarga';
    const catCount = settings.categories.length;
    const willDraw12 = catCount > MAX_MATCH_CATEGORIES;

    return `<section class="panel settings-panel stopots-center-col ${host ? 'host-settings-panel' : 'guest-settings'}">
      <span class="sr-only">${host ? 'ANFITRIÃO' : 'CONVIDADO'}</span>
      <div class="stopots-lobby-grid">
        <div class="stopots-params-col">
          <div class="stopots-param-block mode-param-block ${isOverdrive ? 'is-overdrive' : ''}">
            <label class="stopots-col-header" for="game-mode-setting">
              <span class="col-icon">${uiIcon(isOverdrive ? 'bolt' : 'gamepad', 18)}</span>
              <span class="col-title">MODO DE JOGO</span>
            </label>
            ${host
              ? `<select class="select-input stopots-select" id="game-mode-setting" data-setting="gameMode">
                  <option value="classico" ${currentGameMode === 'classico' ? 'selected' : ''}>Clássico</option>
                  <option value="sobrecarga" ${currentGameMode === 'sobrecarga' ? 'selected' : ''}>Sobrecarga (2x + Mutadores)</option>
                </select>`
              : `<div class="stopots-readonly-box">${gameModeLabel(currentGameMode)}</div>`}
            <p class="mode-param-note">${isOverdrive
              ? 'Categoria Dourada 2x, Mutador de rodada e Pânico Pós-STOP de 10s.'
              : 'Regras tradicionais de Stop com votação sincronizada.'}</p>
          </div>

          <div class="stopots-param-block">
            <label class="stopots-col-header" for="rounds-setting">
              <span class="col-icon">${uiIcon('refresh', 18)}</span>
              <span class="col-title">RODADAS</span>
            </label>
            ${host
              ? `<select class="select-input stopots-select" id="rounds-setting" data-setting="rounds">
                  ${roundOptions.map(value => `<option value="${value}" ${settings.rounds === value ? 'selected' : ''}>${value} ${value === 1 ? 'Rodada' : 'Rodadas'}</option>`).join('')}
                </select>`
              : `<div class="stopots-readonly-box">${settings.rounds} ${settings.rounds === 1 ? 'Rodada' : 'Rodadas'}</div>`}
          </div>

          <div class="stopots-param-block">
            <label class="stopots-col-header" for="stop-mode-setting" title="Define o nível de validação automática ao apertar STOP">
              <span class="col-icon">${uiIcon('stop-mode', 18)}</span>
              <span class="col-title">STOP <small>ⓘ</small></span>
            </label>
            ${host
              ? `<select class="select-input stopots-select" id="stop-mode-setting" data-setting="stopMode">
                  <option value="padrao" ${currentStopMode === 'padrao' ? 'selected' : ''}>Padrão</option>
                  <option value="rigoroso" ${currentStopMode === 'rigoroso' ? 'selected' : ''}>Rigoroso</option>
                  <option value="livre" ${currentStopMode === 'livre' ? 'selected' : ''}>Livre</option>
                </select>`
              : `<div class="stopots-readonly-box">${stopModeLabel(currentStopMode)}</div>`}
          </div>

          <div class="stopots-param-block">
            <label class="stopots-col-header" for="duration-setting">
              <span class="col-icon">${uiIcon('clock', 18)}</span>
              <span class="col-title">TEMPO</span>
            </label>
            ${host
              ? `<select class="select-input stopots-select" id="duration-setting" data-setting="duration">
                  ${durationOptions.map(opt => `<option value="${opt.value}" ${settings.duration === opt.value ? 'selected' : ''}>${opt.label}</option>`).join('')}
                </select>`
              : `<div class="stopots-readonly-box">${durationLabel(settings.duration)}</div>`}
          </div>
        </div>

        <div class="stopots-cat-letters-col">
          <div class="stopots-categories-section">
            <div class="stopots-section-top">
              <div class="stopots-col-header">
                <span class="col-icon">${uiIcon('layers', 18)}</span>
                <span class="col-title">CATEGORIAS <em>(${catCount}/${MAX_LOBBY_CATEGORIES})</em></span>
              </div>
              ${host ? `<div class="stopots-cat-tools">
                <button type="button" class="stopots-tool-pill" data-action="reset-categories" title="Alternar pacote sugerido">${uiIcon('refresh', 15)}</button>
                <button type="button" class="stopots-tool-pill" data-action="clear-categories" title="Reduzir para os 3 primeiros temas">${uiIcon('trash', 15)}</button>
              </div>` : ''}
            </div>

            ${host ? `<div class="category-preset-row" role="group" aria-label="Pacotes prontos de categorias">
              ${Object.entries(CATEGORY_PRESETS).map(([presetId, preset]) => `<button type="button" class="preset-chip-btn" data-action="apply-category-preset" data-preset="${presetId}">${escapeHtml(preset.label)}</button>`).join('')}
            </div>` : ''}

            <div class="stopots-draw-note">
              ${willDraw12
                ? `${uiIcon('dice', 15)} Sorteio automático: <b>12 temas</b> serão sorteados entre os ${catCount} ao iniciar`
                : `Até ${MAX_LOBBY_CATEGORIES} temas no lobby (máx. ${MAX_MATCH_CATEGORIES} sorteados para a partida)`}
            </div>

            <div class="stopots-categories-box ${host ? '' : 'is-guest-box'}" id="categories-scroll-box">
              <div class="category-chip-list stopots-chip-list">
                ${settings.categories.map(category => `<span class="category-chip stopots-cat-pill">
                  <b>${escapeHtml(category)}</b>
                  ${host ? `<button type="button" data-action="remove-category" data-category="${escapeHtml(category)}" aria-label="Remover ${escapeHtml(category)}" title="Remover categoria">×</button>` : ''}
                </span>`).join('')}
              </div>
            </div>

            ${host ? `<form class="category-add-form stopots-cat-form" id="category-form">
              <input id="new-category-input" class="text-input stopots-cat-input" maxlength="26" placeholder="Nova categoria (até 16)..." ${catCount >= MAX_LOBBY_CATEGORIES ? 'disabled' : ''} />
              <button type="submit" class="stopots-add-btn" ${catCount >= MAX_LOBBY_CATEGORIES ? 'disabled' : ''}><span>+</span> ADD</button>
            </form>` : ''}
          </div>

          ${renderLettersGrid(settings, host)}
        </div>
      </div>
    </section>`;
  }

  function renderLobbyBottomBar() {
    const host = isHost();
    const connected = connectedPlayerCount();
    const canStart = connected >= 2 && state.settings.categories.length >= 3 && state.phase === 'lobby';
    if (host) {
      return `<footer class="stopots-bottom-bar">
        <button type="button" class="stopots-yellow-hex-btn lobby-start" data-action="start-game" ${canStart ? '' : 'disabled'} aria-label="COMEÇAR PARTIDA">
          <span class="hex-btn-badge">${uiIcon('gamepad', 20)}</span>
          <span class="hex-btn-text">${canStart ? 'INICIAR PARTIDA' : `AGUARDANDO JOGADORES (${connected}/2)`}</span>
          <span class="sr-only">COMEÇAR PARTIDA</span>
        </button>
      </footer>`;
    }
    return `<footer class="stopots-bottom-bar stopots-guest-footer">
      <div class="guest-waiting-hex" aria-hidden="true">${uiIcon('settings', 20)}</div>
      <div class="guest-waiting-text">O anfitrião está configurando a partida...</div>
    </footer>`;
  }

  function renderLobby(animateScene = false) {
    return `<div class="room-wrap stopots-board ${animateScene ? 'scene-enter' : ''}">
      ${renderTopbar()}
      <div class="room-grid stopots-3col-grid">
        ${renderPlayerSidebar(true)}
        ${renderSettings()}
        ${renderChat()}
      </div>
      ${renderLobbyBottomBar()}
      ${renderRulesModal()}
    </div>`;
  }

  function renderOverdriveHud() {
    if (state.settings?.gameMode !== 'sobrecarga') return '';
    const golden = state.goldenCategory;
    const mutator = state.mutator;
    const panicBanner = state.panicActive
      ? `<div class="overdrive-panic-banner" role="alert">
          <span class="panic-badge">${uiIcon('bolt', 16)} PÂNICO PÓS-STOP</span>
          <span><strong>${escapeHtml(state.panicTriggeredBy?.name || 'Alguém')}</strong> completou tudo! Últimos segundos para salvar suas respostas!</span>
        </div>`
      : '';
    return `${panicBanner}
      <div class="overdrive-hud-strip" aria-label="Regras ativas do Modo Sobrecarga">
        ${golden ? `<div class="overdrive-pill is-golden">
          <span class="overdrive-pill-icon">${uiIcon('star', 15)}</span>
          <div><small>CATEGORIA DOURADA (2x)</small><strong>${escapeHtml(golden)}</strong></div>
        </div>` : ''}
        ${mutator ? `<div class="overdrive-pill is-mutator" title="${escapeHtml(mutator.description || '')}">
          <span class="overdrive-pill-icon">${uiIcon('bolt', 15)}</span>
          <div><small>MUTADOR · ${escapeHtml(mutator.name)}</small><strong>${escapeHtml(mutator.shortTag || mutator.description)}</strong></div>
        </div>` : ''}
      </div>`;
  }

  function renderAnswerBoard() {
    const myAnswers = state.me?.id ? (state.players.find(player => player.id === state.me.id)?.answers ?? {}) : {};
    const matchCategories = getMatchCategories();
    const isOverdrive = state.settings?.gameMode === 'sobrecarga';
    const fields = matchCategories.map(category => {
      const id = `answer-${safeId(category)}`;
      const draftValue = Object.prototype.hasOwnProperty.call(answerDrafts, category) ? answerDrafts[category] : (myAnswers[category] || '');
      const filled = String(draftValue).trim().length > 0;
      const isGolden = isOverdrive && state.goldenCategory === category;
      const warn = getLiveFieldWarning(category, draftValue);
      return `<div class="answer-field stopots-answer-card ${filled ? 'is-filled' : ''} ${isGolden ? 'is-golden' : ''} ${warn ? 'is-warn' : ''}">
        <div class="answer-card-head">
          <label for="${id}">${escapeHtml(category)}</label>
          ${isGolden ? '<span class="golden-badge" title="Categoria Dourada vale o dobro de pontos">2x</span>' : ''}
          <span class="field-live-warn" data-warn-for="${escapeHtml(category)}">${escapeHtml(warn)}</span>
        </div>
        <input id="${id}" class="answer-input" data-answer-category="${escapeHtml(category)}" maxlength="80" value="${escapeHtml(draftValue)}" placeholder="Letra ${escapeHtml(state.letter || '')}..." autocomplete="off" autocapitalize="sentences" spellcheck="false" enterkeyhint="next" aria-label="Resposta para ${escapeHtml(category)}" />
      </div>`;
    }).join('');
    const filledCount = matchCategories.filter(category => String(answerDrafts[category] ?? myAnswers[category] ?? '').trim()).length;
    const total = matchCategories.length;
    return `<div class="stopots-stage-head compact-play-head">
        <div class="play-head-left">
          <h2 class="stopots-yellow-title">LETRA ${escapeHtml(state.letter)}</h2>
          <span class="play-kbd-hint">Enter: próximo · Ctrl+Enter: STOP!</span>
        </div>
        <p class="stopots-stage-sub">Preencha tudo e aperte STOP · <strong class="answer-counter"><strong>${filledCount}</strong><span>/${total}</span></strong></p>
      </div>
      ${renderOverdriveHud()}
      <div class="answer-grid stopots-play-grid">${fields}</div>
      <div class="answer-progress sr-only"><div><span>Progresso</span><strong>${filledCount}/${total}</strong></div><div class="answer-progress-track"><span style="width:${total ? filledCount / total * 100 : 0}%"></span></div></div>
      <div class="stopots-timer-bar ${state.panicActive ? 'is-panic' : ''}">
        <div class="timer-clock-icon" title="Tempo restante">${uiIcon(state.panicActive ? 'bolt' : 'clock', 17)}</div>
        <div class="timer-track-wrap">
          <div class="timer-striped-fill" id="round-progress"></div>
        </div>
        <span class="timer-value" id="timer-value">--:--</span>
      </div>`;
  }

  function updateAnswerUi() {
    if (!state || state.phase !== 'playing') return;
    const matchCategories = getMatchCategories();
    const total = matchCategories.length;
    const filled = matchCategories.filter(category => String(answerDrafts[category] ?? '').trim()).length;
    const ready = filled === total && !state.panicActive;
    const counter = document.querySelector?.('.answer-counter');
    if (counter) counter.innerHTML = `<strong>${filled}</strong><span>/${total}</span>`;
    const progress = document.querySelector?.('.answer-progress-track span');
    if (progress) progress.style.width = `${total ? filled / total * 100 : 0}%`;
    const progressText = document.querySelector?.('.answer-progress > div:first-child strong');
    if (progressText) progressText.textContent = `${filled}/${total}`;
    const stopButton = document.querySelector?.('[data-action="stop-round"]');
    if (stopButton) {
      stopButton.disabled = !ready;
    }
    const hint = document.querySelector?.('.stop-hint');
    if (hint) hint.textContent = state.panicActive
      ? 'Pânico Pós-STOP em andamento! Salve suas respostas!'
      : ready
        ? 'Tudo preenchido. Seja o primeiro a apertar STOP!'
        : `Faltam ${total - filled} categoria(s).`;
    for (const field of document.querySelectorAll?.('.answer-field') || []) {
      const input = field.querySelector?.('[data-answer-category]');
      if (!input) continue;
      const category = input.dataset.answerCategory;
      const val = input.value;
      const warn = getLiveFieldWarning(category, val);
      field.classList.toggle('is-filled', String(val).trim().length > 0);
      field.classList.toggle('is-warn', Boolean(warn));
      const warnEl = field.querySelector?.('.field-live-warn');
      if (warnEl) warnEl.textContent = warn;
    }
  }

  function updateVotePillDomInPlace(playerId, category, approved) {
    if (typeof app.querySelector !== 'function') return false;
    const buttons = [...(app.querySelectorAll('[data-action="vote"]') || [])];
    const btn = buttons.find(b => b.dataset.player === playerId && b.dataset.category === category);
    if (!btn) return false;
    btn.dataset.valid = approved ? 'false' : 'true';
    btn.classList.toggle('valid', approved);
    btn.classList.toggle('invalid', !approved);
    btn.classList.add('selected');
    btn.title = approved
      ? 'Clique para marcar como inválida'
      : 'Clique para marcar como válida';
    const row = btn.closest?.('.review-answer-row');
    if (row) {
      row.classList.toggle('is-valid', approved);
      row.classList.toggle('is-invalid', !approved);
      const caption = row.querySelector?.('.stopots-pill-caption');
      if (caption) {
        caption.innerHTML = approved ? '<span class="caption-valid">VALIDADO!</span>' : '';
        caption.hidden = !approved;
      }
    }
    return true;
  }

  function currentReviewCards() {
    const groups = reviewCategories();
    const index = Math.min(Math.max(0, Number(state?.reviewCategoryIndex) || 0), Math.max(0, groups.length - 1));
    return groups[index]?.cards || [];
  }

  function hasVotedCurrentTheme() {
    const cards = currentReviewCards();
    return cards.every(card => typeof card.myVote === 'boolean');
  }

  function hasMarkedReviewReady() {
    return Boolean(state?.me?.id && (state.reviewReadyPlayerIds || state.reviewProgress?.readyPlayerIds || []).includes(state.me.id));
  }

  function renderRoundLetterReveal() {
    if (!roundRevealActive || state?.phase !== 'playing') return '';
    const selectedLetter = String(state.letter || 'A').trim().toUpperCase();
    const letters = [...new Set(getActiveLetters(state.settings || {})
      .map(letter => String(letter).trim().toUpperCase())
      .filter(letter => /^[A-Z]$/.test(letter)))];
    // Keep the server's selected letter on the wheel even if the local settings snapshot is stale.
    if (/^[A-Z]$/.test(selectedLetter) && !letters.includes(selectedLetter)) letters.push(selectedLetter);
    const wheelLetters = letters.length ? letters : [selectedLetter];
    const selectedIndex = Math.max(0, wheelLetters.indexOf(selectedLetter));
    const segment = 360 / wheelLetters.length;
    const endAngle = 360 * 4 + (360 - (selectedIndex * segment + segment / 2));
    const palette = ['#ffd000', '#ff6b35', '#fff8e8'];
    const gradient = wheelLetters.map((letter, index) => `${palette[index % palette.length]} ${index * segment}deg ${(index + 1) * segment}deg`).join(',');
    const overdriveReveal = state.settings?.gameMode === 'sobrecarga'
      ? `<div class="round-reveal-overdrive">
          ${state.goldenCategory ? `<span><strong>2x Dourada:</strong> ${escapeHtml(state.goldenCategory)}</span>` : ''}
          ${state.mutator ? `<span><strong>Mutador:</strong> ${escapeHtml(state.mutator.name)} (${escapeHtml(state.mutator.shortTag)})</span>` : ''}
        </div>`
      : '';
    return `<div class="round-letter-reveal-overlay" role="status" aria-live="polite">
      <div class="round-letter-reveal-card ${roundRevealLanded ? 'is-revealed' : ''}">
        <div class="round-reveal-eyebrow">RODADA ${state.round}${state.settings?.gameMode === 'sobrecarga' ? ' · SOBRECARGA' : ''}</div>
        <div class="round-reveal-wheel" aria-hidden="true">
          <div class="round-reveal-pointer"></div>
          <div class="round-reveal-wheel-face" style="--roulette-end:${endAngle}deg;--roulette-gradient:conic-gradient(${gradient})">${wheelLetters.map((letter, index) => `<span style="--angle:${index * segment + segment / 2}deg">${escapeHtml(letter)}</span>`).join('')}</div>
          <div class="round-reveal-hub"></div>
        </div>
        <h2 class="round-reveal-status">${roundRevealLanded ? 'LETRA SORTEADA' : 'SORTEANDO LETRA...'}</h2>
        <div class="round-reveal-slot">
          <div class="round-reveal-mystery" aria-hidden="true">?</div>
          <div class="round-reveal-letter" aria-label="Letra sorteada: ${escapeHtml(selectedLetter)}">${escapeHtml(selectedLetter)}</div>
        </div>
        ${overdriveReveal}
      </div>
    </div>`;
  }

  function renderReview() {
    const groups = reviewCategories();
    const totalCategories = groups.length;
    const safeIndex = Math.min(Math.max(0, Number(state.reviewCategoryIndex) || 0), Math.max(0, totalCategories - 1));
    const group = groups[safeIndex];
    const categoryLabel = group?.category || 'Sem respostas';
    const isGolden = state.settings?.gameMode === 'sobrecarga' && state.goldenCategory === categoryLabel;
    const reviewEndsAt = Number(state.reviewEndsAt || 0);
    const categoryTimeEnded = reviewEndsAt > 0 && (Date.now() + serverClockOffsetMs) >= reviewEndsAt;
    const cards = group?.cards || [];
    const allVoted = hasVotedCurrentTheme();
    const markedReady = hasMarkedReviewReady();
    const readyCount = (state.reviewReadyPlayerIds || state.reviewProgress?.readyPlayerIds || []).length;
    const totalEligible = connectedPlayerCount();

    if (!group) {
      return `<div class="review-session-complete stopots-review-done">
        <h2 class="stopots-yellow-title">SEM RESPOSTAS</h2>
        <p>Não há respostas para avaliar nesta rodada.</p>
      </div>`;
    }

    return `<div class="stopots-review-head">
        <div class="review-title-line">
          <h2 class="stopots-yellow-title">${escapeHtml(categoryLabel)}</h2>
          ${isGolden ? '<span class="golden-badge is-large">2x DOURADA</span>' : ''}
        </div>
        <p class="stopots-review-subtitle">
          VALIDE AS RESPOSTAS ${safeIndex + 1}/${totalCategories}
          <span class="review-theme-clock-note">· TODOS AVANÇAM JUNTOS AO FIM DO TEMPO</span>
        </p>
      </div>

      <div class="stopots-vote-stage review-vote-actions" id="vote-scroll-stage">
        ${cards.length ? cards.map(card => {
          const approved = isCardApproved(card);
          const autoReason = !card.structuralValid && card.invalidReason ? card.invalidReason : '';
          return `<article class="review-answer-row stopots-pill-item ${approved ? 'is-valid' : 'is-invalid'}">
            <button type="button"
              class="stopots-word-pill vote-btn ${approved ? 'valid selected' : 'invalid selected'}"
              data-action="vote"
              data-player="${escapeHtml(card.playerId)}"
              data-category="${escapeHtml(card.category)}"
              data-valid="${approved ? 'false' : 'true'}"
              ${voteInFlight || categoryTimeEnded ? 'disabled' : ''}
              title="${categoryTimeEnded ? 'A votação deste tema terminou' : approved ? 'Clique para marcar como inválida' : 'Clique para marcar como válida'}">
              <span class="review-answer-word">${escapeHtml(card.value)}</span>
              ${autoReason ? `<small class="review-auto-reason">${escapeHtml(autoReason)}</small>` : ''}
            </button>
            <div class="stopots-pill-caption">
              ${approved ? '<span class="caption-valid">VALIDADO!</span>' : ''}
            </div>
          </article>`;
        }).join('') : '<div class="review-empty-category">Nenhuma resposta enviada nesta categoria.</div>'}
      </div>

      ${categoryTimeEnded ? '<div class="review-expired-note">AGUARDANDO O PRÓXIMO TEMA...</div>' : ''}
      <div class="review-ready-control ${markedReady ? 'is-ready' : ''}">
        <button type="button" class="stopots-yellow-hex-btn review-advance-btn" data-action="advance-review" ${categoryTimeEnded || markedReady || !allVoted ? 'disabled' : ''}>
          <span class="hex-btn-badge">${uiIcon(markedReady ? 'clock' : 'play', 18)}</span>
          <span class="hex-btn-text">${markedReady ? `AGUARDANDO (${readyCount}/${totalEligible})...` : 'AVANÇAR'}</span>
        </button>
        <span class="review-advance-hint">${markedReady ? 'Você já terminou. Aguarde os demais jogadores.' : allVoted ? 'Clique quando terminar. A sala avança quando todos estiverem prontos.' : 'Vote em todas as respostas para liberar o avanço.'}</span>
      </div>
      <div class="stopots-timer-bar review-category-timer ${categoryTimeEnded ? 'is-expired' : ''}">
        <div class="timer-clock-icon">${uiIcon('clock', 17)}</div>
        <div class="timer-track-wrap">
          <div class="timer-striped-fill" id="review-progress"></div>
        </div>
        <span class="timer-value" id="timer-value">--:--</span>
      </div>
      <div class="review-ready-note">Se todos clicarem em AVANÇAR antes do tempo, o próximo tema começa imediatamente.</div>`;
  }

  function renderRoundResults() {
    const results = state.lastRound?.results || [];
    const isOverdrive = state.lastRound?.gameMode === 'sobrecarga';
    const subText = isOverdrive
      ? `Modo Sobrecarga · Dourada 2x: ${state.lastRound?.goldenCategory || '—'}${state.lastRound?.mutator ? ` · Mutador: ${state.lastRound.mutator.name}` : ''}`
      : '10 pts resposta única · 5 pts repetida · 0 pts inválida';
    return `<div class="stopots-stage-head">
        <h2 class="stopots-yellow-title">RESULTADO DA RODADA ${state.round}</h2>
        <p class="stopots-stage-sub">${escapeHtml(subText)}</p>
      </div>
      <div class="result-list stopots-result-list" id="results-scroll-list">${results.map((player, index) => {
        const od = player.overdriveSummary;
        const bonusTags = od ? [
          od.stopPerfectBonus ? `<span class="od-tag is-bonus">+${od.stopPerfectBonus} STOP Perfeito</span>` : '',
          od.goldenBonus ? `<span class="od-tag is-gold">+${od.goldenBonus} Dourada</span>` : '',
          od.longWordBonus ? `<span class="od-tag is-bonus">+${od.longWordBonus} Palavra Longa</span>` : '',
          od.penaltyTotal ? `<span class="od-tag is-penalty">-${od.penaltyTotal} Tudo ou Nada</span>` : ''
        ].filter(Boolean).join('') : '';
        return `<details class="result-player" ${index === 0 ? 'open' : ''}>
          <summary class="result-summary">
            <span class="result-rank">#${index + 1}</span>
            <span class="player-avatar">${renderAvatarImage(player.avatar, `Avatar de ${player.name}`)}</span>
            <strong>${escapeHtml(player.name)}</strong>
            <span class="result-points">+${player.roundPoints} pts</span>
          </summary>
          ${bonusTags ? `<div class="result-od-strip">${bonusTags}</div>` : ''}
          <div class="result-details">${Object.entries(player.answers).map(([category, answer]) => `<div class="result-cell ${answer.isGolden ? 'is-golden' : ''}">
            <span>${answer.isGolden ? '<em class="golden-dot">2x</em> ' : ''}${escapeHtml(category)}: <b>${escapeHtml(answer.value || '—')}</b></span>
            <span class="points-${answer.points > 10 ? 10 : answer.points}">${answer.points > 0 ? `+${answer.points}` : (answer.penalty ? `-${answer.penalty}` : '0')} pts</span>
          </div>`).join('')}</div>
        </details>`;
      }).join('')}</div>`;
  }

  function renderFinished() {
    const ranking = state.finalRanking || [];
    const awards = state.matchAwards || [];
    return `<div class="stopots-stage-head">
        <h2 class="stopots-yellow-title">CLASSIFICAÇÃO FINAL</h2>
        <p class="stopots-stage-sub">Confira o pódio e os destaques da partida!</p>
      </div>
      <div class="final-banner"><img class="trophy-svg" src="/pt/assets/trophy.svg" alt="Troféu" /><h2>${ranking[0] ? `${escapeHtml(ranking[0].name)} venceu!` : 'Fim de jogo!'}</h2><p>Parabéns a todos os participantes.</p></div>
      <div class="final-ranking">${ranking.map(player => `<div class="final-rank-row"><span class="final-rank-number">${player.position === 1 ? uiIcon('medal-gold', 26) : player.position === 2 ? uiIcon('medal-silver', 26) : player.position === 3 ? uiIcon('medal-bronze', 26) : `#${player.position}`}</span><span class="player-avatar">${renderAvatarImage(player.avatar, `Avatar de ${player.name}`)}</span><strong>${escapeHtml(player.name)}</strong><span class="final-rank-score">${player.score} pts</span></div>`).join('')}</div>
      ${awards.length ? `<div class="match-awards-grid" aria-label="Destaques da partida">
        ${awards.map(award => `<article class="match-award-card">
          <div class="award-avatar">${renderAvatarImage(award.avatar, award.playerName)}</div>
          <div class="award-meta">
            <span class="award-title">${escapeHtml(award.title)}</span>
            <strong>${escapeHtml(award.playerName)}</strong>
            <small>${escapeHtml(award.subtitle)}</small>
          </div>
        </article>`).join('')}
      </div>` : ''}`;
  }

  function renderCenter() {
    let content = '';
    if (state.phase === 'playing') content = renderAnswerBoard();
    else if (state.phase === 'review') content = renderReview();
    else if (state.phase === 'results') content = renderRoundResults();
    else if (state.phase === 'finished') content = renderFinished();
    return `<section class="panel center-panel stopots-center-col">${content}</section>`;
  }

  function renderGameBottomBar() {
    if (state.phase === 'playing') {
      const myAnswers = state.me?.id ? (state.players.find(player => player.id === state.me.id)?.answers ?? {}) : {};
      const matchCategories = getMatchCategories();
      const filledCount = matchCategories.filter(category => String(answerDrafts[category] ?? myAnswers[category] ?? '').trim()).length;
      const total = matchCategories.length;
      const ready = filledCount === total && !state.panicActive;
      return `<footer class="stopots-bottom-bar">
        <button type="button" class="stopots-yellow-hex-btn stop-btn ${state.panicActive ? 'is-panic-locked' : ''}" data-action="stop-round" ${ready ? '' : 'disabled'}>
          <span class="hex-btn-badge">${uiIcon(state.panicActive ? 'bolt' : 'hand', 20)}</span>
          <span class="hex-btn-text">${state.panicActive ? 'PÂNICO PÓS-STOP ATIVO!' : 'STOP!'}</span>
        </button>
        <span class="stop-hint">${state.panicActive ? 'Salve suas respostas antes do cronômetro zerar!' : ready ? 'Tudo preenchido. Seja o primeiro a apertar STOP!' : `Faltam ${total - filledCount} categoria(s).`}</span>
      </footer>`;
    }

    if (state.phase === 'review') {
      return '';
    }

    if (state.phase === 'results') {
      if (isHost()) {
        return `<footer class="stopots-bottom-bar">
          <button type="button" class="stopots-yellow-hex-btn" data-action="continue-game">
            <span class="hex-btn-badge">${uiIcon('play', 18)}</span>
            <span class="hex-btn-text">${state.round >= state.settings.rounds ? 'RANKING FINAL' : 'PRÓXIMA RODADA'}</span>
          </button>
        </footer>`;
      }
      return `<footer class="stopots-bottom-bar stopots-guest-footer">
        <div class="guest-waiting-hex">${uiIcon('hex', 20)}</div>
        <div class="guest-waiting-text">Aguardando o anfitrião avançar...</div>
      </footer>`;
    }

    if (state.phase === 'finished') {
      if (isHost()) {
        return `<footer class="stopots-bottom-bar finished-host-actions">
          <button type="button" class="stopots-yellow-hex-btn" data-action="new-game">
            <span class="hex-btn-badge">${uiIcon('refresh', 19)}</span>
            <span class="hex-btn-text">JOGAR NOVAMENTE</span>
          </button>
          <button type="button" class="outline-btn return-lobby-btn" data-action="return-lobby">
            ${uiIcon('settings', 17)}<span>VOLTAR AO LOBBY</span>
          </button>
        </footer>`;
      }
      return `<footer class="stopots-bottom-bar stopots-guest-footer">
        <div class="guest-waiting-hex">${uiIcon('hex', 20)}</div>
        <div class="guest-waiting-text">O anfitrião pode iniciar outra partida ou voltar ao lobby.</div>
      </footer>`;
    }

    return '';
  }

  function renderStopAnnouncement() {
    const stopper = state?.stoppedBy;
    if (!stopAnnouncementActive || !stopper) return '';
    return `<div class="stop-announcement-overlay" role="status" aria-live="assertive">
      <div class="stop-announcement-card">
        <div class="stop-announcement-burst" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>
        <svg class="stop-announcement-sign" viewBox="0 0 320 300" role="img" aria-label="STOP">
          <polygon points="96,14 224,14 302,88 302,212 224,286 96,286 18,212 18,88" fill="#e92343" stroke="#17101f" stroke-width="15" stroke-linejoin="round"/>
          <polygon points="102,36 218,36 280,96 280,204 218,264 102,264 40,204 40,96" fill="none" stroke="#fff8e8" stroke-width="8" stroke-linejoin="round"/>
          <text x="160" y="169" text-anchor="middle" dominant-baseline="middle" fill="#fff8e8" stroke="#17101f" stroke-width="5" paint-order="stroke" font-family="Nunito, Arial, sans-serif" font-size="62" font-weight="1000" letter-spacing="-2">STOP!</text>
        </svg>
        <div class="stop-announcement-name"><strong>${escapeHtml(stopper.name)}</strong><span>GRITOU STOP!</span></div>
      </div>
    </div>`;
  }

  function renderGame(animateScene = false) {
    app.innerHTML = `<div class="room-wrap stopots-board ${animateScene ? 'scene-enter' : ''}">
      ${renderTopbar()}
      <div class="room-grid stopots-3col-grid">${renderPlayerSidebar(false)}${renderCenter()}${renderChat()}</div>
      ${renderGameBottomBar()}
      ${renderStopAnnouncement()}
      ${renderRoundLetterReveal()}
      ${renderRulesModal()}
    </div>`;
    updateTimerDisplay();
  }

  function captureScrollPositions() {
    const ids = ['categories-scroll-box', 'players-scroll-list', 'chat-list', 'vote-scroll-stage', 'results-scroll-list'];
    const map = {};
    for (const id of ids) {
      const el = document.getElementById(id);
      if (el && typeof el.scrollTop === 'number') map[id] = el.scrollTop;
    }
    return map;
  }

  function restoreScrollPositions(map, stickChatToBottom = false) {
    for (const [id, top] of Object.entries(map)) {
      const el = document.getElementById(id);
      if (el) el.scrollTop = top;
    }
    if (stickChatToBottom && map['chat-list'] === undefined) {
      scrollChatToBottom();
    }
  }

  function render() {
    const active = document.activeElement;
    const preserve = active && app.contains(active) && active.id &&
      (active.tagName === 'INPUT' || active.tagName === 'SELECT' || active.tagName === 'TEXTAREA');
    const focusId = preserve ? active.id : null;
    const focusValue = preserve ? active.value : null;
    const selectionStart = preserve && typeof active.selectionStart === 'number' ? active.selectionStart : null;
    const selectionEnd = preserve && typeof active.selectionEnd === 'number' ? active.selectionEnd : null;

    const scrollMap = captureScrollPositions();

    const sceneKey = state ? state.phase : 'home';
    const sceneChanged = sceneKey !== lastRenderedScene;
    lastRenderedScene = sceneKey;

    if (!state) {
      renderHome();
    } else if (state.phase === 'lobby') {
      app.innerHTML = renderLobby(sceneChanged);
      restoreScrollPositions(scrollMap, true);
    } else {
      renderGame(sceneChanged);
      restoreScrollPositions(scrollMap, true);
    }

    if (focusId) {
      const replacement = document.getElementById(focusId);
      if (replacement && app.contains(replacement)) {
        replacement.focus({ preventScroll: true });
        if (replacement.tagName === 'INPUT' && !replacement.matches('[data-answer-category]')) replacement.value = focusValue;
        if (selectionStart !== null && typeof replacement.setSelectionRange === 'function') {
          try { replacement.setSelectionRange(selectionStart, selectionEnd); } catch { /* ignore */ }
        }
      }
    }
  }

  function updateReviewAdvanceControl() {
    if (state?.phase !== 'review') return;
    const button = document.querySelector?.('[data-action="advance-review"]');
    if (!button) return;
    const allVoted = hasVotedCurrentTheme();
    const ready = hasMarkedReviewReady();
    const ended = Number(state.reviewEndsAt || 0) > 0 && (Date.now() + serverClockOffsetMs) >= Number(state.reviewEndsAt);
    const readyCount = (state.reviewReadyPlayerIds || state.reviewProgress?.readyPlayerIds || []).length;
    const totalEligible = connectedPlayerCount();
    button.disabled = ended || ready || !allVoted;
    button.querySelector('.hex-btn-text')?.replaceChildren(document.createTextNode(ready ? `AGUARDANDO (${readyCount}/${totalEligible})...` : 'AVANÇAR'));
    const hint = document.querySelector?.('.review-advance-hint');
    if (hint) hint.textContent = ready ? 'Você já terminou. Aguarde os demais jogadores.' : allVoted ? 'Clique quando terminar. A sala avança quando todos estiverem prontos.' : 'Vote em todas as respostas para liberar o avanço.';
  }

  function updateChatFontControls() {
    const panel = document.querySelector?.('.stopots-right-col.chat-panel');
    if (!panel) return;
    panel.style.setProperty('--chat-font-size', `${chatFontSize}px`);
    const decrease = panel.querySelector?.('[data-action="chat-font-decrease"]');
    const increase = panel.querySelector?.('[data-action="chat-font-increase"]');
    if (decrease) decrease.disabled = chatFontSize <= CHAT_FONT_SIZES[0];
    if (increase) increase.disabled = chatFontSize >= CHAT_FONT_SIZES[CHAT_FONT_SIZES.length - 1];
    panel.dataset.chatFontSize = String(chatFontSize);
  }

  function changeChatFontSize(action) {
    const currentIndex = CHAT_FONT_SIZES.indexOf(chatFontSize);
    const nextIndex = action === 'chat-font-reset'
      ? CHAT_FONT_SIZES.indexOf(CHAT_FONT_DEFAULT)
      : Math.max(0, Math.min(CHAT_FONT_SIZES.length - 1, currentIndex + (action === 'chat-font-increase' ? 1 : -1)));
    chatFontSize = CHAT_FONT_SIZES[nextIndex];
    try { localStorage.setItem(CHAT_FONT_STORAGE_KEY, String(chatFontSize)); } catch { /* storage may be unavailable */ }
    updateChatFontControls();
  }

  function scrollChatToBottom() {
    const list = document.getElementById('chat-list');
    if (list) list.scrollTop = list.scrollHeight;
  }

  function updateTimerDisplay() {
    const value = document.getElementById('timer-value');
    const progress = document.getElementById(state?.phase === 'review' ? 'review-progress' : 'round-progress');
    if (!state) return;
    const end = state.phase === 'review'
      ? state.reviewEndsAt
      : state.roundEndsAt;
    const total = state.phase === 'review'
      ? (state.reviewCategoryDuration || state.reviewDuration || 12)
      : (state.panicActive ? 10 : state.settings.duration);
    if (!end) {
      if (value) value.textContent = '--:--';
      if (progress) progress.style.width = '0%';
      return;
    }
    const synchronizedNow = Date.now() + serverClockOffsetMs;
    const remaining = Math.max(0, Math.ceil((end - synchronizedNow) / 1000));
    if (value) value.textContent = formatTime(remaining);
    if (progress) progress.style.width = `${Math.max(0, Math.min(100, remaining / total * 100))}%`;

    if (state.phase === 'playing') {
      if (remaining > 0 && remaining <= 5 && remaining !== lastCountdownSecondBeeped) {
        lastCountdownSecondBeeped = remaining;
        playTone(state.panicActive ? 840 : 620, 0.055, 'triangle', 0.035);
      }
      if (remaining === 0 && answerDirty) {
        flushAnswerDrafts();
      }
    } else if (state.phase === 'review' && remaining === 0) {
      for (const voteBtn of document.querySelectorAll?.('[data-action="vote"]') || []) {
        voteBtn.disabled = true;
      }
      updateReviewAdvanceControl();
    }
  }

  setInterval(updateTimerDisplay, 250);
  setInterval(() => { if (roomBrowserOpen && !state) loadPublicRooms(true); }, 5000);

  async function resumeSavedSession() {
    if (!savedSession || !socket.connected) return;
    activeCode = savedSession.code;
    const result = await emitAck('resumeRoom', { roomId: savedSession.roomId, code: savedSession.code, token: savedSession.token });
    if (!result.ok) {
      clearSavedSession();
      activeCode = null;
      showToast(result.error || 'Sua sessão expirou. Procure uma sala pública para entrar novamente.');
      if (!state) renderHome();
      return;
    }
    activeCode = result.code;
    saveSession(result.code, result.token, result.roomId || savedSession.roomId);
  }

  let resumeAttemptedForSocket = null;
  socket.on('connect', async () => {
    updateConnectionStatus();
    if (pendingRoomId) return;
    if (savedSession && resumeAttemptedForSocket !== socket.id) {
      resumeAttemptedForSocket = socket.id;
      await resumeSavedSession();
    } else if (!state) showToast('Conectado ao servidor local.');
  });
  socket.on('disconnect', () => {
    resumeAttemptedForSocket = null;
    updateConnectionStatus();
    showToast('Conexão perdida. Tentando reconectar...');
  });
  socket.on('publicRoomsUpdated', rooms => {
    publicRooms = Array.isArray(rooms) ? rooms : [];
    if (roomBrowserOpen && !state) renderPublicRoomsIntoDom();
  });
  socket.on('roomState', nextState => {
    if (activeCode && nextState.code !== activeCode) return;
    if (Number.isFinite(Number(nextState.serverTime))) {
      serverClockOffsetMs = Number(nextState.serverTime) - Date.now();
    }
    activeCode = nextState.code;
    preparePhaseState(nextState);
    state = nextState;
    render();
    if (state.phase === 'review' && answerDirty && Date.now() <= Number(state.answerSyncGraceUntil || 0)) flushAnswerDrafts();
  });

  socket.on('playerProgress', update => {
    if (!state || update.code !== state.code) return;
    const player = state.players.find(item => item.id === update.playerId);
    if (player) {
      player.filledCount = update.filledCount;
      updatePlayerSidebarProgress(player.id, player.filledCount || 0, player.score);
    }
  });

  socket.on('voteUpdate', update => {
    if (!state || update.code !== state.code || state.phase !== 'review') return;
    const card = state.answerCards?.find(item => item.playerId === update.playerId && item.category === update.category);
    if (card) {
      card.validVotes = update.validVotes;
      card.invalidVotes = update.invalidVotes;
      if (update.voterId === state.me?.id) card.myVote = update.valid;
    }
    if (update.voterId === state.me?.id) {
      if (!updateVotePillDomInPlace(update.playerId, update.category, update.valid)) {
        render();
      }
    }
  });

  socket.on('newChatMessage', message => {
    if (!state) return;
    state.chat.push(message);
    if (state.chat.length > 60) state.chat.splice(0, state.chat.length - 60);
    const list = document.getElementById('chat-list');
    if (list) {
      list.querySelector?.('.chat-empty-state')?.remove?.();
      list.insertAdjacentHTML('beforeend', renderChatMessage(message));
      while (list.children && list.children.length > 60) {
        list.firstElementChild?.remove?.();
      }
      list.scrollTop = list.scrollHeight;
    }
  });
  socket.on('connect_error', () => {
    updateConnectionStatus();
    showToast('Não foi possível conectar ao servidor. Verifique se o endereço do jogo está correto.');
  });

  async function createRoom() {
    const nameInput = document.getElementById('player-name');
    const name = (nameInput ? nameInput.value : draftPlayerName).trim();
    draftPlayerName = name;
    const avatar = AVATAR_LIST[selectedAvatarIndex] || AVATAR_LIST[0];
    const result = await emitAck('createRoom', { name, avatar });
    if (showError(result).ok) {
      activeCode = result.code;
      saveSession(result.code, result.token, result.roomId);
      playTone(580, 0.1, 'sine', 0.05);
      showToast('Sala criada! Ela já está disponível nas salas públicas desta rede.');
    }
  }

  async function joinPublicRoom(roomId) {
    const nameInput = document.getElementById('player-name');
    const name = (nameInput ? nameInput.value : draftPlayerName).trim();
    draftPlayerName = name;
    if (!roomId) return showToast('Selecione uma sala pública para entrar.');
    const avatar = AVATAR_LIST[selectedAvatarIndex] || AVATAR_LIST[0];
    const result = await emitAck('joinRoom', { roomId, name, avatar });
    if (showError(result).ok) {
      activeCode = result.code;
      saveSession(result.code, result.token, result.roomId || roomId);
      pendingRoomId = '';
      roomBrowserOpen = false;
      try { window.history?.replaceState?.({}, '', window.location.pathname || '/'); } catch { /* ignore history restrictions */ }
      playTone(540, 0.1, 'sine', 0.05);
      showToast('Você entrou na sala!');
    }
  }

  async function copyTextToClipboard(value) {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
        return true;
      }
    } catch { /* LAN pages over HTTP may not have Clipboard API permission */ }
    const field = document.createElement('textarea');
    field.value = value;
    field.setAttribute('readonly', '');
    field.style.position = 'fixed';
    field.style.opacity = '0';
    document.body.appendChild(field);
    field.select();
    let copied = false;
    try { copied = Boolean(document.execCommand('copy')); } finally { field.remove(); }
    if (!copied) throw new Error('O navegador não permitiu copiar o link.');
    return true;
  }

  async function loadLanInfo() {
    try {
      const response = await fetch('/api/lan-info', { cache: 'no-store' });
      if (!response.ok) throw new Error('LAN info unavailable');
      lanInfo = await response.json();
      if (!state && lanInfo?.address) renderHome();
      return lanInfo;
    } catch {
      lanInfo = null;
      return null;
    }
  }

  async function copyRoomInvite() {
    if (!state?.roomId) return showToast('Não foi possível identificar esta sala.');
    const info = lanInfo || await loadLanInfo();
    try {
      const host = info?.address || String(window.location?.hostname || '').replace(/^\[|\]$/g, '');
      const port = Number(info?.port) || Number(window.location?.port) || 3000;
      if (!host || ['localhost', '127.0.0.1', '::1'].includes(host)) {
        throw new Error('Não foi possível detectar o IP local deste computador. Verifique a conexão Wi-Fi/Ethernet.');
      }
      const invite = `http://${host}:${port}/?room=${encodeURIComponent(state.roomId)}`;
      await copyTextToClipboard(invite);
      showToast('Link da sala copiado! Envie para quem vai jogar na mesma rede.');
    } catch (error) {
      showToast(error?.message || 'Não foi possível copiar o link da sala.');
    }
  }

  async function saveSettings(patch) {
    if (!isHost() || state.phase !== 'lobby') return;
    const settings = { ...state.settings, ...patch };
    const result = await emitAck('updateSettings', { code: state.code, settings });
    showError(result);
    if (result.ok) playTone(600, 0.04, 'sine', 0.03);
    return result;
  }

  function updateAvatarSelectionDom() {
    const preview = document.getElementById('selected-avatar-preview');
    if (preview) preview.innerHTML = renderAvatarImage(AVATAR_LIST[selectedAvatarIndex], 'Avatar selecionado');
    for (const thumb of document.querySelectorAll?.('.avatar-thumb-btn') || []) {
      thumb.classList.toggle('is-selected', Number(thumb.dataset.avatarIndex) === selectedAvatarIndex);
    }
  }

  async function triggerStopRound(button = null) {
    if (!state || state.phase !== 'playing' || state.panicActive) return;
    const matchCategories = getMatchCategories();
    const missing = matchCategories.filter(category => !String(answerDrafts[category] ?? '').trim());
    if (missing.length) {
      showToast(`Complete ${missing.length} categoria(s) antes de apertar STOP!`);
      return;
    }
    if (button) button.disabled = true;
    const sync = await flushAnswerDrafts();
    if (!sync.ok) {
      showError(sync);
      if (button) button.disabled = false;
      return;
    }
    const result = await emitAck('stopRound', { code: state.code });
    if (!result.ok) {
      showError(result);
      if (button && button.isConnected) button.disabled = false;
    }
  }

  app.addEventListener('click', async event => {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    const action = button.dataset.action;

    if (action === 'chat-font-decrease' || action === 'chat-font-reset' || action === 'chat-font-increase') {
      changeChatFontSize(action);
      return;
    }
    if (action === 'prev-avatar') {
      selectedAvatarIndex = (selectedAvatarIndex - 1 + AVATAR_LIST.length) % AVATAR_LIST.length;
      updateAvatarSelectionDom();
      playTone(480, 0.05);
      return;
    }
    if (action === 'next-avatar') {
      selectedAvatarIndex = (selectedAvatarIndex + 1) % AVATAR_LIST.length;
      updateAvatarSelectionDom();
      playTone(560, 0.05);
      return;
    }
    if (action === 'pick-avatar') {
      const idx = Number(button.dataset.avatarIndex);
      if (Number.isInteger(idx) && idx >= 0 && idx < AVATAR_LIST.length) {
        selectedAvatarIndex = idx;
        updateAvatarSelectionDom();
        playTone(540, 0.05);
      }
      return;
    }
    if (action === 'toggle-sound') {
      soundEnabled = !soundEnabled;
      if (soundEnabled) playTone(660, 0.08);
      button.innerHTML = uiIcon(soundEnabled ? 'volume' : 'volume-off', 20);
      button.classList.toggle('is-muted', !soundEnabled);
      showToast(soundEnabled ? 'Efeitos sonoros ativados.' : 'Efeitos sonoros silenciados.');
      return;
    }
    if (action === 'show-rules') {
      rulesModalOpen = true;
      render();
      return;
    }
    if (action === 'close-rules') {
      if (event.target.closest('.rules-modal') && !event.target.closest('.rules-close-btn') && !event.target.closest('.rules-done-btn')) return;
      rulesModalOpen = false;
      render();
      return;
    }
    if (action === 'send-sticker') {
      if (!state) return;
      const stickerText = button.dataset.sticker;
      if (!stickerText) return;
      playTone(620, 0.05);
      const res = await emitAck('chatMessage', { code: state.code, message: stickerText });
      showError(res);
      return;
    }
    if (action === 'toggle-letter') {
      if (!isHost() || state?.phase !== 'lobby') return;
      const letter = String(button.dataset.letter || '').toUpperCase();
      if (!ALPHABET_LIST.includes(letter)) return;
      const currentLetters = getActiveLetters(state.settings);
      const exists = currentLetters.includes(letter);
      if (exists && currentLetters.length <= 1) {
        return showToast('Mantenha pelo menos 1 letra ativa para o sorteio.');
      }
      const nextLetters = exists
        ? currentLetters.filter(item => item !== letter)
        : [...currentLetters, letter].sort((a, b) => a.localeCompare(b));
      state.settings.allowedLetters = nextLetters;
      button.classList?.toggle('is-enabled', !exists);
      button.classList?.toggle('is-disabled', exists);
      const countEl = document.getElementById('active-letters-count');
      if (countEl) countEl.textContent = `(${nextLetters.length})`;
      return saveSettings({ allowedLetters: nextLetters });
    }
    if (action === 'apply-category-preset') {
      if (!isHost() || state?.phase !== 'lobby') return;
      const preset = CATEGORY_PRESETS[button.dataset.preset];
      if (!preset) return;
      showToast(`Pacote "${preset.label}" aplicado (${preset.categories.length} temas)!`);
      return saveSettings({ categories: [...preset.categories] });
    }
    if (action === 'reset-categories') {
      if (!isHost() || state?.phase !== 'lobby') return;
      const isCurrentlyFun = state.settings.categories[0] === 'Verbo';
      const nextPack = isCurrentlyFun ? CLASSIC_CATEGORIES : STOPOTS_FUN_CATEGORIES;
      showToast(`Pacote de ${nextPack.length} categorias aplicado!`);
      return saveSettings({ categories: [...nextPack] });
    }
    if (action === 'clear-categories') {
      if (!isHost() || state?.phase !== 'lobby') return;
      if (state.settings.categories.length <= 3) {
        return showToast('A partida exige o mínimo de 3 categorias.');
      }
      showToast('Mantidas apenas as 3 primeiras categorias.');
      return saveSettings({ categories: state.settings.categories.slice(0, 3) });
    }
    if (action === 'create-room' || action === 'quick-create') return createRoom();
    if (action === 'search-rooms') {
      roomBrowserOpen = !roomBrowserOpen;
      button.innerHTML = roomBrowserOpen ? `${uiIcon('chevron-left', 17)} OCULTAR SALAS` : `${uiIcon('gamepad', 17)} PROCURAR SALAS`;
      button.classList?.toggle('is-active', roomBrowserOpen);
      if (roomBrowserOpen) loadPublicRooms();
      else renderPublicRoomsIntoDom();
      return;
    }
    if (action === 'refresh-rooms') return loadPublicRooms();
    if (action === 'join-public-room') return joinPublicRoom(button.dataset.roomId);
    if (action === 'copy-invite') return copyRoomInvite();
    if (action === 'leave-room') {
      const code = activeCode;
      socket.emit('leaveRoom', { code });
      activeCode = null;
      clearSavedSession();
      clearOverlayTimers();
      state = null;
      renderHome();
      updateConnectionStatus();
      return;
    }
    if (action === 'add-category') return document.getElementById('new-category-input')?.focus();
    if (action === 'remove-category') {
      const categories = state.settings.categories.filter(item => item !== button.dataset.category);
      if (categories.length < 3) return showToast('A partida precisa ter pelo menos 3 categorias.');
      return saveSettings({ categories });
    }
    if (action === 'start-game') {
      if (!isHost()) return showToast('Somente o anfitrião pode iniciar a partida.');
      const startButtons = [...app.querySelectorAll('[data-action="start-game"]')];
      startButtons.forEach(item => { item.disabled = true; });
      const result = await emitAck('startGame', { code: state.code });
      if (!result.ok) { showError(result); render(); }
      return;
    }
    if (action === 'stop-round') {
      return triggerStopRound(button);
    }
    if (action === 'vote') {
      if (voteInFlight) return;
      const targetValid = button.dataset.valid === 'true';
      const card = state.answerCards?.find(item => item.playerId === button.dataset.player && item.category === button.dataset.category);
      const previousVote = card ? card.myVote : null;
      if (card) card.myVote = targetValid;
      playTone(targetValid ? 640 : 340, 0.05, 'sine', 0.04);
      const patchedInPlace = updateVotePillDomInPlace(button.dataset.player, button.dataset.category, targetValid);
      if (!patchedInPlace) render();

      voteInFlight = true;
      const result = await emitAck('castVote', {
        code: state.code,
        playerId: button.dataset.player,
        category: button.dataset.category,
        valid: targetValid
      });
      voteInFlight = false;
      if (showError(result).ok) {
        if (card) {
          card.myVote = targetValid;
          card.validVotes = result.validVotes ?? card.validVotes;
          card.invalidVotes = result.invalidVotes ?? card.invalidVotes;
        }
        if (!updateVotePillDomInPlace(button.dataset.player, button.dataset.category, targetValid)) {
          render();
        }
      } else if (card) {
        card.myVote = previousVote;
        if (!updateVotePillDomInPlace(button.dataset.player, button.dataset.category, isCardApproved(card))) {
          render();
        }
      }
      return;
    }
    if (action === 'advance-review') {
      if (hasMarkedReviewReady()) return;
      if (!hasVotedCurrentTheme()) return showToast('Vote em todas as respostas antes de avançar.');
      button.disabled = true;
      const result = await emitAck('advanceReview', { code: state.code });
      if (!result.ok) {
        showError(result);
        button.disabled = false;
        return;
      }
      if (result.waiting) {
        state.reviewReadyPlayerIds = [...new Set([...(state.reviewReadyPlayerIds || []), state.me?.id])];
        render();
        playTone(520, 0.06, 'sine', 0.03);
      }
      updateReviewAdvanceControl();
      return;
    }
    if (action === 'continue-game') {
      const result = await emitAck('continueGame', { code: state.code });
      showError(result);
      return;
    }
    if (action === 'new-game') {
      const result = await emitAck('newGame', { code: state.code });
      showError(result);
      return;
    }
    if (action === 'return-lobby') {
      const result = await emitAck('returnToLobby', { code: state.code });
      showError(result);
      return;
    }
  });

  app.addEventListener('change', event => {
    const input = event.target.closest('[data-setting]');
    if (!input || !isHost()) return;
    const key = input.dataset.setting;
    let value;
    if (input.type === 'checkbox') value = input.checked;
    else if (key === 'stopMode' || key === 'gameMode') value = String(input.value);
    else value = Number(input.value);
    saveSettings({ [key]: value });
  });

  app.addEventListener('input', event => {
    if (event.target.id === 'player-name') {
      draftPlayerName = event.target.value;
    }
    const input = event.target.closest('[data-answer-category]');
    if (!input || state?.phase !== 'playing') return;
    const category = input.dataset.answerCategory;
    answerDrafts[category] = input.value;
    answerDraftVersion += 1;
    answerDirty = true;
    scheduleAnswerSync();
    updateAnswerUi();
  });

  app.addEventListener('submit', async event => {
    if (event.target.id === 'category-form') {
      event.preventDefault();
      if (!isHost() || state?.phase !== 'lobby') return;
      const input = document.getElementById('new-category-input');
      const category = input?.value.trim();
      if (!category) return showToast('Digite o nome da categoria.');
      if (state.settings.categories.length >= MAX_LOBBY_CATEGORIES) return showToast('O limite no lobby é de 16 categorias.');
      if (state.settings.categories.some(item => item.toLocaleLowerCase('pt-BR') === category.toLocaleLowerCase('pt-BR'))) return showToast('Essa categoria já existe.');
      const result = await saveSettings({ categories: [...state.settings.categories, category.slice(0, 26)] });
      if (result?.ok) {
        const currentInput = document.getElementById('new-category-input');
        if (currentInput) currentInput.value = '';
      }
      return;
    }
    if (event.target.id === 'chat-form') {
      event.preventDefault();
      const input = document.getElementById('chat-input');
      const message = input?.value.trim();
      if (!message) return;
      const result = await emitAck('chatMessage', { code: state.code, message });
      if (showError(result).ok) {
        const currentInput = document.getElementById('chat-input');
        if (currentInput) currentInput.value = '';
      }
    }
  });

  app.addEventListener('keydown', event => {
    if (event.key === 'Escape' && rulesModalOpen) { rulesModalOpen = false; render(); return; }
    if (event.target.id === 'player-name' && event.key === 'Enter') createRoom();
    if (event.target.matches?.('[data-answer-category]') && event.key === 'Enter') {
      event.preventDefault();
      if (event.ctrlKey || event.metaKey) {
        const stopBtn = app.querySelector?.('[data-action="stop-round"]');
        triggerStopRound(stopBtn);
        return;
      }
      const fields = [...(app.querySelectorAll('[data-answer-category]') || [])];
      const index = fields.indexOf(event.target);
      // Smart jump: prefer next empty field after current, else wrap to first empty, else next field, else STOP button.
      const nextEmptyAfter = fields.slice(index + 1).find(f => !String(f.value || '').trim());
      const firstEmptyBefore = fields.slice(0, index).find(f => !String(f.value || '').trim());
      const target = nextEmptyAfter || firstEmptyBefore || fields[index + 1];
      if (target) target.focus();
      else app.querySelector?.('[data-action="stop-round"]')?.focus();
    }
  });

  if (!state) {
    renderHome();
    loadLanInfo();
    if (pendingRoomId) loadPublicRooms();
  }
  updateConnectionStatus();
})();
