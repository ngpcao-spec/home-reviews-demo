-- Run only in the local matrix clone after the simultaneous imports scenario.
begin;
set local plpgsql.check_asserts=on;
do $$
declare at timestamptz:='2027-01-03T00:10:00+07';
declare receipt uuid;
declare venue_id uuid;
declare candidate jsonb;
declare previous uuid;
declare later_hash text;
begin
  select release into strict previous from private.helpeat_outing_national_active;
  select p.venue,i.body into strict venue_id,candidate from helpeat_nightly.pending p
    join helpeat_nightly.input_versions i using(material) join helpeat_nightly.dirty d using(venue) limit 1;
  assert helpeat_nightly.freeze(at) is null,'the committed journal was ignored by the capture barrier';
  candidate:=jsonb_set(candidate,'{venue,name}',to_jsonb('Dernier état importé'::text));
  assert helpeat_nightly.record_source(venue_id,array(select stamp from helpeat_nightly.dirty where venue=venue_id),candidate);

  insert into vault.decrypted_secrets values('local-fixture',repeat('b',64));
  assert helpeat_nightly.tick(at)='venues','eligible frozen work did not dispatch';
  select draft into strict receipt from helpeat_nightly.settings;
  assert (select count(*) from net.night_requests)=1;
  assert helpeat_nightly.tick(at+interval '10 seconds')='in_flight','second worker started during live ticket';
  assert (select count(*) from net.night_requests)=1;
  assert helpeat_nightly.tick(at+interval '2 minutes')='expired_ticket','expired dispatch did not recover';
  assert (select batch_size from helpeat_nightly.settings)=4,'expired dispatch did not lower the batch size';
  assert helpeat_nightly.tick(at+interval '2 minutes 30 seconds')='paused','backoff was ignored';
  assert helpeat_nightly.tick(at+interval '3 minutes 1 second')='venues','eligible work did not resume after backoff';
  assert (select count(*) from net.night_requests)=2;
  assert (select release from private.helpeat_outing_national_active)=previous,'incomplete draft changed the active release';

  candidate:=jsonb_set(candidate,'{venue,name}',to_jsonb('État reçu après clôture'::text));
  perform helpeat_nightly.mark(venue_id,15);
  assert helpeat_nightly.record_source(venue_id,array(select stamp from helpeat_nightly.dirty where venue=venue_id),candidate);
  later_hash:=private.helpeat_outing_national_hash(candidate);
  update helpeat_nightly.settings set enabled=false,ticket_until=statement_timestamp()-interval '1 second';
  assert helpeat_nightly.abandon(receipt),'paused draft could not be withdrawn';
  assert (select material from helpeat_nightly.pending where venue=venue_id)=later_hash,'rollback overwrote a newer event';
  assert (select release from private.helpeat_outing_national_active)=previous;
  raise notice 'Nightly coordination replay passed: capture barrier, ticket, backoff, pause and rollback';
end;
$$;
rollback;
