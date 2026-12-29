create table if not exists rally_scores (
  id serial primary key,
  user_id text,
  name text not null,
  track_id text not null,
  play_mode text not null,
  time_sec real not null default 0,
  coins integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists rally_scores_board on rally_scores (track_id, play_mode, time_sec);
create index if not exists rally_scores_coins on rally_scores (track_id, play_mode, coins desc);
