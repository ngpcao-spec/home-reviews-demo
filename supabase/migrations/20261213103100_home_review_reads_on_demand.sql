create function public.home_review_overview()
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
  select r.establishment_id, count(*)::integer, avg(r.rating),
    count(*) filter (where r.rating between 1 and 3)::integer,
    count(*) filter (where r.rating between 1 and 3 and r.status in ('new', 'to_process'))::integer,
    count(*) filter (where r.rating between 1 and 3 or (r.rating = 4 and r.has_negative_feedback))::integer,
    count(*) filter (where (r.rating between 1 and 3 or (r.rating = 4 and r.has_negative_feedback))
      and r.status in ('new', 'to_process'))::integer,
    count(*) filter (where (r.rating between 1 and 3 or (r.rating = 4 and r.has_negative_feedback))
      and r.status = 'processed')::integer
  from public.reviews r
  group by r.establishment_id;
$$;

-- Read the filtered page before looking up reply status. Draft text is read separately.
create function public.home_review_feed(
  p_language text,
  p_kind text,
  p_status text,
  p_establishment uuid,
  p_rating integer,
  p_before_at timestamptz,
  p_before_id uuid
)
returns table (
  id uuid, organization_id uuid, establishment_id uuid, external_review_id text, author_name text,
  rating smallint, original_text text, original_language text, language text, published_at timestamptz,
  created_at timestamptz, review_url text, historical_import boolean, has_negative_feedback boolean,
  status text, localized_ai_status text
)
language sql
stable
security invoker
set search_path = ''
as $$
  with page as materialized (
    select r.id, r.organization_id, r.establishment_id, r.external_review_id, r.author_name,
      r.rating, coalesce(nullif(r.original_text, ''), r.text) as original_text,
      r.original_language, r.language, r.published_at, r.created_at, r.review_url,
      r.historical_import, r.has_negative_feedback, r.status
    from public.reviews r
    where p_kind in ('attention', 'negative')
      and (r.rating between 1 and 3 or (p_kind = 'attention' and r.rating = 4 and r.has_negative_feedback))
      and (p_establishment is null or r.establishment_id = p_establishment)
      and (p_rating is null or r.rating = p_rating)
      and (p_status = 'all' or (p_status = 'to_process' and r.status in ('new', 'to_process'))
        or (p_status = 'processed' and r.status = 'processed'))
      and ((p_before_at is null and p_before_id is null)
        or (coalesce(r.published_at, r.created_at), r.id) < (p_before_at, p_before_id))
    order by coalesce(r.published_at, r.created_at) desc, r.id desc
    limit case when p_kind = 'negative' then 5 else 26 end
  )
  select page.*, d.ai_status::text
  from page
  left join public.review_reply_drafts d on d.review_id = page.id and d.language = p_language
  order by coalesce(page.published_at, page.created_at) desc, page.id desc;
$$;

-- The selected establishment's rating inputs contain no review or draft text.
-- Keep the existing customer rating parser as the single definition of score aliases.
create function public.home_review_corpus(p_establishment uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'text_count', count(*) filter (where coalesce(nullif(r.original_text, ''), r.text) ~ '[^[:space:]]'),
    'first_at', min(r.published_at),
    'last_at', max(r.published_at),
    'rating_rows', coalesce(jsonb_agg(jsonb_build_object(
      'id', r.id, 'rating', r.rating, 'review_detailed_rating', r.review_detailed_rating
    )), '[]'::jsonb)
  )
  from public.reviews r
  where r.establishment_id = p_establishment;
$$;

revoke all on function public.home_review_overview(),
  public.home_review_feed(text,text,text,uuid,integer,timestamptz,uuid), public.home_review_corpus(uuid)
  from public, anon;
grant execute on function public.home_review_overview(),
  public.home_review_feed(text,text,text,uuid,integer,timestamptz,uuid), public.home_review_corpus(uuid)
  to authenticated;
