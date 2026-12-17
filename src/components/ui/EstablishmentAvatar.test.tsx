import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render } from '../../test/render-with-queries'
import { EstablishmentAvatar } from './EstablishmentAvatar'

const rpc = vi.hoisted(() => vi.fn())
vi.mock('../../lib/supabase', () => ({ supabase: { rpc } }))
vi.mock('../../app/AppContext', () => ({ useApp: () => ({ demoMode: false, currentUser: { id: 'member' } }) }))

const id = '00000000-0000-4000-8000-000000000001'
const primary = 'https://lh3.googleusercontent.com/primary'
const first = 'https://lh3.googleusercontent.com/first'
const second = 'https://gz0.googleusercontent.com/second'

beforeEach(() => rpc.mockReset())

describe('EstablishmentAvatar', () => {
  it('garde le substitut normal pour les fiches de démonstration', () => {
    const { container } = render(<EstablishmentAvatar id="est-1" name="Le Petit Hanoi" photoUrl="/restaurants/missing.png" />)
    const image = container.querySelector('img')!
    expect(image).toHaveAttribute('src', '/restaurants/missing.png')
    fireEvent.error(image)
    expect(container.querySelector('img')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Le Petit Hanoi')).toBeVisible()
    expect(rpc).not.toHaveBeenCalled()
  })

  it('ne consulte aucune archive quand la photo principale se charge', () => {
    const { container } = render(<EstablishmentAvatar id={id} name="Maison" photoUrl={primary} />)
    fireEvent.load(container.querySelector('img')!)
    expect(container.querySelector('img')).toHaveAttribute('src', primary)
    expect(rpc).not.toHaveBeenCalled()
  })

  it('essaie les photos archivées dans l’ordre après un refus du lien principal', async () => {
    rpc.mockReturnValue({ abortSignal: async () => ({ data: [primary, 'https://other.example/image.png', first, second] }) })
    const { container } = render(<EstablishmentAvatar id={id} name="Maison" photoUrl={primary} />)
    fireEvent.error(container.querySelector('img')!)

    await waitFor(() => expect(container.querySelector('img')).toHaveAttribute('src', first))
    expect(rpc).toHaveBeenCalledExactlyOnceWith('archived_establishment_photo_candidates', { p_establishment: id })

    fireEvent.error(container.querySelector('img')!)
    expect(container.querySelector('img')).toHaveAttribute('src', second)
    fireEvent.load(container.querySelector('img')!)
    expect(container.querySelector('img')).toHaveAttribute('src', second)
    expect(rpc).toHaveBeenCalledTimes(1)

    fireEvent.error(container.querySelector('img')!)
    expect(screen.getByLabelText('Maison')).toBeVisible()
    expect(container.querySelector('img')).not.toBeInTheDocument()
  })

  it('mutualise la lecture si deux vues perdent la même photo', async () => {
    let reply: (value: { data: string[] }) => void = () => {}
    const response = new Promise<{ data: string[] }>(resolve => { reply = resolve })
    rpc.mockReturnValue({ abortSignal: () => response })
    const { container } = render(<>
      <EstablishmentAvatar id={id} name="Maison" photoUrl={primary} />
      <EstablishmentAvatar id={id} name="Maison" photoUrl={primary} large />
    </>)
    for (const img of container.querySelectorAll('img')) fireEvent.error(img)
    expect(rpc).toHaveBeenCalledTimes(1)
    await act(async () => { reply({ data: [first] }) })
    await waitFor(() => expect(container.querySelectorAll('img')).toHaveLength(2))
    expect([...container.querySelectorAll('img')].map(img => img.getAttribute('src'))).toEqual([first, first])
  })
})
