import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, expect, it, vi } from 'vitest'
import { HomeReviewsAdminPage } from './HomeReviewsAdminPage'

const mock = vi.hoisted(() => ({
  access: false,
  operations: vi.fn(),
  stats: vi.fn(),
}))
vi.mock('../app/AppContext', () => ({ useApp: () => ({ currentUser: { id: 'admin-id' }, demoMode: false, notifications: [] }) }))
vi.mock('../lib/home-reviews-admin', async original => ({
  ...await original<typeof import('../lib/home-reviews-admin')>(),
  useHomeReviewsAdmin: () => ({ data: mock.access, isLoading: false, isError: false }),
  readAdminSnapshot: mock.operations,
  readDishReport: mock.stats,
}))

function mount() {
  render(<QueryClientProvider client={new QueryClient()}><MemoryRouter><HomeReviewsAdminPage /></MemoryRouter></QueryClientProvider>)
}

afterEach(() => { cleanup(); vi.clearAllMocks() })

it('never requests dashboard data before platform access is granted', () => {
  mock.access = false
  mount()
  expect(screen.getByRole('alert')).toHaveTextContent('réservée aux administrateurs')
  expect(mock.operations).not.toHaveBeenCalled()
  expect(mock.stats).not.toHaveBeenCalled()
})

it('shows measured suggestions and drills down by restaurant with the selected source', async () => {
  mock.access = true
  mock.operations.mockResolvedValue({
    active: 2, missing: 1, queued: 0, running: 0, uncertain: 0, failures: 0,
    rainminerUsd: null, unpricedCollections: 0, classificationsWithUsage: 0, classificationsWithoutPrice: 0,
  })
  mock.stats.mockImplementation(async (_filters, dish) => ({
    since: '2026-11-28', periodObserved: true, total: 1, offered: 8, selected: 2, confirmed: 1,
    zones: ['Khánh Hòa'], venues: [{ id: 'venue-a', name: 'Quán du port' }],
    rows: [{ dish_key: 'banh cuon', name: 'Bánh cuốn', venue_id: dish ? 'venue-a' : null,
      venue_name: dish ? 'Quán du port' : null, offered: 8, selected: 2, confirmed: 1 }],
  }))
  mount()
  fireEvent.click(screen.getByRole('button', { name: 'Plats et recommandations' }))
  const row = await screen.findByRole('row', { name: /Bánh cuốn/ })
  expect(within(row).getByRole('cell', { name: /25\s*%/ })).toBeInTheDocument()
  fireEvent.change(screen.getByLabelText('Provenance'), { target: { value: 'restaurant_name' } })
  const dish = await screen.findByRole('button', { name: 'Bánh cuốn' })
  fireEvent.click(dish)
  expect(await screen.findByRole('rowheader', { name: 'Quán du port' })).toBeInTheDocument()
  expect(mock.stats).toHaveBeenLastCalledWith(expect.objectContaining({ source: 'restaurant_name' }), 'banh cuon', 0, expect.anything())
})
