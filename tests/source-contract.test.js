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
  assert.match(client, /app\.innerHTML = renderLobby\(\)/);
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

test('review is category-by-category and sends small vote/chat progress events', () => {
  assert.match(client, /function reviewCategories\(\)/);
  assert.match(client, /reviewCategoryIndex/);
  assert.match(client, /class=\"review-answer-row/);
  assert.match(client, /data-action="review-next"/);
  assert.match(server, /io\.to\(room\.code\)\.emit\('voteUpdate'/);
  assert.match(server, /io\.to\(room\.code\)\.emit\('reviewProgress'/);
  assert.match(server, /io\.to\(room\.code\)\.emit\('newChatMessage'/);
});

test('page uses version 1.1 cache-busting, draws 12 match categories from up to 16 lobby categories, and updates votes in-place', () => {
  assert.match(pkg, /"version": "1\.1\.1"/);
  assert.match(html, /client\.js\?v=1\.1\.1/);
  assert.match(html, /style\.css\?v=1\.1\.1/);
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

test('review is category-by-category and finish requires all opponent answers to be voted', () => {
  assert.match(client, /function reviewCategories\(\)/);
  assert.match(client, /Todos.*respostas desta categoria|todas as respostas desta categoria/i);
  assert.match(client, /categoryIsFullyVoted/);
  assert.match(server, /missingVotes/);
  assert.match(server, /typeof vote !== 'boolean'/);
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
