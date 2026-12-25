create table if not exists settings (
  id integer primary key,
  pin_salt text,
  pin_hash text,
  switches jsonb not null default '{}'::jsonb,
  custom_rules text not null default '',
  rules_version integer not null default 1,
  updated_at timestamptz not null default now()
);

insert into settings (id) values (1) on conflict (id) do nothing;

create table if not exists parent_sessions (
  token_hash text primary key,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create table if not exists checked_articles (
  rules_key text not null,
  wiki text not null,
  requested_title text not null,
  resolved_title text not null,
  revision_id bigint not null,
  license_url text not null default '',
  blocked boolean not null,
  display_json jsonb not null,
  judgment_json jsonb not null,
  checked_at timestamptz not null default now(),
  primary key (rules_key, wiki, requested_title)
);

create index if not exists checked_articles_resolved
  on checked_articles (rules_key, resolved_title);

create table if not exists search_log (
  id bigserial primary key,
  query text not null,
  titles jsonb not null,
  created_at timestamptz not null default now()
);

create table if not exists display_log (
  id bigserial primary key,
  title text not null,
  wiki text not null,
  revision_id bigint not null,
  opened_at timestamptz not null default now()
);

create table if not exists reading_time (
  wiki text not null,
  title text not null,
  seconds integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (wiki, title)
);

create table if not exists block_log (
  id bigserial primary key,
  title text not null,
  wiki text not null,
  revision_id bigint not null,
  rules_version integer not null,
  reason text not null,
  created_at timestamptz not null default now()
);
