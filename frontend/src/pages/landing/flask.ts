/**
 * The front page explains Gitlas with one real repository, pallets/flask. This is its
 * import graph as Gitlas read it, plus where each file sits on the relief map
 * (scripts/terrain works those places out).
 */
import data from '../../data/flask.json'
import { buildAreas } from '../../lib/areas'
import { githubLines } from '../../lib/format'
import { buildGraph } from '../../lib/graph'
import type { GraphFile } from '../../lib/types'

type Side = 'right' | 'left' | 'above' | 'below'

/** `name` says on which side of the file its name is written; most files have none. */
export type Place = GraphFile & { x: number; y: number; name?: Side }

export const PLACES = data.files as Place[]
export const FOLDERS = data.folders as { folder: string; x: number; y: number; anchor: 'start' | 'end' }[]
export const FLASK = buildGraph(PLACES)
export const COMMIT = data.commit.slice(0, 7)
export const IMPORTS = PLACES.reduce((sum, file) => sum + file.imports.length, 0)

/** The file most others import, and so the highest point of the map. */
export const SUMMIT = 'src/flask/__init__.py'

const BY_PATH = new Map(PLACES.map((place) => [place.path, place]))

// Path se file ki jagah deta hai. Path hamesha isi data se aate hain, isliye mil hi jaati hai.
export function placeOf(path: string): Place {
  return BY_PATH.get(path)!
}

// File ka chhota naam: "app.py". Python mein "__init__.py" har folder mein hoti hai, isliye uske
// saath folder bhi likhte hain: "flask/__init__.py".
export function shortName(path: string): string {
  return path.split('/').slice(path.endsWith('__init__.py') ? -2 : -1).join('/')
}

/** Each folder's colour, the same one the Map page gives it. */
export const AREAS = buildAreas(FLASK)

const GITHUB = 'https://github.com/pallets/flask'

// Flask ki kisi file (aur lines) ka GitHub link, usi commit pe jise Gitlas ne padha tha. Naye commit
// pe line numbers badal chuke honge.
export function flaskSource(path: string, start?: number, end?: number): string {
  return githubLines(GITHUB, data.commit, path, start, end)
}
