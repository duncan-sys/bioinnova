-- Productos de tercero (BioInnova · Productos → 🧩 Nuevo producto de tercero).
-- Producto que un proveedor entrega embolsado y con precio cerrado; nosotros sumamos bolsa/etiqueta/etc., margen, comisión e IVA.
-- Pegar TODO en Supabase → proyecto de BioInnova (mnuldrgy…) → SQL Editor → Run. Idempotente.
create table if not exists public.bio_terceros (
  id          text primary key,              -- TER-<timestamp>
  c           text not null default '',      -- código (TER-001…)
  n           text not null default '',
  kg          numeric not null default 40,   -- kg por bolsa
  proveedor   text not null default '',
  precio_kg   numeric not null default 0,    -- precio del proveedor SIN IVA, ₲/kg
  margen      numeric,                       -- fracción (0,19 = 19 %); null = el margen general
  extras      jsonb not null default '{}'::jsonb,  -- { bolsa, etiqueta, mano, mano_c, merma, adm, por_bolsa }
  borrado     boolean not null default false,
  ts          text
);
alter table public.bio_terceros enable row level security;
-- Igual que las demás tablas: solo usuarios con sesión. Nunca `to anon`.
drop policy if exists bio_terceros_auth on public.bio_terceros;
create policy bio_terceros_auth on public.bio_terceros for all to authenticated using (true) with check (true);
notify pgrst, 'reload schema';
select 'bio_terceros lista' as estado, count(*) as productos from public.bio_terceros;
