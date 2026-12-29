import Phaser from 'phaser'
import {
  Course,
  OBSTACLE_KINDS,
  OBSTACLES,
  PLANE_HIT_HALF,
  PLAYER_LIMIT,
  RING_RADIUS,
  sectionSpeed,
  type CourseItem,
  type ObstacleItem,
  type RingItem,
} from '../course.ts'
import {
  BOOST_FACTOR,
  BOOST_MS,
  courseMsOf,
  DASH_FACTOR,
  DASH_MS,
  emptyRings,
  RING_POINTS,
  RINGS_PER_BOOST,
  ringTotal,
  scoreOf,
  sectionAt,
  type RunStats,
} from '../rules.ts'
import { createTextures, obstacleTexture, ringTexture } from './textures.ts'

export type Hud = {
  score: number
  section: number
  rings: number
  // 0 to 1. While boosting it shows the time left.
  gauge: number
  boosting: boolean
  dashing: boolean
}

export type FlightResult = { stats: RunStats; score: number; section: number; rings: number }

export type SkyRacerEvents = {
  onReady: () => void
  onCountdown: (value: number) => void
  onHud: (hud: Hud) => void
  onSection: (section: number) => void
  onCrash: () => void
  onOver: (result: FlightResult) => void
}

type State = 'idle' | 'countdown' | 'playing' | 'paused' | 'crashing' | 'over'
type Flying = { item: CourseItem; image: Phaser.GameObjects.Image; done: boolean }
type Scenery = { image: Phaser.GameObjects.Image; kind: 'cloud' | 'island' | 'wave'; x: number; alt: number; z: number; size: number }
type Popup = { text: Phaser.GameObjects.Text; age: number }

const FAR = 7
const NEAR = -0.32
const PERSPECTIVE = 1.5
const MAX_STEP = 50
const KEY_SPEED = 3.2
const MAX_MOVE = 6
const TAP_MOVE = 0.1
const RING_TINT = { basic: 0xd8ff44, gold: 0xffc23a, star: 0xff6db5 } as const
const LEFT_KEYS = new Set(['ArrowLeft', 'a', 'A'])
const RIGHT_KEYS = new Set(['ArrowRight', 'd', 'D'])

const clamp = Phaser.Math.Clamp

export class SkyRacerScene extends Phaser.Scene {
  private readonly events_: SkyRacerEvents
  private readonly reducedMotion: boolean

  private state: State = 'idle'
  private stats: RunStats = freshStats()
  private course = new Course()
  private courseMs = 0
  private section = 1
  private charge = 0
  private boostLeft = 0
  private boostGlow = 0
  private dashLeft = 0
  private dashGlow = 0
  private speed = sectionSpeed(1)
  private countdownLeft = 0
  private countdownShown = 0
  private crashAge = 0
  private hudAge = 0
  private clock = 0

  private playerX = 0
  private targetX = 0
  private bank = 0
  private readonly held = new Set<'left' | 'right'>()
  private dragPointer: number | null = null
  private dragX = 0

  private sky!: Phaser.GameObjects.Image
  private sea!: Phaser.GameObjects.Image
  private hills!: Phaser.GameObjects.TileSprite
  private sun!: Phaser.GameObjects.Image
  private plane!: Phaser.GameObjects.Image
  private flash!: Phaser.GameObjects.Rectangle
  private trail!: Phaser.GameObjects.Particles.ParticleEmitter
  private burst!: Phaser.GameObjects.Particles.ParticleEmitter
  private smoke!: Phaser.GameObjects.Particles.ParticleEmitter
  private flames: Phaser.GameObjects.Image[] = []
  private streaks: Phaser.GameObjects.Image[] = []
  private scenery: Scenery[] = []
  private popups: Popup[] = []
  private flying: Flying[] = []
  private pool: Phaser.GameObjects.Image[] = []

  constructor(events: SkyRacerEvents) {
    super('sky-racer')
    this.events_ = events
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  }

  create() {
    createTextures(this)
    this.sky = this.add.image(0, 0, 'sky-back').setOrigin(0).setDepth(-20)
    this.sea = this.add.image(0, 0, 'sky-sea').setOrigin(0).setDepth(-19)
    this.sun = this.add.image(0, 0, 'sky-dot').setTint(0xfff4c2).setDepth(-18)
    this.hills = this.add.tileSprite(0, 0, 1024, 80, 'sky-hills').setOrigin(0.5, 1).setDepth(-17)

    const add = (kind: Scenery['kind'], count: number) => {
      for (let index = 0; index < count; index += 1) {
        const image = this.add.image(0, 0, `sky-${kind}`)
        const piece: Scenery = { image, kind, x: 0, alt: 0, z: 0, size: 1 }
        this.placeScenery(piece, NEAR + ((index + Math.random()) / count) * (FAR - NEAR))
        this.scenery.push(piece)
      }
    }
    add('wave', 16)
    add('island', 4)
    add('cloud', 12)

    this.streaks = Array.from({ length: 16 }, () =>
      this.add.image(0, 0, 'sky-streak').setOrigin(0, 0.5).setDepth(1200).setAlpha(0))

    this.trail = this.add.particles(0, 0, 'sky-dot', {
      lifespan: 380,
      frequency: 34,
      alpha: { start: 0.55, end: 0 },
      scale: { start: 0.35, end: 0.05 },
      speedY: { min: 90, max: 170 },
      speedX: { min: -14, max: 14 },
      tint: 0xffffff,
    }).setDepth(990)
    this.flames = [-1, 1].map(() =>
      this.add.image(0, 0, 'sky-dot').setTint(0x5df2ff).setBlendMode(Phaser.BlendModes.ADD).setDepth(1001).setAlpha(0))
    this.plane = this.add.image(0, 0, 'sky-plane').setOrigin(0.5, 0.6).setDepth(1000)
    this.burst = this.add.particles(0, 0, 'sky-dot', {
      emitting: false,
      lifespan: 520,
      speed: { min: 130, max: 420 },
      alpha: { start: 1, end: 0 },
      scale: { start: 0.42, end: 0 },
    }).setDepth(1300)
    this.smoke = this.add.particles(0, 0, 'sky-dot', {
      emitting: false,
      lifespan: 900,
      speed: { min: 60, max: 330 },
      alpha: { start: 0.95, end: 0 },
      scale: { start: 1.6, end: 0.2 },
      tint: [0xff5a1f, 0xffc52e, 0x4a4a55, 0xffffff],
    }).setDepth(1310)
    this.popups = Array.from({ length: 6 }, () => ({
      age: Infinity,
      text: this.add.text(0, 0, '', {
        fontFamily: 'DM Mono, monospace',
        fontStyle: 'bold',
        fontSize: '44px',
        color: '#ffffff',
        stroke: '#0b1a66',
        strokeThickness: 9,
      }).setOrigin(0.5).setDepth(1400).setVisible(false),
    }))
    this.flash = this.add.rectangle(0, 0, 10, 10, 0xffffff).setOrigin(0).setDepth(1500).setAlpha(0)

    this.scale.on('resize', this.layout, this)
    this.layout()
    this.listen()
    this.events_.onReady()
  }

  // ----- controls used by the page -----

  begin() {
    for (const entry of this.flying) this.release(entry.image)
    this.flying = []
    this.stats = freshStats()
    this.course = new Course()
    this.courseMs = 0
    this.section = 1
    this.charge = 0
    this.boostLeft = 0
    this.dashLeft = 0
    this.speed = sectionSpeed(1)
    this.crashAge = 0
    this.playerX = 0
    this.targetX = 0
    this.bank = 0
    this.plane.setVisible(true).setAlpha(1)
    this.trail.start()
    this.sendHud()
    this.count(3)
  }

  pause() {
    if (this.state !== 'playing' && this.state !== 'countdown') return false
    this.state = 'paused'
    this.dropInput()
    this.trail.pause()
    return true
  }

  unpause() {
    if (this.state !== 'paused') return
    this.trail.resume()
    this.count(this.stats.playMs === 0 ? 3 : 2)
  }

  // The round buttons on the screen. Works like holding an arrow key.
  steer(direction: 'left' | 'right', pressed: boolean) {
    if (!pressed) {
      this.held.delete(direction)
      return
    }
    if (this.state !== 'playing' && this.state !== 'countdown') return
    this.held.add(direction)
    // A tap can end before the next frame, so it always moves a little.
    const nudge = direction === 'left' ? -TAP_MOVE : TAP_MOVE
    this.targetX = clamp(this.targetX + nudge, -PLAYER_LIMIT, PLAYER_LIMIT)
  }

  // Starts by itself as soon as the gauge is full.
  private boost() {
    this.charge = 0
    this.boostLeft = BOOST_MS
    this.stats.boosters += 1
    if (!this.reducedMotion) this.cameras.main.shake(220, 0.006)
    this.flashScreen(0xffffff, 0.45)
  }

  // Back to the calm start screen.
  idle() {
    for (const entry of this.flying) this.release(entry.image)
    this.flying = []
    this.state = 'idle'
    this.boostLeft = 0
    this.dashLeft = 0
    this.playerX = 0
    this.targetX = 0
    this.bank = 0
    this.speed = sectionSpeed(1)
    this.plane.setVisible(true).setAlpha(1)
    this.trail.resume()
    this.trail.start()
  }

  // ----- input: own listeners, all removed when the scene is destroyed -----

  private listen() {
    const canvas = this.game.canvas
    const onDown = (event: PointerEvent) => {
      if (this.dragPointer !== null || (event.pointerType === 'mouse' && event.button !== 0)) return
      this.dragPointer = event.pointerId
      this.dragX = event.clientX
      canvas.setPointerCapture(event.pointerId)
    }
    const onMove = (event: PointerEvent) => {
      if (event.pointerId !== this.dragPointer) return
      const moved = event.clientX - this.dragX
      this.dragX = event.clientX
      if (this.state !== 'playing' && this.state !== 'countdown') return
      const unit = this.unit() / (this.scale.width / Math.max(1, canvas.clientWidth))
      this.targetX = clamp(this.targetX + (moved * 1.35) / unit, -PLAYER_LIMIT, PLAYER_LIMIT)
    }
    const onUp = (event: PointerEvent) => {
      if (event.pointerId === this.dragPointer) this.dragPointer = null
    }
    const onTouchMove = (event: TouchEvent) => {
      if (event.cancelable) event.preventDefault()
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (this.state !== 'playing' && this.state !== 'countdown') return
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (LEFT_KEYS.has(event.key)) this.held.add('left')
      else if (RIGHT_KEYS.has(event.key)) this.held.add('right')
      // These would scroll the page.
      else if (event.key !== ' ' && event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
      event.preventDefault()
    }
    const onKeyUp = (event: KeyboardEvent) => {
      if (LEFT_KEYS.has(event.key)) this.held.delete('left')
      if (RIGHT_KEYS.has(event.key)) this.held.delete('right')
    }
    const onBlur = () => this.dropInput()

    canvas.addEventListener('pointerdown', onDown)
    canvas.addEventListener('pointermove', onMove)
    canvas.addEventListener('pointerup', onUp)
    canvas.addEventListener('pointercancel', onUp)
    canvas.addEventListener('touchmove', onTouchMove, { passive: false })
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
    window.addEventListener('blur', onBlur)
    this.events.once(Phaser.Scenes.Events.DESTROY, () => {
      this.scale.off('resize', this.layout, this)
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('pointercancel', onUp)
      canvas.removeEventListener('touchmove', onTouchMove)
      window.removeEventListener('keydown', onKeyDown)
      window.removeEventListener('keyup', onKeyUp)
      window.removeEventListener('blur', onBlur)
    })
  }

  private dropInput() {
    this.held.clear()
    this.dragPointer = null
  }

  // ----- perspective -----

  private horizon() {
    return this.scale.height * 0.4
  }

  private planeY() {
    return this.scale.height * 0.7
  }

  // Pixels per world unit at the plane.
  private unit() {
    return Math.min(this.scale.width * 0.46, this.scale.height * 0.4)
  }

  private depthScale(z: number) {
    return 1 / (1 + z * PERSPECTIVE)
  }

  private screenX(x: number, scale: number) {
    return this.scale.width / 2 + (x - this.playerX * 0.25) * this.unit() * scale
  }

  private layout() {
    const { width, height } = this.scale
    const horizon = this.horizon()
    // Drawn past the edges so a camera shake never shows a gap.
    const edge = Math.ceil(Math.max(width, height) * 0.03)
    this.sky.setPosition(-edge, -edge).setDisplaySize(width + edge * 2, horizon + edge + 2)
    this.sea.setPosition(-edge, horizon).setDisplaySize(width + edge * 2, height - horizon + edge)
    this.sun.setPosition(width * 0.76, horizon * 0.42).setDisplaySize(width * 0.34, width * 0.34)
    const hillScale = Math.max(0.5, width / 900)
    this.hills.setScale(hillScale).setPosition(width / 2, horizon + 3)
    this.hills.setSize(width / hillScale + 80, 80)
    this.flash.setSize(width, height)
  }

  // ----- main loop -----

  override update(_time: number, delta: number) {
    const dt = Math.min(delta, MAX_STEP)
    if (this.state === 'paused') return
    this.clock += dt

    if (this.state === 'countdown') this.stepCountdown(dt)
    else if (this.state === 'playing') this.stepFlight(dt)
    else if (this.state === 'crashing') this.stepCrash(dt)
    if (this.state === 'countdown' || this.state === 'playing') this.stepPlayer(dt)

    const boosting = this.boostLeft > 0
    const settle = 1 - Math.exp(-dt / 260)
    const dashing = this.dashLeft > 0
    this.boostGlow += ((boosting ? 1 : 0) - this.boostGlow) * settle
    this.dashGlow += ((dashing ? 1 : 0) - this.dashGlow) * settle
    const rush = 1 + (boosting ? BOOST_FACTOR - 1 : 0) + (dashing ? DASH_FACTOR - 1 : 0)
    const cruising = this.state === 'crashing' || this.state === 'over' ? 0.25 : 1
    this.moveScenery((dt / 1000) * this.speed * cruising * rush)
    this.drawItems()
    this.drawPlane()
    this.drawStreaks()
    this.drawPopups(dt)
    if (this.flash.alpha > 0) this.flash.setAlpha(Math.max(0, this.flash.alpha - dt / 420))
  }

  private count(seconds: number) {
    this.state = 'countdown'
    this.countdownLeft = seconds * 600
    this.countdownShown = 0
  }

  private stepCountdown(dt: number) {
    this.countdownLeft -= dt
    const value = Math.max(0, Math.ceil(this.countdownLeft / 600))
    if (value !== this.countdownShown) {
      this.countdownShown = value
      this.events_.onCountdown(value)
    }
    if (this.countdownLeft <= 0) this.state = 'playing'
  }

  private stepFlight(dt: number) {
    this.stats.playMs += dt
    if (this.boostLeft > 0) {
      const used = Math.min(dt, this.boostLeft)
      this.stats.boostMs += used
      this.boostLeft -= used
    }
    if (this.dashLeft > 0) {
      const used = Math.min(dt, this.dashLeft)
      this.stats.dashMs += used
      this.dashLeft -= used
    }
    const before = this.courseMs
    this.courseMs = courseMsOf(this.stats)

    const section = sectionAt(this.courseMs)
    if (section > this.section) {
      this.section = section
      this.events_.onSection(section)
      this.flashScreen(0xdfe6ff, 0.35)
    }
    // Ease into the new section speed so nothing jumps.
    this.speed += (sectionSpeed(section) - this.speed) * (1 - Math.exp(-dt / 1800))

    for (const item of this.course.take(this.courseMs + (FAR / this.speed) * 1000)) this.spawn(item)

    for (const entry of this.flying) {
      const { item } = entry
      if (entry.done) continue
      if (item.type === 'ring') {
        if (before < item.at && this.courseMs >= item.at) {
          entry.done = true
          if (Math.abs(item.x - this.playerX) < RING_RADIUS[item.kind] * 0.92) this.collect(item)
        }
      } else if (this.courseMs > item.at - 40 && before < item.at + 40) {
        if (Math.abs(item.x - this.playerX) < OBSTACLES[item.kind].hit + PLANE_HIT_HALF) {
          this.crash()
          return
        }
      } else if (before >= item.at + 40) {
        entry.done = true
      }
    }

    this.hudAge += dt
    if (this.hudAge >= 90) this.sendHud()
  }

  private stepPlayer(dt: number) {
    const seconds = dt / 1000
    const direction = (this.held.has('right') ? 1 : 0) - (this.held.has('left') ? 1 : 0)
    if (direction !== 0) {
      this.targetX = clamp(this.targetX + direction * KEY_SPEED * seconds, -PLAYER_LIMIT, PLAYER_LIMIT)
    }
    const wanted = (this.targetX - this.playerX) * (1 - Math.exp(-dt / 55))
    const move = clamp(wanted, -MAX_MOVE * seconds, MAX_MOVE * seconds)
    this.playerX = clamp(this.playerX + move, -PLAYER_LIMIT, PLAYER_LIMIT)
    const tilt = clamp((move / Math.max(seconds, 0.001)) * 0.17, -0.5, 0.5)
    this.bank += (tilt - this.bank) * (1 - Math.exp(-dt / 90))
  }

  private collect(item: RingItem) {
    const boosting = this.boostLeft > 0
    this.stats.rings[item.kind] += 1
    if (boosting) this.stats.boostedRings[item.kind] += 1
    else this.charge = Math.min(RINGS_PER_BOOST, this.charge + 1)
    if (item.kind === 'star') {
      this.dashLeft = DASH_MS
      this.flashScreen(0xff6db5, 0.35)
    }
    if (this.charge >= RINGS_PER_BOOST) this.boost()

    const x = this.screenX(item.x, 1)
    this.burst.setParticleTint(RING_TINT[item.kind])
    this.burst.explode(boosting ? 20 : 13, x, this.planeY())
    const popup = this.popups.reduce((oldest, entry) => (entry.age > oldest.age ? entry : oldest))
    popup.age = 0
    popup.text
      .setText(`+${RING_POINTS[item.kind] * (boosting ? 2 : 1)}`)
      .setColor(item.kind === 'basic' ? '#eaff8f' : item.kind === 'gold' ? '#ffd873' : '#ffb1d8')
      .setPosition(x, this.planeY() - this.unit() * 0.34)
      .setVisible(true)
    this.sendHud()
  }

  private crash() {
    this.state = 'crashing'
    this.crashAge = 0
    this.boostLeft = 0
    this.dashLeft = 0
    this.dropInput()
    this.trail.stop()
    this.smoke.explode(34, this.screenX(this.playerX, 1), this.planeY())
    this.flashScreen(0xff5a3c, 0.7)
    if (!this.reducedMotion) this.cameras.main.shake(420, 0.018)
    this.sendHud()
    this.events_.onCrash()
  }

  private stepCrash(dt: number) {
    this.crashAge += dt
    if (this.crashAge < 1150) return
    this.state = 'over'
    this.plane.setVisible(false)
    // Whole milliseconds are what the server receives, so the score is taken from the same numbers.
    const stats = this.finalStats()
    this.events_.onOver({
      stats,
      score: scoreOf(stats),
      section: sectionAt(courseMsOf(stats)),
      rings: ringTotal(stats.rings),
    })
  }

  private finalStats(): RunStats {
    return {
      ...this.stats,
      playMs: Math.max(1, Math.floor(this.stats.playMs)),
      boostMs: Math.floor(this.stats.boostMs),
      dashMs: Math.floor(this.stats.dashMs),
      rings: { ...this.stats.rings },
      boostedRings: { ...this.stats.boostedRings },
    }
  }

  private sendHud() {
    this.hudAge = 0
    const boosting = this.boostLeft > 0
    this.events_.onHud({
      score: scoreOf(this.stats),
      section: this.section,
      rings: ringTotal(this.stats.rings),
      gauge: boosting ? this.boostLeft / BOOST_MS : this.charge / RINGS_PER_BOOST,
      boosting,
      dashing: this.dashLeft > 0,
    })
  }

  // ----- drawing -----

  private flashScreen(color: number, alpha: number) {
    this.flash.setFillStyle(color).setAlpha(this.reducedMotion ? alpha * 0.3 : alpha)
  }

  private spawn(item: CourseItem) {
    const image = this.pool.pop() ?? this.add.image(0, 0, 'sky-dot')
    image
      .setTexture(item.type === 'ring' ? ringTexture(item.kind) : obstacleTexture(item.kind))
      .setRotation(0)
      .setVisible(true)
      .setActive(true)
    this.flying.push({ item, image, done: false })
  }

  private release(image: Phaser.GameObjects.Image) {
    image.setVisible(false).setActive(false)
    this.pool.push(image)
  }

  private drawItems() {
    const unit = this.unit()
    const horizon = this.horizon()
    const drop = this.planeY() - horizon
    let kept = 0
    for (const entry of this.flying) {
      const z = ((entry.item.at - this.courseMs) / 1000) * this.speed
      if (z <= NEAR) {
        this.release(entry.image)
        continue
      }
      this.flying[kept++] = entry
      const scale = this.depthScale(z)
      const { image, item } = entry
      const half = item.type === 'ring' ? RING_RADIUS[item.kind] * 1.22 : OBSTACLES[item.kind].half
      const size = (half * 2 * unit * scale) / image.frame.width
      let x = item.x
      let y = horizon + drop * scale
      if (item.type === 'obstacle') {
        x += this.sway(item)
        y += Math.sin(this.clock / 320 + item.id) * unit * 0.018 * scale
        image.setRotation(item.kind === 'rock' ? 0 : Math.sin(this.clock / 420 + item.id) * 0.06)
      } else {
        image.setRotation(item.kind === 'star' ? this.clock / 900 : 0)
      }
      image
        .setPosition(this.screenX(x, scale), y)
        .setScale(size)
        .setDepth(1000 - z * 100)
        .setAlpha(z < 0 ? clamp(1 + z / 0.3, 0, 1) : clamp((FAR - z) / 1.2, 0, 1))
    }
    this.flying.length = kept
  }

  // Swinging obstacles always return to their lane when they reach the plane.
  private sway(item: ObstacleItem) {
    if (item.sway === 0) return 0
    return Math.sin((item.at - this.courseMs) / 420) * item.sway
  }

  private placeScenery(piece: Scenery, z: number) {
    piece.z = z
    const side = Math.random() < 0.5 ? -1 : 1
    if (piece.kind === 'cloud') {
      // Clouds stay out of the flight lane so they never hide rings or obstacles.
      piece.x = side * (1.7 + Math.random() * 2.6)
      piece.alt = -0.95 + Math.random() * 1.9
      piece.size = 0.8 + Math.random() * 0.9
    } else if (piece.kind === 'island') {
      piece.x = side * (1.5 + Math.random() * 3)
      piece.alt = 1.55
      piece.size = 1 + Math.random() * 1.2
    } else {
      piece.x = (Math.random() - 0.5) * 7
      piece.alt = 1.55
      piece.size = 0.35 + Math.random() * 0.5
    }
  }

  private moveScenery(distance: number) {
    const unit = this.unit()
    const horizon = this.horizon()
    this.hills.tilePositionX = this.playerX * 14 + this.clock / 900
    for (const piece of this.scenery) {
      piece.z -= distance
      if (piece.z <= NEAR) this.placeScenery(piece, FAR + Math.random() * 0.5)
      const scale = this.depthScale(piece.z)
      piece.image
        .setPosition(this.screenX(piece.x, scale), horizon + piece.alt * unit * scale)
        .setScale((piece.size * unit * scale) / piece.image.frame.width)
        .setDepth((piece.kind === 'cloud' ? 200 : 0) - piece.z)
        .setAlpha(clamp((FAR - piece.z) / 1.5, 0, 1) * (piece.kind === 'wave' ? 0.35 : piece.z < 0 ? 0.5 : 0.96))
    }
  }

  private drawPlane() {
    const unit = this.unit()
    const x = this.screenX(this.playerX, 1)
    const size = (unit * 0.5) / this.plane.frame.width
    let y = this.planeY() + Math.sin(this.clock / 380) * unit * 0.014
    let rotation = this.bank
    let scale = size * (1 + this.boostGlow * 0.06)
    if (this.state === 'crashing') {
      const progress = Math.min(1, this.crashAge / 1150)
      y += progress * progress * unit * 1.1
      rotation += progress * 5.2
      scale *= 1 - progress * 0.55
      this.plane.setAlpha(1 - Math.max(0, progress - 0.7) / 0.3)
    }
    this.plane.setPosition(x, y).setRotation(rotation).setScale(scale)
    this.trail.setPosition(x, y + unit * 0.05)
    this.trail.setParticleTint(this.boostLeft > 0 ? 0x5df2ff : this.dashLeft > 0 ? 0xff6db5 : 0xffffff)

    this.flames.forEach((flame, index) => {
      const side = index === 0 ? -1 : 1
      const reach = side * 80 * scale
      const flicker = 0.85 + Math.sin(this.clock / 26 + index) * 0.15
      flame
        .setTint(this.boostGlow >= this.dashGlow ? 0x5df2ff : 0xff6db5)
        .setPosition(x + Math.cos(rotation) * reach, y + Math.sin(rotation) * reach + 24 * scale)
        .setDisplaySize(unit * 0.17 * flicker, unit * 0.3 * flicker)
        .setAlpha(this.state === 'crashing' || this.state === 'over' ? 0 : Math.max(this.boostGlow, this.dashGlow))
    })
  }

  private drawStreaks() {
    const { width, height } = this.scale
    const glow = Math.max(this.boostGlow, this.dashGlow * 0.85)
    const visible = glow > 0.03
    const reach = Math.hypot(width, height) / 2
    this.streaks.forEach((streak, index) => {
      if (!visible) {
        streak.setAlpha(0)
        return
      }
      const phase = (this.clock / 430 + index * 0.618) % 1
      const angle = (index / this.streaks.length) * Math.PI * 2 + Math.floor(this.clock / 430 + index * 0.618) * 0.7
      const from = reach * (0.42 + phase * 0.7)
      streak
        .setPosition(width / 2 + Math.cos(angle) * from, height * 0.52 + Math.sin(angle) * from)
        .setRotation(angle)
        .setDisplaySize(reach * (0.16 + phase * 0.26), Math.max(2, width * 0.007))
        .setAlpha(glow * 0.6 * Math.sin(phase * Math.PI))
    })
  }

  private drawPopups(dt: number) {
    for (const popup of this.popups) {
      if (popup.age > 800) continue
      popup.age += dt
      const progress = Math.min(1, popup.age / 800)
      popup.text
        .setY(popup.text.y - dt * this.scale.height * 0.00013)
        .setAlpha(1 - progress * progress)
        .setScale((this.unit() / 380) * (progress < 0.15 ? 0.7 + progress * 3 : 1.15))
      if (popup.age > 800) popup.text.setVisible(false)
    }
  }

  // Object counts, used to check that nothing piles up.
  counts() {
    return { flying: this.flying.length, pooled: this.pool.length, children: this.children.length, kinds: OBSTACLE_KINDS.length }
  }
}

function freshStats(): RunStats {
  return { playMs: 0, boostMs: 0, dashMs: 0, boosters: 0, rings: emptyRings(), boostedRings: emptyRings() }
}
