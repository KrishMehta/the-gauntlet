import * as T from 'three';

import { trackArt } from './art';
import { Effects } from './scene/effects';
import { Eyrie } from './drake';
import { Grade } from './scene/grade';
import { ContactShadow } from './scene/contact';
import { Rigging } from './scene/rigging';
import { postures } from './rider/posture';
import { LIAM, presets } from './rider/pose';
import { createRider, setRiderTextureQuality, type Rider, type RiderPose } from './rider';
import { Run, STEP, type Mode } from './sim/game';
import { clamp, LIP, RAMP, WHEEL, type Point } from './sim/course';
import { createStage, rendererFor, type Stage } from './scene/stage';
import { Lens } from './scene/camera';
import { Soundscape, type SoundFrame } from './sound';
import { clock, Echo, Journal, modeNames, type Settings } from './progress';
import { $, Interface, type Screen } from './ui';
import { Controls } from './input';
import { Hud } from './hud';

// Top of the cobbles in stoneGallery plus the 1 mm sole offset.
const plazaY = -0.026;
const menuPos = { x: 2.47, y: plazaY, z: -1.86 };
const wheelPos = { x: 0, y: WHEEL.y, z: -WHEEL.s };
const cadetOrder = [1, 2, 6, 3, 4];
const cadetPos = [
  [-2.23, 2.72, -0.43],
  [1.86, 3.24, 0.52],
  [-1.43, 5.41, -0.37],
  [0.31, 6.12, 0.71],
  [2.29, 5.82, 1.22]
];

function detectQuality() {
  const small = matchMedia('(pointer:coarse)').matches;
  const cores = navigator.hardwareConcurrency || 4;
  // Many phones report six or eight CPU cores even when texture memory is tight.
  if (small) return cores <= 8 ? 0 : 1;
  return cores < 6 ? 1 : 2;
}

const isLobby = (s: Screen) => ['home', 'riders', 'practice'].includes(s);

function poseOf(r: Run): RiderPose {
  let state: RiderPose['state'] = 'idle';
  switch (r.state) {
    case 'ground':
      state = r.crouching
        ? 'crouch'
        : r.recovery > 0
          ? 'recover'
          : r.floor?.deck.form === 'log' || Math.abs(r.balance) > 0.28
            ? 'balance'
            : r.sinceLanding < 0.145 && r.landing > 0.42
              ? 'land'
              : r.speed > 0.15
                ? 'move'
                : r.stamina < 0.16
                  ? 'exhausted'
                  : 'idle';
      break;
    case 'air':
      state = r.v.y < -4.55 && r.rise < -0.1 ? 'fall' : 'jump';
      break;
    case 'dead':
      state = 'fall';
      break;
    case 'won':
      state = 'win';
      break;
    default:
      state = r.state;
  }
  return {
    state,
    speed: r.speed,
    vertical: r.v.y,
    balance: r.lean,
    stamina: r.stamina,
    grip: r.grip,
    wind: clamp(0.36 + r.wind),
    progress: state === 'land' ? r.sinceLanding / 0.16 : state === 'recover' ? clamp(1 - r.recovery / 0.4) : r.progress,
    ramp:
      r.row === 4 && r.s > RAMP.begin - 0.35 && r.s < LIP + 0.2
        ? { y: RAMP.y + RAMP.radius - r.p.y, z: -RAMP.begin - r.p.z, radius: RAMP.radius }
        : undefined,
    support: r.floor ? { deck: r.floor.deck, time: r.time } : undefined,
    swing: r.swing?.body,
    slope: r.tilt,
    leftFoot: r.leftFoot,
    rightFoot: r.rightFoot,
    leftHand: r.leftHand,
    rightHand: r.rightHand
  };
}

export class Game {
  renderer: T.WebGLRenderer;
  effects!: Effects;
  dragons!: Eyrie;
  grade: Grade;
  rigging!: Rigging;
  footprint!: ContactShadow;
  others: ContactShadow[] = [];
  journal = new Journal();
  settings = this.journal.data.settings;
  sound = new Soundscape();
  lens = new Lens();
  ui: Interface;
  input: Controls;
  hud = new Hud();
  stage!: Stage;
  rider!: Rider;
  ghost?: Rider;
  cadets: Rider[] = [];
  track = new Echo();
  fastest = new Echo();
  run = new Run();
  fullCourse = true;
  menu = true;
  riderIndex = 0;
  changeToken = 0;
  ghostToken = 0;
  cadetToken = 0;
  quality = 2;
  auto = detectQuality();
  clock = 0;
  cinema = 0;
  dead = 0;
  private ropeCue = false;
  private inspecting = false;
  private inspectionScale = 1;
  acc = 0;
  last = 0;
  frames = 0;
  span = 0;
  pixelScale = 1;
  prevReal = 0;
  started = false;

  constructor(readonly canvas: HTMLCanvasElement) {
    this.quality = this.settings.quality < 0 ? this.auto : this.settings.quality;
    this.renderer = rendererFor(canvas, this.quality);
    this.renderer.localClippingEnabled = true;
    this.grade = new Grade(this.renderer);
    this.ui = new Interface(this.journal, {
      start: (m, n) => this.start(m, n),
      view: (s, prev) => this.view(s, prev),
      select: n => this.select(n),
      apply: k => this.apply(k),
      resume: () => this.resume(),
      retry: () => this.retry(),
      sfx: s => this.sound.cue(s),
      skip: () => this.finish(),
      error: msg => this.hud.note(msg)
    });
    this.ui.autoQuality = this.auto;
    this.input = new Controls(canvas, {
      unlock: () => this.sound.unlock(),
      pause: () => this.pause(),
      restart: () => this.retry(),
      recenter: () => this.lens.recenter(),
      onDevice: d => this.ui.setDevice(d),
      focusLost: () => {
        if (this.ui.screen === 'play') this.pause();
      },
      menuPad: (cmd, repeat) => {
        this.sound.unlock();
        this.ui.pad(cmd, repeat);
      }
    });
    this.ui.setDevice(this.input.device);
    this.apply('master');
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  async init(load: (n: number, title?: string) => void) {
    load(0.1, 'Raising the mountain');
    this.riderIndex = this.settings.preset;
    setRiderTextureQuality(this.quality);
    const font = document.fonts.load('500 36px "Cinzel Variable"');
    trackArt(fraction => load(0.1 + 0.53 * fraction));
    const [stage, rider, dragons] = await Promise.all([
      createStage(this.renderer, this.quality, value =>
        load(0.1 + 0.75 * value, value > 0.7 ? 'Rigging the course' : undefined)
      ),
      createRider(this.riderIndex),
      Eyrie.create(this.riderIndex),
      font
    ]).finally(() => trackArt());
    this.stage = stage;
    this.rider = rider;
    this.sound.prepare();
    this.dragons = dragons;
    stage.scene.add(dragons.root);
    this.rigging = new Rigging(stage.scene, stage.kit);
    stage.scene.add(rider.group);
    this.footprint = new ContactShadow(stage.scene);
    this.effects = new Effects(
      stage.scene,
      stage.world.flow,
      stage.course.braziers,
      this.footprint.patches[0].material.map!
    );
    load(0.855, 'Lighting the pass');
    // The title looks out across the valley. Prepare the reverse angle too,
    // while the loader is opaque, so entering play never has to upload every
    // cliff map and compile the close materials in one input frame.
    this.menu = false;
    this.lens.reset(this.run, this.settings);
    this.scene(1 / 60);
    void this.loadCadets();
    await this.renderer.compileAsync(stage.scene, this.lens.camera);
    load(0.93, 'Lighting the pass');
    this.scene(1 / 60);
    this.grade.render(stage.scene, this.lens.camera, this.quality);
    this.menu = true;
    this.ui.show('home');
    this.scene(1 / 60);
    this.grade.render(stage.scene, this.lens.camera, this.quality);
    if (this.renderer.getContext().isContextLost()) return;
    load(1, 'The pass is open');
    this.started = true;
    requestAnimationFrame(this.loop);
    const loader = $('loader');
    loader.classList.add('done');
    setTimeout(() => {
      if (loader.classList.contains('done')) loader.hidden = true;
    }, 720);
  }

  async loadCadets() {
    const token = ++this.cadetToken;
    for (let i = 0; i < cadetPos.length; i++) {
      const index = cadetOrder[i] === this.riderIndex ? 0 : cadetOrder[i];
      if (this.cadets[i]?.group.name === presets[index].name) continue;
      try {
        const c = await createRider(index, true);
        if (token !== this.cadetToken) {
          c.dispose();
          return;
        }
        this.cadets[i]?.dispose();
        const [x, z, yaw] = cadetPos[i];
        c.group.position.set(x, plazaY, z);
        c.group.rotation.y = yaw;
        this.stage.scene.add(c.group);
        c.update(0.01, { state: 'idle', phase: i });
        this.cadets[i] = c;
        this.others[i] ??= new ContactShadow(this.stage.scene, this.footprint.patches[0].material.map!);
      } catch (e) {
        console.warn('A background rider could not be loaded', e);
      }
    }
  }

  async select(index: number) {
    if (!this.journal.canRide(index)) return false;
    const token = ++this.changeToken;
    if (index === this.riderIndex) return true;
    try {
      const rider = await createRider(index);
      if (token !== this.changeToken) {
        rider.dispose();
        return false;
      }
      this.rider.dispose();
      this.rider = rider;
      this.riderIndex = index;
      this.stage.scene.add(rider.group);
      this.costume();
      void this.loadCadets();
      return true;
    } catch {
      return false;
    }
  }

  costume() {
    void this.rider?.setLowCostume(!this.menu && this.quality === 0).catch(() => {
      /* Full costume remains available if the lighter one cannot load. */
    });
  }

  resize() {
    // Keep small facial details at the screen's native sampling rate
    // where possible. A slow inspection must never reduce the resolution
    // of the subsequent timed run, or inherit a reduced gameplay scale.
    const maxPixels = (this.inspecting ? [930000, 1800000, 4300000, 5300000] : [820000, 1480000, 2780000, 4980000])[
      this.quality
    ];
    const limit = (this.inspecting ? [1.38, 1.6, 2, 2] : [1, 1.25, 1.6, 2])[this.quality];
    const dpr = Math.min(devicePixelRatio, limit, Math.sqrt(maxPixels / (innerWidth * innerHeight)));
    this.renderer.setPixelRatio(Math.max(0.48, dpr * (this.inspecting ? this.inspectionScale : this.pixelScale)));
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.lens.resize();
  }

  apply(name: keyof Settings) {
    const s = this.settings;
    if (name === 'quality') {
      this.quality = s.quality < 0 ? this.auto : s.quality;
      setRiderTextureQuality(this.quality);
      this.stage?.setQuality(this.quality);
      this.costume();
      this.inspectionScale = this.pixelScale = 1;
      this.frames = this.span = 0;
      this.resize();
    }
    if (name === 'ghost' && this.run.mode === 'trial') this.fetchGhost();
    this.sound.setVolumes({
      master: s.master,
      music: s.music,
      effects: s.effects,
      ambience: s.ambience,
      muted: s.muted
    });
  }

  view(screen: Screen, prev: Screen) {
    this.input.enable(screen === 'play');
    if (isLobby(screen)) {
      this.menu = true;
      // The first summit award can open the roster and return to this run.
      if (screen !== 'riders') this.ui.run = undefined;
      if (this.ghost) this.ghost.group.visible = false;
      this.canvas.style.filter = '';
    }
    if (screen === 'home') this.dragons.choose(this.settings.preset);
    if (screen === 'results') this.menu = false;
    if (screen === 'play') {
      this.menu = false;
      this.acc = 0;
    }
    if (screen === 'cinema' && prev === 'bond') {
      this.cinema = 0;
      this.dragons.lastTime = 0;
      this.effects.start();
      this.sound.replayArrival();
    }
    if (this.menu !== isLobby(prev) || screen === 'play') this.costume();
  }

  pause() {
    if (!this.started) return;
    if (this.ui.screen !== 'play') {
      this.ui.back();
      return;
    }
    if (this.run.state === 'dead') return;
    this.ui.show('paused');
  }

  resume() {
    this.ui.show('play');
  }

  retry() {
    if (this.run.mode === 'presentation' || this.run.state === 'won') return;
    this.run.retry();
    this.dead = 0;
    this.canvas.style.filter = '';
    this.lens.reset(this.run, this.settings);
    if (this.ui.screen !== 'play') this.resume();
  }

  start(mode: Mode, cp: number) {
    this.ui.entrant = this.settings.preset;
    this.dragons.choose(this.ui.entrant);
    this.run = new Run(mode, cp);
    this.fullCourse = this.run.checkpoint === 0;
    this.ui.run = this.run;
    this.ui.best = false;
    this.ui.bonusEarned = false;
    this.hud.init(this.run);
    this.effects.start();
    this.track = new Echo();
    this.fastest = new Echo();
    this.ropeCue = false;
    this.dead = this.cinema = this.acc = 0;
    this.canvas.style.filter = '';
    this.fetchGhost();
    this.lens.reset(this.run, this.settings);
    this.ui.show('play');
    if (mode !== 'practice' && cp === 0)
      this.hud.note(mode === 'trial' ? 'Race your best' : 'One attempt', modeNames[mode], 1.5);
  }

  async fetchGhost() {
    const token = ++this.ghostToken,
      run = this.run;
    this.ghost?.dispose();
    this.ghost = undefined;
    if (run.mode !== 'trial' || !this.settings.ghost || !this.fastest.load(this.journal.data.stats.trial.best)) return;
    const g = await createRider(this.fastest.preset, true).catch(() => undefined);
    if (!g) {
      if (token === this.ghostToken && run === this.run) this.hud.note('Ghost unavailable', 'Time Trial');
      return;
    }
    if (token !== this.ghostToken || run !== this.run || !this.settings.ghost) {
      g.dispose();
      return;
    }
    this.ghost = g;
    g.setGhost(true);
    this.stage.scene.add(g.group);
  }

  finish() {
    if (this.ui.screen !== 'cinema') return;
    if (this.cinema < 10.5) {
      this.cinema = 10.5;
      this.dragons.lastTime = this.cinema;
      this.effects.history = this.cinema;
    }
    this.ui.show('results');
  }

  private events() {
    const r = this.run,
      stats = this.journal.data.stats[r.mode];
    for (const e of r.events) {
      if (e.kind !== 'rope') this.sound.cue(e.kind, r.p, e.strength);
      switch (e.kind) {
        case 'land':
          this.effects.kick(r.p, e.strength ?? 1, r.floor?.deck.material ?? 'air');
          break;
        case 'start':
          stats.attempts++;
          this.journal.save();
          break;
        case 'rope':
          stats.rescues++;
          this.journal.save();
          this.ropeCue = true;
          break;
        case 'checkpoint':
          if (r.mode === 'practice') this.hud.note(e.note ?? '', 'Checkpoint', 1.48);
          this.journal.data.unlocked = Math.max(this.journal.data.unlocked, r.checkpoint);
          this.journal.save();
          break;
        case 'split':
          this.hud.note(clock(r.total), 'Ascent complete', 1.64);
          break;
        case 'restart':
          this.hud.note(e.note ?? '', r.mode === 'trial' ? 'Restart  +10s' : 'Retry', 1.13);
          break;
        case 'dead':
          stats.falls++;
          this.journal.save();
          this.dead = 0.001;
          this.hud.note(r.fallReason, '', 0.92);
          break;
        case 'finish':
          this.ui.bonusEarned = this.fullCourse && !this.journal.canRide(LIAM);
          this.ui.best = this.journal.finish(r, this.track, this.fullCourse);
          this.cinema = 0;
          this.ui.show('cinema');
          break;
      }
    }
    if (this.ropeCue) {
      // A rescue can start with a short lunge. Sound the rope when the
      // hands reach it. The penalty was booked once at the input event.
      if (r.state !== 'rope') this.ropeCue = false;
      else if (!r.reachingLine) {
        this.ropeCue = false;
        this.sound.cue('rope', r.p, 1);
        this.hud.note('Rope caught', '+30 seconds');
      }
    }
    r.events.length = 0;
  }

  private scene(dt: number) {
    const r = this.run,
      cam = this.lens.camera,
      g = this.rider.group;
    let p: Point;
    const selector = this.ui.screen === 'riders';
    this.stage.portrait(selector ? this.riderIndex : -1, !this.menu && r.state === 'won');
    g.visible = !selector || (this.ui.roster.model && this.ui.selection === this.riderIndex);
    if (this.menu) {
      const zoom = selector
        ? this.ui.roster.frame(dt, this.input.padLook.x, this.input.padLook.y, this.settings.reducedMotion)
        : 0;
      g.position.copy(menuPos);
      g.rotation.y = selector
        ? PI - 0.39 + postures[this.riderIndex].turn + this.ui.roster.yaw
        : -0.97 + Math.sin(this.clock * 0.16) * 0.09;
      this.rider.update(dt, { state: 'idle', wind: 0.72, portrait: selector });
      if (selector) this.lens.portrait(g.getObjectByName('Head')!, this.riderIndex, zoom);
      else this.lens.title(this.settings.reducedMotion ? 2 : this.clock, menuPos);
      p = menuPos;
    } else {
      g.position.copy(r.p);
      g.rotation.y = r.yaw;
      this.rider.update(dt, poseOf(r));
      p = r.p;
      if (this.ui.screen === 'play') this.lens.track(r, dt, this.settings);
      if (this.ghost) {
        const sample = this.fastest.sample(r.total);
        this.ghost.group.visible = !!sample && this.settings.ghost && r.started && r.state !== 'won';
        if (sample) {
          this.ghost.group.position.copy(sample.pos);
          this.ghost.group.rotation.y = sample.yaw;
          this.ghost.update(dt, sample.pose);
        }
      }
    }
    if (!this.menu && r.state === 'won')
      this.dragons.finale(this.cinema, p, cam, this.sound, this.settings.reducedMotion);
    else this.dragons.flight(dt, this.clock, p, cam, this.quality);
    if (this.ui.screen === 'bond')
      this.ui.portrait.frame(dt, this.dragons, cam, this.input.padLook, this.settings.reducedMotion);
    for (let i = 0; i < this.cadets.length; i++) {
      const c = this.cadets[i];
      if (!c) continue;
      const see =
        c.group.name !== g.name &&
        c.group.position.distanceToSquared(cam.position) < (this.quality === 0 ? 118 : 580) &&
        (!this.menu || cam.position.z > c.group.position.z);
      c.group.visible = see;
      this.others[i].stand(c.group);
      if (see)
        c.update(dt, {
          state: 'idle',
          wind: 0.59 + 0.11 * Math.sin(i + this.clock * 1.44),
          phase: i + this.clock * 1.9
        });
    }
    this.rigging.update(this.menu ? this.clock : r.time, r.pendulums, cam, p);
    if (this.menu) this.footprint.stand(g);
    else this.footprint.follow(g, r.time);
    const {
      wheelPlane,
      heights: { shaftPlane, rampPlane }
    } = this.stage.course;
    wheelPlane.constant = shaftPlane.constant = rampPlane.constant = 200;
    if (!this.menu && r.state !== 'won') {
      if (r.row === 0 && r.s > 25.6 && r.s < 43) {
        const normal = wheelPlane.normal.copy(g.position).sub(cam.position);
        normal.y = 0;
        normal.normalize();
        wheelPlane.constant = -normal.dot(g.position) + 0.45;
      }
      const cut =
        r.row === 3 && r.s > 15.8 && r.s < 29
          ? shaftPlane
          : r.row === 4 && r.s > 17 && r.s < 29
            ? rampPlane
            : undefined;
      if (cut) {
        const dir = cut.normal.copy(g.position).sub(cam.position);
        // Keep handholds intact. Cut at the forward edge of the actor when
        // the camera orbits to the other side of a wall.
        dir.y = 0;
        if (dir.lengthSq() > 0.048) {
          dir.normalize();
          const side = Math.abs(dir.x),
            behind = r.row === 3 ? dir.z < 0 : dir.z > 0;
          if (behind || side > 0.21) cut.constant = -dir.dot(g.position) + 0.27;
        } else dir.set(0, 0, 1);
      }
    }
    const horizon = this.menu ? this.clock : r.time + (r.state === 'won' ? this.cinema : 0);
    this.effects.update(dt, horizon, cam, r, this.menu, this.quality, this.cinema, this.dragons);
    this.stage.update(
      dt,
      horizon,
      cam,
      !this.menu && r.state === 'won' && this.cinema > 4 ? this.dragons.sentinel.group.position : p,
      this.menu ? 0.5 : r.wind
    );
  }

  private soundFrame() {
    const r = this.run;
    const status = this.ui.screen;
    const mode: SoundFrame['mode'] = this.menu
      ? 'menu'
      : status === 'play'
        ? r.state === 'dead' || r.rise < -3
          ? 'fall'
          : 'play'
        : status === 'cinema'
          ? 'finish'
          : status === 'failed'
            ? 'fail'
            : status === 'results' || status === 'bond'
              ? 'complete'
              : 'pause';
    return {
      mode,
      ascent: this.menu ? 1 : r.row + 1,
      camera: this.lens.camera,
      position: this.menu ? menuPos : r.p,
      speed: this.menu ? 0 : r.speed,
      vertical: this.menu ? 0 : r.v.y,
      stamina: this.menu ? 1 : r.stamina,
      grip: this.menu ? 1 : r.grip,
      danger: this.menu ? 0 : r.danger,
      surface: this.menu ? 'stone' : (r.floor?.deck.material ?? (r.state === 'rope' ? 'rope' : 'air')),
      climbing: ['rope', 'hang', 'pull', 'brace', 'dagger'].includes(r.state),
      swinging: r.state === 'swing',
      dragon: this.dragons.nearest,
      stridePhase: this.rider.stridePhase,
      voice: presets[this.riderIndex].body,
      wheel: wheelPos,
      wind: this.menu ? 0.21 : Math.abs(r.wind)
    } as SoundFrame;
  }

  private advance(dt: number) {
    const r = this.run;
    const look = this.input.look(dt);
    this.lens.look(look.x, look.y, this.settings);
    this.acc += dt;
    while (this.acc + 1e-8 >= STEP) {
      r.tick(this.input.movement(this.lens.bearing(r)), STEP);
      this.track.record(r, poseOf(r));
      this.acc -= STEP;
    }
    this.hud.update(
      r,
      this.settings,
      this.input.device,
      this.journal.data.stats.trial.best,
      this.input.stickyGrab,
      this.input.sprintHeld
    );
    if (this.dead) {
      this.dead += dt;
      this.canvas.style.filter = 'brightness(' + (1 - clamp((this.dead - 0.32) * 1.5) * 0.8) + ') saturate(.65)';
      if (this.dead > 1.09) {
        this.dead = 0;
        if (r.mode === 'presentation') {
          this.ui.show('failed');
          this.canvas.style.filter = 'saturate(.48)';
        } else this.retry();
      }
    }
  }

  private adapt(frameTime: number) {
    if (this.settings.quality !== -1 || frameTime > 0.16 || document.hidden) return;
    this.frames++;
    this.span += frameTime;
    if (this.span < 3) return;
    const fps = this.frames / this.span;
    this.span = this.frames = 0;
    const target = this.input.device === 'touch' ? 30 : this.inspecting ? 48 : 60;
    const current = this.inspecting ? this.inspectionScale : this.pixelScale;
    const scale = clamp(current + (fps < target * 0.85 ? -0.1 : fps >= target * 0.967 ? 0.045 : 0), 0.65, 1);
    if (scale !== current) {
      if (this.inspecting) this.inspectionScale = scale;
      else this.pixelScale = scale;
      this.resize();
    }
  }

  loop = (timestamp: number) => {
    const diff = this.last ? (timestamp - this.last) * 0.001 : 1 / 60;
    const dt = clamp(diff, 0, 0.1);
    this.last = timestamp;
    if (document.hidden) {
      requestAnimationFrame(this.loop);
      return;
    }
    this.input.poll(dt);
    const inspecting = this.ui.screen === 'riders' && this.ui.roster.model;
    if (inspecting !== this.inspecting) {
      this.inspecting = inspecting;
      this.span = this.frames = 0;
      this.resize();
    }
    if (this.ui.screen === 'play') this.advance(dt);
    const live = this.menu || ['play', 'cinema', 'results', 'bond'].includes(this.ui.screen);
    if (live) {
      this.clock += dt;
      if (this.ui.screen === 'cinema' || this.ui.screen === 'results' || this.ui.screen === 'bond') {
        this.cinema += dt;
        if (this.cinema > 10.5 && this.ui.screen === 'cinema') this.finish();
      }
      this.scene(dt);
    }
    this.sound.update(dt, this.soundFrame());
    this.events();
    this.grade.render(
      this.stage.scene,
      this.lens.camera,
      this.quality,
      this.ui.screen === 'riders' ? this.ui.roster.focus : 0
    );
    this.adapt(this.prevReal ? (performance.now() - this.prevReal) * 0.001 : diff);
    this.prevReal = performance.now();
    requestAnimationFrame(this.loop);
  };
}

const PI = Math.PI;
