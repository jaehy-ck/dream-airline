import Phaser from 'phaser'
import { SkyRacerScene, type SkyRacerEvents } from './SkyRacerScene.ts'

export type SkyRacerGame = {
  begin: () => void
  pause: () => boolean
  unpause: () => void
  steer: (direction: 'left' | 'right', pressed: boolean) => void
  idle: () => void
  destroy: () => void
}

// Creates the game inside `parent`. Call destroy() when the page is left.
export function createSkyRacer(parent: HTMLElement, events: SkyRacerEvents): SkyRacerGame {
  // Sharp on phones, but never more than 2x so slow devices keep up.
  const ratio = () => Math.min(2, window.devicePixelRatio || 1)
  const size = () => {
    const scale = ratio()
    return {
      width: Math.max(1, Math.round(parent.clientWidth * scale)),
      height: Math.max(1, Math.round(parent.clientHeight * scale)),
      zoom: 1 / scale,
    }
  }

  const scene = new SkyRacerScene(events)
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    backgroundColor: '#55b4ff',
    scale: { mode: Phaser.Scale.NONE, ...size() },
    // The scene has its own pointer and keyboard listeners.
    input: false,
    audio: { noAudio: true },
    banner: false,
    fps: { smoothStep: false },
    scene,
  })

  const observer = new ResizeObserver(() => {
    if (!game.isBooted) return
    const next = size()
    game.scale.setZoom(next.zoom)
    game.scale.resize(next.width, next.height)
  })
  observer.observe(parent)

  return {
    begin: () => scene.begin(),
    pause: () => scene.pause(),
    unpause: () => scene.unpause(),
    steer: (direction, pressed) => scene.steer(direction, pressed),
    idle: () => scene.idle(),
    destroy: () => {
      observer.disconnect()
      game.destroy(true)
    },
  }
}
