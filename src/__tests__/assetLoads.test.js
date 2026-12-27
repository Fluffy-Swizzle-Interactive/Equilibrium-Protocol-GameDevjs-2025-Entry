import { existsSync } from 'fs'
import { resolve } from 'path'
import { vi } from 'vitest'

// Phaser needs a real canvas, which jsdom does not have. The scenes only need
// the base classes to exist in order to queue their loads.
vi.mock('phaser', () => {
  class Scene {}
  class EventEmitter {}
  return { Scene, Events: { EventEmitter }, default: { Scene, Events: { EventEmitter } } }
})

import { Boot } from '../game/scenes/Boot'
import { Preloader } from '../game/scenes/Preloader'

/** Run a scene's real preload() and return every URL it queues. */
function queuedUrls(scene) {
  const urls = []
  scene.load = new Proxy({}, {
    get: (_, method) => (key, ...args) => {
      if (method === 'on') return
      // atlas() takes (key, textureURL, atlasURL), the other loaders (key, url)
      urls.push(...args.flat().filter(arg => typeof arg === 'string'))
    },
  })
  const gameObject = { setOrigin: () => gameObject }
  scene.add = { rectangle: () => gameObject, text: () => gameObject, image: () => gameObject }
  scene.cameras = { main: { width: 1024, height: 768 } }
  scene.preload()
  return urls
}

describe.each([['Boot', Boot], ['Preloader', Preloader]])('%s asset loads', (_, SceneClass) => {
  const urls = queuedUrls(new SceneClass())

  it('queues assets', () => {
    expect(urls.length).toBeGreaterThan(0)
  })

  it('loads nothing over the network, so the desktop build works offline', () => {
    expect(urls.filter(url => /^(https?:)?\/\//.test(url))).toEqual([])
  })

  it('only references files that exist in public/', () => {
    const local = urls.filter(url => !/^(https?:)?\/\//.test(url))
    expect(local.filter(url => !existsSync(resolve(process.cwd(), 'public', url)))).toEqual([])
  })
})
