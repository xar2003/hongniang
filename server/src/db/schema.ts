export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('admin', 'matchmaker')),
  display_name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  region TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  qr_code TEXT NOT NULL UNIQUE,
  is_active INTEGER NOT NULL DEFAULT 1,
  must_change_password INTEGER NOT NULL DEFAULT 0,
  form_config_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS system_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS attribution_fingerprints (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone_hash TEXT NOT NULL UNIQUE,
  id_card_hash TEXT DEFAULT '',
  phone_masked TEXT NOT NULL DEFAULT '',
  guest_name_hint TEXT NOT NULL DEFAULT '',
  owner_matchmaker_id INTEGER NOT NULL REFERENCES users(id),
  first_submission_at TEXT NOT NULL,
  locked_until TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_fingerprints_id_card_hash
  ON attribution_fingerprints(id_card_hash);
CREATE INDEX IF NOT EXISTS idx_fingerprints_owner
  ON attribution_fingerprints(owner_matchmaker_id);

CREATE TABLE IF NOT EXISTS submissions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  guest_code TEXT NOT NULL DEFAULT '',
  client_password_hash TEXT NOT NULL DEFAULT '',
  client_email TEXT NOT NULL DEFAULT '',
  soul_profile_json TEXT NOT NULL DEFAULT '{}',
  guest_display_mode TEXT NOT NULL DEFAULT 'surname',
  guest_honorific TEXT NOT NULL DEFAULT '',
  owner_matchmaker_id INTEGER NOT NULL REFERENCES users(id),
  source_matchmaker_id INTEGER NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'new' CHECK(status IN ('new','verified','matched','deal','settled','invalid')),
  is_collision INTEGER NOT NULL DEFAULT 0,
  collision_note TEXT NOT NULL DEFAULT '',
  locked_until TEXT NOT NULL,
  full_name TEXT NOT NULL,
  gender TEXT NOT NULL CHECK(gender IN ('male','female')),
  birth_year INTEGER,
  birth_date TEXT NOT NULL DEFAULT '',
  age INTEGER,
  phone_enc TEXT NOT NULL,
  phone_masked TEXT NOT NULL,
  phone_hash TEXT NOT NULL,
  wechat TEXT NOT NULL DEFAULT '',
  id_card_enc TEXT NOT NULL DEFAULT '',
  id_card_masked TEXT NOT NULL DEFAULT '',
  id_card_hash TEXT NOT NULL DEFAULT '',
  id_card_verified_format INTEGER NOT NULL DEFAULT 0,
  id_card_region TEXT NOT NULL DEFAULT '',
  height_cm INTEGER,
  weight_kg INTEGER,
  education TEXT NOT NULL DEFAULT '',
  occupation TEXT NOT NULL DEFAULT '',
  annual_income TEXT NOT NULL DEFAULT '',
  marital_status TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  housing_status TEXT NOT NULL DEFAULT '',
  car_status TEXT NOT NULL DEFAULT '',
  guest_public_visible INTEGER NOT NULL DEFAULT 0,
  is_featured INTEGER NOT NULL DEFAULT 0,
  is_paired INTEGER NOT NULL DEFAULT 0,
  paired_at TEXT NOT NULL DEFAULT '',
  paired_story_id INTEGER DEFAULT NULL,
  is_slimmed INTEGER NOT NULL DEFAULT 0,
  member_tier TEXT NOT NULL DEFAULT 'free',
  member_started_at TEXT NOT NULL DEFAULT '',
  member_expires_at TEXT NOT NULL DEFAULT '',
  member_quota_total INTEGER NOT NULL DEFAULT 0,
  member_quota_used INTEGER NOT NULL DEFAULT 0,
  member_meetup_total INTEGER NOT NULL DEFAULT 0,
  member_meetup_used INTEGER NOT NULL DEFAULT 0,
  member_note TEXT NOT NULL DEFAULT '',
  guest_nickname TEXT NOT NULL DEFAULT '',
  guest_tags_json TEXT NOT NULL DEFAULT '[]',
  next_follow_up_at TEXT NOT NULL DEFAULT '',
  deal_amount_fen INTEGER NOT NULL DEFAULT 0,
  commission_rate REAL NOT NULL DEFAULT 0,
  commission_amount_fen INTEGER NOT NULL DEFAULT 0,
  settled_at TEXT NOT NULL DEFAULT '',
  settlement_batch TEXT NOT NULL DEFAULT '',
  partner_expectation TEXT NOT NULL DEFAULT '',
  extra_answers_json TEXT NOT NULL DEFAULT '[]',
  matchmaker_note TEXT NOT NULL DEFAULT '',
  admin_note TEXT NOT NULL DEFAULT '',
  submit_ip TEXT NOT NULL DEFAULT '',
  last_ip TEXT NOT NULL DEFAULT '',
  ip_region TEXT NOT NULL DEFAULT '',
  last_active_at TEXT NOT NULL DEFAULT '',
  verified_badges_json TEXT NOT NULL DEFAULT '[]',
  board_banned_until TEXT NOT NULL DEFAULT '',
  board_ban_reason TEXT NOT NULL DEFAULT '',
  user_agent TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_submissions_owner ON submissions(owner_matchmaker_id);
CREATE INDEX IF NOT EXISTS idx_submissions_source ON submissions(source_matchmaker_id);
CREATE INDEX IF NOT EXISTS idx_submissions_status ON submissions(status);
CREATE INDEX IF NOT EXISTS idx_submissions_phone_hash ON submissions(phone_hash);
CREATE INDEX IF NOT EXISTS idx_submissions_id_card_hash ON submissions(id_card_hash);
CREATE INDEX IF NOT EXISTS idx_submissions_created_at ON submissions(created_at);
CREATE INDEX IF NOT EXISTS idx_submissions_collision ON submissions(is_collision);

CREATE TABLE IF NOT EXISTS submission_photos (
  id TEXT PRIMARY KEY,
  submission_id INTEGER REFERENCES submissions(id) ON DELETE CASCADE,
  upload_token TEXT,
  photo_type TEXT NOT NULL DEFAULT 'raw',
  orig_path TEXT NOT NULL,
  thumb_path TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  mime_type TEXT NOT NULL DEFAULT 'image/webp',
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_photos_submission_id ON submission_photos(submission_id);

CREATE TABLE IF NOT EXISTS submission_followups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  operator_user_id INTEGER NOT NULL REFERENCES users(id),
  category TEXT NOT NULL DEFAULT 'contact' CHECK(category IN ('contact','verify','match','meetup','deal','other')),
  content TEXT NOT NULL,
  next_follow_up_at TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_followups_submission ON submission_followups(submission_id, created_at DESC);

CREATE TABLE IF NOT EXISTS ownership_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id INTEGER REFERENCES submissions(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  from_matchmaker_id INTEGER REFERENCES users(id),
  to_matchmaker_id INTEGER REFERENCES users(id),
  operator_user_id INTEGER REFERENCES users(id),
  reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_ownership_logs_submission ON ownership_logs(submission_id);
CREATE INDEX IF NOT EXISTS idx_ownership_logs_created_at ON ownership_logs(created_at);
CREATE INDEX IF NOT EXISTS idx_ownership_logs_action_op_created ON ownership_logs(action, operator_user_id, created_at);

CREATE TABLE IF NOT EXISTS guest_likes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  from_submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  to_submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  UNIQUE(from_submission_id, to_submission_id)
);

CREATE INDEX IF NOT EXISTS idx_guest_likes_from ON guest_likes(from_submission_id);
CREATE INDEX IF NOT EXISTS idx_guest_likes_to ON guest_likes(to_submission_id);

CREATE TABLE IF NOT EXISTS match_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  from_submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  to_submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  handler_matchmaker_id INTEGER NOT NULL REFERENCES users(id),
  is_mutual INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','contacted','evaluating','agreed','meetup','completed','closed')),
  matchmaker_reply TEXT NOT NULL DEFAULT '',
  source_board_post_id INTEGER DEFAULT NULL,
  source_anonymous_alias TEXT NOT NULL DEFAULT '',
  is_anonymous_origin INTEGER NOT NULL DEFAULT 0,
  identity_unlocked INTEGER NOT NULL DEFAULT 0,
  is_deleted INTEGER NOT NULL DEFAULT 0,
  deleted_at TEXT NOT NULL DEFAULT '',
  deleted_by_user_id INTEGER DEFAULT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_match_requests_handler ON match_requests(handler_matchmaker_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_match_requests_from ON match_requests(from_submission_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_match_requests_to ON match_requests(to_submission_id);

CREATE TABLE IF NOT EXISTS profile_change_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  owner_matchmaker_id INTEGER NOT NULL REFERENCES users(id),
  payload_json TEXT NOT NULL DEFAULT '{}',
  uploaded_photo_ids_json TEXT NOT NULL DEFAULT '[]',
  client_note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
  review_note TEXT NOT NULL DEFAULT '',
  reviewed_by_user_id INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL,
  reviewed_at TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_profile_change_owner_status
  ON profile_change_requests(owner_matchmaker_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_profile_change_submission
  ON profile_change_requests(submission_id, created_at DESC);

CREATE TABLE IF NOT EXISTS match_request_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  match_request_id INTEGER NOT NULL REFERENCES match_requests(id) ON DELETE CASCADE,
  status TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  operator_user_id INTEGER REFERENCES users(id),
  operator_name TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_match_request_logs_req
  ON match_request_logs(match_request_id, created_at DESC, id DESC);

CREATE TABLE IF NOT EXISTS success_stories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  match_request_id INTEGER UNIQUE REFERENCES match_requests(id) ON DELETE SET NULL,
  source TEXT NOT NULL DEFAULT 'manual' CHECK(source IN ('auto', 'manual')),
  message TEXT NOT NULL,
  guest_a_label TEXT NOT NULL DEFAULT '',
  guest_b_label TEXT NOT NULL DEFAULT '',
  guest_a_submission_id INTEGER REFERENCES submissions(id) ON DELETE SET NULL,
  guest_b_submission_id INTEGER REFERENCES submissions(id) ON DELETE SET NULL,
  pair_key TEXT NOT NULL DEFAULT '',
  matchmaker_name TEXT NOT NULL DEFAULT '',
  celebrated_date TEXT NOT NULL DEFAULT '',
  is_visible INTEGER NOT NULL DEFAULT 1,
  is_pinned INTEGER NOT NULL DEFAULT 0,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_success_stories_visible
  ON success_stories(is_visible, is_pinned DESC, sort_order DESC, celebrated_date DESC, id DESC);

CREATE TABLE IF NOT EXISTS membership_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  prev_tier TEXT NOT NULL DEFAULT 'free',
  next_tier TEXT NOT NULL DEFAULT 'free',
  prev_expires_at TEXT NOT NULL DEFAULT '',
  next_expires_at TEXT NOT NULL DEFAULT '',
  delta_days INTEGER NOT NULL DEFAULT 0,
  delta_quota INTEGER NOT NULL DEFAULT 0,
  delta_meetup INTEGER NOT NULL DEFAULT 0,
  amount_fen INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  operator_user_id INTEGER REFERENCES users(id),
  operator_name TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_membership_logs_submission
  ON membership_logs(submission_id, created_at DESC);

CREATE TABLE IF NOT EXISTS board_posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id INTEGER REFERENCES submissions(id) ON DELETE SET NULL,
  category TEXT NOT NULL DEFAULT 'treehole' CHECK(category IN ('treehole','confession','topic','qa')),
  is_anonymous INTEGER NOT NULL DEFAULT 1,
  alias_name TEXT NOT NULL DEFAULT '',
  target_guest_code TEXT NOT NULL DEFAULT '',
  target_read_at TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL,
  ip_region TEXT NOT NULL DEFAULT '',
  like_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'published' CHECK(status IN ('published','hidden','deleted')),
  is_pinned INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_board_posts_feed
  ON board_posts(status, is_pinned DESC, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_board_posts_submission
  ON board_posts(submission_id, created_at DESC);

CREATE TABLE IF NOT EXISTS board_likes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL REFERENCES board_posts(id) ON DELETE CASCADE,
  submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  UNIQUE(post_id, submission_id)
);

CREATE INDEX IF NOT EXISTS idx_board_likes_post
  ON board_likes(post_id);

CREATE TABLE IF NOT EXISTS profile_views (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  viewer_submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  target_submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  view_count INTEGER NOT NULL DEFAULT 1,
  last_viewed_at TEXT NOT NULL,
  UNIQUE(viewer_submission_id, target_submission_id)
);

CREATE INDEX IF NOT EXISTS idx_profile_views_target
  ON profile_views(target_submission_id, last_viewed_at DESC);

CREATE TABLE IF NOT EXISTS user_blocks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  blocker_submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  blocked_submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  UNIQUE(blocker_submission_id, blocked_submission_id)
);

CREATE INDEX IF NOT EXISTS idx_user_blocks_blocker
  ON user_blocks(blocker_submission_id);
CREATE INDEX IF NOT EXISTS idx_user_blocks_blocked
  ON user_blocks(blocked_submission_id);

CREATE TABLE IF NOT EXISTS content_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  reporter_submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL CHECK(target_type IN ('submission','board_post')),
  target_submission_id INTEGER REFERENCES submissions(id) ON DELETE SET NULL,
  target_board_post_id INTEGER REFERENCES board_posts(id) ON DELETE SET NULL,
  reason TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','resolved','dismissed')),
  handle_note TEXT NOT NULL DEFAULT '',
  handled_by_user_id INTEGER REFERENCES users(id),
  created_at TEXT NOT NULL,
  handled_at TEXT NOT NULL DEFAULT ''
);

CREATE INDEX IF NOT EXISTS idx_content_reports_status
  ON content_reports(status, created_at DESC);

CREATE TABLE IF NOT EXISTS board_replies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  post_id INTEGER NOT NULL REFERENCES board_posts(id) ON DELETE CASCADE,
  submission_id INTEGER REFERENCES submissions(id) ON DELETE CASCADE,
  staff_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  is_anonymous INTEGER NOT NULL DEFAULT 1,
  alias_name TEXT NOT NULL DEFAULT '',
  reply_to_alias TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL,
  ip_region TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'published' CHECK(status IN ('published','hidden','deleted')),
  is_read_by_author INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_board_replies_post
  ON board_replies(post_id, status, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_board_replies_submission
  ON board_replies(submission_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_board_replies_unread
  ON board_replies(post_id, status, is_read_by_author);
`;
