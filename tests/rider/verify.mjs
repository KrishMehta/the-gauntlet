import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { createServer } from 'vite';
import { chromium } from 'playwright';

import { inspectViewer } from './inspection.mjs';

const base = fileURLToPath(new URL('../../tools/rider/.work/', import.meta.url));
mkdirSync(base, { recursive: true });

function checkModel(key, model, low) {
  assert.equal(model.kit, 'Kit' + key.split('-')[1], key + ' fitted equipment');
  assert.equal(model.bones, 46, key + ' skeleton');
  for (const property of ['topology', 'shared', 'translucent', 'blade', 'restored', 'shadows']) {
    assert.ok(model[property], key + ' ' + property);
  }
  assert.equal(model.glError, 0, key + ' WebGL error');
  // Full geometry includes the close-up facial subdivision and hair.
  // The crowd and trial ghost stay inside their original 20k budget.
  assert.ok(model.tris > 0 && model.tris <= (low ? 20000 : 165000), key + ' triangle budget ' + model.tris);
  const carving = key.endsWith('-10');
  assert.equal(model.carving, carving, key + ' carved dragon');
  // One floor, eight rider draws and up to five shadows. Liam also
  // carries a rigid carving that changes hands independently of his kit.
  assert.ok(model.calls > 1 && model.calls <= (low ? 9 : 14) + (carving ? (low ? 1 : 2) : 0), key + ' draw calls');
  assert.equal(model.ghostCalls, carving ? 19 : 17, key + ' ghost depth and color passes');
}

function checkIdle(key, test) {
  assert.ok(test.valid, key + ' finite transforms');
  assert.ok(
    test.soleRange.every(y => Math.abs(y) < 0.003),
    key + ' planted feet'
  );
  assert.ok(test.gloveGap[0] > 0 && test.cuffGap[0] > 0, key + ' belt clearance');
  assert.ok(
    test.headX.every(x => Math.abs(x) < 0.03),
    key + ' lateral sway'
  );
  assert.ok(test.headY[1] - test.headY[0] > 0.001, key + ' breathing');
}

function checkMotion(key, test) {
  assert.ok(test.allFinite, key + ' finite transforms');
  for (const name of ['hang', 'swing', 'rope', 'brace']) {
    assert.ok(Math.max(...test[name]) <= 4, key + ' wrist targets in ' + name);
  }
  assert.deepEqual(test.stride, [0, 0.25, 0.5, 0.75], key + ' sound phase');
  for (const [low, high] of test.gait) {
    assert.ok(Math.abs(low) < 0.004 && high > 0.004 && high < 0.208, key + ' stride contact and lift');
  }
  for (const [action, cycle] of Object.entries(test.motion)) {
    const trace = key + ' ' + action + ' at frame ' + cycle.frame;
    assert.ok(cycle.valid && cycle.miss <= 4, trace + ' contact drift');
    assert.ok(cycle.fastest < 45, trace + ' ' + cycle.joint + ' discontinuity');
  }
  // Distances here are millimetres from deformed vertices to collision
  // surfaces. Negative means material compression or penetration.
  const glove = (hit, s) => Math.min(...['Palm', 'Thumb', 'Fingers', 'Tips'].map(part => hit.gap[part + s]));
  const sole = (hit, s) => Math.min(hit.gap['Toe' + s], hit.gap['Boot' + s]);
  const touch = (hit, s, part) => Math.abs(part(hit, s)) <= 7;
  for (const s of ['L', 'R']) {
    const name = key + ' ' + s;
    const bar = test.barSurface;
    assert.ok(bar.deepest >= -7 && touch(bar, s, glove), name + ' bar contact');
    for (const part of ['Palm', 'Thumb', 'Tips']) {
      assert.ok(Math.abs(bar.gap[part + s]) <= 7, name + ' bar ' + part);
      assert.ok(Math.abs(test.ropeSurface.gap[part + s]) <= 7, name + ' rope ' + part);
    }
    for (const [action, samples] of [
      ['rope', test.climbs],
      ['chimney', test.braces]
    ]) {
      for (const [i, hit] of samples.entries()) {
        assert.ok(hit.deepest >= -7 && touch(hit, s, glove) && touch(hit, s, sole), name + ' ' + action + ' ' + i);
      }
    }
  }
  assert.ok(test.pullMax <= 4, key + ' hands on the ledge');
  for (const frame of test.contacts) {
    assert.ok(Math.max(0, ...Object.values(frame.out)) <= 9, key + ' ledge penetration at ' + frame.t);
  }
  for (const hit of test.daggers) {
    const name = key + ' dagger at ' + hit.angle + ', ' + hit.t;
    assert.ok(hit.gap.Blade <= -58 && hit.gap.Blade >= -115, name + ' embed depth');
    assert.ok(hit.deepest >= -8 && touch(hit, 'L', glove), name + ' free hand contact');
    for (const s of ['L', 'R']) assert.ok(Math.abs(sole(hit, s)) <= 15, name + ' boot ' + s);
  }
  for (const hit of test.ramps) {
    const name = key + ' ' + hit.state + ' on ramp at ' + hit.angle + ', ' + hit.phase;
    assert.ok(hit.deepest >= -10, name + ' board penetration');
    if (hit.state === 'slide') {
      for (const s of ['L', 'R']) assert.ok(touch(hit, s, glove) && touch(hit, s, sole), name + ' ' + s);
    } else if (hit.phase === 0) {
      assert.ok(touch(hit, 'L', sole), name + ' heel strike');
    }
  }
  for (const frame of test.decks) {
    const name = key + ' ' + frame.form + ' ' + frame.offset + ' at ' + frame.angle;
    assert.ok(frame.deepest >= -6, name + ' surface penetration');
    if (frame.state === 'stand') {
      for (const s of ['L', 'R']) assert.ok(touch(frame, s, sole), name + ' stand ' + s);
    } else if (frame.phase === 0 || frame.phase === Math.PI) {
      assert.ok(touch(frame, frame.phase === 0 ? 'L' : 'R', sole), name + ' heel contact');
    }
  }
  const crossings = new Set(test.crossing.filter(step => step.from.startsWith('post')).map(step => step.from));
  assert.equal(crossings.size, 7, key + ' measured posts');
  for (const step of test.crossing) {
    assert.ok(
      step.angle < 46 && step.distance < 351,
      key + ' discontinuity at ' + step.from + ' ' + step.frame + ' ' + step.joint
    );
  }
  for (const { fps, angle, distance } of test.approaches) {
    const factor = 60 / fps;
    assert.ok(angle < 46 * factor && distance < 351 * factor, key + ' step on first post at ' + fps + ' fps');
  }
}

const server = await createServer({
  server: { host: '127.0.0.1', port: 5959, hmr: false },
  logLevel: 'warn',
  cacheDir: 'tools/rider/.work/cache'
});
try {
  await server.listen();
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 790 }, hasTouch: true });
    const issues = [];
    page.on('pageerror', e => issues.push(e.stack));
    page.on('console', m => {
      if (m.type() === 'error' || m.type() === 'warning') issues.push(m.text());
    });
    page.on('response', r => {
      if (r.status() >= 400) issues.push(r.status() + ' ' + r.url());
    });
    const host = server.resolvedUrls.local[0].replace(/\/$/, '');
    await page.goto(host + '/tools/rider/studio.html');
    await page.waitForFunction(() => typeof window.render === 'function', null, { timeout: 18000 });
    await inspectViewer(page);
    const results = await page.evaluate(async () => {
      const { measure } = await import('./metrics.ts');
      const { floorTests, rollovers } = await import('./floors.ts');
      const { cycles, cost } = await import('./cycles.ts');
      const { chimney, embed, arc } = await import('./fixtures.ts');
      const { rampPoint } = await import('../../src/sim/course.ts');
      const out = {};
      const min = xs => Math.min(...xs);
      const max = xs => Math.max(...xs);
      const range = xs => [min(xs), max(xs)].map(n => Math.round(n * 10000) / 10000);
      const dist = (a, b) => Math.hypot(...a.map((x, i) => x - b[i]));
      const vector = v => ({ x: v[0], y: v[1], z: v[2] });
      const aliases = new Map();
      function renderAsset(low) {
        const rider = window.rider;
        const stats = window.render({});
        const parts = rider.group.children.filter(n => n.isSkinnedMesh);
        const rendered = parts.filter(p => p.visible);
        const kits = rendered.filter(p => p.name.startsWith('Kit'));
        if (kits.length !== 1) throw new Error('Expected a single equipment set');
        const kit = kits[0].name;
        const tris = rendered.reduce((sum, p) => sum + p.geometry.index.count / 3, 0);
        const materials = parts.map(p => p.material);
        const topology = parts.every(
          p =>
            p.skeleton === parts[0].skeleton &&
            p.geometry.attributes.skinWeight.count === p.geometry.attributes.position.count
        );
        let shared = true;
        for (const material of materials) {
          for (const key of ['map', 'normalMap', 'metalnessMap', 'roughnessMap']) {
            const texture = material[key];
            if (!texture) continue;
            if (!texture.image?.width) throw new Error('Unresolved texture ' + texture.name);
            const id = texture.name + '|' + texture.colorSpace;
            if (aliases.has(id)) shared &&= aliases.get(id) === texture.uuid;
            else aliases.set(id, texture.uuid);
          }
        }
        const ghost = window.render({ state: 'sprint', ghost: true });
        const translucent = parts.every(p => p.material.transparent && !p.castShadow);
        window.render({ state: 'dagger' });
        const blade =
          rider.group.getObjectByName('HeldBlade').visible && !rider.group.getObjectByName('StowedGrip').visible;
        window.render({});
        const restored = parts.every((p, i) => p.material === materials[i]);
        const shadows = low ? parts.every(p => !p.castShadow) : rendered.some(p => p.castShadow);
        const gl = window.gl.getContext();
        return {
          kit,
          tris,
          carving: rendered.some(m => m.name === 'Carving'),
          renderedTris: stats.tris,
          calls: stats.calls,
          ghostCalls: ghost.calls,
          bones: parts[0].skeleton.bones.length,
          topology,
          shared,
          translucent,
          blade,
          restored,
          shadows,
          glError: gl.getError()
        };
      }
      async function costume() {
        const rider = window.rider;
        const parts = rider.group.children.filter(n => n.isSkinnedMesh);
        const gear = parts.filter(p => /^(?:Uniform|Kit\d+|Carving|HeldBlade|StowedGrip)$/.test(p.name));
        const gearTriangles = () => gear.reduce((n, p) => n + p.geometry.index.count / 3, 0);
        const originalCost = gearTriangles();
        const original = parts.map(m => m.geometry);
        const maps = parts.map(m => m.material.map);
        const now = performance.now();
        await rider.setLowCostume(true);
        const loadMs = Math.round((performance.now() - now) * 10) / 10;
        const test = renderAsset(false);
        const reducedCost = gearTriangles();
        const materials = parts.every((m, i) => m.material.map === maps[i]);
        const changed = parts
          .filter((m, i) => m.geometry !== original[i])
          .map(m => m.name)
          .sort();
        rider.setGhost(true);
        await rider.setLowCostume(false);
        const masks = parts.every((m, i) => m.geometry === rider.group.getObjectByName('EchoDepth' + i).geometry);
        rider.setGhost(false);
        await Promise.all([rider.setLowCostume(true), rider.setLowCostume(false)]);
        const restored = parts.every((m, i) => m.geometry === original[i]);
        return { test, loadMs, materials, changed, masks, restored, originalCost, reducedCost };
      }
      for (const index of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
        await window.select(index);
        out['hero-' + index] = renderAsset(false);
        out['costume-' + index] = await costume();
        const rider = window.rider;
        const face = rider.group.getObjectByName('Face');
        const expression = () => face.morphTargetInfluences[face.morphTargetDictionary.Smile];
        window.render({ pose: { portrait: true } });
        const portrait = expression();
        const lids = face.morphTargetInfluences[face.morphTargetDictionary.Blink];
        const lashes = rider.group.getObjectByName('Lashes');
        const lashPose = lashes.morphTargetInfluences[lashes.morphTargetDictionary.Blink];
        if (!(lids > 0 && lids <= 1 && lashPose === lids)) throw Error('Eyelids out of sync ' + index);
        const eyes = rider.group.getObjectByName('Eyes');
        const gaze = () => eyes.morphTargetInfluences[eyes.morphTargetDictionary.Portrait];
        if (gaze() !== 1) throw Error('Missing portrait gaze ' + index);
        if (index === 10) {
          const dragon = rider.group.getObjectByName('Carving');
          const attached = () => dragon.skeleton.bones[dragon.geometry.attributes.skinIndex.getX(0)].name;
          if (attached() !== 'PalmR') throw Error('Unheld keepsake');
          const held = dragon.geometry;
          await rider.setLowCostume(true);
          if (attached() !== 'PalmR' || dragon.geometry === held) throw Error('Lost carving during detail change');
          await rider.setLowCostume(false);
          window.render({ state: 'jump' });
          if (attached() !== 'Pelvis') throw Error('Carving must return to the belt for play');
        }
        window.render({ state: 'sprint' });
        if (gaze() !== 0) throw Error('Portrait gaze carried into gameplay ' + index);
        const running = expression();
        window.render({ state: 'win' });
        window.render({ state: 'win' });
        out['smile-' + index] = { portrait, running, summit: expression() };
        window.render({});
        const test = measure(rider);
        const idle = [];
        for (let i = 0; i < 24; i++) idle.push(test.sample({ state: 'idle', wind: 0.72 }, 18));
        out['idle-' + index] = {
          soleRange: range(idle.flatMap(s => s.soles)),
          gloveGap: range(idle.flatMap(s => s.gloveGap)),
          leftGap: range(idle.map(s => s.gloveGap[0])),
          rightGap: range(idle.map(s => s.gloveGap[1])),
          cuffGap: range(idle.flatMap(s => s.cuffsGap)),
          headX: range(idle.map(s => s.head[0])),
          headY: range(idle.map(s => s.head[1])),
          headZ: range(idle.map(s => s.head[2])),
          valid: idle.every(s => s.valid)
        };
        const cases = {};
        out['actions-' + index] = cases;
        const pose = (state, l, r, extra = {}) => ({ state, leftHand: vector(l), rightHand: vector(r), ...extra });
        const errors = plan => {
          const x = test.sample(plan, 40);
          return x.palms.map((p, i) => Math.round(1000 * dist(p, Object.values(i ? plan.rightHand : plan.leftHand))));
        };
        cases.hang = errors(pose('hang', [-0.265, 1.992, -0.34], [0.265, 1.992, -0.34]));
        cases.swing = errors(pose('swing', [-0.216, 2.013, 0], [0.216, 2.013, 0], { swing: 0.67 }));
        cases.barSurface = test.clearance(p => Math.hypot(p.y - 2.013, p.z) - 0.038);
        cases.rope = errors(pose('rope', [0, 1.96, -0.27], [0, 1.24, -0.27]));
        cases.ropeSurface = test.clearance(p => Math.hypot(p.x, p.z + 0.27) - 0.048);
        cases.climbs = [];
        for (const depth of [0.2, 0.25, 0.27])
          for (const f of [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1]) {
            test.sample(pose('rope', [0, 1.6 + 0.36 * f, -depth], [0, 1.6 - 0.36 * f, -depth]), 40);
            cases.climbs.push({ depth, f, ...test.clearance(p => Math.hypot(p.x, p.z + depth) - 0.048) });
          }
        cases.brace = errors(pose('brace', [-0.48, 1.4, -0.185], [0.48, 1.6, -0.185]));
        const ease = t => {
          t = Math.min(1, Math.max(0, t));
          return t * t * (3 - 2 * t);
        };
        const pull = [],
          contacts = [];
        for (let f = 0; f <= 48; f++) {
          const t = f / 48;
          const y = 1.98 * (1 - ease(1.17 * t)) - 0.082 * Math.sin(t * Math.PI) + 0.012;
          const z = -0.34 + 0.82 * ease((t - 0.31) / 0.69);
          if (t <= 0.63) pull.push(errors(pose('pull', [-0.265, y, z], [0.265, y, z], { progress: t })));
          else test.sample({ state: 'pull', progress: t }, 40);
          contacts.push({ t, y: y - 0.012, z, ...test.ledge(y - 0.012, z) });
        }
        cases.pullMax = Math.max(...pull.flat());
        cases.pull = pull.filter((_, i) => i % 3 === 0);
        cases.contacts = contacts;
        const brace = [];
        for (const bias of [-0.063, 0, 0.063])
          for (const phase of [-1.57, 0, 1.57]) {
            const p = chimney(phase, bias);
            test.sample(p, 40);
            brace.push({ phase, bias, ...test.tunnel(p.leftHand.x, p.rightHand.x) });
          }
        const daggers = [];
        for (const angle of [0.825, 0.93, 1.09, 1.24, 1.45]) {
          for (const t of [0, 0.25, 0.5, 0.75, 1]) {
            const { pose, y, z } = embed(angle, t);
            test.sample(pose, 40);
            daggers.push({ angle, t, ...test.ramp(y, z) });
          }
        }
        const ramps = [];
        for (const angle of [0.0, 0.37, 0.63, 0.8, 1.05, 1.31, 1.53]) {
          const pt = rampPoint(angle);
          for (const state of ['move', 'slide']) {
            for (const phase of [0, 0.785, 1.571, 2.35]) {
              test.sample({ state, slope: angle, speed: 5.6, phase, ramp: arc(pt.y, -pt.s) }, 40);
              ramps.push({ angle, state, phase, ...test.ramp(pt.y, -pt.s) });
            }
          }
        }
        cases.braces = brace;
        cases.daggers = daggers;
        cases.ramps = ramps;
        const acts = [...Object.values(window.states)];
        cases.allFinite = acts.every(plan => test.sample(plan, 30).valid);
        cases.decks = floorTests(rider, test);
        cases.crossing = rollovers(rider);
        const gait = [];
        for (const speed of [1.8, 4.56, 7.35]) {
          const samples = [];
          for (let f = 0; f < 40; f++)
            samples.push(test.sample({ state: 'move', phase: (f / 40) * 2 * Math.PI, speed }, f ? 1 : 60));
          gait.push(range(samples.map(s => Math.min(...s.soles))));
        }
        cases.gait = gait;
        cases.motion = cycles(rider, test);
        cases.micros = cost(rider);
        cases.stride = [0, 0.25, 0.5, 0.75].map(t => {
          rider.update(1 / 60, { state: 'move', speed: 4.2, phase: t * Math.PI * 2 });
          return rider.stridePhase;
        });
        // The incoming step depends on all movement since the last checkpoint.
        // Start the same real sprint with a range of different leading feet.
        cases.approaches = [];
        for (const fps of [60, 30]) {
          let angle = 0,
            distance = 0;
          for (let n = 0; n < 80; n++) {
            for (let i = 0; i < 8 + (n % 29); i++)
              rider.update(1 / 60, { state: 'move', speed: 2.3 + (5 * (n % 19)) / 18 });
            for (const step of rollovers(rider, fps)) {
              angle = Math.max(step.angle, angle);
              distance = Math.max(step.distance, distance);
            }
          }
          cases.approaches.push({ fps, angle, distance });
        }
      }
      for (const index of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
        await window.select(index, true);
        out['low-' + index] = renderAsset(true);
      }
      out.memory = { ...window.gl.info.memory, namedTextures: aliases.size };
      // Reusing parsed portraits must repopulate their GPU data, including
      // the embedded facial morph textures, without leaking abandoned ones.
      for (const i of [0, 7, 6, 0, 10]) {
        await window.select(i, true);
        const fresh = renderAsset(true);
        if (fresh.glError || !fresh.shared || fresh.kit !== 'Kit' + i) throw Error('Reselect ' + i);
      }
      out.revisit = { ...window.gl.info.memory, namedTextures: aliases.size };
      return out;
    });
    writeFileSync(base + 'metrics.json', JSON.stringify(results, null, 2));
    console.log('Saved measurements to ' + base + 'metrics.json');
    console.log('CPU microseconds per rider update including matrices', results['actions-0'].micros);
    console.log('Shared GPU resources', results.memory);
    assert.deepEqual(issues, []);
    for (const index of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
      checkModel('hero-' + index, results['hero-' + index], false);
      const smile = results['smile-' + index];
      // Ridoc's half smile leaves less of the teeth exposed.
      assert.equal(smile.portrait, { 1: 1, 2: 0.91, 10: 1 }[index] ?? 0, 'portrait expression ' + index);
      assert.ok(smile.running < 0.01 && smile.summit > 0.9, 'expression responds to play and finish ' + index);
      const swap = results['costume-' + index];
      checkModel('costume-' + index, swap.test, false);
      assert.deepEqual(swap.changed, [
        ...(index === 10 ? ['Carving'] : []),
        'HeldBlade',
        'Kit' + index,
        'StowedGrip',
        'Uniform'
      ]);
      assert.ok(swap.restored && swap.materials && swap.masks, 'costume swap ' + index);
      assert.ok(swap.reducedCost <= swap.originalCost * 0.25, 'reduce equipment geometry by at least 75% for ' + index);
      checkModel('low-' + index, results['low-' + index], true);
      checkIdle('idle-' + index, results['idle-' + index]);
      checkMotion('actions-' + index, results['actions-' + index]);
    }
    assert.ok(
      results.memory.geometries <= 48 && results.memory.textures <= 28,
      'only visible face resources should remain resident'
    );
    assert.ok(results.memory.namedTextures <= 48, 'shared clothing, skin and hair maps');
    assert.deepEqual(results.revisit, results.memory, 'returning to the same rider releases unused GPU resources');
    console.log('Passed eleven full and eleven reduced models, both body rigs and all action fixtures.');
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
