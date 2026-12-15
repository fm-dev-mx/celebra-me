-- First-party tracking: envelope_opened is stored next to the other events, and unknown names are
-- still refused.
begin;
select plan(3);

select lives_ok(
  $$insert into public.tracking_events (visitor_id, event_name, route_path, route_class) values
      ('envelope-test', 'envelope_opened', '/xv/demo-xv-celestial-blue', 'demo')$$,
  'an envelope opening is accepted'
);
select lives_ok(
  $$insert into public.tracking_events (visitor_id, event_name, route_path, route_class) values
      ('envelope-test', 'demo_viewed', '/xv/demo-xv-celestial-blue', 'demo'),
      ('envelope-test', 'whatsapp_contact_clicked', '/xv/demo-xv-celestial-blue', 'demo'),
      ('envelope-test', 'lost', '/', 'commercial')$$,
  'the events accepted before stay accepted'
);
select throws_ok(
  $$insert into public.tracking_events (visitor_id, event_name, route_path, route_class) values
      ('envelope-test', 'envelope_closed', '/', 'demo')$$,
  '23514',
  null,
  'an unknown event is still refused'
);

select * from finish();
rollback;
