import { vi } from 'vitest'

// jsdom has no canvas, so stand in for the parts of Phaser these classes use.
vi.mock('phaser', async () => {
  const { EventEmitter } = await import('eventemitter3')
  return { default: { Events: { EventEmitter } }, Events: { EventEmitter } }
})

import { EventBus } from '../game/EventBus'
import { ChaosManager } from '../game/managers/ChaosManager'
import { EnemyManager } from '../game/managers/EnemyManager'
import { GroupManager } from '../game/managers/GroupManager'
import { WaveManager } from '../game/managers/WaveManager'

function createScene() {
  const createSprite = (x, y) => new Proxy({ x, y, active: true, anims: {}, scale: 1 }, {
    get: (target, key, self) => (key in target ? target[key] : () => self),
  })
  return {
    add: { sprite: createSprite, circle: createSprite, rectangle: createSprite },
    physics: { add: { existing: () => {} } },
    textures: { exists: () => true },
    anims: { exists: () => true },
    tweens: { add: () => {} },
    time: { now: 0, delayedCall: () => {} },
    cameras: { main: { shake: () => {} } },
    mapDimensions: { width: 1536, height: 1536 },
    player: { radius: 10, getPosition: () => ({ x: 768, y: 768 }) },
  }
}

describe('wave spawn counting', () => {
  let scene, waves, enemies

  beforeEach(() => {
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(console, 'debug').mockImplementation(() => {})
    vi.stubGlobal('Phaser', { Math: { Between: min => min, Clamp: v => v } })
    scene = createScene()
    new GroupManager(scene)
    enemies = new EnemyManager(scene)
    waves = new WaveManager(scene)
    scene.groupManager.getNextSpawnGroup = () => 'ai'
    waves.isWaveActive = true
    waves.currentWave = 1
    waves.enemiesToSpawn = 10
  })
  afterEach(() => {
    EventBus.removeAllListeners()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('counts each wave enemy once', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5) // no bonus groups
    for (let i = 0; i < 30; i++) waves.spawnNextEnemy()
    expect(enemies.enemies).toHaveLength(10)
    expect(waves.enemiesSpawned).toBe(10)
    expect(waves.activeEnemies).toBe(10)
  })

  it('counts each enemy in a bonus group once', () => {
    waves.spawnEnemyGroup(100, 100, 4, 'enemy1', 'ai')
    expect(enemies.enemies).toHaveLength(4)
    expect(waves.enemiesSpawned).toBe(4)
    expect(waves.activeEnemies).toBe(4)
  })

  it('counts the boss once', () => {
    waves.spawnBoss()
    expect(waves.activeEnemies).toBe(1)
    expect(waves.activeBosses).toBe(1)
  })

  it('counts minions summoned by the boss', () => {
    waves.spawnBoss()
    enemies.enemies[0].summonMinions()
    expect(enemies.enemies.length).toBeGreaterThan(1)
    expect(waves.activeEnemies).toBe(enemies.enemies.length)
  })

  it('does not count enemies for a faction surge, which spawns none itself', () => {
    const temporaryBoost = vi.fn()
    ChaosManager.prototype.triggerFactionSurge.call({ scene, groupWeightManager: { temporaryBoost } }, 'ai')
    expect(temporaryBoost).toHaveBeenCalled()
    expect(waves.enemiesSpawned).toBe(0)
    expect(waves.activeEnemies).toBe(0)
  })

  it('uses tuned counts first, then the growth formula', () => {
    waves = new WaveManager(scene, { baseEnemyCount: 50, enemyCountGrowth: 2, waveEnemyCounts: [25, 49] })
    const counts = [1, 2, 3].map(wave => {
      waves.currentWave = wave
      waves.calculateWaveEnemies(false)
      return waves.enemiesToSpawn
    })
    expect(counts).toEqual([25, 49, 200])
  })
})
