export const DEVICE_SCHEMA = `
create table if not exists settings (
  id integer primary key,
  switches text not null default '{}',
  custom_rules text not null default '',
  rules_version integer not null default 1,
  updated_at text not null default ''
);
insert or ignore into settings (id, updated_at) values (1, '');
create table if not exists checked_articles (
  rules_key text not null,
  wiki text not null,
  requested_title text not null,
  resolved_title text not null,
  revision_id integer not null,
  license_url text not null default '',
  blocked integer not null,
  display_json text not null,
  judgment_json text not null,
  checked_at text not null,
  primary key (rules_key, wiki, requested_title)
);
create table if not exists search_log (
  id integer primary key autoincrement,
  query text not null,
  titles text not null,
  created_at text not null
);
create table if not exists display_log (
  id integer primary key autoincrement,
  title text not null,
  wiki text not null,
  revision_id integer not null,
  article_url text,
  opened_at text not null
);
create table if not exists reading_time (
  wiki text not null,
  title text not null,
  seconds integer not null default 0,
  updated_at text not null,
  primary key (wiki, title)
);
create table if not exists block_log (
  id integer primary key autoincrement,
  title text not null,
  wiki text not null,
  revision_id integer not null,
  rules_version integer not null,
  reason text not null,
  created_at text not null
);
`;
