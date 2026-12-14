begin;
set local lock_timeout = '5s';

-- Keep the review's organization as part of the key and apply the same access
-- checks as the reviews table, including for older data.
create table public.home_review_counters (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  establishment_id uuid not null references public.establishments(id) on delete cascade,
  review_count bigint not null,
  rating_sum bigint not null,
  negative_count bigint not null,
  negative_pending bigint not null,
  attention_total bigint not null,
  attention_pending bigint not null,
  attention_processed bigint not null,
  primary key (organization_id, establishment_id)
);

alter table public.home_review_counters enable row level security;
revoke all on public.home_review_counters from public, anon, authenticated, service_role;
grant select on public.home_review_counters to authenticated, service_role;

create policy home_review_counters_select on public.home_review_counters
for select to authenticated
using (
  (select private.is_org_member(home_review_counters.organization_id))
  and public.shared_projection_available(establishment_id)
);

create function private.update_home_review_counters()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  additions constant text :=
    'select organization_id, establishment_id, rating, status, has_negative_feedback, 1 as weight from added_reviews';
  removals constant text :=
    'select organization_id, establishment_id, rating, status, has_negative_feedback, -1 as weight from removed_reviews';
  changes text;
begin
  if tg_op = 'TRUNCATE' then
    delete from public.home_review_counters;
    return null;
  end if;

  changes := case tg_op
    when 'INSERT' then additions
    when 'DELETE' then removals
    when 'UPDATE' then removals || ' union all ' || additions
  end;

  -- Only trigger-owned transition relations are interpolated. Signed changes
  -- commute even when review retention deletes rows inside a write statement.
  execute format($statement$
    with review_changes as (%s),
    deltas as (
      select organization_id, establishment_id,
        sum(weight) as review_count,
        sum(weight * rating) as rating_sum,
        coalesce(sum(weight) filter (where rating between 1 and 3), 0) as negative_count,
        coalesce(sum(weight) filter (where rating between 1 and 3 and status in ('new', 'to_process')), 0) as negative_pending,
        coalesce(sum(weight) filter (where rating between 1 and 3 or (rating = 4 and has_negative_feedback)), 0) as attention_total,
        coalesce(sum(weight) filter (where (rating between 1 and 3 or (rating = 4 and has_negative_feedback))
          and status in ('new', 'to_process')), 0) as attention_pending,
        coalesce(sum(weight) filter (where (rating between 1 and 3 or (rating = 4 and has_negative_feedback))
          and status = 'processed'), 0) as attention_processed
      from review_changes
      group by organization_id, establishment_id
    )
    insert into public.home_review_counters as counters (
      organization_id, establishment_id, review_count, rating_sum, negative_count,
      negative_pending, attention_total, attention_pending, attention_processed
    )
    select d.organization_id, d.establishment_id, d.review_count, d.rating_sum, d.negative_count,
      d.negative_pending, d.attention_total, d.attention_pending, d.attention_processed
    from deltas d
    -- An organization or establishment deletion also cascades to its counters.
    join public.organizations o on o.id = d.organization_id
    join public.establishments e on e.id = d.establishment_id
    where (d.review_count, d.rating_sum, d.negative_count, d.negative_pending,
      d.attention_total, d.attention_pending, d.attention_processed) <> (0, 0, 0, 0, 0, 0, 0)
    order by d.organization_id, d.establishment_id
    on conflict (organization_id, establishment_id) do update set
      review_count = counters.review_count + excluded.review_count,
      rating_sum = counters.rating_sum + excluded.rating_sum,
      negative_count = counters.negative_count + excluded.negative_count,
      negative_pending = counters.negative_pending + excluded.negative_pending,
      attention_total = counters.attention_total + excluded.attention_total,
      attention_pending = counters.attention_pending + excluded.attention_pending,
      attention_processed = counters.attention_processed + excluded.attention_processed
  $statement$, changes);
  return null;
end;
$$;

revoke all on function private.update_home_review_counters() from public, anon, authenticated, service_role;

-- Readers can continue during initialization. The seed and trigger installation
-- share a transaction and a write lock so no review change can fall between them.
lock table public.reviews in share row exclusive mode;

insert into public.home_review_counters (
  organization_id, establishment_id, review_count, rating_sum, negative_count,
  negative_pending, attention_total, attention_pending, attention_processed
)
select r.organization_id, r.establishment_id, count(*), sum(r.rating),
  count(*) filter (where r.rating between 1 and 3),
  count(*) filter (where r.rating between 1 and 3 and r.status in ('new', 'to_process')),
  count(*) filter (where r.rating between 1 and 3 or (r.rating = 4 and r.has_negative_feedback)),
  count(*) filter (where (r.rating between 1 and 3 or (r.rating = 4 and r.has_negative_feedback))
    and r.status in ('new', 'to_process')),
  count(*) filter (where (r.rating between 1 and 3 or (r.rating = 4 and r.has_negative_feedback))
    and r.status = 'processed')
from public.reviews r
group by r.organization_id, r.establishment_id;

create trigger home_review_counters_after_insert
after insert on public.reviews
referencing new table as added_reviews
for each statement execute function private.update_home_review_counters();

create trigger home_review_counters_after_delete
after delete on public.reviews
referencing old table as removed_reviews
for each statement execute function private.update_home_review_counters();

create trigger home_review_counters_after_update
after update on public.reviews
referencing old table as removed_reviews new table as added_reviews
for each statement execute function private.update_home_review_counters();

create trigger home_review_counters_after_truncate
after truncate on public.reviews
for each statement execute function private.update_home_review_counters();

create or replace function public.home_review_overview()
returns table (
  establishment_id uuid,
  review_count integer,
  average_rating numeric,
  negative_count integer,
  negative_pending integer,
  attention_total integer,
  attention_pending integer,
  attention_processed integer
)
language sql
stable
security invoker
set search_path = ''
as $$
  select c.establishment_id, sum(c.review_count)::integer,
    sum(c.rating_sum) / sum(c.review_count),
    sum(c.negative_count)::integer, sum(c.negative_pending)::integer,
    sum(c.attention_total)::integer, sum(c.attention_pending)::integer,
    sum(c.attention_processed)::integer
  from public.home_review_counters c
  where c.review_count > 0
  group by c.establishment_id;
$$;

commit;
