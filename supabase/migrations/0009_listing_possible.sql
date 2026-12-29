-- A listing the finder saw but couldn't tie to the client (name matched, city didn't). An operator confirms or clears it.
alter table broker_listings drop constraint if exists broker_listings_status_check;
alter table broker_listings add constraint broker_listings_status_check check (status in ('unchecked','not_found','possible','found','requested','removed','reappeared'));
