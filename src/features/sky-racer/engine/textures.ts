import type Phaser from 'phaser'
import type { ObstacleKind } from '../course.ts'
import type { RingKind } from '../rules.ts'

// All art is drawn in code once per game. No image files are downloaded.

type Draw = (ctx: CanvasRenderingContext2D, width: number, height: number) => void

const TAU = Math.PI * 2

function make(scene: Phaser.Scene, key: string, width: number, height: number, draw: Draw) {
  if (scene.textures.exists(key)) return
  const texture = scene.textures.createCanvas(key, width, height)
  if (!texture) return
  draw(texture.context, width, height)
  texture.refresh()
}

function vertical(ctx: CanvasRenderingContext2D, from: number, to: number, stops: [number, string][]) {
  const gradient = ctx.createLinearGradient(0, from, 0, to)
  for (const [offset, color] of stops) gradient.addColorStop(offset, color)
  return gradient
}

function polygon(ctx: CanvasRenderingContext2D, points: [number, number][]) {
  ctx.beginPath()
  points.forEach(([x, y], index) => (index === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)))
  ctx.closePath()
}

function puffs(ctx: CanvasRenderingContext2D, circles: [number, number, number][]) {
  ctx.beginPath()
  for (const [x, y, radius] of circles) {
    ctx.moveTo(x + radius, y)
    ctx.arc(x, y, radius, 0, TAU)
  }
  ctx.fill()
}

function ring(color: string, light: string, dark: string, star: boolean): Draw {
  return (ctx, size) => {
    const center = size / 2
    const radius = size * 0.4
    ctx.lineWidth = size * 0.15
    ctx.strokeStyle = `${color}40`
    ctx.beginPath()
    ctx.arc(center, center, radius, 0, TAU)
    ctx.stroke()
    ctx.lineWidth = size * 0.095
    ctx.strokeStyle = dark
    ctx.beginPath()
    ctx.arc(center, center + size * 0.008, radius, 0, TAU)
    ctx.stroke()
    ctx.lineWidth = size * 0.07
    ctx.strokeStyle = vertical(ctx, center - radius, center + radius, [[0, light], [0.5, color], [1, color]])
    ctx.beginPath()
    ctx.arc(center, center, radius, 0, TAU)
    ctx.stroke()
    ctx.lineWidth = size * 0.018
    ctx.lineCap = 'round'
    ctx.strokeStyle = '#ffffff'
    ctx.beginPath()
    ctx.arc(center, center, radius + size * 0.012, Math.PI * 1.1, Math.PI * 1.6)
    ctx.stroke()
    if (!star) return
    for (let index = 0; index < 5; index += 1) {
      const angle = -Math.PI / 2 + (index / 5) * TAU
      starPath(ctx, center + Math.cos(angle) * radius, center + Math.sin(angle) * radius, size * 0.085)
      ctx.fillStyle = '#fff6b0'
      ctx.fill()
      ctx.lineWidth = size * 0.012
      ctx.strokeStyle = dark
      ctx.stroke()
    }
  }
}

function starPath(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number) {
  const points: [number, number][] = []
  for (let index = 0; index < 10; index += 1) {
    const angle = -Math.PI / 2 + (index / 10) * TAU
    const reach = index % 2 === 0 ? radius : radius * 0.48
    points.push([x + Math.cos(angle) * reach, y + Math.sin(angle) * reach])
  }
  polygon(ctx, points)
}

// Seen from behind: wide wings, round body, tall tail fin, two engines.
const plane: Draw = (ctx, width, height) => {
  const cx = width / 2
  const cy = height * 0.6
  ctx.lineJoin = 'round'
  ctx.strokeStyle = '#0b1a66'
  ctx.lineWidth = 5

  for (const side of [-1, 1]) {
    ctx.fillStyle = vertical(ctx, cy - 26, cy + 34, [[0, '#ffffff'], [1, '#b9c8f5']])
    polygon(ctx, [[cx, cy - 4], [cx + side * 148, cy - 26], [cx + side * 152, cy - 12], [cx, cy + 34]])
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = '#d8ff44'
    polygon(ctx, [[cx + side * 118, cy - 21], [cx + side * 148, cy - 40], [cx + side * 156, cy - 38], [cx + side * 152, cy - 11], [cx + side * 118, cy - 3]])
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = '#1836d2'
    ctx.beginPath()
    ctx.arc(cx + side * 80, cy + 22, 21, 0, TAU)
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = '#ffb02e'
    ctx.beginPath()
    ctx.arc(cx + side * 80, cy + 22, 11, 0, TAU)
    ctx.fill()
    ctx.fillStyle = '#fff3c4'
    ctx.beginPath()
    ctx.arc(cx + side * 80, cy + 22, 5, 0, TAU)
    ctx.fill()
  }

  ctx.fillStyle = vertical(ctx, cy - 46, cy + 50, [[0, '#ffffff'], [0.55, '#eef2ff'], [1, '#a9b9ee']])
  ctx.beginPath()
  ctx.ellipse(cx, cy + 2, 44, 47, 0, 0, TAU)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = '#1836d2'
  ctx.beginPath()
  ctx.ellipse(cx, cy + 8, 42, 13, 0, 0, Math.PI)
  ctx.fill()

  for (const side of [-1, 1]) {
    ctx.fillStyle = '#dfe6ff'
    polygon(ctx, [[cx, cy - 20], [cx + side * 66, cy - 34], [cx + side * 66, cy - 24], [cx, cy - 2]])
    ctx.fill()
    ctx.stroke()
  }
  ctx.fillStyle = vertical(ctx, cy - 118, cy - 6, [[0, '#3f63ff'], [1, '#1028a8']])
  polygon(ctx, [[cx - 8, cy - 112], [cx + 8, cy - 112], [cx + 14, cy - 4], [cx - 14, cy - 4]])
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = '#d8ff44'
  ctx.fillRect(cx - 8.5, cy - 92, 17, 14)
}

const storm: Draw = (ctx, width) => {
  ctx.fillStyle = '#2a2348'
  puffs(ctx, [[62, 104, 48], [118, 74, 60], [188, 88, 52], [206, 116, 40], [128, 116, 46]])
  ctx.fillStyle = '#4d4180'
  puffs(ctx, [[66, 96, 38], [118, 66, 48], [184, 82, 40]])
  ctx.fillStyle = '#7a6bb8'
  puffs(ctx, [[108, 50, 22], [172, 66, 18]])
  polygon(ctx, [[width / 2 + 8, 112], [width / 2 - 28, 172], [width / 2 - 4, 168], [width / 2 - 18, 222], [width / 2 + 34, 150], [width / 2 + 8, 154], [width / 2 + 30, 112]])
  ctx.fillStyle = '#ffe14a'
  ctx.fill()
  ctx.lineWidth = 5
  ctx.lineJoin = 'round'
  ctx.strokeStyle = '#2a2348'
  ctx.stroke()
}

const balloon: Draw = (ctx, width) => {
  const cx = width / 2
  ctx.lineWidth = 5
  ctx.strokeStyle = '#6d1022'
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(cx - 20, 176)
  ctx.bezierCurveTo(cx - 118, 110, cx - 92, 8, cx, 8)
  ctx.bezierCurveTo(cx + 92, 8, cx + 118, 110, cx + 20, 176)
  ctx.closePath()
  ctx.clip()
  ctx.fillStyle = '#ff3b4e'
  ctx.fillRect(0, 0, width, 180)
  ctx.fillStyle = '#fff1e3'
  ctx.beginPath()
  ctx.ellipse(cx, 92, 34, 100, 0, 0, TAU)
  ctx.fill()
  ctx.fillStyle = '#ff3b4e'
  ctx.beginPath()
  ctx.ellipse(cx, 92, 12, 100, 0, 0, TAU)
  ctx.fill()
  ctx.fillStyle = 'rgba(255,255,255,0.35)'
  ctx.beginPath()
  ctx.ellipse(cx - 44, 56, 14, 30, 0.4, 0, TAU)
  ctx.fill()
  ctx.restore()
  ctx.beginPath()
  ctx.moveTo(cx - 20, 176)
  ctx.bezierCurveTo(cx - 118, 110, cx - 92, 8, cx, 8)
  ctx.bezierCurveTo(cx + 92, 8, cx + 118, 110, cx + 20, 176)
  ctx.closePath()
  ctx.stroke()
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(cx - 18, 176)
  ctx.lineTo(cx - 16, 204)
  ctx.moveTo(cx + 18, 176)
  ctx.lineTo(cx + 16, 204)
  ctx.stroke()
  ctx.fillStyle = '#9a5a22'
  ctx.beginPath()
  ctx.roundRect(cx - 21, 202, 42, 34, 7)
  ctx.fill()
  ctx.stroke()
}

const rock: Draw = (ctx) => {
  ctx.lineJoin = 'round'
  ctx.lineWidth = 6
  ctx.strokeStyle = '#33251f'
  ctx.fillStyle = vertical(ctx, 70, 236, [[0, '#a07a63'], [1, '#574036']])
  polygon(ctx, [[22, 92], [234, 92], [214, 138], [178, 160], [150, 226], [120, 236], [92, 180], [52, 150]])
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = 'rgba(255,255,255,0.16)'
  polygon(ctx, [[52, 104], [112, 104], [96, 160], [66, 142]])
  ctx.fill()
  ctx.fillStyle = 'rgba(0,0,0,0.18)'
  polygon(ctx, [[158, 104], [222, 104], [196, 140], [152, 180]])
  ctx.fill()
  ctx.fillStyle = '#3f9b4c'
  ctx.beginPath()
  ctx.ellipse(128, 86, 112, 26, 0, 0, TAU)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = '#6cc65a'
  ctx.beginPath()
  ctx.ellipse(116, 80, 84, 13, 0, 0, TAU)
  ctx.fill()
  ctx.fillStyle = '#7c8088'
  polygon(ctx, [[86, 82], [116, 24], [136, 52], [152, 36], [184, 84]])
  ctx.fill()
  ctx.stroke()
}

const drone: Draw = (ctx, width) => {
  const cx = width / 2
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = '#23262e'
  ctx.lineWidth = 13
  ctx.beginPath()
  ctx.moveTo(38, 92)
  ctx.lineTo(cx, 132)
  ctx.lineTo(width - 38, 92)
  ctx.stroke()
  for (const x of [42, width - 42]) {
    ctx.fillStyle = 'rgba(255,107,44,0.5)'
    ctx.beginPath()
    ctx.ellipse(x, 78, 42, 10, 0, 0, TAU)
    ctx.fill()
    ctx.lineWidth = 4
    ctx.strokeStyle = '#ff6b2c'
    ctx.stroke()
    ctx.fillStyle = '#23262e'
    ctx.fillRect(x - 6, 74, 12, 24)
  }
  ctx.lineWidth = 6
  ctx.strokeStyle = '#23262e'
  ctx.fillStyle = vertical(ctx, 88, 180, [[0, '#ff9a4c'], [1, '#d9481c']])
  ctx.beginPath()
  ctx.roundRect(cx - 48, 92, 96, 82, 28)
  ctx.fill()
  ctx.stroke()
  ctx.fillStyle = '#23262e'
  ctx.beginPath()
  ctx.arc(cx, 134, 25, 0, TAU)
  ctx.fill()
  ctx.fillStyle = '#ff2742'
  ctx.beginPath()
  ctx.arc(cx, 134, 14, 0, TAU)
  ctx.fill()
  ctx.fillStyle = '#ffd3d8'
  ctx.beginPath()
  ctx.arc(cx - 5, 129, 5, 0, TAU)
  ctx.fill()
}

const cloud: Draw = (ctx) => {
  ctx.fillStyle = 'rgba(160,196,240,0.75)'
  puffs(ctx, [[60, 88, 38], [120, 78, 50], [186, 86, 42], [218, 98, 26], [32, 100, 24]])
  ctx.fillStyle = '#ffffff'
  puffs(ctx, [[60, 78, 36], [116, 62, 48], [180, 74, 40], [214, 90, 24], [34, 92, 22], [140, 88, 34]])
}

const island: Draw = (ctx) => {
  ctx.fillStyle = 'rgba(255,255,255,0.55)'
  ctx.beginPath()
  ctx.ellipse(128, 62, 124, 26, 0, 0, TAU)
  ctx.fill()
  ctx.fillStyle = '#f6dd9b'
  ctx.beginPath()
  ctx.ellipse(128, 58, 108, 20, 0, 0, TAU)
  ctx.fill()
  ctx.fillStyle = '#4faf57'
  ctx.beginPath()
  ctx.ellipse(124, 50, 82, 20, 0, 0, TAU)
  ctx.fill()
  ctx.fillStyle = '#7dd069'
  ctx.beginPath()
  ctx.ellipse(106, 42, 44, 13, 0, 0, TAU)
  ctx.fill()
}

const hills: Draw = (ctx, width, height) => {
  ctx.fillStyle = '#a9d6fb'
  ctx.beginPath()
  ctx.moveTo(0, height)
  for (let x = 0; x <= width; x += 8) {
    const wave = Math.sin((x / width) * TAU * 3) * 9 + Math.sin((x / width) * TAU * 7 + 1) * 5
    ctx.lineTo(x, height - 22 - wave)
  }
  ctx.lineTo(width, height)
  ctx.fill()
  ctx.fillStyle = 'rgba(255,255,255,0.9)'
  for (let index = 0; index < 11; index += 1) {
    const x = (index + 0.5) * (width / 11)
    puffs(ctx, [[x - 24, height - 4, 16], [x, height - 10, 22], [x + 26, height - 4, 15]])
  }
}

const softDot: Draw = (ctx, size) => {
  const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  gradient.addColorStop(0, 'rgba(255,255,255,1)')
  gradient.addColorStop(0.45, 'rgba(255,255,255,0.75)')
  gradient.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, size, size)
}

export const ringTexture = (kind: RingKind) => `sky-ring-${kind}`
export const obstacleTexture = (kind: ObstacleKind) => `sky-${kind}`

export function createTextures(scene: Phaser.Scene) {
  make(scene, 'sky-back', 8, 512, (ctx, width, height) => {
    ctx.fillStyle = vertical(ctx, 0, height, [[0, '#1d6fe8'], [0.55, '#55b4ff'], [1, '#d3f0ff']])
    ctx.fillRect(0, 0, width, height)
  })
  make(scene, 'sky-sea', 8, 512, (ctx, width, height) => {
    ctx.fillStyle = vertical(ctx, 0, height, [[0, '#a4e3fb'], [0.12, '#58c1ee'], [0.5, '#2492dc'], [1, '#1466bd']])
    ctx.fillRect(0, 0, width, height)
  })
  make(scene, 'sky-hills', 1024, 80, hills)
  make(scene, 'sky-cloud', 256, 136, cloud)
  make(scene, 'sky-island', 256, 92, island)
  make(scene, 'sky-dot', 64, 64, softDot)
  make(scene, 'sky-wave', 128, 16, (ctx, width, height) => {
    ctx.fillStyle = '#ffffff'
    ctx.beginPath()
    ctx.ellipse(width / 2, height / 2, width / 2, height / 2, 0, 0, TAU)
    ctx.fill()
  })
  make(scene, 'sky-streak', 128, 8, (ctx, width, height) => {
    const gradient = ctx.createLinearGradient(0, 0, width, 0)
    gradient.addColorStop(0, 'rgba(255,255,255,0)')
    gradient.addColorStop(1, 'rgba(255,255,255,1)')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, width, height)
  })
  make(scene, ringTexture('basic'), 256, 256, ring('#c8f52a', '#f6ffc9', '#4f7a00', false))
  make(scene, ringTexture('gold'), 256, 256, ring('#ffb31a', '#fff0b8', '#a34d00', false))
  make(scene, ringTexture('star'), 256, 256, ring('#ff4fa3', '#ffd0e6', '#8c0f58', true))
  make(scene, obstacleTexture('storm'), 256, 232, storm)
  make(scene, obstacleTexture('balloon'), 208, 244, balloon)
  make(scene, obstacleTexture('rock'), 256, 244, rock)
  make(scene, obstacleTexture('drone'), 256, 200, drone)
  make(scene, 'sky-plane', 320, 220, plane)
}
