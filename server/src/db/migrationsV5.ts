import type { DatabaseSync } from 'node:sqlite';

const V54_BOARD_POST_COLUMNS: ReadonlyArray<readonly [string, string]> = [
  ['target_read_at', "TEXT NOT NULL DEFAULT ''"],
];

const V54_MATCH_REQUEST_COLUMNS: ReadonlyArray<readonly [string, string]> = [
  ['source_board_post_id', 'INTEGER DEFAULT NULL'],
  ['source_anonymous_alias', "TEXT NOT NULL DEFAULT ''"],
  ['is_anonymous_origin', 'INTEGER NOT NULL DEFAULT 0'],
  ['identity_unlocked', 'INTEGER NOT NULL DEFAULT 0'],
];

const V55_USER_COLUMNS: ReadonlyArray<readonly [string, string]> = [
  ['region', "TEXT NOT NULL DEFAULT ''"],
  ['note', "TEXT NOT NULL DEFAULT ''"],
];

/**
 * Idempotent V5.4 schema upgrades:
 * - board_posts.target_read_at + idx_board_posts_target (confession @mention alerts)
 * - match_requests anonymous origin privacy lock & matchmaker unlock columns
 */
export function runV54Migrations(db: DatabaseSync): void {
  const existingBoardCols = new Set(
    (db.prepare(`PRAGMA table_info(board_posts)`).all() as Array<{ name: string }>).map((r) =>
      String(r.name)
    )
  );
  for (const [colName, colDef] of V54_BOARD_POST_COLUMNS) {
    if (!existingBoardCols.has(colName)) {
      db.exec(`ALTER TABLE board_posts ADD COLUMN ${colName} ${colDef};`);
    }
  }
  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_board_posts_target
      ON board_posts(target_guest_code, status, target_read_at);
  `);

  const existingMrCols = new Set(
    (db.prepare(`PRAGMA table_info(match_requests)`).all() as Array<{ name: string }>).map((r) =>
      String(r.name)
    )
  );
  for (const [colName, colDef] of V54_MATCH_REQUEST_COLUMNS) {
    if (!existingMrCols.has(colName)) {
      db.exec(`ALTER TABLE match_requests ADD COLUMN ${colName} ${colDef};`);
    }
  }
}

/**
 * Idempotent V5.5 schema upgrades:
 * - users.region & users.note (matchmaker region & internal remarks)
 */
export function runV55Migrations(db: DatabaseSync): void {
  const existingUserCols = new Set(
    (db.prepare(`PRAGMA table_info(users)`).all() as Array<{ name: string }>).map((r) =>
      String(r.name)
    )
  );
  for (const [colName, colDef] of V55_USER_COLUMNS) {
    if (!existingUserCols.has(colName)) {
      db.exec(`ALTER TABLE users ADD COLUMN ${colName} ${colDef};`);
    }
  }
}
