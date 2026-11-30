-- Reuniones mensuales de metas: gerente ↔ comercial (BioInnova · Metas → Año).
-- Una fila por comercial por mes: lo conversado y los compromisos, con su estado.
-- Pegar TODO en Supabase → proyecto de BioInnova (mnuldrgy…) → SQL Editor → Run. Idempotente.
create table if not exists public.bio_reuniones (
  id           text primary key,             -- RE-<YYYY-MM>-<comercial normalizado>
  comercial    text not null default '',
  mes          text not null default '',     -- mes de la reunión, YYYY-MM
  fecha        text,                          -- día de la reunión, YYYY-MM-DD
  de           text,                          -- quién la registró (gerencia)
  conversado   text,
  compromisos  jsonb not null default '[]'::jsonb,   -- [{ t: texto, estado: pendiente|cumplido|no }]
  visto_ts     text,                          -- cuándo el comercial la vio en la app
  ts           text                           -- texto ISO, igual que en el equipo (evita re-subidas por formato)
);
alter table public.bio_reuniones enable row level security;
-- Igual que las demás tablas: solo usuarios con sesión. Nunca `to anon`.
drop policy if exists bio_reuniones_auth on public.bio_reuniones;
create policy bio_reuniones_auth on public.bio_reuniones for all to authenticated using (true) with check (true);
create index if not exists bio_reuniones_com_idx on public.bio_reuniones (comercial, mes);
notify pgrst, 'reload schema';
select 'bio_reuniones lista' as estado, count(*) as reuniones from public.bio_reuniones;
