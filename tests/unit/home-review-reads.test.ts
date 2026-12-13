// @vitest-environment node
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, beforeAll, expect, it } from 'vitest'

const place = '10000000-0000-4000-8000-000000000001'
const unavailable = '10000000-0000-4000-8000-000000000002'
const otherPlace = '10000000-0000-4000-8000-000000000003'
const firstOrg = '20000000-0000-4000-8000-000000000001'
const otherOrg = '20000000-0000-4000-8000-000000000002'
let db: PGlite

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon;
    create role authenticated;
    create table public.reviews (
      id uuid primary key, organization_id uuid, establishment_id uuid, external_review_id text,
      author_name text, rating smallint, text text, original_text text, original_language text, language text,
      published_at timestamptz, created_at timestamptz, review_url text, historical_import boolean,
      has_negative_feedback boolean, status text, review_detailed_rating jsonb
    );
    create table public.review_reply_drafts (
      review_id uuid references reviews, language text, ai_status text, draft_text text, primary key (review_id, language)
    );
    alter table public.reviews enable row level security;
    alter table public.review_reply_drafts enable row level security;
    grant select on public.reviews, public.review_reply_drafts to authenticated;
    create policy org_scope on public.reviews for select to authenticated
      using (organization_id = current_setting('test.org')::uuid);
    create policy projection_scope on public.reviews as restrictive for select to authenticated
      using (establishment_id <> '${unavailable}');
    create policy draft_scope on public.review_reply_drafts for select to authenticated
      using (exists (select from reviews where reviews.id = review_id));
    -- 27 matching rows share a publication timestamp, exercising the ID tiebreaker.
    -- Three more rows contribute to counters but cannot enter the first filtered page.
    insert into reviews
    select ('00000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
      case when n = 32 then '${otherOrg}' else '${firstOrg}' end::uuid,
      case n when 31 then '${unavailable}' when 32 then '${otherPlace}' else '${place}' end::uuid,
      'google-' || n, 'Client', case n when 28 then 4 when 29 then 5 when 30 then 3 else 2 end,
      'Provider text', case when n = 29 then '  ' else 'Source text' end, 'vi', 'en',
      case when n = 1 then null when n <= 27 then '2026-12-01' else '2026-12-10' end::timestamptz,
      '2026-11-01'::timestamptz, null, false, n = 28, case when n = 30 then 'processed' else 'new' end, '{"service":3}'::jsonb
    from generate_series(1, 32) n;
    insert into review_reply_drafts
    select id, 'vi', 'completed', 'private VI text' from reviews where external_review_id = 'google-27';
    insert into review_reply_drafts
    select id, 'fr', 'pending', 'private FR text' from reviews where external_review_id = 'google-27';
  `)
  await db.exec(readFileSync('supabase/migrations/20261213103100_home_review_reads_on_demand.sql', 'utf8'))
  await db.exec(`set test.org to '${firstOrg}'; set role authenticated;`)
})
afterAll(() => db?.close())

it('computes all counters through both review visibility policies and serves a text-free corpus summary', async () => {
  const overview = await db.query('select * from public.home_review_overview()')
  expect(overview.rows).toEqual([{
    establishment_id: place, review_count: 30, average_rating: '2.2000000000000000',
    negative_count: 28, negative_pending: 27, attention_total: 29, attention_pending: 28, attention_processed: 1,
  }])
  const { rows: [corpus] } = await db.query<{value:{text_count:number;first_at:string;last_at:string;rating_rows:unknown[]}}>(
    'select public.home_review_corpus($1) value', [place])
  expect(corpus.value.text_count).toBe(29)
  expect(corpus.value.rating_rows).toHaveLength(30)
  expect(JSON.stringify(corpus.value)).not.toMatch(/Source text|Provider text|draft_text/)
  expect(corpus.value.first_at).toContain('2026-12-01')
  const hidden = await db.query('select public.home_review_corpus($1) value', [otherPlace])
  expect(hidden.rows).toMatchObject([{value: {text_count: 0, rating_rows: []}}])
})

it('filters before pagination, keeps the date and ID cursor stable and only returns localized reply status', async () => {
  const { rows: first } = await db.query<{id:string;published_at:Date;external_review_id:string;localized_ai_status:string}>(
    "select * from public.home_review_feed('vi','attention','to_process',$1,2,null,null)", [place])
  expect(first).toHaveLength(26)
  expect(first[0]).toMatchObject({external_review_id: 'google-27', localized_ai_status: 'completed'})
  expect(JSON.stringify(first)).not.toMatch(/private VI text|private FR text|draft_text/)
  const { rows: second } = await db.query(
    "select * from public.home_review_feed('fr','attention','to_process',$1,2,$2,$3)",
    [place, first[24].published_at, first[24].id])
  expect(second).toMatchObject([{external_review_id: 'google-2'}, {external_review_id: 'google-1', published_at: null}])
  const recent = await db.query("select external_review_id from public.home_review_feed('fr','negative','all',null,null,null,null)")
  expect(recent.rows.map(r => (r as {external_review_id:string}).external_review_id)).toEqual(['google-30','google-27','google-26','google-25','google-24'])
})

it('denies anonymous access to all three functions', async () => {
  const grants = await db.query("select proname, has_function_privilege('anon',oid,'EXECUTE') access from pg_proc where proname like 'home_review_%'")
  expect(grants.rows).toHaveLength(3)
  expect(grants.rows.every(row => !(row as {access:boolean}).access)).toBe(true)
})
