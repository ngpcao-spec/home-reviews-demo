// @vitest-environment node
import { readdirSync, readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest'

const uid = (n: number) => '10000000-0000-4000-8000-' + n.toString().padStart(12, '0')
const org = uid(1), otherOrg = uid(2), member = uid(3), outsider = uid(4)
const venue = uid(5), linked = uid(6), wrongPlace = uid(7), inactive = uid(8), shared = uid(9)
const archived = 'https://lh3.googleusercontent.com'
const migrationDir = 'supabase/migrations'
const migrationName = readdirSync(migrationDir).find(name => name.endsWith('_archived_establishment_photo_candidates.sql'))!
let db: PGlite

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema auth;
    create schema private;
    grant usage on schema private to authenticated;
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('test.member', true), '')::uuid $$;
    create table org_members (organization_id uuid, user_id uuid);
    create function private.is_org_member(p_org uuid) returns bool language sql stable security definer
    set search_path='' as $$
      select exists (select from public.org_members where organization_id=p_org and user_id=auth.uid())
    $$;
    create table establishments (id uuid, organization_id uuid, active bool, google_id text, place_id text);
    create table private.shared_restaurant_establishments (establishment_id uuid, restaurant_id uuid);
    create table reviews (id uuid, organization_id uuid, establishment_id uuid);
    create table review_provider_payloads (review_id uuid, provider text, raw_payload jsonb,
      provider_last_seen_at timestamptz, created_at timestamptz default now());
    create table establishment_snapshots (establishment_id uuid, organization_id uuid, raw_place_payload jsonb, captured_at timestamptz, provider text);
    create table private.google_place_profiles (establishment_id uuid, organization_id uuid, profile jsonb, observed_at timestamptz);
    create table initial_import_jobs (establishment_id uuid, organization_id uuid, candidate_snapshot jsonb,
      expected_google_id text, status text, finished_at timestamptz);

    insert into org_members values ('${org}','${member}'), ('${otherOrg}','${outsider}');
    insert into establishments values
      ('${venue}','${org}',true,'100','place-a'),
      ('${linked}','${otherOrg}',true,'100','place-a'),
      ('${wrongPlace}','${otherOrg}',true,'101','place-b'),
      ('${inactive}','${org}',false,'100','place-a');
    insert into private.shared_restaurant_establishments values
      ('${venue}','${shared}'),('${linked}','${shared}'),('${wrongPlace}','${shared}');
    insert into reviews values
      ('${uid(10)}','${org}','${venue}'),
      ('${uid(11)}','${otherOrg}','${linked}'),
      ('${uid(12)}','${otherOrg}','${wrongPlace}'),
      ('${uid(13)}','${org}','${venue}'),
      ('${uid(14)}','${org}','${venue}');
    insert into review_provider_payloads(review_id,provider,raw_payload,provider_last_seen_at) values
      ('${uid(10)}','apify','{"cid":"100","placeId":"place-a","imageUrl":"${archived}/cover","reviewerPhotoUrl":"${archived}/person"}','2026-12-13'),
      ('${uid(11)}','apify','{"cid":"100","placeId":"place-a","imageUrl":"${archived}/shared","imageUrls":["${archived}/cover"]}','2026-12-15'),
      ('${uid(12)}','apify','{"cid":"101","placeId":"place-b","imageUrl":"${archived}/different-venue"}','2026-12-16'),
      ('${uid(13)}','apify','{"cid":"100","placeId":"different","imageUrl":"${archived}/contradictory"}','2026-12-16'),
      ('${uid(14)}','apify','{"cid":"100","imageUrl":"https://unrelated.example/cover"}','2026-12-16');
    insert into establishment_snapshots values
      ('${venue}','${org}','{"cid":"100","imageUrl":"${archived}/older"}','2026-12-12','apify');
    insert into private.google_place_profiles values
      ('${venue}','${org}','{"identity":{"cid":"100","place_id":"place-a"},"contacts":{"primary_photo_url":"${archived}/profile"}}','2026-12-11');
  `)
  await db.exec(readFileSync(migrationDir + '/' + migrationName, 'utf8'))
}, 20000)

afterEach(async () => { await db.exec('reset role; reset test.member') })
afterAll(async () => { await db.close() })

async function candidateUrls(id: string) {
  const found = await db.query<{ urls: string[] }>('select public.archived_establishment_photo_candidates($1) as urls', [id])
  return found.rows[0].urls
}

it('renvoie les photos dédupliquées du même lieu et écarte les preuves contradictoires', async () => {
  await db.exec(`set role authenticated; set test.member = '${member}'`)
  expect(await candidateUrls(venue)).toEqual([
    archived + '/cover', archived + '/shared', archived + '/older', archived + '/profile',
  ])
  expect(await candidateUrls(linked)).toEqual([])
  expect(await candidateUrls(inactive)).toEqual([])
  await expect(db.query('select raw_payload from public.review_provider_payloads')).rejects.toThrow(/permission denied/)
})

it('écarte un autre compte et interdit les appels anonymes', async () => {
  await db.exec(`set role authenticated; set test.member = '${outsider}'`)
  expect(await candidateUrls(venue)).toEqual([])
  await db.exec('reset role; set role anon')
  await expect(candidateUrls(venue)).rejects.toThrow(/permission denied/)
})
