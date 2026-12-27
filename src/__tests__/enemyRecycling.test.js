import { vi } from 'vitest'

// jsdom has no canvas, so stand in for the parts of Phaser these classes use.
vi.mock('phaser', async () => {
  const { EventEmitter } = await import('eventemitter3')
  return { default: { Events: { EventEmitter } }, Events: { EventEmitter } }
})

import { EventEmitter } from 'eventemitter3'
import { EnemyManager } from '../game/managers/EnemyManager'

const DEATH_ANIM_MS = 700

/** A scene with a manual clock and sprites that finish their death animation. */
function createScene() {
  let now = 0
  let timers = []
  const delayedCall = (delay, callback) => {
    const timer = { at: now + delay, callback, remove: () => { timers = timers.filter(t => t !== timer) } }
    timers.push(timer)
    return timer
  }

  const createSprite = (x, y) => {
    const sprite = new EventEmitter()
    const chain = name => { sprite[name] = () => sprite }
    ;['setScale', 'setDepth', 'setTint', 'clearTint', 'setFlipX', 'setAlpha', 'setVisible', 'setActive',
      'setOrigin', 'setStrokeStyle'].forEach(chain)
    Object.assign(sprite, { x, y, active: true, anims: { currentAnim: null, isPlaying: false } })
    sprite.setPosition = (nx, ny) => { sprite.x = nx; sprite.y = ny; return sprite }
    sprite.play = key => {
      sprite.anims.currentAnim = { key, frameRate: 12, frames: Array(8) }
      if (key.endsWith('_death')) {
        delayedCall(DEATH_ANIM_MS, () => {
          if (sprite.active && sprite.anims.currentAnim.key === key) sprite.emit('animationcomplete', { key }, null, sprite)
        })
      }
      return sprite
    }
    sprite.destroy = () => { sprite.active = false; sprite.removeAllListeners() }
    return sprite
  }

  const scene = {
    add: { sprite: createSprite, circle: createSprite, rectangle: createSprite },
    physics: { add: { existing: () => {} } },
    textures: { exists: () => true },
    anims: { exists: () => true },
    time: { get now() { return now }, delayedCall },
    player: { radius: 10, getPosition: () => ({ x: 0, y: 0 }) },
    cashManager: { spawnCashPickup: vi.fn() },
    waveManager: { onEnemyKilled: vi.fn(), registerExternalEnemySpawn: vi.fn() },
  }
  // Same bookkeeping as WaveGame.onEnemyKilled: count once, then drop the
  // dead enemy from the active list straight away.
  scene.onEnemyKilled = vi.fn((isBoss, x, y, type, enemy) => {
    if (enemy) enemy.killCounted = true
    scene.enemyManager.enemies.filter(e => e.health <= 0).forEach(e => scene.enemyManager.releaseEnemy(e))
  })
  scene.advance = ms => {
    const end = now + ms
    for (;;) {
      const next = timers.filter(t => t.at <= end).sort((a, b) => a.at - b.at)[0]
      if (!next) break
      timers = timers.filter(t => t !== next)
      now = next.at
      next.callback()
    }
    now = end
  }
  return scene
}

const types = ['enemy1', 'enemy2', 'enemy3', 'boss1']

describe.each(types)('recycling %s', type => {
  let scene, manager

  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(console, 'debug').mockImplementation(() => {})
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    scene = createScene()
    manager = new EnemyManager(scene)
  })
  afterEach(() => vi.restoreAllMocks())

  const spawn = () => manager.spawnEnemy(type, 100, 100, { groupId: 'ai' })
  const kill = enemy => enemy.takeDamage(1e9)

  it('does not reuse an enemy until its death has finished', () => {
    const first = spawn()
    kill(first)
    expect(spawn()).not.toBe(first)
    scene.advance(DEATH_ANIM_MS)
    expect(first.active).toBe(false)
  })

  // Issue #56: a timer from the previous life replayed the death animation on
  // the respawned enemy, leaving it alive, frozen and almost invisible.
  it.each([1, 800, 1500, 2900])('leaves an enemy respawned %ims after a death alone', gap => {
    const first = spawn()
    kill(first)
    scene.advance(Math.max(gap, DEATH_ANIM_MS))
    const second = spawn()
    expect(second).toBe(first)

    scene.advance(5000)

    expect(second.active).toBe(true)
    expect(second.sprite.active).toBe(true)
    expect(second.sprite.anims.currentAnim.key).not.toContain('death')
    expect(second.currentAnimationKey ?? '').not.toContain('death')
  })

  it('counts one kill and one cleanup, even if hit again while dying', () => {
    const enemy = spawn()
    const cleanup = vi.spyOn(enemy, 'cleanupHealthBar')
    kill(enemy)
    kill(enemy)
    scene.advance(5000)
    expect(scene.onEnemyKilled).toHaveBeenCalledTimes(1)
    expect(scene.waveManager.onEnemyKilled).not.toHaveBeenCalled()
    expect(cleanup).toHaveBeenCalledTimes(1)
    expect(manager.enemies).toHaveLength(0)
  })
})
