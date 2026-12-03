-- Plan del mes de cada comercial (BioInnova · Mi gestión → Mi plan).
-- Una fila por comercial por mes: los clientes a los que piensa venderle, cuánto y qué productos.
-- Pegar TODO en Supabase → proyecto de BioInnova (mnuldrgy…) → SQL Editor → Run. Idempotente.
create table if not exists public.bio_planes (
  id           text primary key,             -- PL-<YYYY-MM>-<comercial normalizado>
  comercial    text not null default '',
  mes          text not null default '',     -- YYYY-MM
  items        jsonb not null default '[]'::jsonb,   -- [{ id, cliente_id, cliente, monto, prob, productos:[{n,kg,pkg}], nota }]
  inicial      jsonb,                         -- el plan tal como estaba al arrancar el mes (se congela solo)
  inicial_ts   text,
  ts           text                           -- texto ISO, igual que en el equipo
);
alter table public.bio_planes enable row level security;
-- Igual que las demás tablas: solo usuarios con sesión. Nunca `to anon`.
drop policy if exists bio_planes_auth on public.bio_planes;
create policy bio_planes_auth on public.bio_planes for all to authenticated using (true) with check (true);
create index if not exists bio_planes_com_idx on public.bio_planes (comercial, mes);
notify pgrst, 'reload schema';
select 'bio_planes lista' as estado, count(*) as planes from public.bio_planes;
