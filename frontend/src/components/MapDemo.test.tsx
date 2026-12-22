import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'

import { ImpactDemo, MapDemo } from './MapDemo'

describe('landing page examples', () => {
  it('moves the example map to the file you click', async () => {
    render(<MapDemo />)
    await userEvent.click(screen.getByRole('button', { name: 'Map app/config.py' }))
    expect(screen.getByText('Imported by 3')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('radio', { name: 'Impact' }))
    expect(screen.getByText('A change to config.py could reach 9 files.')).toBeInTheDocument()
  })

  it('recounts the affected files when another file is chosen', async () => {
    render(<ImpactDemo />)
    expect(screen.getByText('3 direct, 2 indirect')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('radio', { name: 'auth.py' }))
    expect(screen.getByText('1 direct, 2 indirect')).toBeInTheDocument()
  })
})
