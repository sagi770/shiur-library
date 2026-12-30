// Reads the data that scripts/build-content.mjs wrote. Only pages use it, while the site is being built.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { cache } from 'react'
import type { Head, Index, Lesson, Library } from './types'

const read = (path: string) => JSON.parse(readFileSync(join(process.cwd(), path), 'utf8'))

export const getLibrary = cache((): Library => read('library.json'))
/** Only the summaries are public */
export const isClosed = () => !!getLibrary().transcripts?.trim()
export const getHeads = cache((): Head[] => read('generated/heads.json'))
export const getIndex = cache((): Index => read('generated/index.json'))
export const getHead = (id: string) => getHeads().find((h) => h.id === id)
export const getLesson = cache((id: string): Lesson | null => (existsSync(join(process.cwd(), 'generated', 'lessons', `${id}.json`)) ? read(`generated/lessons/${id}.json`) : null))
export const kindName = (kind: string | null) => (kind && getLibrary().kinds[kind]?.name) || ''
