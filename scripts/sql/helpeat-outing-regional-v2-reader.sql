-- Render the placeholders only for an explicitly identified qualification
-- database. Both readers use the pinned catalogue's exact eligibility terms.
create or replace function public.__META__(p_language text,p_pin uuid,p_started_at timestamptz,
  p_boxes jsonb,p_zone text,p_seen uuid[],p_words text[],p_texts text[],p_discovery boolean)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare selected __SOURCE__.helpeat_outing_national_release;
declare started timestamptz:=clock_timestamp();
declare lexical jsonb;
declare routing jsonb;
begin
  if p_language not in ('fr','vi') or jsonb_array_length(p_boxes)>2 or cardinality(p_seen)>300
    or cardinality(p_words)>500 or cardinality(p_texts)>500 then return null; end if;
  if p_pin is null then
    select r.* into selected from __SOURCE__.helpeat_outing_national_release r
    join helpeat_regional_v2.releases m on m.publication=r.id and m.compatibility=r.compatibility and m.ready
    where r.published_at<=coalesce(p_started_at,statement_timestamp())
      and (r.superseded_at is null or r.superseded_at>statement_timestamp()-interval '24 hours')
    order by r.published_at desc limit 1;
  else
    selected:=__SOURCE__.helpeat_outing_national_generation(p_pin,null);
  end if;
  if selected.id is null or not exists (select from helpeat_regional_v2.releases v where v.publication=selected.id
    and v.compatibility=selected.compatibility and v.ready) then return null; end if;

  lexical:=public.__INDEX__(p_language,selected.id,null,'[]'::jsonb,'',p_seen,p_words,p_texts,false)->'lexicon';
  if lexical is null then return null; end if;

  with spatial as materialized (
    select v.id from jsonb_array_elements(p_boxes) b
    join __SOURCE__.helpeat_outing_national_version v on v.location <@ box(
      point((b->>0)::float,(b->>1)::float),point((b->>2)::float,(b->>3)::float))
    union
    select v.id from __SOURCE__.helpeat_outing_national_version v where p_zone<>'' and v.regions @> array[p_zone]
  ), scoped as materialized (
    select v.id,v.venue,v.scope,v.dishes,v.labels
    from spatial s join __SOURCE__.helpeat_outing_national_version v on v.id=s.id
    join __SOURCE__.helpeat_outing_national_member m on m.version=s.id and m.first_generation<=selected.generation
      and (m.last_generation is null or m.last_generation>selected.generation)
    join __ESTABLISHMENTS__ live on live.id=v.venue and live.active and live.organization_id=v.organization
      and live.place_id is not distinct from v.place_id
    where not exists(select from __SOURCE__.helpeat_outing_national_withdrawn d where d.venue=v.venue)
  ), invalid as materialized (
    select s.id,s.labels->a.dish_id::text labels from scoped s
    join __SOURCE__.restaurant_dishes a on a.scope=s.scope and a.dish_id=any(s.dishes)
    where a.origin='manual' and not a.enabled
  ), masked as (
    select i.id,jsonb_agg(distinct m.value order by m.value) labels
    from invalid i cross join lateral jsonb_array_elements_text(i.labels) m(value) group by i.id
  ), permitted as materialized (
    select s.venue, case when p_discovery and m.labels is null then e.discovery_sha else e.index_sha end as index_sha,
      e.detail_sha,m.labels
    from scoped s left join masked m using(id)
    left join helpeat_regional_v2.entries e on e.publication=selected.id and e.language=p_language and e.venue=s.venue
    where not exists(select from invalid z where z.id=s.id and z.labels is null)
  ), keys as (
    select index_sha sha from permitted union select detail_sha from permitted
  ), assets as materialized (
    select a.sha,a.json_bytes,a.gzip_bytes,(row_number() over(order by a.sha)-1)::integer as slot
    from keys k join helpeat_regional_v2.assets a using(sha)
  )
  select case when exists(select from permitted where index_sha is null or detail_sha is null) then null else
    jsonb_build_object(
      'refs',coalesce((select jsonb_agg(jsonb_build_array(sha,json_bytes,gzip_bytes) order by slot) from assets),'[]'::jsonb),
      'items',coalesce((select jsonb_agg(jsonb_build_array(p.venue,i.slot,d.slot,p.labels) order by p.venue)
        from permitted p join assets i on i.sha=p.index_sha join assets d on d.sha=p.detail_sha),'[]'::jsonb)) end
  into routing;
  if routing is null then return null; end if;
  return routing||jsonb_build_object('publication',selected.id,'revision',selected.generation,
    'compatibility',selected.compatibility,'lexicon',lexical,'sql_ms',extract(epoch from clock_timestamp()-started)*1000);
end;
$$;

create or replace function public.__CONTACTS__(p_pin uuid,p_ids uuid[],p_guards jsonb)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare selected __SOURCE__.helpeat_outing_national_release;
declare started timestamptz:=clock_timestamp();
declare output jsonb;
begin
  selected:=__SOURCE__.helpeat_outing_national_generation(p_pin,null);
  if p_pin is null or selected.id is null or cardinality(p_ids)>20 or
      public.__CHECK__(p_pin,p_ids,p_guards) is distinct from true then return null; end if;
  select coalesce(jsonb_agg(jsonb_build_array(v.venue,c.body->>'contact') order by i.ord),'[]'::jsonb) into output
  from unnest(p_ids) with ordinality i(venue,ord)
  join __SOURCE__.helpeat_outing_national_member m on m.venue=i.venue and m.first_generation<=selected.generation
    and (m.last_generation is null or m.last_generation>selected.generation)
  join __SOURCE__.helpeat_outing_national_version v on v.id=m.version
  join __SOURCE__.helpeat_outing_national_blob c on c.key=v.parts->>'core';
  if jsonb_array_length(output)<>cardinality(p_ids) then return null; end if;
  return jsonb_build_object('contacts',output,'sql_ms',extract(epoch from clock_timestamp()-started)*1000);
end;
$$;

revoke all on function public.__META__(text,uuid,timestamptz,jsonb,text,uuid[],text[],text[],boolean) from public,anon,authenticated;
revoke all on function public.__CONTACTS__(uuid,uuid[],jsonb) from public,anon,authenticated;
grant execute on function public.__META__(text,uuid,timestamptz,jsonb,text,uuid[],text[],text[],boolean) to service_role;
grant execute on function public.__CONTACTS__(uuid,uuid[],jsonb) to service_role;
