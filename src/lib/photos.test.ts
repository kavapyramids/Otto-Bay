import { describe, expect, it } from 'vitest'
import { fitWithin } from './photos.ts'

describe('fitWithin (photos are shrunk in the browser before upload)', () => {
  it('shrinks the long edge to 1600px and keeps the shape', () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 1600, height: 1200 })
    expect(fitWithin(3024, 4032)).toEqual({ width: 1200, height: 1600 })
  })

  it('leaves a small photo its own size', () => {
    expect(fitWithin(1200, 900)).toEqual({ width: 1200, height: 900 })
  })
})
