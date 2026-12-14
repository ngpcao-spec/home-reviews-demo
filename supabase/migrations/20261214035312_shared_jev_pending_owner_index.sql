begin;
set local lock_timeout = '2s';

-- Support the pending analyses lookup in shared_jev_failed_owner.
create index shared_jev_pending_by_owner
  on private.shared_jev_analyses (owner_consumer)
  where state = 'pending';

commit;
