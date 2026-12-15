-- First-party tracking: accept the envelope_opened browser event.
-- Spec: docs/domains/tracking/commercial-attribution.md (Envelope opening)
--
-- The tap that opens a demo's envelope or cover reached GA4 only. Storing it next to demo_viewed
-- and whatsapp_contact_clicked lets one session be followed from the visit to the contact.
--
-- Registered as contract only because the CHECK swap uses DROP CONSTRAINT. The new list keeps every
-- value of 20260709000000 and adds one, so existing rows and the deployed application keep working.
begin;

alter table public.tracking_events
  drop constraint if exists tracking_events_event_name_check;
alter table public.tracking_events
  add constraint tracking_events_event_name_check
    check (event_name in (
      'page_viewed',
      'session_started',
      'session_ended',
      'section_seen',
      'scroll_depth_reached',
      'cta_clicked',
      'package_viewed',
      'demo_viewed',
      'envelope_opened',
      'whatsapp_contact_clicked',
      'form_started',
      'form_submitted',
      'lead_created',
      'order_created',
      'deposit_paid',
      'quote_sent',
      'production_authorized',
      'production_started',
      'preview_delivered',
      'payment_pending',
      'payment_received',
      'invitation_activated',
      'converted_to_demo',
      'lost'
    ));

commit;
