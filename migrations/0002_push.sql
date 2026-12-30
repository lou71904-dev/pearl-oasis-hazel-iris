create table if not exists push_vapid (
  id integer primary key,
  public_key text not null,
  private_key text not null
);

create table if not exists push_subs (
  endpoint text primary key,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now()
);

create table if not exists push_seen (
  id text primary key,
  at timestamptz not null default now()
);
