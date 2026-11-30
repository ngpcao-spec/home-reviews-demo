import { useQuery } from '@tanstack/react-query'
import { supabase } from './supabase'

export const adminKey = 'home-reviews-admin'
export const adminPageSize = 50
export type AdminTab = 'overview' | 'restaurants' | 'jobs' | 'dishes'
export type MenuAction = 'collect_menu' | 'cancel_collection' | 'prepare_classification'
export type DishSource = 'menu' | 'manual' | 'restaurant_name'

export interface AdminOverview {
  active: number
  missing: number
  queued: number
  running: number
  uncertain: number
  failures: number
  rainminerUsd: number | null
  unpricedCollections: number
  classificationsWithUsage: number
  classificationsWithoutPrice: number
}

export interface AdminVenue {
  id: string
  name: string
  address: string
  rating: number
  total_reviews: number
  menu_id: string | null
  menu_date: string | null
  menu_lines: number | null
  classification_status: string | null
  classification_error: string | null
  classification_enabled: boolean
  collection_block: string | null
  contract: string | null
  restaurant_type: string | null
  menu_profile: string | null
  eligibility: 'eligible' | 'no_zone' | 'no_place' | 'family_dining' | 'no_street_food' | 'no_eligible_dish'
  zone: string | null
  specialty: string | null
  specialty_source: DishSource | null
  has_details: boolean
}

export interface AdminJob {
  id: string
  kind: 'collection' | 'classification' | 'action'
  establishment_id: string | null
  name: string | null
  status: string
  error_code: string | null
  created_at: string
  finished_at: string | null
  actual_cost_usd: number | null
  can_cancel: boolean
  contract: string | null
}

export interface AdminPage<Row> { rows: Row[]; total: number }
export interface Counts { offered: number; selected: number; confirmed: number }
export interface DishRow extends Counts { dish_key: string; name: string; venue_id: string | null; venue_name: string | null }
export interface DishReport extends AdminPage<DishRow>, Counts {
  since: string | null
  periodObserved: boolean
  zones: string[]
  venues: { id: string; name: string }[]
}

async function rpc<T>(name: string, args: Record<string, unknown> = {}, signal?: AbortSignal): Promise<T> {
  if (!supabase) throw new Error('ADMIN_UNAVAILABLE')
  const request = supabase.rpc(name, args)
  const { data, error } = await (signal ? request.abortSignal(signal) : request)
  if (error) throw new Error(error.code || 'ADMIN_UNAVAILABLE')
  return data as T
}

export function useHomeReviewsAdmin(userId: string | undefined, disabled: boolean) {
  return useQuery({
    queryKey: [adminKey, 'access', userId],
    queryFn: ({ signal }) => rpc<boolean>('home_reviews_admin_access', {}, signal),
    enabled: Boolean(supabase && userId && !disabled),
    staleTime: 30_000,
    retry: false,
  })
}

export function readAdminSnapshot<T>(view: Exclude<AdminTab, 'dishes'>, search: string, offset: number, missing: boolean, signal: AbortSignal) {
  return rpc<T>('home_reviews_admin_snapshot', { p_view: view, p_search: search, p_offset: offset, p_missing: missing }, signal)
}

export interface DishFilters { from: string; to: string; zone: string | null; venue: string; source: string; never: boolean }
export function readDishReport(filters: DishFilters, dish: string | null, offset: number, signal: AbortSignal) {
  return rpc<DishReport>('home_reviews_dish_statistics', {
    p_from: filters.from, p_to: filters.to, p_zone: filters.zone, p_venue: filters.venue || null,
    p_source: filters.source || null, p_never: filters.never, p_dish: dish, p_offset: offset,
  }, signal)
}

export function runMenuAction(venue: string, action: MenuAction, reference: string) {
  return rpc<string>('home_reviews_admin_menu_action', {
    p_establishment: venue, p_action: action, p_reference: reference, p_confirm_paid: action === 'collect_menu',
  })
}

export function dateInVietnam(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' })
    .formatToParts(date)
  return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type)?.value).join('-')
}
