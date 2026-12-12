-- LOFROST — sample data for local development (applied after migrations by `supabase db reset`).
-- Login accounts (admin, staff, partners) are created by `npm run seed:users`, because PINs are
-- derived with the server-side PIN_PEPPER and must go through the Auth admin API.
-- Stock levels are added in Phase 4 through the stock-in function.

insert into public.routes (id, name, description) values
  ('10000000-0000-4000-8000-000000000001', 'Toril',     'Toril, Bago Aplaya, Lubogan'),
  ('10000000-0000-4000-8000-000000000002', 'Buhangin',  'Buhangin, Cabantian, Communal'),
  ('10000000-0000-4000-8000-000000000003', 'Poblacion', 'Downtown, Bankerohan, Agdao')
on conflict do nothing;

insert into public.products
  (id, name, category, unit, selling_price_centavos, low_stock_threshold, tracks_batches) values
  ('20000000-0000-4000-8000-000000000001', 'Vanilla Premix 1kg',    'premix',         'pack',   38000, 20, true),
  ('20000000-0000-4000-8000-000000000002', 'Chocolate Premix 1kg',  'premix',         'pack',   40000, 20, true),
  ('20000000-0000-4000-8000-000000000003', 'Ube Premix 1kg',        'premix',         'pack',   42000, 10, true),
  ('20000000-0000-4000-8000-000000000004', 'Sugar Cone (box of 50)','cones',          'box',    22500, 15, false),
  ('20000000-0000-4000-8000-000000000005', 'Sugar Cone (per piece)','cones',          'pc',       500, 100, false),
  ('20000000-0000-4000-8000-000000000006', 'Paper Cup 3oz (50 pcs)','cups',           'sleeve',  9000, 10, false),
  ('20000000-0000-4000-8000-000000000007', 'Choco Syrup 500ml',     'toppings',       'bottle', 12500, 5, false),
  ('20000000-0000-4000-8000-000000000008', 'Rainbow Sprinkles 250g','toppings',       'pack',    8500, 5, false),
  ('20000000-0000-4000-8000-000000000009', 'Plastic Spoon (100 pcs)','other_supplies','pack',    6000, 5, false)
on conflict do nothing;

insert into public.product_costs (product_id, cost_price_centavos) values
  ('20000000-0000-4000-8000-000000000001', 29000),
  ('20000000-0000-4000-8000-000000000002', 31000),
  ('20000000-0000-4000-8000-000000000003', 33000),
  ('20000000-0000-4000-8000-000000000004', 16500),
  ('20000000-0000-4000-8000-000000000005',   330),
  ('20000000-0000-4000-8000-000000000006',  6500),
  ('20000000-0000-4000-8000-000000000007',  9000),
  ('20000000-0000-4000-8000-000000000008',  6000),
  ('20000000-0000-4000-8000-000000000009',  4200)
on conflict do nothing;

-- Partners without logins yet; `npm run seed:users` links logins to the first two.
insert into public.partners
  (id, store_name, owner_name, mobile, address, barangay, latitude, longitude, status,
   payment_preference, collection_frequency, collection_interval_days, collection_weekday,
   collection_anchor_date, route_id) values
  ('30000000-0000-4000-8000-000000000001', 'Aling Nena Sari-Sari', 'Nena Dela Cruz', '+639171110001',
   'Purok 3, Bago Aplaya', 'Bago Aplaya', 7.0219, 125.4936, 'active',
   'cash_on_delivery', 'weekly', null, 6, '2026-12-05', '10000000-0000-4000-8000-000000000001'),
  ('30000000-0000-4000-8000-000000000002', 'Kuya Jun Snack Hub', 'Jun Reyes', '+639171110002',
   'Cabantian Road', 'Cabantian', 7.1121, 125.6153, 'active',
   'gcash', 'every_2_days', null, null, '2026-12-01', '10000000-0000-4000-8000-000000000002'),
  ('30000000-0000-4000-8000-000000000003', 'Mely''s Store', 'Mely Santos', '+639171110003',
   'Bankerohan Public Market', 'Bankerohan', 7.0707, 125.6087, 'active',
   'cash_on_delivery', 'daily', null, null, '2026-12-01', '10000000-0000-4000-8000-000000000003'),
  ('30000000-0000-4000-8000-000000000004', 'Toril Corner Eats', 'Ramon Lim', '+639171110004',
   'Agton St., Toril', 'Poblacion Toril', 7.0185, 125.4980, 'paused',
   'cash_on_delivery', 'custom_interval', 3, null, '2026-12-01', '10000000-0000-4000-8000-000000000001')
on conflict do nothing;

-- Special price example: Kuya Jun gets Vanilla Premix at ₱370.00.
insert into public.partner_prices (partner_id, product_id, price_centavos) values
  ('30000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001', 37000)
on conflict do nothing;

insert into public.machines (id, code, serial_no, model, purchase_cost_centavos, status) values
  ('40000000-0000-4000-8000-000000000001', 'LF-M001', 'SN-88231', 'Soft Serve 2+1 Tabletop', 4500000, 'deployed'),
  ('40000000-0000-4000-8000-000000000002', 'LF-M002', 'SN-88232', 'Soft Serve 2+1 Tabletop', 4500000, 'deployed'),
  ('40000000-0000-4000-8000-000000000003', 'LF-M003', 'SN-90110', 'Soft Serve Single',       3200000, 'in_warehouse')
on conflict do nothing;

insert into public.machine_assignments (machine_id, partner_id, start_date) values
  ('40000000-0000-4000-8000-000000000001', '30000000-0000-4000-8000-000000000001', '2026-11-15'),
  ('40000000-0000-4000-8000-000000000002', '30000000-0000-4000-8000-000000000002', '2026-11-20')
on conflict do nothing;
