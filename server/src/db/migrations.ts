import type { DatabaseSync } from 'node:sqlite';
import { runV54Migrations, runV55Migrations } from './migrationsV5.js';
import { DEFAULT_ORG_NAME, LEGACY_DEFAULT_ORG_NAME } from './settings.js';
import { generateUniqueGuestCode, withTransaction } from './tx.js';

const V11_SUBMISSION_COLUMNS: ReadonlyArray<readonly [string, string]> = [
  ['housing_status', "TEXT NOT NULL DEFAULT ''"],
  ['car_status', "TEXT NOT NULL DEFAULT ''"],
  ['guest_public_visible', 'INTEGER NOT NULL DEFAULT 0'],
  ['guest_nickname', "TEXT NOT NULL DEFAULT ''"],
  ['guest_tags_json', "TEXT NOT NULL DEFAULT '[]'"],
  ['next_follow_up_at', "TEXT NOT NULL DEFAULT ''"],
  ['deal_amount_fen', 'INTEGER NOT NULL DEFAULT 0'],
  ['commission_rate', 'REAL NOT NULL DEFAULT 0'],
  ['commission_amount_fen', 'INTEGER NOT NULL DEFAULT 0'],
  ['settled_at', "TEXT NOT NULL DEFAULT ''"],
  ['settlement_batch', "TEXT NOT NULL DEFAULT ''"],
];

const V20_SUBMISSION_COLUMNS: ReadonlyArray<readonly [string, string]> = [
  ['guest_code', "TEXT NOT NULL DEFAULT ''"],
  ['client_password_hash', "TEXT NOT NULL DEFAULT ''"],
  ['client_email', "TEXT NOT NULL DEFAULT ''"],
  ['soul_profile_json', "TEXT NOT NULL DEFAULT '{}'"],
  ['guest_display_mode', "TEXT NOT NULL DEFAULT 'surname'"],
  ['guest_honorific', "TEXT NOT NULL DEFAULT ''"],
];

const V22_SUBMISSION_COLUMNS: ReadonlyArray<readonly [string, string]> = [
  ['is_featured', 'INTEGER NOT NULL DEFAULT 0'],
];

const V24_SUBMISSION_COLUMNS: ReadonlyArray<readonly [string, string]> = [
  ['is_paired', 'INTEGER NOT NULL DEFAULT 0'],
  ['paired_at', "TEXT NOT NULL DEFAULT ''"],
  ['paired_story_id', 'INTEGER DEFAULT NULL'],
];

const V30_SUBMISSION_COLUMNS: ReadonlyArray<readonly [string, string]> = [
  ['is_slimmed', 'INTEGER NOT NULL DEFAULT 0'],
];

const V40_SUBMISSION_COLUMNS: ReadonlyArray<readonly [string, string]> = [
  ['member_tier', "TEXT NOT NULL DEFAULT 'free'"],
  ['member_started_at', "TEXT NOT NULL DEFAULT ''"],
  ['member_expires_at', "TEXT NOT NULL DEFAULT ''"],
  ['member_quota_total', 'INTEGER NOT NULL DEFAULT 0'],
  ['member_quota_used', 'INTEGER NOT NULL DEFAULT 0'],
  ['member_note', "TEXT NOT NULL DEFAULT ''"],
];

const V42_SUBMISSION_COLUMNS: ReadonlyArray<readonly [string, string]> = [
  ['member_meetup_total', 'INTEGER NOT NULL DEFAULT 0'],
  ['member_meetup_used', 'INTEGER NOT NULL DEFAULT 0'],
];

const V42_MEMBERSHIP_LOG_COLUMNS: ReadonlyArray<readonly [string, string]> = [
  ['delta_meetup', 'INTEGER NOT NULL DEFAULT 0'],
];

const V50_SUBMISSION_COLUMNS: ReadonlyArray<readonly [string, string]> = [
  ['last_ip', "TEXT NOT NULL DEFAULT ''"],
  ['ip_region', "TEXT NOT NULL DEFAULT ''"],
];

const V51_SUBMISSION_COLUMNS: ReadonlyArray<readonly [string, string]> = [
  ['last_active_at', "TEXT NOT NULL DEFAULT ''"],
  ['verified_badges_json', "TEXT NOT NULL DEFAULT '[]'"],
];

const V52_SUBMISSION_COLUMNS: ReadonlyArray<readonly [string, string]> = [
  ['board_banned_until', "TEXT NOT NULL DEFAULT ''"],
  ['board_ban_reason', "TEXT NOT NULL DEFAULT ''"],
];

const V30_MATCH_REQUEST_COLUMNS: ReadonlyArray<readonly [string, string]> = [
  ['is_deleted', 'INTEGER NOT NULL DEFAULT 0'],
  ['deleted_at', "TEXT NOT NULL DEFAULT ''"],
  ['deleted_by_user_id', 'INTEGER DEFAULT NULL'],
];

const V241_SUCCESS_STORY_COLUMNS: ReadonlyArray<readonly [string, string]> = [
  ['guest_a_submission_id', 'INTEGER REFERENCES submissions(id) ON DELETE SET NULL'],
  ['guest_b_submission_id', 'INTEGER REFERENCES submissions(id) ON DELETE SET NULL'],
  ['pair_key', "TEXT NOT NULL DEFAULT ''"],
];

const V20_PHOTO_COLUMNS: ReadonlyArray<readonly [string, string]> = [
  ['photo_type', "TEXT NOT NULL DEFAULT 'raw'"],
];

const V531_FINGERPRINT_COLUMNS: ReadonlyArray<readonly [string, string]> = [
  ['phone_masked', "TEXT NOT NULL DEFAULT ''"],
  ['guest_name_hint', "TEXT NOT NULL DEFAULT ''"],
];

/**
 * Idempotent production migration runner for existing SQLite databases (v1.0 -> v1.1 -> v1.2 -> v2.0 -> v2.2 -> v2.3 -> v2.4 -> v3.0).
 * Safe to invoke on every startup without losing any existing rows or custom settings.
 */
export function runMigrations(db: DatabaseSync): void {
  const existingCols = new Set(
    (
      db.prepare(`PRAGMA table_info(submissions)`).all() as Array<{ name: string }>
    ).map((r) => String(r.name))
  );

  for (const [colName, colDef] of [
    ...V11_SUBMISSION_COLUMNS,
    ...V20_SUBMISSION_COLUMNS,
    ...V22_SUBMISSION_COLUMNS,
    ...V24_SUBMISSION_COLUMNS,
    ...V30_SUBMISSION_COLUMNS,
    ...V40_SUBMISSION_COLUMNS,
    ...V42_SUBMISSION_COLUMNS,
    ...V50_SUBMISSION_COLUMNS,
    ...V51_SUBMISSION_COLUMNS,
    ...V52_SUBMISSION_COLUMNS,
  ]) {
    if (!existingCols.has(colName)) {
      db.exec(`ALTER TABLE submissions ADD COLUMN ${colName} ${colDef};`);
    }
  }

  const existingPhotoCols = new Set(
    (
      db.prepare(`PRAGMA table_info(submission_photos)`).all() as Array<{ name: string }>
    ).map((r) => String(r.name))
  );

  for (const [colName, colDef] of V20_PHOTO_COLUMNS) {
    if (!existingPhotoCols.has(colName)) {
      db.exec(`ALTER TABLE submission_photos ADD COLUMN ${colName} ${colDef};`);
    }
  }

  // Backfill unique FC-XXXXXX guest_code for all existing rows BEFORE creating unique index
  const missingCodeRows = db
    .prepare(`SELECT id FROM submissions WHERE guest_code IS NULL OR TRIM(guest_code) = ''`)
    .all() as Array<{ id: number }>;

  if (missingCodeRows.length > 0) {
    const updateCodeStmt = db.prepare(`UPDATE submissions SET guest_code = ? WHERE id = ?`);
    withTransaction(db, () => {
      for (const r of missingCodeRows) {
        const uniqueCode = generateUniqueGuestCode(db);
        updateCodeStmt.run(uniqueCode, Number(r.id));
      }
    });
  }

  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_submissions_guest_code
      ON submissions(guest_code);
    CREATE INDEX IF NOT EXISTS idx_submissions_public_visible
      ON submissions(guest_public_visible, status);
    CREATE INDEX IF NOT EXISTS idx_submissions_public_featured
      ON submissions(guest_public_visible, is_featured DESC, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_photos_submission_type
      ON submission_photos(submission_id, photo_type);

    CREATE TABLE IF NOT EXISTS submission_followups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
      operator_user_id INTEGER NOT NULL REFERENCES users(id),
      category TEXT NOT NULL DEFAULT 'contact' CHECK(category IN ('contact','verify','match','meetup','deal','other')),
      content TEXT NOT NULL,
      next_follow_up_at TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_followups_submission
      ON submission_followups(submission_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_ownership_logs_action_op_created
      ON ownership_logs(action, operator_user_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_submissions_next_followup
      ON submissions(next_follow_up_at);

    CREATE TABLE IF NOT EXISTS guest_likes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      from_submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
      to_submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      UNIQUE(from_submission_id, to_submission_id)
    );
    CREATE INDEX IF NOT EXISTS idx_guest_likes_from
      ON guest_likes(from_submission_id);
    CREATE INDEX IF NOT EXISTS idx_guest_likes_to
      ON guest_likes(to_submission_id);

    CREATE TABLE IF NOT EXISTS match_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      from_submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
      to_submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
      handler_matchmaker_id INTEGER NOT NULL REFERENCES users(id),
      is_mutual INTEGER NOT NULL DEFAULT 0,
      note TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','contacted','evaluating','agreed','meetup','completed','closed')),
      matchmaker_reply TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_match_requests_handler
      ON match_requests(handler_matchmaker_id, status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_match_requests_from
      ON match_requests(from_submission_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_match_requests_to
      ON match_requests(to_submission_id);
  `);

  // V2.3: Rebuild pre-existing 4-status match_requests table to 7-status CHECK constraint without losing rows
  const mrSchemaRow = db
    .prepare(`SELECT sql FROM sqlite_master WHERE type='table' AND name='match_requests'`)
    .get() as { sql: string | null } | undefined;

  if (mrSchemaRow?.sql && !mrSchemaRow.sql.includes("'evaluating'")) {
    const fkRow = db.prepare(`PRAGMA foreign_keys`).get() as { foreign_keys: number } | undefined;
    const fkWasOn = Number(fkRow?.foreign_keys ?? 1) === 1;
    db.exec('PRAGMA foreign_keys = OFF;');
    try {
      withTransaction(db, () => {
        db.exec(`
          DROP TABLE IF EXISTS match_requests_v23;
          CREATE TABLE match_requests_v23 (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            from_submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
            to_submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
            handler_matchmaker_id INTEGER NOT NULL REFERENCES users(id),
            is_mutual INTEGER NOT NULL DEFAULT 0,
            note TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','contacted','evaluating','agreed','meetup','completed','closed')),
            matchmaker_reply TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );
          INSERT INTO match_requests_v23 (
            id, from_submission_id, to_submission_id, handler_matchmaker_id,
            is_mutual, note, status, matchmaker_reply, created_at, updated_at
          )
          SELECT
            id, from_submission_id, to_submission_id, handler_matchmaker_id,
            is_mutual, note, status, matchmaker_reply, created_at, updated_at
          FROM match_requests;
          DROP TABLE match_requests;
          ALTER TABLE match_requests_v23 RENAME TO match_requests;
          CREATE INDEX IF NOT EXISTS idx_match_requests_handler
            ON match_requests(handler_matchmaker_id, status, created_at DESC);
          CREATE INDEX IF NOT EXISTS idx_match_requests_from
            ON match_requests(from_submission_id, created_at DESC);
          CREATE INDEX IF NOT EXISTS idx_match_requests_to
            ON match_requests(to_submission_id);
        `);
      });
    } finally {
      if (fkWasOn) {
        db.exec('PRAGMA foreign_keys = ON;');
      }
    }
  }

  // V2.3: Ensure match_request_logs & success_stories tables and indexes exist
  db.exec(`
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
  `);

  // V2.4.1: Add unified couple columns on pre-existing success_stories tables & safely backfill pair_key
  const existingStoryCols = new Set(
    (
      db.prepare(`PRAGMA table_info(success_stories)`).all() as Array<{ name: string }>
    ).map((r) => String(r.name))
  );
  for (const [colName, colDef] of V241_SUCCESS_STORY_COLUMNS) {
    if (!existingStoryCols.has(colName)) {
      db.exec(`ALTER TABLE success_stories ADD COLUMN ${colName} ${colDef};`);
    }
  }

  // Deduplicate any pre-existing non-empty pair_key values (keep latest id) and backfill from match_requests
  const allStoriesForKeyCheck = db
    .prepare(
      `SELECT
         ss.id,
         ss.match_request_id,
         ss.guest_a_submission_id,
         ss.guest_b_submission_id,
         ss.pair_key,
         mr.from_submission_id AS mr_from_id,
         mr.to_submission_id AS mr_to_id
       FROM success_stories ss
       LEFT JOIN match_requests mr ON mr.id = ss.match_request_id
       ORDER BY ss.id DESC`
    )
    .all() as Array<{
    id: number;
    match_request_id: number | null;
    guest_a_submission_id: number | null;
    guest_b_submission_id: number | null;
    pair_key: string;
    mr_from_id: number | null;
    mr_to_id: number | null;
  }>;

  const seenPairKeys = new Set<string>();
  const storyUpdates: Array<{
    id: number;
    guestA: number | null;
    guestB: number | null;
    pairKey: string;
  }> = [];

  for (const row of allStoriesForKeyCheck) {
    const curKey = String(row.pair_key ?? '').trim();
    const curA =
      row.guest_a_submission_id !== null && row.guest_a_submission_id !== undefined
        ? Number(row.guest_a_submission_id)
        : null;
    const curB =
      row.guest_b_submission_id !== null && row.guest_b_submission_id !== undefined
        ? Number(row.guest_b_submission_id)
        : null;

    let nextA = curA;
    let nextB = curB;
    let nextKey = curKey;

    if (
      row.match_request_id !== null &&
      row.mr_from_id !== null &&
      row.mr_to_id !== null &&
      (curKey === '' || curA === null || curB === null)
    ) {
      const a = Number(row.mr_from_id);
      const b = Number(row.mr_to_id);
      nextA = curA ?? a;
      nextB = curB ?? b;
      nextKey = `${Math.min(a, b)}:${Math.max(a, b)}`;
    }

    if (nextKey !== '') {
      if (seenPairKeys.has(nextKey)) {
        // Duplicate couple already exists (newer row kept); clear pair_key on older duplicate so unique index succeeds
        nextKey = '';
      } else {
        seenPairKeys.add(nextKey);
      }
    }

    if (nextA !== curA || nextB !== curB || nextKey !== curKey) {
      storyUpdates.push({
        id: Number(row.id),
        guestA: nextA,
        guestB: nextB,
        pairKey: nextKey,
      });
    }
  }

  if (storyUpdates.length > 0) {
    const updateStoryStmt = db.prepare(
      `UPDATE success_stories
       SET guest_a_submission_id = ?, guest_b_submission_id = ?, pair_key = ?
       WHERE id = ?`
    );
    withTransaction(db, () => {
      for (const u of storyUpdates) {
        updateStoryStmt.run(u.guestA, u.guestB, u.pairKey, u.id);
      }
    });
  }

  // Backfill submissions.paired_story_id for pre-existing paired rows linked to a backfilled story
  const unlinkedPairedSubs = db
    .prepare(
      `SELECT id FROM submissions WHERE is_paired = 1 AND paired_story_id IS NULL`
    )
    .all() as Array<{ id: number }>;

  if (unlinkedPairedSubs.length > 0) {
    const findStoryStmt = db.prepare(
      `SELECT id
       FROM success_stories
       WHERE guest_a_submission_id = ? OR guest_b_submission_id = ?
       ORDER BY CASE WHEN pair_key != '' THEN 0 ELSE 1 END, id DESC
       LIMIT 1`
    );
    const linkSubStmt = db.prepare(
      `UPDATE submissions SET paired_story_id = ? WHERE id = ?`
    );
    withTransaction(db, () => {
      for (const s of unlinkedPairedSubs) {
        const sid = Number(s.id);
        const match = findStoryStmt.get(sid, sid) as { id: number } | undefined;
        if (match) {
          linkSubStmt.run(Number(match.id), sid);
        }
      }
    });
  }

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_success_stories_guests
      ON success_stories(guest_a_submission_id, guest_b_submission_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_success_stories_unique_pair_key
      ON success_stories(pair_key) WHERE pair_key != '';
  `);

  // V3.0: Soft-delete columns on match_requests & profile_change_requests review queue table
  const existingMrCols = new Set(
    (
      db.prepare(`PRAGMA table_info(match_requests)`).all() as Array<{ name: string }>
    ).map((r) => String(r.name))
  );
  for (const [colName, colDef] of V30_MATCH_REQUEST_COLUMNS) {
    if (!existingMrCols.has(colName)) {
      db.exec(`ALTER TABLE match_requests ADD COLUMN ${colName} ${colDef};`);
    }
  }

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_match_requests_deleted
      ON match_requests(is_deleted, handler_matchmaker_id, status);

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
    CREATE INDEX IF NOT EXISTS idx_submissions_member_tier_expires
      ON submissions(member_tier, member_expires_at);
  `);

  // V4.2: Add delta_meetup column on pre-existing membership_logs tables
  const existingMemLogCols = new Set(
    (
      db.prepare(`PRAGMA table_info(membership_logs)`).all() as Array<{ name: string }>
    ).map((r) => String(r.name))
  );
  for (const [colName, colDef] of V42_MEMBERSHIP_LOG_COLUMNS) {
    if (!existingMemLogCols.has(colName)) {
      db.exec(`ALTER TABLE membership_logs ADD COLUMN ${colName} ${colDef};`);
    }
  }

  // V5.0: Anonymous fate treehole / message board tables & indexes
  db.exec(`
    CREATE TABLE IF NOT EXISTS board_posts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      submission_id INTEGER REFERENCES submissions(id) ON DELETE SET NULL,
      category TEXT NOT NULL DEFAULT 'treehole' CHECK(category IN ('treehole','confession','topic','qa')),
      is_anonymous INTEGER NOT NULL DEFAULT 1,
      alias_name TEXT NOT NULL DEFAULT '',
      target_guest_code TEXT NOT NULL DEFAULT '',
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
  `);

  // V5.1: Profile visitors, mutual blocks, and content risk reports
  db.exec(`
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
    CREATE INDEX IF NOT EXISTS idx_board_replies_post ON board_replies(post_id, status, created_at ASC);
    CREATE INDEX IF NOT EXISTS idx_board_replies_submission ON board_replies(submission_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_board_replies_unread ON board_replies(post_id, status, is_read_by_author);
  `);

  // V2.3: Backfill initial progress log for any existing match_requests with 0 log rows
  const requestsWithoutLogs = db
    .prepare(
      `SELECT
         mr.id,
         mr.status,
         mr.matchmaker_reply,
         mr.handler_matchmaker_id,
         mr.created_at,
         mr.updated_at,
         u.display_name AS handler_display_name
       FROM match_requests mr
       LEFT JOIN users u ON u.id = mr.handler_matchmaker_id
       WHERE NOT EXISTS (
         SELECT 1 FROM match_request_logs l WHERE l.match_request_id = mr.id
       )`
    )
    .all() as Array<{
    id: number;
    status: string;
    matchmaker_reply: string;
    handler_matchmaker_id: number;
    created_at: string;
    updated_at: string;
    handler_display_name: string | null;
  }>;

  if (requestsWithoutLogs.length > 0) {
    const insertBackfillLog = db.prepare(
      `INSERT INTO match_request_logs (
         match_request_id, status, note, operator_user_id, operator_name, created_at
       ) VALUES (?, ?, ?, ?, ?, ?)`
    );
    withTransaction(db, () => {
      for (const mr of requestsWithoutLogs) {
        const reply = String(mr.matchmaker_reply ?? '').trim();
        const isUnprocessedPending = mr.status === 'pending' && !reply;
        const noteText = reply || '牵线申请已创建';
        const opId = isUnprocessedPending ? null : Number(mr.handler_matchmaker_id);
        const opName = isUnprocessedPending
          ? '嘉宾申请'
          : String(mr.handler_display_name ?? '').trim() || '专属红娘';
        const logAt = String(mr.updated_at || mr.created_at || new Date().toISOString());
        insertBackfillLog.run(Number(mr.id), String(mr.status), noteText, opId, opName, logAt);
      }
    });
  }

  // V5.3.1: Idempotent attribution_fingerprints display hints + backfill from submissions
  const existingFpCols = new Set(
    (db.prepare(`PRAGMA table_info(attribution_fingerprints)`).all() as Array<{ name: string }>).map(
      (r) => String(r.name)
    )
  );
  for (const [colName, colDef] of V531_FINGERPRINT_COLUMNS) {
    if (!existingFpCols.has(colName)) {
      db.exec(`ALTER TABLE attribution_fingerprints ADD COLUMN ${colName} ${colDef};`);
    }
  }
  db.exec(`
    UPDATE attribution_fingerprints
    SET phone_masked = COALESCE(NULLIF(phone_masked, ''), (SELECT s.phone_masked FROM submissions s WHERE s.phone_hash = attribution_fingerprints.phone_hash OR (COALESCE(attribution_fingerprints.id_card_hash, '') != '' AND s.id_card_hash = attribution_fingerprints.id_card_hash) ORDER BY s.id DESC LIMIT 1), ''),
        guest_name_hint = COALESCE(NULLIF(guest_name_hint, ''), (SELECT SUBSTR(s.full_name, 1, 12) FROM submissions s WHERE s.phone_hash = attribution_fingerprints.phone_hash OR (COALESCE(attribution_fingerprints.id_card_hash, '') != '' AND s.id_card_hash = attribution_fingerprints.id_card_hash) ORDER BY s.id DESC LIMIT 1), '')
    WHERE phone_masked = '' OR guest_name_hint = '';
  `);

  // V5.4 & V5.5: Board confession target_read_at, anonymous match lock, matchmaker region & note
  runV54Migrations(db);
  runV55Migrations(db);

  // One-time seamless branding update: migrate untouched legacy default org name only
  const now = new Date().toISOString();
  db.prepare(
    `UPDATE system_settings
     SET value = ?, updated_at = ?
     WHERE key = 'org_name' AND value = ?`
  ).run(DEFAULT_ORG_NAME, now, LEGACY_DEFAULT_ORG_NAME);
}
