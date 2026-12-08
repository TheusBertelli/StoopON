import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const [server, client, html, pkg] = await Promise.all([
  readFile(new URL('../server.js', import.meta.url), 'utf8'),
  readFile(new URL('../public/client.js', import.meta.url), 'utf8'),
  readFile(new URL('../public/index.html', import.meta.url), 'utf8'),
  readFile(new URL('../package.json', import.meta.url), 'utf8')
]);

test('host lobby exposes settings and a visible start action', () => {
  assert.match(client, /app\.innerHTML = renderLobby\(sceneChanged\)/);
  assert.match(client, /host-settings-panel/);
  assert.match(client, /data-action="start-game"/);
  assert.match(client, /data-setting="rounds"/);
  assert.match(client, /data-setting="duration"/);
  assert.match(client, /category-form/);
});

test('server validates host, lobby phase and minimum connected players before starting', () => {
  assert.match(server, /socket\.on\('startGame'/);
  assert.match(server, /room\.hostId !== socket\.id/);
  assert.match(server, /room\.phase !== 'lobby'/);
  assert.match(server, /filter\(player => player\.connected !== false\)\.length < 2/);
});

test('settings updates are host-only and only accepted in the lobby', () => {
  assert.match(server, /socket\.on\('updateSettings'/);
  assert.match(server, /Somente o anfitrião conectado pode alterar as configurações/);
  assert.match(server, /As configurações estão bloqueadas durante a partida/);
});

test('session recovery is available for temporary disconnects and page reloads', () => {
  assert.match(server, /socket\.on\('resumeRoom'/);
  assert.match(server, /gameId: randomUUID\(\)/);
  assert.match(server, /sessionToken/);
  assert.match(client, /resumeSavedSession/);
});

test('answer input is saved in batches and preserves spaces while typing', () => {
  assert.match(client, /emitAck\('syncAnswers'/);
  assert.match(client, /function flushAnswerDrafts\(\)/);
  assert.match(client, /answerDrafts\[category\] = input\.value/);
  assert.match(server, /socket\.on\('syncAnswers'/);
  assert.match(server, /function cleanAnswerValue/);
  assert.match(server, /replace\(\/\[<>\\u0000-\\u001f\]\/g, ''\)\.slice\(0, max\)/);
  assert.match(server, /socket\.to\(room\.code\)\.emit\('playerProgress'/);
});

test('review shows one shared category at a time and the server broadcasts vote changes', () => {
  assert.match(client, /function reviewCategories\(\)/);
  assert.match(client, /reviewCategoryIndex/);
  assert.match(client, /class="review-answer-row/);
  assert.doesNotMatch(client, /data-action="review-next"|data-action="review-prev"/);
  assert.match(client, /TODOS AVANÇAM JUNTOS AO FIM DO TEMPO/);
  assert.match(server, /io\.to\(room\.code\)\.emit\('voteUpdate'/);
  assert.match(server, /broadcastRoom\(room\)/);
  assert.match(server, /io\.to\(room\.code\)\.emit\('newChatMessage'/);
});

test('page uses version 2.0.1 cache-busting, draws 12 match categories from up to 16 lobby categories, and updates votes in-place', () => {
  assert.match(pkg, /"version": "2\.0\.1"/);
  assert.match(html, /client\.js\?v=2\.0\.1/);
  assert.match(html, /style\.css\?v=2\.0\.1/);
  assert.match(server, /MAX_LOBBY_CATEGORIES = 16/);
  assert.match(server, /MAX_MATCH_CATEGORIES = 12/);
  assert.match(server, /function drawMatchCategories/);
  assert.match(client, /function updateVotePillDomInPlace/);
});


test('server only allows STOP after the player filled every category', () => {
  assert.match(server, /socket\.on\('stopRound'/);
  assert.match(server, /const missingCategories = room\.settings\.categories\.filter/);
  assert.match(server, /Complete todas as categorias antes de apertar STOP/);
});

test('shared review advances by timer even if some participants finish voting early', () => {
  assert.match(client, /function reviewCategories\(\)/);
  assert.match(client, /Se todos clicarem em AVANÇAR antes do tempo, o próximo tema começa imediatamente/);
  assert.match(server, /categoryIsCurrentForReview/);
  assert.match(server, /Os temas avançam automaticamente para todos quando o tempo termina/);
});

test('client disables STOP until every category has a non-empty answer', () => {
  assert.match(client, /const ready = filledCount === total/);
  assert.match(client, /data-action=\"stop-round\".*\$\{ready \? '' : 'disabled'\}/);
});


test('interface patch fixes gear, player sidebar, results overflow and vote presentation', async () => {
  const css = await readFile(new URL('../public/style.css', import.meta.url), 'utf8');
  assert.match(client, /<svg viewBox="0 0 24 24" width="52" height="52"/);
  assert.doesNotMatch(client, /DENUNCIAR|caption-invalid/);
  assert.match(client, /Clique para marcar como inválida/);
  assert.match(client, /Clique para marcar como válida/);
  assert.match(css, /\.hex-gear-icon \{[\s\S]*?animation: none/);
  assert.match(css, /\.stopots-left-col \{[\s\S]*?align-self: start;[\s\S]*?height: fit-content/);
  assert.match(css, /\.stopots-result-list \{[\s\S]*?max-height:[\s\S]*?overflow-y: auto/);
  assert.match(css, /\.stopots-vote-stage \{[\s\S]*?align-content: flex-start !important/);
  assert.match(css, /\.stopots-word-pill\.invalid\.selected \{[\s\S]*?#c4bde9/);
  assert.doesNotMatch(css, /caption-invalid/);
});


test('version 1.6.0 retains the nine supplied PNG avatars and matching server whitelist', async () => {
  assert.match(client, /const AVATAR_LIST = \['bird\.png', 'cat\.png', 'chicken\.png', 'dog-1\.png', 'dog-2\.png', 'dog\.png', 'hamster\.png', 'mouse-toy\.png', 'poop\.png'\]/);
  assert.match(server, /const AVATARS = \['bird\.png', 'cat\.png', 'chicken\.png', 'dog-1\.png', 'dog-2\.png', 'dog\.png', 'hamster\.png', 'mouse-toy\.png', 'poop\.png'\]/);
  assert.match(client, /function renderAvatarImage\(avatar, alt = ''\)/);
  assert.match(client, /function uiIcon\(name, size = 18/);
});

test('STOP announcement is rendered for a stopper and animated above the in-game board', () => {
  assert.match(client, /nextState\.phase === 'review' \? nextState\.stoppedBy : null/);
  assert.match(client, /function renderStopAnnouncement\(\)/);
  assert.match(client, /<div class=\"stop-announcement-name\"><strong>\$\{escapeHtml\(stopper\.name\)\}<\/strong><span>GRITOU STOP!/);
  assert.match(client, /\$\{renderStopAnnouncement\(\)\}/);
  assert.match(client, /stopAnnouncementActive = true/);
});

test('chat footer is constrained to its column and scene transitions respect reduced motion', async () => {
  const css = await readFile(new URL('../public/style.css', import.meta.url), 'utf8');
  assert.match(css, /\.stopots-right-col \{[\s\S]*?overflow: hidden/);
  assert.match(css, /grid-template-columns: repeat\(6, minmax\(0, 1fr\)\)/);
  assert.match(css, /\.stopots-right-col \.chat-input \{[\s\S]*?min-width: 0/);
  assert.match(css, /\.room-wrap\.scene-enter \.stopots-center-col/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(css, /\.stopots-chat-footer \{[\s\S]*?flex: 0 0 auto/);
  assert.match(css, /\.stopots-chat-stage \{[\s\S]*?max-height: min\(355px, calc\(100vh - 260px\)\)[\s\S]*?contain: size layout paint/);
  assert.match(css, /\.stopots-right-col \.chat-list \{[\s\S]*?flex: 1 1 0%[\s\S]*?height: 0[\s\S]*?overflow-y: auto/);
  assert.match(css, /\.stopots-right-col \.chat-list > \* \{[\s\S]*?flex: 0 0 auto/);
  assert.match(css, /@media \(max-width: 1040px\)[\s\S]*?\.stopots-chat-stage \{ max-height: 150px; \}/);
  assert.match(css, /\.round-reveal-wheel-face/);
  assert.match(html, /v=2\.0\.1/);
});


test('LAN lobby replaces room codes and previews with a public room browser', () => {
  assert.match(server, /app\.get\('\/api\/rooms'/);
  assert.match(server, /app\.get\('\/api\/lan-info'/);
  assert.match(server, /function getPublicRooms\(\)/);
  assert.match(server, /function getLanAddresses\(\)/);
  assert.match(server, /id: randomUUID\(\)/);
  assert.match(server, /const room = roomId \? findRoomById\(roomId\) : rooms\.get\(code\)/);
  assert.match(server, /roomId: room\.id/);
  assert.match(server, /broadcastPublicRooms\(\)/);
  assert.doesNotMatch(server, /socket\.on\('previewRoom'/);
  assert.match(client, /data-action="create-room"/);
  assert.match(client, /data-action="search-rooms"/);
  assert.match(client, /data-action="join-public-room"/);
  assert.match(client, /async function joinPublicRoom\(roomId\)/);
  assert.match(client, /async function copyRoomInvite\(\)/);
  assert.match(client, /http:\/\/\$\{host\}:\$\{port\}\/\?room=/);
  assert.doesNotMatch(client, /room-code-input|previewRoom|data-action="preview-room"|data-action="join-room"/);
});


test('server binds all IPv4 interfaces and reports local startup errors clearly', () => {
  assert.match(server, /httpServer\.listen\(PORT,\s*'0\.0\.0\.0'/);
  assert.match(server, /error\.code === 'EADDRINUSE'/);
  assert.match(server, /Acesso neste computador: http:\/\/127\.0\.0\.1:/);
  assert.match(server, /app\.get\('\/health'/);
  assert.match(server, /version: APP_VERSION/);
});


test('Windows launcher waits for the local health endpoint before opening the game', async () => {
  const launcher = await readFile(new URL('../iniciar-windows.bat', import.meta.url), 'utf8');
  assert.match(launcher, /node_modules\\express\\package\.json/);
  assert.match(launcher, /process\.versions\.node/);
  assert.match(launcher, /Invoke-RestMethod 'http:\/\/127\.0\.0\.1:%PORT%\/health'/);
  assert.match(launcher, /r\.version -eq '2\.0\.1'/);
  assert.match(launcher, /instancia antiga do StoopON!/);
  assert.match(launcher, /start \"\" \"http:\/\/127\.0\.0\.1:%PORT%\"/);
});




test('review timer is shared by the whole room and advances every participant at the same deadline', async () => {
  const timerModule = await readFile(new URL('../lib/review-timer.js', import.meta.url), 'utf8');
  assert.match(server, /room\.reviewProgress = createSharedReviewProgress\(room\.settings\.categories, room\.reviewCategoryDuration\)/);
  assert.match(server, /function scheduleSharedReviewTimer\(room\)/);
  assert.match(server, /function advanceSharedReviewCategory\(room, expectedIndex, expectedEndsAt\)/);
  assert.match(server, /room\.reviewProgress\.currentIndex !== expectedIndex/);
  assert.match(server, /room\.settings\.categories\[room\.reviewProgress\.currentIndex\]/);
  assert.match(server, /reviewCategoryIndex: room\.phase === 'review' \? sharedReviewProgress\?\.currentIndex/);
  assert.match(server, /reviewEndsAt: room\.phase === 'review' \? sharedReviewProgress\?\.endsAt/);
  assert.match(server, /serverTime: Date\.now\(\)/);
  assert.match(server, /expireSharedReviewCategoryIfNeeded\(room\)/);
  assert.match(server, /Todos avançaram para a próxima categoria/);
  assert.match(server, /socket\.on\('changeReviewCategory'[\s\S]*?callback\(\{ ok: false/);
  assert.match(server, /socket\.on\('finishReview'[\s\S]*?callback\(\{ ok: false/);
  assert.doesNotMatch(server, /reviewPlayers|reviewDone|startReviewCategoryTimer|expireReviewCategoryForPlayer/);
  assert.match(client, /state\.reviewCategoryIndex/);
  assert.match(client, /state\.reviewEndsAt/);
  assert.match(client, /serverClockOffsetMs = Number\(nextState\.serverTime\) - Date\.now\(\)/);
  assert.match(client, /const synchronizedNow = Date\.now\(\) \+ serverClockOffsetMs/);
  assert.match(client, /TODOS AVANÇAM JUNTOS AO FIM DO TEMPO/);
  assert.match(client, /Se todos clicarem em AVANÇAR antes do tempo, o próximo tema começa imediatamente/);
  assert.doesNotMatch(client, /reviewTimerState|reviewDone|review-next|review-prev|finish-review|changeReviewCategory|finishReview/);
  assert.match(timerModule, /Shared review timer/);
  assert.match(timerModule, /function createSharedReviewProgress/);
  assert.match(timerModule, /function advanceSharedReviewProgress/);
  assert.match(timerModule, /status: 'waiting'/);
  assert.match(timerModule, /status: 'advanced'/);
  assert.match(timerModule, /REVIEW_CATEGORY_MIN_SECONDS = 10/);
  assert.match(timerModule, /REVIEW_CATEGORY_MAX_SECONDS = 30/);
  assert.match(server, /socket\.on\('advanceReview'/);
  assert.match(server, /playerHasReviewedCurrentCategory/);
  assert.match(client, /data-action="advance-review"/);
  assert.match(client, /hasVotedCurrentTheme/);
  assert.match(client, /round-letter-reveal-overlay/);
});


test('1.6.0 aligns the roulette to the selected enabled letter and provides the full help modal', async () => {
  const css = await readFile(new URL('../public/style.css', import.meta.url), 'utf8');
  assert.match(client, /const letters = \[\.\.\.new Set\(getActiveLetters/);
  assert.match(client, /const endAngle = 360 \* 4/);
  assert.match(client, /--roulette-gradient:conic-gradient/);
  assert.match(client, /function renderRulesModal\(\)/);
  assert.match(client, /Como jogar e configurações/);
  assert.match(client, /Pontuação/);
  assert.match(client, /GUIA RÁPIDO/);
  assert.match(client, /CHAT DA SALA/);
  assert.doesNotMatch(client, /ENVIE FIGURINHAS/);
  assert.match(css, /\.chat-message-bubble/);
  assert.match(css, /\.chat-system-row/);
  assert.match(css, /\.rules-modal-backdrop/);
  assert.match(css, /--roulette-end/);
});

test('1.6.0 chat uses a bounded three-row layout and exposes an explicit help action', async () => {
  const css = await readFile(new URL('../public/style.css', import.meta.url), 'utf8');
  assert.match(client, /role="log" aria-label="Mensagens da sala"/);
  assert.match(client, /Ainda não há mensagens\. Diga oi para a sala!/);
  assert.doesNotMatch(client, /ENVIE FIGURINHAS/);
  assert.match(client, /data-action="show-rules"[^>]*>\$\{uiIcon\('info', 16\)\}<span>COMO JOGAR<\/span>/);
  assert.match(css, /grid-template-rows:\s*auto minmax\(0, 1fr\) auto/);
  assert.match(css, /\.stopots-right-col \.stopots-chat-stage[\s\S]*?min-height:\s*0/);
  assert.match(css, /\.stopots-right-col \.chat-list[\s\S]*?overflow-y:\s*auto/);
  assert.match(css, /\.stopots-right-col \.stopots-chat-footer[\s\S]*?flex:\s*0 0 auto/);
});

test('roulette always includes the authoritative selected letter and the rules modal explains live host settings', () => {
  assert.match(client, /const selectedLetter = String\(state\.letter \|\| 'A'\)/);
  assert.match(client, /if \(\/\^\[A-Z\]\$\/\.test\(selectedLetter\) && !letters\.includes\(selectedLetter\)\) letters\.push\(selectedLetter\)/);
  assert.match(client, /aria-label="Letra sorteada:/);
  assert.match(client, /Guia do anfitrião: antes de iniciar/);
  assert.match(client, /palavras compostas estão \$\{settings\.compoundWords/);
  assert.match(client, /Temas configurados:/);
});


test('1.7.0 offers persistent accessible chat font controls and mobile-first gameplay layout', async () => {
  const css = await readFile(new URL('../public/style.css', import.meta.url), 'utf8');
  assert.match(client, /const CHAT_FONT_STORAGE_KEY = 'stoopon-chat-font-size'/);
  assert.match(client, /const CHAT_FONT_SIZES = \[12, 14, 16, 18\]/);
  assert.match(client, /data-action="chat-font-decrease"/);
  assert.match(client, /data-action="chat-font-reset"/);
  assert.match(client, /data-action="chat-font-increase"/);
  assert.match(client, /localStorage\.setItem\(CHAT_FONT_STORAGE_KEY/);
  assert.match(client, /aria-label="Tamanho da fonte do chat"/);
  assert.match(client, /aria-label="Abrir guia de como jogar e configurações da sala"/);
  assert.match(css, /--chat-font-size:\s*14px/);
  assert.match(css, /\.stopots-right-col \.chat-message-bubble\s*\{\s*font-size:\s*var\(--chat-font-size\)/);
  assert.match(css, /@media \(max-width: 780px\)[\s\S]*?grid-template-columns: minmax\(0,1fr\)[\s\S]*?\.stopots-slots-list[\s\S]*?overflow-x: auto/);
  assert.match(css, /\.answer-field\.stopots-answer-card \.answer-input\s*\{[\s\S]*?height: 44px !important/);
  assert.match(css, /env\(safe-area-inset-bottom\)/);
  assert.match(html, /viewport-fit=cover/);
});

test('2.0.1 keeps an overflowing game board top-aligned and bounds desktop chat to the viewport', async () => {
  const css = await readFile(new URL('../public/style.css', import.meta.url), 'utf8');
  assert.match(css, /\.app-root:has\(\.room-wrap\.stopots-board\)\s*\{[\s\S]*?display:\s*block\s*!important[\s\S]*?align-content:\s*start/);
  assert.match(css, /@media \(min-width:\s*1041px\) and \(min-height:\s*560px\)/);
  assert.match(css, /\.room-wrap\.stopots-board\s*\{[\s\S]*?height:\s*100%[\s\S]*?min-height:\s*0\s*!important[\s\S]*?overflow:\s*hidden/);
  assert.match(css, /\.room-wrap\.stopots-board > \.room-grid\.stopots-3col-grid\s*\{[\s\S]*?flex:\s*1 1 0%[\s\S]*?min-height:\s*0\s*!important[\s\S]*?grid-template-rows:\s*minmax\(0, 1fr\)/);
  assert.match(css, /\.room-grid\.stopots-3col-grid > \.stopots-right-col\.chat-panel\s*\{[\s\S]*?height:\s*100%\s*!important[\s\S]*?min-height:\s*0\s*!important[\s\S]*?overflow:\s*hidden/);
  assert.match(css, /\.stopots-right-col \.chat-list\s*\{[\s\S]*?overflow-y:\s*auto[\s\S]*?overscroll-behavior:\s*contain/);
});


test('2.0.1 fixes avatar length truncation, preserves manual votes in grace window and advances review on disconnect', () => {
  assert.match(server, /cleanText\(payload\.avatar,\s*32\)/);
  assert.doesNotMatch(server, /cleanText\(payload\.avatar,\s*8\)/);
  assert.match(server, /function syncDefaultReviewVotesForPlayer\(room,\s*owner\)/);
  assert.match(server, /syncDefaultReviewVotesForPlayer\(room,\s*player\)/);
  assert.match(server, /function detachSocketFromOtherRooms\(socket/);
  assert.match(server, /function markPlayerDisconnected[\s\S]*?tryAdvanceSharedReviewWhenReady\(room\)/);
  assert.match(server, /function removePlayer[\s\S]*?tryAdvanceSharedReviewWhenReady\(room\)/);
});

test('2.0.1 adds Overdrive (Sobrecarga) mode, returnToLobby, category presets and match awards', () => {
  assert.match(server, /from '\.\/lib\/overdrive\.js'/);
  assert.match(server, /gameMode:\s*'classico'/);
  assert.match(server, /socket\.on\('returnToLobby'/);
  assert.match(server, /room\.panicActive = true/);
  assert.match(server, /computeMatchAwards/);
  assert.match(client, /data-setting="gameMode"/);
  assert.match(client, /data-action="apply-category-preset"/);
  assert.match(client, /data-action="return-lobby"/);
  assert.match(client, /function renderOverdriveHud\(\)/);
  assert.match(client, /function getLiveFieldWarning\(/);
  assert.match(client, /match-awards-grid/);
});


test('2.0.1 fixes results scrolling, delays roulette letter reveal until spin ends, styles custom scrollbars and centers review cards', async () => {
  const css = await readFile(new URL('../public/style.css', import.meta.url), 'utf8');
  assert.match(client, /let roundRevealLanded = false/);
  assert.match(client, /round-reveal-mystery/);
  assert.match(client, /id="results-scroll-list"/);
  assert.match(css, /\.stopots-result-list > \.result-player\s*\{[\s\S]*?flex:\s*0 0 auto/);
  assert.match(css, /\*::-webkit-scrollbar-thumb\s*\{/);
  assert.match(css, /\*::-webkit-scrollbar-button\s*\{[\s\S]*?display:\s*none/);
  assert.match(css, /\.stopots-vote-stage\s*\{[\s\S]*?justify-content:\s*center[\s\S]*?align-content:\s*flex-start !important/);
  assert.match(css, /\.round-letter-reveal-card\.is-revealed \.round-reveal-letter\s*\{[\s\S]*?opacity:\s*1/);
});
