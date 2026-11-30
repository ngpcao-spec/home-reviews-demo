import { projectPlaceProfile } from './google-place-profile.ts'
import type { NormalizedEstablishment } from './outscraper.ts'

type Origin = 'google_maps_initial_import' | 'google_maps_lookup' | 'google_maps_review_archive'

export function apifyPlaceMetadata(place: NormalizedEstablishment, origin: Origin, now = Date.now()) {
  const raw = place.rawPlacePayload
  if (!raw || !/^\d{1,20}$/.test(place.googleId) || !place.placeId
    || raw.cid !== place.googleId || raw.placeId !== place.placeId) return null
  const at = raw.scrapedAt
  const language = raw.language
  if (typeof at !== 'string' || !Number.isFinite(Date.parse(at)) || Date.parse(at) > now + 300_000
    || (language !== 'vi' && language !== 'fr')) return null

  // Project provider place fields only. Review data, personal data, price and
  // free-form enrichment do not enter the import profile.
  const fields = {
    placeId: raw.placeId, fid: raw.fid, address: raw.address, city: raw.city,
    state: raw.state, street: raw.street, neighborhood: raw.neighborhood,
    postalCode: raw.postalCode, countryCode: raw.countryCode, location: raw.location,
    categoryName: raw.categoryName, categories: raw.categories, openingHours: raw.openingHours,
    timeZone: raw.timeZone, timezone: raw.timezone,
  }
  const profile = projectPlaceProfile(fields, {
    google_id: place.googleId, place_id: place.placeId,
    google_maps_url: place.locationLink ?? `https://www.google.com/maps?cid=${place.googleId}`, language,
  }, at, origin)
  const point = profile.identity.coordinates
  if (point?.latitude === 0 && point.longitude === 0) profile.identity.coordinates = null
  return profile
}
