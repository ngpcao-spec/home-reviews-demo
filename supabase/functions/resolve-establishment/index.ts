import { requireUser } from '../_shared/auth.ts'
import { json, preflight } from '../_shared/cors.ts'
import { OutscraperError } from '../_shared/outscraper.ts'
import { ApifyError, resolvePlaceUrl } from '../_shared/apify.ts'
import { enforceRateLimit } from '../_shared/rate-limit.ts'
import { preferredLanguageForUser, resolveEstablishmentCandidate } from '../_shared/sync-service.ts'
import { normalizeGoogleMapsLink } from '../_shared/google-maps-link.ts'
import { createResolutionDiagnostics } from '../_shared/resolution-diagnostics.ts'
import {assertIngestionAllowed} from '../_shared/recent-review-policy.ts'
import {sharedRpc,sharedRuntimeRequested} from '../_shared/shared-operation-supabase.ts'
import {placeIdFromMapsLink} from '../_shared/shared-initial-import.ts'
import type {NormalizedEstablishment} from '../_shared/outscraper.ts'
import {apifyPlaceMetadata} from '../_shared/apify-place-metadata.ts'

interface RequestBody { input?: unknown }

Deno.serve(async (request) => {
  const preflightResponse = preflight(request)
  if (preflightResponse) return preflightResponse
  if (request.method !== 'POST') return json({ error: 'METHOD_NOT_ALLOWED' }, 405)

  const diagnostics = createResolutionDiagnostics()
  try {
    diagnostics.step('authentication')
    const { user, admin } = await requireUser(request)
    await assertIngestionAllowed(admin)
    enforceRateLimit(`resolve-establishment:${user.id}`, 10, 60_000)
    diagnostics.step('validation')
    const body = await request.json() as RequestBody
    const normalizedLink = typeof body.input === 'string' && body.input.length <= 500
      ? normalizeGoogleMapsLink(body.input) : null
    if (!normalizedLink) {
      diagnostics.failed(new Error('INVALID_GOOGLE_MAPS_LINK'))
      return json({ error: 'INVALID_GOOGLE_MAPS_LINK' }, 400)
    }

    diagnostics.step('membership')
    const { data: membership, error: membershipError } = await admin
      .from('organization_members')
      .select('organization_id')
      .eq('user_id', user.id)
      .order('created_at', { ascending: true })
      .limit(1)
      .single()
    if (membershipError || !membership) {
      diagnostics.failed(new Error('FORBIDDEN'))
      return json({ error: 'FORBIDDEN' }, 403)
    }

    diagnostics.step('language')
    const language = await preferredLanguageForUser(admin, user.id)
    diagnostics.step('provider')
    // Expand before looking up an exact Place ID, without opening the pilot gate.
    diagnostics.step('link_resolution')
    const resolvedLink = normalizeGoogleMapsLink(await resolvePlaceUrl(normalizedLink))
    if (!resolvedLink) throw new ApifyError('GOOGLE_MAPS_LINK_RESOLUTION_FAILED', 400)
    const placeId = placeIdFromMapsLink(resolvedLink)
    const cached = sharedRuntimeRequested() && placeId
      ? await sharedRpc<NormalizedEstablishment|null>(admin,'read_shared_restaurant_resolution',{p_place_id:placeId}) : null
    const resolved = cached ? {establishment:cached} : await resolveEstablishmentCandidate(resolvedLink, language, diagnostics.step)
    if (sharedRuntimeRequested() && resolved.establishment.placeId) {
      await sharedRpc(admin,'register_shared_restaurant_resolution',{p_place:resolved.establishment})
    }
    diagnostics.step('duplicate_check')
    const { data: existing, error: existingError } = await admin
      .from('establishments')
      .select('id')
      .eq('organization_id', membership.organization_id)
      .eq('google_id', resolved.establishment.googleId)
      .eq('active', true)
      .maybeSingle()
    if (existingError) throw existingError
    if (existing) {
      diagnostics.failed(new Error('ESTABLISHMENT_ALREADY_ADDED'))
      return json({ error: 'ESTABLISHMENT_ALREADY_ADDED' }, 409)
    }

    const resolution=diagnostics.completed()
    if ('lookupRun' in resolved && resolved.lookupRun) {
      const profile = apifyPlaceMetadata(resolved.establishment, 'google_maps_lookup')
      if (profile) {
        const { error } = await admin.rpc('stage_apify_place_lookup', {
          p_diagnostic: resolution.diagnostic_id, p_org: membership.organization_id, p_user: user.id,
          p_run: resolved.lookupRun.runId, p_dataset: resolved.lookupRun.datasetId, p_profile: profile,
        })
        if (error) console.warn('APIFY_PLACE_LOOKUP_PROFILE_NOT_SAVED', { code: error.code })
      }
    }
    return json({ candidate: resolved.establishment, resolution })
  } catch (error) {
    diagnostics.failed(error)
    if (error instanceof OutscraperError) return json({ error: error.code }, error.httpStatus)
    if (error instanceof ApifyError) return json({ error: error.code }, error.httpStatus)
    if (error instanceof SyntaxError) return json({ error: 'INVALID_JSON' }, 400)
    const code = error instanceof Error ? error.message : 'UNKNOWN'
    if (code === 'UNAUTHORIZED') return json({ error: code }, 401)
    if (code === 'RATE_LIMITED') return json({ error: code }, 429)
    return json({ error: 'INTERNAL_ERROR' }, 500)
  }
})
