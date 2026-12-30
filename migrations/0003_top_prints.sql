create table if not exists top_prints (
  id text primary key,
  kind text not null,
  amount double precision not null,
  usd double precision,
  source text,
  trade_time timestamptz not null,
  hash text,
  link text
);

create index if not exists top_prints_time_idx on top_prints (trade_time desc);
