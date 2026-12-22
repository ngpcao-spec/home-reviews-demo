-- Helpeat-Test fixture derived entirely from the existing synthetic test snapshot.
-- This script does not schedule anything.
insert into storage.buckets(id,name,public)
values('helpeat-night-immediate-test','helpeat-night-immediate-test',false);

with sample as materialized (
  select v.*,row_number() over(order by v.venue) number
  from helpeat_qualification_abcd.helpeat_outing_national_active a
  join helpeat_qualification_abcd.helpeat_outing_national_release r on r.id=a.release
  join helpeat_qualification_abcd.helpeat_outing_national_member m
    on m.first_generation<=r.generation and (m.last_generation is null or m.last_generation>r.generation)
  join helpeat_qualification_abcd.helpeat_outing_national_version v on v.id=m.version
  join helpeat_qualification_abcd.establishments e on e.id=v.venue and e.active
  order by v.venue limit 250
), material as (
  select s.venue,s.number,
    jsonb_build_object('organization',s.organization,'scope',s.scope,'dishes',s.dishes,
      'venue',c.body||m.body||i.body||rating.body||vi.body||jsonb_build_object('point',jsonb_build_object(
        'latitude',case (s.number-1)/65 when 0 then 12.24 when 1 then 21.03 when 2 then 10.77 else 16.06 end,
        'longitude',case (s.number-1)/65 when 0 then 109.196 when 1 then 105.84 when 2 then 106.69 else 108.22 end)),
      'reportsFr',coalesce(fr.body->'reportSheets','[]'),
      'evidence',case when proof.body#>>'{projection,publicationId}' is null then '[]'::jsonb
        else jsonb_build_array(jsonb_build_object('establishmentId',s.venue,
          'publicationId',proof.body#>>'{projection,publicationId}','offers',coalesce(offers.body,'[]'::jsonb))) end
    ) initial
  from sample s
  join helpeat_qualification_abcd.helpeat_outing_national_blob c on c.key=s.parts->>'core'
  join helpeat_qualification_abcd.helpeat_outing_national_blob m on m.key=s.parts->>'menu'
  join helpeat_qualification_abcd.helpeat_outing_national_blob i on i.key=s.parts->>'images'
  join helpeat_qualification_abcd.helpeat_outing_national_blob rating on rating.key=s.parts->>'rating'
  join helpeat_qualification_abcd.helpeat_outing_national_blob vi on vi.key=s.parts->>'reportsVi'
  join helpeat_qualification_abcd.helpeat_outing_national_blob fr on fr.key=s.parts->>'reportsFr'
  join helpeat_qualification_abcd.helpeat_outing_national_blob proof on proof.key=s.parts->>'proof'
  left join lateral (
    select jsonb_agg(jsonb_build_object('dishId',v->>'dishId',
      'display',jsonb_build_object('vi',v->>'label','fr',f.label),'variantOf',v->>'variantOf','originals',v->'originals')
      order by v->>'dishId',v->>'label') body
    from jsonb_array_elements(coalesce(proof.body#>'{projection,menu,vi}','[]')) v
    left join lateral (
      select nd->>'label' label from jsonb_array_elements(coalesce(proof.body#>'{projection,menu,fr}','[]')) nd
      where nd->>'dishId'=v->>'dishId' order by nd->>'label' limit 1
    ) f on true
    where v->>'dishId' is not null and jsonb_typeof(v->'originals')='array'
  ) offers on true
)
insert into helpeat_night_now.fixture(venue,initial,amended,modified)
select venue,initial,
  case when number<=35 then jsonb_set(initial,'{venue,homeReviewCount}',
    to_jsonb(coalesce((initial#>>'{venue,homeReviewCount}')::int,0)+1))
  when number<=50 then jsonb_set(initial,'{venue,menu}',coalesce(nullif(initial#>'{venue,menu}','null'),'[]'::jsonb)
    ||jsonb_build_array(jsonb_build_object('name','Chả cá hấp','aliases',jsonb_build_array('steamed fish cake'))))
  else initial end,number<=50
from material;

do $$
declare token text:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
begin
  if (select count(*) from helpeat_night_now.fixture)<>250 or
    (select count(*) from helpeat_night_now.fixture where initial is distinct from amended)<>50 then
    raise exception 'Invalid immediate qualification fixture';
  end if;
  perform vault.create_secret(token,'helpeat-night-immediate-20261222','Temporary autonomous preparation qualification');
  insert into helpeat_night_now.settings(bucket,endpoint,secret_name,fingerprint,dictionary,bootstrap_expected,source_ready,enabled)
  values('helpeat-night-immediate-test','https://jyymmmbzfdxyhocucarv.supabase.co/functions/v1/helpeat-outing-night-recipe',
    'helpeat-night-immediate-20261222',encode(sha256(convert_to(token,'UTF8')),'hex'),
    helpeat_night_now_native.helpeat_outing_national_put_lex('[]'),250,true,true);
  insert into helpeat_night_now.recipe(singleton,expires_at)
    values(true,least(clock_timestamp()+interval '95 minutes',timestamptz '2026-12-22T16:15:00Z'));
end;
$$;
