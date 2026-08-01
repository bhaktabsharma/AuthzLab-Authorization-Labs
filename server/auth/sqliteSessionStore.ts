import session from "express-session";
import { sqlite } from "../db/client";

sqlite.exec(`
  CREATE TABLE IF NOT EXISTS sessions (
    sid TEXT PRIMARY KEY,
    sess TEXT NOT NULL,
    expires INTEGER
  )
`);

const selectStmt = sqlite.prepare("SELECT sess, expires FROM sessions WHERE sid = ?");
const upsertStmt = sqlite.prepare(`
  INSERT INTO sessions (sid, sess, expires) VALUES (?, ?, ?)
  ON CONFLICT(sid) DO UPDATE SET sess = excluded.sess, expires = excluded.expires
`);
const deleteStmt = sqlite.prepare("DELETE FROM sessions WHERE sid = ?");

const DEFAULT_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

/**
 * Session store for a single-file, offline lab: sessions live in the same
 * SQLite database as everything else, no second native driver required.
 */
export class SqliteSessionStore extends session.Store {
  get(sid: string, callback: (err: unknown, session?: session.SessionData | null) => void) {
    try {
      const row = selectStmt.get(sid) as { sess: string; expires: number } | undefined;
      if (!row) return callback(null, null);
      if (row.expires && row.expires < Date.now()) {
        deleteStmt.run(sid);
        return callback(null, null);
      }
      callback(null, JSON.parse(row.sess));
    } catch (err) {
      callback(err);
    }
  }

  set(sid: string, sessionData: session.SessionData, callback?: (err?: unknown) => void) {
    try {
      const expiresAt = sessionData.cookie?.expires
        ? new Date(sessionData.cookie.expires as unknown as string).getTime()
        : Date.now() + DEFAULT_TTL_MS;
      upsertStmt.run(sid, JSON.stringify(sessionData), expiresAt);
      callback?.();
    } catch (err) {
      callback?.(err);
    }
  }

  destroy(sid: string, callback?: (err?: unknown) => void) {
    try {
      deleteStmt.run(sid);
      callback?.();
    } catch (err) {
      callback?.(err);
    }
  }

  touch(sid: string, sessionData: session.SessionData, callback?: (err?: unknown) => void) {
    this.set(sid, sessionData, callback);
  }
}
