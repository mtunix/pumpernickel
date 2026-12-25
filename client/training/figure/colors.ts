// The figure's own colours, light and dark: skin, flesh and sinew look the same in every theme of the app.
import type { Colors } from './render.ts'
import type { V } from './vec.ts'

const rgb = (hex: string): V => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as V
export const figureColors: Record<'light' | 'dark', Colors> = {
  light: {
    body: rgb('#dbc6a9'),
    flesh: rgb('#cfa983'),
    ten: rgb('#f4ead8'),
    tenon: rgb('#2f8fa3'),
    hit: rgb('#a83a1c'),
    help: rgb('#d98a4e'),
    gear: rgb('#6f6259'),
    shade: rgb('#5b3a22'),
    dark: 0.62,
  },
  dark: {
    body: rgb('#c2ab90'),
    flesh: rgb('#a9835f'),
    ten: rgb('#e9dcc6'),
    tenon: rgb('#57c1d4'),
    hit: rgb('#f0602c'),
    help: rgb('#dba15f'),
    gear: rgb('#82776e'),
    shade: rgb('#000000'),
    dark: 0.75,
  },
}
