// @vitest-environment node
import { readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from 'vitest'

const org = '10000000-0000-4000-8000-000000000001'
const otherOrg = '10000000-0000-4000-8000-000000000002'
const member = '20000000-0000-4000-8000-000000000001'
const otherMember = '20000000-0000-4000-8000-000000000002'
const place = '30000000-0000-4000-8000-000000000001'
const sharedPlace = '30000000-0000-4000-8000-000000000002'
const otherPlace = '30000000-0000-4000-8000-000000000003'
const review = (n: number) => '40000000-0000-4000-8000-' + String(n).padStart(12, '0')

const originalOverview = readFileSync('supabase/migrations/20261213103100_home_review_reads_on_demand.sql', 'utf8')
  .split('-- Read the filtered page')[0]
const migration = readFileSync('supabase/migrations/20261213235529_home_review_overview_counters.sql', 'utf8')
let db: PGlite

beforeAll(async () => {
  db = new PGlite()
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create schema private;
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('test.member', true), '')::uuid $$;
    create table public.organizations (id uuid primary key);
    create table public.establishments (
      id uuid primary key, organization_id uuid references public.organizations(id) on delete cascade,
      active boolean not null default true
    );
    create table public.organization_members (
      organization_id uuid references public.organizations(id) on delete cascade,
      user_id uuid, primary key(organization_id,user_id)
    );
    create table private.shared_restaurant_establishments (
      establishment_id uuid primary key, restaurant_id uuid, organization_id uuid
    );
    create table private.shared_restaurant_subscriptions (restaurant_id uuid, organization_id uuid);
    create function private.is_org_member(org_id uuid) returns boolean language sql stable security definer
    set search_path='' as $$
      select exists (select from public.organization_members m
        where m.organization_id=org_id and m.user_id=(select auth.uid()))
    $$;
    create function public.shared_projection_available(p_establishment uuid) returns boolean
    language sql stable security definer set search_path='' as $$
      select not exists (select from private.shared_restaurant_establishments where establishment_id=p_establishment)
      or exists (
        select from private.shared_restaurant_establishments l
        join public.establishments e on e.id=l.establishment_id and e.active
        join private.shared_restaurant_subscriptions s on s.restaurant_id=l.restaurant_id and s.organization_id=l.organization_id
        where l.establishment_id=p_establishment
      )
    $$;
    create table public.reviews (
      id uuid primary key, organization_id uuid not null references public.organizations(id) on delete cascade,
      establishment_id uuid not null references public.establishments(id) on delete cascade,
      rating smallint not null check(rating between 1 and 5),
      status text not null check(status in ('new','to_process','processed','ignored')),
      has_negative_feedback boolean, original_text text not null default ''
    );
    alter table public.reviews enable row level security;
    grant select, update(status) on public.reviews to authenticated;
    create policy reviews_select on public.reviews for select to authenticated
      using ((select private.is_org_member(organization_id)));
    create policy reviews_update on public.reviews for update to authenticated
      using ((select private.is_org_member(organization_id))) with check ((select private.is_org_member(organization_id)));
    create policy subscribed_review_visibility on public.reviews as restrictive for all to authenticated
      using (public.shared_projection_available(establishment_id))
      with check (public.shared_projection_available(establishment_id));

    insert into public.organizations values ('${org}'), ('${otherOrg}');
    insert into public.organization_members values ('${org}', '${member}'), ('${otherOrg}', '${otherMember}');
    insert into public.establishments values ('${place}', '${org}', true),
      ('${sharedPlace}', '${org}', true), ('${otherPlace}', '${otherOrg}', true);
    insert into private.shared_restaurant_establishments values ('${sharedPlace}', '${sharedPlace}', '${org}');
    insert into public.reviews values
      ('${review(1)}', '${org}', '${place}', 2,'new',null,'a'),
      ('${review(2)}', '${org}', '${place}', 4,'to_process',true,'b'),
      ('${review(3)}', '${org}', '${place}', 5,'processed',false,'c'),
      ('${review(4)}', '${org}', '${place}', 1,'ignored',false,'d'),
      ('${review(5)}', '${org}', '${place}', 3,'processed',null,'e'),
      ('${review(6)}', '${org}', '${sharedPlace}', 2,'new',false,'f'),
      ('${review(7)}', '${otherOrg}', '${otherPlace}', 5,'new',null,'g'),
      ('${review(8)}', '${otherOrg}', '${place}', 4,'processed',true,'legacy ownership');
  `)
  await db.exec(originalOverview)
  await db.exec(`revoke all on function public.home_review_overview() from public, anon;
    grant execute on function public.home_review_overview() to authenticated;`)
  await db.exec(originalOverview.replace('public.home_review_overview()', 'public.original_home_review_overview()'))
  await db.exec(migration)
})
beforeEach(() => db.exec('begin'))
afterEach(() => db.exec('rollback'))
afterAll(() => db?.close())

async function asMember<T>(sql: string, user = member): Promise<T[]> {
  await db.exec(`set local test.member to '${user}'; set local role authenticated;`)
  try {
    return (await db.query<T>(sql)).rows
  } finally {
    await db.exec('reset role')
  }
}

async function expectOverviewMatches(user = member) {
  const reference = await asMember('select * from public.original_home_review_overview() order by establishment_id', user)
  const result = await asMember('select * from public.home_review_overview() order by establishment_id', user)
  expect(result).toEqual(reference)
  return result
}

it('backfills the existing reviews and applies current organization and shared-restaurant visibility', async () => {
  expect(await expectOverviewMatches()).toEqual([{
    establishment_id: place, review_count: 5, average_rating: '3.0000000000000000',
    negative_count: 3, negative_pending: 1, attention_total: 4, attention_pending: 2, attention_processed: 1,
  }])
  expect(await expectOverviewMatches(otherMember)).toMatchObject([
    { establishment_id: place, review_count: 1 },
    { establishment_id: otherPlace, review_count: 1 },
  ])
  await db.exec(`insert into private.shared_restaurant_subscriptions values ('${sharedPlace}', '${org}')`)
  expect(await expectOverviewMatches()).toMatchObject([
    { establishment_id: place, review_count: 5 },
    { establishment_id: sharedPlace, review_count: 1 },
  ])
  await db.exec(`update public.establishments set active=false where id='${sharedPlace}'`)
  expect(await expectOverviewMatches()).toHaveLength(1)

  await db.exec(`insert into public.organization_members values ('${otherOrg}', '${member}')`)
  expect(await expectOverviewMatches()).toMatchObject([
    { establishment_id: place, review_count: 6 },
    { establishment_id: otherPlace, review_count: 1 },
  ])
  await db.exec(`delete from public.organization_members where user_id='${member}'`)
  expect(await expectOverviewMatches()).toEqual([])
})

it('maintains counts for status changes, mixed upserts, retries, and replacement of a review collection', async () => {
  await db.exec(`set local test.member to '${member}'; set local role authenticated;
    update public.reviews set status='processed' where id='${review(1)}'; reset role;`)
  expect(await expectOverviewMatches()).toMatchObject([{ negative_pending: 0, attention_processed: 2 }])
  const upsert = `insert into public.reviews values
    ('${review(2)}', '${org}', '${place}', 4,'to_process',false,'flag removed'),
    ('${review(9)}', '${org}', '${place}', 1,'new',null,'inserted')
  on conflict (id) do update set
    rating=excluded.rating, has_negative_feedback=excluded.has_negative_feedback, original_text=excluded.original_text;`
  await db.exec(upsert)
  expect(await expectOverviewMatches()).toMatchObject([{ review_count: 6, attention_pending: 1, negative_count: 4 }])
  const readCounterVersion = () => db.query(`select ctid::text from public.home_review_counters
    where organization_id='${org}' and establishment_id='${place}'`)
  const { rows: before } = await readCounterVersion()
  await db.exec(upsert)
  await db.exec(`update public.reviews set original_text='edited text' where establishment_id='${place}'`)
  expect((await readCounterVersion()).rows).toEqual(before)
  const beforeReload = await expectOverviewMatches()

  await db.exec(`savepoint failed_reload; delete from public.reviews where establishment_id='${place}';`)
  expect(await expectOverviewMatches()).toEqual([])
  await db.exec('rollback to savepoint failed_reload; release savepoint failed_reload')
  expect(await expectOverviewMatches()).toEqual(beforeReload)

  await db.exec(`delete from public.reviews where establishment_id='${place}';
    insert into public.reviews values
      ('${review(10)}','${org}','${place}', 5,'ignored',null,'replacement'),
      ('${review(11)}','${org}','${place}', 3,'processed',false,'replacement');`)
  expect(await expectOverviewMatches()).toMatchObject([{ review_count: 2, attention_processed: 1 }])
  expect(await expectOverviewMatches(otherMember)).toMatchObject([{ establishment_id: otherPlace, review_count: 1 }])
})

it('preserves the result when retention removes a newly inserted review within the same statement', async () => {
  await db.exec(`
    create function private.remove_synthetic_retired_review() returns trigger language plpgsql as $$
    begin
      if new.original_text='expired' then delete from public.reviews where id=new.id; end if;
      return null;
    end;
    $$;
    create trigger test_retention after insert on public.reviews for each row
      execute function private.remove_synthetic_retired_review();
    delete from public.reviews where establishment_id='${place}';
    insert into public.reviews values ('${review(9)}','${org}','${place}',1,'new',true,'expired');
  `)
  expect(await expectOverviewMatches()).toEqual([])
  const { rows } = await db.query(`select review_count,rating_sum,attention_total from public.home_review_counters
    where organization_id='${org}' and establishment_id='${place}'`)
  expect(rows).toEqual([{ review_count: 0, rating_sum: 0, attention_total: 0 }])
})

it('cascades with restaurant removal, and clears the overview if all reviews are truncated', async () => {
  await db.exec(`delete from public.establishments where id='${place}'`)
  expect(await expectOverviewMatches()).toEqual([])
  expect(await expectOverviewMatches(otherMember)).toMatchObject([{ establishment_id: otherPlace, review_count: 1 }])
  expect((await db.query(`select from public.home_review_counters where establishment_id='${place}'`)).rows).toEqual([])
  await db.exec(`delete from public.organizations where id='${org}'`)
  expect((await db.query(`select from public.home_review_counters where organization_id='${org}'`)).rows).toEqual([])
  await db.exec('truncate public.reviews')
  expect(await expectOverviewMatches(otherMember)).toEqual([])
})

it('gives no anonymous access and reserves counter updates to the review triggers', async () => {
  const { rows } = await db.query(`select
    has_table_privilege('anon','public.home_review_counters','select') as anon_table,
    has_function_privilege('anon','public.home_review_overview()','execute') as anon_rpc,
    has_table_privilege('authenticated','public.home_review_counters','select') as member_read,
    has_table_privilege('authenticated','public.home_review_counters','insert,update,delete,truncate') as member_write,
    has_table_privilege('service_role','public.home_review_counters','insert,update,delete,truncate') as service_write,
    has_function_privilege('authenticated','private.update_home_review_counters()','execute') as member_trigger
  `)
  expect(rows).toEqual([{
    anon_table: false, anon_rpc: false, member_read: true, member_write: false, service_write: false, member_trigger: false,
  }])
})

it('reads the summaries without scanning the reviews at the observed production scale', async () => {
  await db.exec(`
    truncate public.reviews;
    insert into public.establishments
    select ('50000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
      case when n<=135 then '${org}' else '${otherOrg}' end::uuid, true
    from generate_series(1,139) n;
    insert into public.reviews
    select ('60000000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid,
      case when n<=16433 then '${org}' else '${otherOrg}' end::uuid,
      ('50000000-0000-4000-8000-' || lpad((case when n<=16433 then (n-1)%135+1 else (n-16434)%4+136 end)::text, 12, '0'))::uuid,
      n%5+1, (array['new','to_process','processed','ignored'])[(n%4)+1], n%3=0,
      repeat(md5(n::text) || md5((n+1)::text) || md5((n+2)::text), 12)
    from generate_series(1,17033) n;
    analyze public.reviews;
    analyze public.home_review_counters;
  `)
  const overview = await expectOverviewMatches() as { review_count: number }[]
  expect(overview).toHaveLength(135)
  expect(overview.reduce((sum, row) => sum+row.review_count, 0)).toBe(16433)

  async function planFor(source: string) {
    const body = source.match(/as \$\$([\s\S]*?)\$\$;/)?.[1]
    if (!body) throw new Error('Missing overview definition')
    type Scan = { 'Relation Name'?: string; 'Actual Rows': number; 'Rows Removed by Filter'?: number; Plans?: Scan[] }
    const rows = await asMember<{ 'QUERY PLAN': { Plan: Scan; 'Execution Time': number }[] }>(
      'explain (analyze, buffers, format json) '+body)
    const plan = rows[0]['QUERY PLAN'][0]
    const scans = (node: Scan): Scan[] => [node, ...(node.Plans ?? []).flatMap(scans)]
    return { ms: plan['Execution Time'], scans: scans(plan.Plan).filter(node => node['Relation Name']) }
  }
  const before = await planFor(originalOverview)
  const after = await planFor(migration.slice(migration.indexOf('create or replace function public.home_review_overview()')))
  const scannedRows = (nodes: typeof before.scans) => nodes.reduce(
    (sum, node) => sum + node['Actual Rows'] + (node['Rows Removed by Filter'] ?? 0), 0)
  expect(before.scans.map(node=>node['Relation Name'])).toEqual(['reviews'])
  expect(after.scans.map(node=>node['Relation Name'])).toEqual(['home_review_counters'])
  expect(scannedRows(before.scans)).toBe(17033)
  expect(scannedRows(after.scans)).toBe(139)
  console.info(`Overview on 17,033 sample reviews: ${before.ms.toFixed(1)} ms → ${after.ms.toFixed(1)} ms in PGlite`)
}, 60000)
