// @vitest-environment node
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'
import { fetchApifyPlace, normalizeApifyDataset } from '../../supabase/functions/_shared/apify'
import { apifyPlaceMetadata } from '../../supabase/functions/_shared/apify-place-metadata'
import { placeProfile } from '../../supabase/functions/_shared/google-place-profile'

const uuid = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const org = uuid(1), user = uuid(2), other = uuid(3), place = uuid(4), job = uuid(5), lookup = uuid(6)
const placeId = 'ChIJVerifiedPlace0123'
const url = 'https://www.google.com/maps?cid=123'
const row = {
  title: 'Restaurant test', cid: '123', placeId, url, language: 'vi', scrapedAt: '2026-10-28T12:00:00Z',
  address: '12 Trần Phú, Nha Trang', city: 'Khánh Hòa', countryCode: 'VN',
  location: { lat: 12.25, lng: 109.19 }, categories: ['Nhà hàng'],
  reviewId: 'review-1', text: 'Texte privé', name: 'Auteur privé', phone: 'Numéro privé',
}
let db: PGlite
const sql = (filename: string) => readFileSync('supabase/migrations/' + filename, 'utf8')
const definition = (source: string, start: string, end: string) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)))
const get = async <T>(statement: string, args: unknown[] = []) => (await db.query<{ value: T }>(statement, args)).rows[0]?.value

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema private;
    create table public.organizations(id uuid primary key,monitoring_interval_hours int default 12);
    create table public.organization_members(organization_id uuid,user_id uuid);
    create table public.establishments(id uuid primary key,organization_id uuid,google_id text,place_id text,name text,
      active boolean default false,initialized_at timestamptz,initial_import_job_id uuid,
      last_review_id text,last_review_at timestamptz,reporting_started_at timestamptz,last_sync_at timestamptz,next_sync_at timestamptz,
      review_collection_status text,review_collection_expected int,review_collection_unique int,review_collection_checked_at timestamptz,
      sync_status text,sync_error text,last_sync_status text,last_sync_error text,updated_at timestamptz);
    create table public.initial_import_jobs(id uuid primary key,organization_id uuid,user_id uuid,establishment_id uuid,
      status text,request_kind text,locked_by text,lease_until timestamptz,provider_run_id text,provider_dataset_id text,provider_status text,
      provider_start_attempted_at timestamptz,resolution_diagnostic_id uuid,preferred_language text,expected_google_id text,
      reviews_fetched int,candidate_snapshot jsonb,result jsonb,error_code text,finished_at timestamptz,updated_at timestamptz);
    create table public.establishment_snapshots(establishment_id uuid,total_reviews int,source_run_id text,captured_at timestamptz,raw_place_payload jsonb);
    create table public.review_corpus_policy(enabled boolean);
    insert into public.review_corpus_policy values(true);
    create table public.reviews(id text,review_text text);
    insert into public.reviews values('review-1','Texte privé');
    create table private.google_place_price_jobs(id uuid primary key,establishment_id uuid,organization_id uuid,
      google_id text,place_id text,status text,run_id text,dataset_id text,provider_status text,observation jsonb,language text,actor text,build text);
    create table public.restaurant_recommendation_sheets(establishment_id uuid,organization_id uuid,metadata jsonb,updated_at timestamptz,global_score numeric);
    create table private.menu_dish_ai_targets(scope text,published_id uuid);
    create table private.menu_dish_ai_runs(id uuid,status text,place_id text,packet jsonb,result jsonb);
    create function private.dish_key(text) returns text language sql immutable as $$select lower($1)$$;
    create function public.review_sync_spread_offset(uuid,int) returns interval language sql as $$select interval '0 seconds'$$;
    insert into public.organizations(id) values('${org}');
    insert into public.organization_members values('${org}','${user}'),('${org}','${other}');
  `)
  const collection = sql('20261028064035_review_collection_coverage_and_manual_retry.sql')
  await db.exec(definition(collection, 'create function private.initial_review_collection_coverage', '-- Technical completion'))
  await db.exec(definition(sql('20261028164404_google_place_practical_metadata.sql'),
    'create table private.google_place_profiles', '-- Keep the existing attempt'))
  await db.exec(definition(sql('20261128082837_name_based_restaurant_specialty.sql'),
    'create function private.menu_street_food_evidence', 'create or replace function private.refresh_restaurant_dishes'))
  await db.exec(definition(sql('20261028133850_google_maps_price_provenance.sql'),
    'create or replace function private.retention_sanitize_snapshot', '-- Future frozen publications'))
  await db.exec(`create trigger retention_snapshot before insert on public.establishment_snapshots
    for each row execute function private.retention_sanitize_snapshot();`)
  await db.exec(sql('20261130154847_retain_apify_place_profiles.sql'))
})
afterAll(async () => { await db?.close() })

it('stores the existing Apify lookup hours and import GPS on normal finalization while retaining review privacy', async () => {
  const lookupRow = { ...row, scrapedAt: '2026-10-28T11:59:00Z', location: undefined,
    openingHours: [{ day: 'Thứ Hai', hours: '07:00 to 22:30' }] }
  const network = vi.fn()
    .mockResolvedValueOnce(Response.json({ data: { id: 'LookupRun', defaultDatasetId: 'LookupDataset', status: 'SUCCEEDED' } }))
    .mockResolvedValueOnce(Response.json([lookupRow]))
  vi.stubGlobal('fetch', network)
  let found: Awaited<ReturnType<typeof fetchApifyPlace>>
  try { found = await fetchApifyPlace('fake-token', { placeUrl: url, language: 'vi' }) }
  finally { vi.unstubAllGlobals() }
  expect(network).toHaveBeenCalledTimes(2)
  expect(JSON.parse(network.mock.calls[0][1].body)).toMatchObject({ maxReviews: 0, maxImages: 0, scrapePlaceDetailPage: false })
  const preview = apifyPlaceMetadata(found.establishment, 'google_maps_lookup')
  const initial = normalizeApifyDataset([row], url)
  const projected = apifyPlaceMetadata(initial.establishment, 'google_maps_initial_import')
  expect(projected?.identity.coordinates).toEqual({ latitude: 12.25, longitude: 109.19 })
  expect(projected?.hours.weekly).toEqual([])
  expect(JSON.stringify(projected)).not.toMatch(/Texte privé|Auteur privé|Numéro privé/)
  expect(await get('select public.stage_apify_place_lookup($1,$2,$3,$4,$5,$6) value',
    [lookup,org,user,found.lookupRun.runId,found.lookupRun.datasetId,JSON.stringify(preview)])).toBe(true)
  const put = async (j: string,e: string,owner: string) => {
    await db.query("insert into public.establishments(id,organization_id,google_id,place_id,initial_import_job_id) values($1,$2,'123',$3,$4)", [e,org,placeId,j])
    await db.query(`insert into public.initial_import_jobs(id,organization_id,user_id,establishment_id,status,request_kind,locked_by,lease_until,
      provider_run_id,provider_dataset_id,provider_status,resolution_diagnostic_id,preferred_language,expected_google_id,reviews_fetched)
      values($1,$2,$3,$4,'running','initial','worker',now()+interval '5 minutes','ReviewRun','ReviewDataset','SUCCEEDED',$5,'vi','123',1)`,
    [j,org,owner,e,lookup])
  }
  const finish = (j:string,e:string) => get("select public.finalize_initial_import_job($1,'worker',$2,'review-1',now(),now(),$3) value",
    [j,e,JSON.stringify({ reportedGoogleTotal: 1, apifyPlaceProfile: projected })])
  const otherPlace = uuid(7), otherJob = uuid(8)
  await put(otherJob,otherPlace,other)
  expect(await finish(otherJob,otherPlace)).toBe(true)
  expect(await get("select profile#>'{hours,weekly}' value from private.google_place_profiles where establishment_id=$1",[otherPlace])).toEqual([])
  await put(job,place,user)
  await db.query("insert into public.restaurant_recommendation_sheets values($1,$2,'{\"kept\":true}'::jsonb,now(),5.2)",[place,org])
  await db.query('insert into public.establishment_snapshots values($1,1,$2,now(),$3)',[place,'initial-job:'+job+':ReviewRun',JSON.stringify(initial.establishment.rawPlacePayload)])
  expect(await finish(job,place)).toBe(true)
  expect(await get("select result?'apifyPlaceProfile' value from public.initial_import_jobs where id=$1",[job])).toBe(false)
  expect(await get("select raw_place_payload?'location' value from public.establishment_snapshots")).toBe(false)
  expect(await get('select review_text value from public.reviews')).toBe('Texte privé')
  const profile = await get("select profile value from private.google_place_profiles where establishment_id=$1",[place])
  expect(profile).toMatchObject({ identity:{coordinates:{latitude:12.25,longitude:109.19}}, hours: {
    source:'google_maps_lookup',weekly:[{day:1,status:'parsed',intervals:[{start:420,end:1350}]}],
  }, binding: {apify_sources:[
    {source:'google_maps_initial_import',run_id:'ReviewRun',dataset_id:'ReviewDataset'},
    {source:'google_maps_lookup',run_id:'LookupRun',dataset_id:'LookupDataset',fields:['hours']},
  ]}})
  expect(await get("select metadata->'kept' value from public.restaurant_recommendation_sheets")).toBe(true)
  expect(await get('select global_score value from public.restaurant_recommendation_sheets')).toBe('5.2')
  expect(await get('select count(*)::int value from private.google_place_price_jobs')).toBe(0)
  expect(await get("select private.menu_street_food_evidence($1,'scope',false) value",[place])).toBeNull()
  expect(await get("select has_function_privilege('authenticated','public.stage_apify_place_lookup(uuid,uuid,uuid,text,text,jsonb)','execute') value")).toBe(false)

  // Dedicated metadata can still complete an imported profile. An empty GPS or schedule from the
  // dedicated result retains the known fields and repeating that same result is idempotent.
  const price = uuid(9)
  const detail = placeProfile([{ ...row, reviews: [], location: undefined, categories: [] }],
    {google_id:'123',place_id:placeId,language:'vi',google_maps_url:url})
  await db.query(`insert into private.google_place_price_jobs values
    ($1,$2,$3,'123',$4,'completed','DetailRun','DetailDataset','SUCCEEDED',$5,'vi','compass','1.2.3')`,
    [price,place,org,placeId,JSON.stringify({raw:{scrapedAt:row.scrapedAt}})])
  for(let i=0;i<2;i++) expect(await get('select public.store_google_place_profile($1,$2) value',[price,JSON.stringify(detail)])).toBe(true)
  expect(await get("select profile#>'{identity,coordinates}' value from private.google_place_profiles where establishment_id=$1",[place])).toEqual({latitude:12.25,longitude:109.19})
  expect(await get("select profile#>>'{hours,source}' value from private.google_place_profiles where establishment_id=$1",[place])).toBe('google_maps_lookup')
})

it('rejects a mismatched archive and ignores an impossible or absent point', () => {
  const initial = normalizeApifyDataset([row], url).establishment
  expect(apifyPlaceMetadata({...initial,placeId:'ChIJOtherPlace'},'google_maps_review_archive')).toBeNull()
  const invalid = normalizeApifyDataset([{...row,location:{lat:95,lng:109}}],url).establishment
  expect(apifyPlaceMetadata(invalid,'google_maps_review_archive')?.identity.coordinates).toBeNull()
})
