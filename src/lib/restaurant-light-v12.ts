import { supabase } from './supabase'

type Options = {
  organization: string
  party: number
  locale: 'fr' | 'vi'
  wish: string
  moment: 'next' | 'now' | 'lunch' | 'dinner' | 'custom'
  dateTime?: string
  seen?: string[]
} & ({ mode:'gps'; origin:{latitude:number;longitude:number} } | { mode:'zone'; zone:string })

/** Pilot-only adapter. The existing HOME Reviews selector keeps its V11 route. */
export async function compareRestaurantLightV12(options: Options) {
  if (!supabase) throw Error('SUPABASE_NOT_CONFIGURED')
  const { data, error } = await supabase.functions.invoke('restaurant-light-v12', {
    body: { ...options, client:'home' }, timeout:62000,
  })
  if (error) throw error
  return data
}
