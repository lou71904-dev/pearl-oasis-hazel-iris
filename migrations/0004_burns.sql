create table if not exists burns (
  tx text primary key,
  amount double precision not null,
  source text not null,
  burned_at timestamptz not null,
  hash text,
  link text
);

create index if not exists burns_time_idx on burns (burned_at desc);
