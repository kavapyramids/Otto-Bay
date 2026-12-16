import type { BlockKind, YardBlock } from './types.ts'

/** The four kinds of block (Phase 37), in the order they are drawn, so overlapping ones always look the same, and offered. */
export const BLOCK_KINDS: readonly BlockKind[] = ['road', 'footpath', 'building', 'fence']
export const KIND_WORDS: Record<BlockKind, string> = { road: 'Road', footpath: 'Footpath', building: 'Building', fence: 'Fence' }

/** save_yard_layout's limits. */
export const MAX_BLOCKS = 200
export const MIN_BLOCK = 4
export const MAX_BLOCK_NAME = 20
export const TOO_MANY_BLOCKS = `A yard can have at most ${MAX_BLOCKS} blocks.`

/** What a block is called in the editor: its name, or its kind. */
export const blockTitle = (b: YardBlock): string => b.name?.trim() || KIND_WORDS[b.kind]
/** "160 by 32" */
export const blockSize = (b: YardBlock): string => `${b.w} by ${b.h}`
