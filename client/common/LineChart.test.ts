import { fireEvent, render, screen } from '@testing-library/react'
import { createElement } from 'react'
import { describe, expect, it } from 'vitest'
import { LineChart, ticksFor } from './LineChart.tsx'

describe('ticksFor', () => {
  it('fits the axis to the values when not from zero', () => {
    expect(ticksFor([80.5, 82.1], false)).toEqual([80, 81, 82, 83])
  })

  it('keeps nearly equal values flat with a minimum span (no 2-kcal axis labelled 2.5k four times)', () => {
    const ticks = ticksFor([2469, 2471], false, 300)
    expect(ticks).toEqual([2400, 2500, 2600, 2700])
    expect(new Set(ticks.map((tick) => Math.round(tick / 100) / 10)).size).toBe(ticks.length)
  })
})

describe('LineChart', () => {
  it('upside down, less is higher up: 0 at the top, the labels with it', () => {
    const points = [
      { date: '2026-11-01', value: 30 },
      { date: '2026-11-08', value: 0 },
    ]
    render(createElement(LineChart, { label: 'Help (kg)', unit: 'kg', points, upsideDown: true }))
    const chart = screen.getByRole('img', { name: 'Help (kg)' })
    const heights = [...chart.querySelectorAll('circle')].map((dot) => Number(dot.getAttribute('cy')))
    expect(heights[1]).toBeLessThan(heights[0]) // (down the page is more)
    expect(Number(screen.getByText('0').getAttribute('y'))).toBe(heights[1])
  })

  it('can be held with a finger to read the tooltip: no text selection, no context menu', () => {
    const points = [
      { date: '2026-11-01', value: 12 },
      { date: '2026-11-08', value: 11.5 },
    ]
    render(createElement(LineChart, { label: 'Body fat (%)', unit: '%', points }))
    const chart = screen.getByRole('img', { name: 'Body fat (%)' })
    expect(chart.closest('figure')).toHaveClass('select-none')
    expect(fireEvent.contextMenu(chart)).toBe(false) // false: the long-press menu was prevented
  })
})
