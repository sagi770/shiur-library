import type { Row } from '@/components/lesson-list'
import { getLibrary } from './content'
import type { Head } from './types'

/** Only what a list shows of a lesson, because all of it is sent to the browser */
export const toRow = ({ id, date, number, seconds, kind, title, place, series, question, brief }: Head): Row => ({ id, date, number, seconds, kind, title, place, series, text: question || brief })

export const kindNames = () => Object.fromEntries(Object.entries(getLibrary().kinds).map(([id, { name }]) => [id, name]))
