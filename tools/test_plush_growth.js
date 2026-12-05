'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '../clawd_pet');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const main = read('main.js');
const slice = (src, first, last) => {
  const a = src.indexOf(first), b = src.indexOf(last, a);
  assert(a >= 0 && b > a);
  return src.slice(a, b);
};
const oldKeys = ['look','reading','yawn','bubble','coffee','sweeping','carrying','designing','love','headphones','wizard'];
const since = Date.now() - 7 * 86400000;
const files = new Map([['/test/stats.json', JSON.stringify({
  xp: 333, since, chats: 24, pokes: 88, longPress: 12, nights: 0, activeDays: 8, unlocked: oldKeys
})]]);
const context = vm.createContext({
  CFG_DIR: '/test', hostReady: false,
  readText: async p => files.get(p), writeText: async (p, s) => { files.set(p, s); return true; }
});
vm.runInContext(slice(main, 'const NEO_MAP =', 'const DEFAULTS =') +
  slice(main, 'const STATS_PATH =', '// ==================== 交互'), context);
const run = code => vm.runInContext(code, context);
async function archiveTest() {
  await run('loadStats()');
  const a = await run('buildArchive()');
  const saved = JSON.parse(files.get('/test/stats.json'));
  assert.deepEqual([saved.chats, saved.pokes, saved.longPress, saved.since, saved.xp, saved.activeDays], [24,88,12,since,333,8]);
  assert.deepEqual(saved.clawdCatalogHistory, oldKeys);
  assert.equal(a.unlocked, 8);
  assert.equal(a.total, 8);
  const html = files.get(a.path);
  for (const key of ['ai_idle','ai_happy','ai_surprised','ai_shy','ai_sad','ai_sleepy','ai_cuddle','ai_kiss']) {
    assert(html.includes('sprites/' + key + '.png?'));
  }
  assert(!/变水母|扫地|CLAWD/.test(html));
  assert(html.includes('8/8'));
  await run('loadStats()');
  assert.deepEqual(JSON.parse(files.get('/test/stats.json')), saved);
  files.delete('/test/stats.json');
  await run('loadStats()');
  assert.deepEqual(Array.from(run('lockedAnims()')), ['love','kiss']);
  await run("bump('longPress'); bump('longPress'); bump('longPress')");
  assert.deepEqual(Array.from(run('lockedAnims()')), ['love']);
  await run("bump('chat', 5)");
  assert.equal(run('lockedAnims().length'), 0);
}
function touchTest() {
  const html = read('assets/pet.html');
  const events = [];
  let now = 5000;
  const page = vm.createContext({
    Date: {now: () => now}, CFG: {rapidCount: 4}, SPR: {}, window: {},
    mode: 'free', w: {}, touchActive: () => false, unlocked: () => true, flash: name => events.push(name),
  });
  vm.runInContext(slice(html, 'var singlePokes', '// ===== 供 JS 主控'), page);
  for (let i = 0; i < 4; i++) { page.window.clawd('poke'); now += 600; }
  assert.deepEqual(events, ['happy','notify','shy','error']);
  now += 4000;
  page.window.clawd('poke');
  for (let i = 0; i < 3; i++) page.window.clawd('longpress');
  assert.deepEqual(events.slice(4), ['happy','shy','love','kiss']);
  page.unlocked = name => name === 'shy';
  page.window.clawd('longpress');
  assert.equal(events.at(-1), 'shy');
}
async function pickerTest() {
  const c = vm.createContext({exports: {}, setTimeout, clearTimeout});
  vm.runInContext(read('ui/archive/index.ui.js'), c);
  const actions = Array.from(run('UNLOCKS'), u => ({name:u.name,anim:u.anim}));
  const calls = [], buttons = [];
  const ctx = {
    useState: (key, initial) => [key === 'arc' ? {url:'test', actions} : key === 'actionPicker' ? true : initial, () => {}],
    useRef: () => ({}),
    UI: new Proxy({}, {get: (_, type) => (props, children) => {
      if (type === 'Surface') buttons.push([children[0].props.text, props.onClick]);
      return {props, children};
    }}),
    callTool: async (tool, params) => { calls.push([tool, params.name]); return {ok: true}; }
  };
  c.exports.default(ctx);
  for (const a of actions) await buttons.find(([label]) => label === a.name)[1]();
  assert.deepEqual(calls, actions.map(a => ['plush_heng_control:clawd_play', a.anim]));
}
(async () => {
  await archiveTest(); touchTest(); await pickerTest();
  console.log('PASS: legacy and fresh growth, eight archive sprites, gesture rotation, rapid pokes and eight picker buttons');
})().catch(e => { console.error(e); process.exitCode = 1; });
