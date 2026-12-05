'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '../clawd_pet');
const main = fs.readFileSync(path.join(root, 'main.js'), 'utf8');
const manifest = require(path.join(root, 'manifest.json'));
const cfg = require(path.join(root, 'sprites/sprites.json'));
const sprite = fs.readFileSync(path.join(root, 'sprites/ai_happy.png'));
assert.equal(sprite.readUInt32BE(16), 2048);
assert.equal(sprite.readUInt32BE(20), 256);
assert.equal(sprite[25], 6, 'RGBA PNG required');
assert.equal(cfg.ai_happy.loop, false);
assert.equal(cfg.ai_happy.hold.length, 8);
assert.equal(cfg.ai_happy.hold.reduce((sum, hold) => sum + hold, 0) * 1000 / cfg.ai_happy.fps, 1200);

const dir = '/preview/sprites';
const settings = '/preview/settings.json';
const files = new Map([
  [dir + '/.pkgver', 'plush-preview-0.1.6'],
  [dir + '/sprites.json', JSON.stringify({ custom_user_sprite: { fps: 5 } })],
  [settings, '{"chat":{"chatId":"preserve-me"}}'],
]);
const copied = [];
const entries = new Map(manifest.resources.map(({key, path}) => [key, path]));
const c = vm.createContext({
  CFG_DIR: '/preview', ensureDir: async () => {},
  readText: async p => p === 'sprites/sprites.json' ? JSON.stringify(cfg) : files.get(p),
  writeText: async (p, data) => { files.set(p, data); return true; },
  Tools: {Files: {
    list: async () => ({entries: [...files.keys()].filter(p => p.startsWith(dir+'/')).map(p => ({name: p.slice(dir.length+1)}))}),
    copy: async (source, destination) => {
      assert.ok(fs.existsSync(path.join(root, source)));
      files.set(destination, 'copied');
      copied.push(source);
    },
  }},
  ToolPkg: {readResource: async key => { assert.ok(entries.has(key)); return entries.get(key); }},
});
function between(start, end) {
  const index = main.indexOf(start);
  const endIndex = main.indexOf(end, index);
  assert.ok(index >= 0 && endIndex > index);
  return main.slice(index, endIndex);
}
vm.runInContext(between('const NEO_MAP =', 'const DEFAULTS ='), c);
vm.runInContext(between('const SPRITE_VER =', 'async function saveSettings('), c);

const actionSprites = {
  happy: 'ai_happy', shy: 'ai_shy', love: 'ai_cuddle', kiss: 'ai_kiss',
  error: 'ai_sad', yawn: 'ai_sleepy', notify: 'ai_surprised'
};
function verifyPlayer(state, name, spriteName) {
  let now = 0, clockId = 0;
  const jobs = new Map(), frames = [];
  function tickUntil(time) {
    for (;;) {
      const task = [...jobs].sort((a, b) => a[1].time - b[1].time)[0];
      if (!task || task[1].time > time) break;
      jobs.delete(task[0]);
      now = task[1].time;
      task[1].fn();
    }
    now = time;
  }
  const classes = new Set();
  const cv = {
    width: 32, height: 32, style: {},
    classList: {add: x => classes.add(x), remove: x => classes.delete(x), contains: x => classes.has(x)},
    getContext: () => ({
      clearRect() {},
      drawImage(image, sx) {
        if (image.src.includes(spriteName + '.png')) frames.push(sx / 256);
      },
    }),
  };
  const elements = {cv, w: {className: ''}, flip: {className: ''}};
  const html = fs.readFileSync(path.join(root, 'assets/pet.html'), 'utf8');
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1]
    .replace('/*__SPR__*/{}', JSON.stringify(state));
  const scope = vm.createContext({
    window: {}, document: {getElementById: id => elements[id]},
    Date: {now: () => now},
    Image: function () {
      this.complete = true;
      this.naturalHeight = 256;
      Object.defineProperty(this, 'naturalWidth', {get: () => this.src.includes('ai_idle.png') ? 1536 : 2048});
    },
    setInterval: () => {},
    setTimeout: (fn, ms) => { jobs.set(++clockId, {fn, time: now + ms}); return clockId; },
    clearTimeout: id => jobs.delete(id),
  });
  vm.runInContext(script, scope);
  scope.window.clawdInit('free');
  assert.equal(cv.width, 256);
  scope.window.clawdPlay(name, 1500);
  tickUntil(1450);
  assert.deepEqual(frames, [0, 1, 2, 3, 4, 5, 6, 7]);
  tickUntil(1501);
  assert.equal(JSON.parse(scope.window.clawdState()).cur, 'idle');
  scope.window.clawdPlay(name, 1500);
  tickUntil(1750);
  assert.deepEqual(frames.slice(8), [0, 1]);
  scope.window.clawdInit('mini', 'right');
  scope.window.clawdPlay(name, 1500);
  tickUntil(3000);
  assert.notEqual(JSON.parse(scope.window.clawdState()).cur, name);
  assert.deepEqual(frames.slice(8), [0, 1]);
  console.log('PASS: free playback, replay, return to idle and mini mode for', name);
}

(async () => {
  const s = await c.buildSpr();
  assert.equal(Object.keys(s).length, 0);
  await c.ensureSprites(false);
  assert.deepEqual(copied, Object.keys(cfg).map(key => 'sprites/' + key + '.png'));
  assert.equal(files.get(dir + '/.pkgver'), 'plush-preview-' + manifest.version);
  assert.equal(JSON.parse(files.get(dir + '/sprites.json')).custom_user_sprite.fps, 5);
  assert.equal(files.get(settings), '{"chat":{"chatId":"preserve-me"}}');
  const state = await c.buildSpr();
  assert.match(state.happy[0].src, /^sprites\/ai_happy\.png\?v=/);
  assert.equal(state.happy[0].loop, false);
  for (const [name, spriteName] of Object.entries(actionSprites)) {
    const png = fs.readFileSync(path.join(root, 'sprites', spriteName + '.png'));
    assert.equal(png.readUInt32BE(16), 2048);
    assert.equal(png.readUInt32BE(20), 256);
    assert.equal(png[25], 6);
    assert.equal(state[name][0].src.split('?')[0], 'sprites/' + spriteName + '.png');
    assert.equal(state[name][0].loop, false);
    verifyPlayer(state, name, spriteName);
  }
  assert.equal(state.poke_huh[0].src, state.notify[0].src);
  assert.equal(state.doze[0].src, state.yawn[0].src);
  for (const [name, animation] of Object.entries(state)) {
    if (name.startsWith('edge_') || name.startsWith('mini_')) assert.equal(animation[0].src, state.idle[0].src, name);
  }
  await c.ensureSprites(false);
  assert.equal(copied.length, 8, 'current packaged sprites should not be extracted repeatedly');
  files.delete(dir + '/ai_happy.png');
  const fallback = await c.buildSpr();
  assert.equal(fallback.happy[0].src, fallback.idle[0].src);
  console.log('PASS: v0.1.6 upgrade extracts all eight sprites; settings and edge mapping unchanged; missing sprite falls back to idle');
})().catch(error => { console.error(error); process.exitCode = 1; });
