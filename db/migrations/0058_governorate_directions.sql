-- The direction of the governorates every workspace is seeded with.
--
-- Egypt's 27 and Saudi Arabia's 13. The owner asked for north, east, south and west as the first cut
-- of a country; the split below is the proposal in the v2.0.2 plan, and the settings screen changes
-- any row of it. `apps/growth-operations/features/crm/seedRegions.ts` gives a new workspace the same
-- split, and `seedRegions.test.ts` holds the two together.
--
-- Only a governorate with no direction is filled, so a second run changes nothing and a choice
-- somebody made is never overwritten. A seeded id is `<workspace_id>_<seed_id>` since 0039, and the
-- whole id is compared, so a region somebody added by hand is not touched.
-- Rollback: 0058_governorate_directions.down.sql.

update crm.regions r
   set direction = seed.direction
  from (values
      ('eg_gov_cairo', 'north'),
      ('eg_gov_giza', 'north'),
      ('eg_gov_qalyubia', 'north'),
      ('eg_gov_alexandria', 'north'),
      ('eg_gov_beheira', 'north'),
      ('eg_gov_kafr_el_sheikh', 'north'),
      ('eg_gov_gharbia', 'north'),
      ('eg_gov_menoufia', 'north'),
      ('eg_gov_dakahlia', 'north'),
      ('eg_gov_damietta', 'north'),
      ('eg_gov_sharqia', 'north'),
      ('eg_gov_port_said', 'east'),
      ('eg_gov_ismailia', 'east'),
      ('eg_gov_suez', 'east'),
      ('eg_gov_north_sinai', 'east'),
      ('eg_gov_south_sinai', 'east'),
      ('eg_gov_red_sea', 'east'),
      ('eg_gov_fayoum', 'south'),
      ('eg_gov_beni_suef', 'south'),
      ('eg_gov_minya', 'south'),
      ('eg_gov_assiut', 'south'),
      ('eg_gov_sohag', 'south'),
      ('eg_gov_qena', 'south'),
      ('eg_gov_luxor', 'south'),
      ('eg_gov_aswan', 'south'),
      ('eg_gov_matrouh', 'west'),
      ('eg_gov_new_valley', 'west'),
      ('sa_gov_northern', 'north'),
      ('sa_gov_jouf', 'north'),
      ('sa_gov_tabuk', 'north'),
      ('sa_gov_hail', 'north'),
      ('sa_gov_eastern', 'east'),
      ('sa_gov_asir', 'south'),
      ('sa_gov_jazan', 'south'),
      ('sa_gov_najran', 'south'),
      ('sa_gov_baha', 'south'),
      ('sa_gov_makkah', 'west'),
      ('sa_gov_madinah', 'west'),
      ('sa_gov_riyadh', 'center'),
      ('sa_gov_qassim', 'center')
  ) as seed (id, direction)
 where r.id = r.workspace_id || '_' || seed.id
   and r.level = 'governorate'
   and r.direction is null;
