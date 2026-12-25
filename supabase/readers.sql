-- Replace both placeholder UUIDs with the two user IDs from Supabase Auth.
-- Choose the second reader's display name here. They can change it later.
begin;
insert into public.space_members(user_id,seat) values
 ('DHWANI_UUID',1),
 ('SECOND_READER_UUID',2);
insert into public.profiles(user_id,name,welcomed)
 select user_id,case seat when 1 then 'Dhwani' else 'Reader' end,seat=2
 from public.space_members;
commit;
