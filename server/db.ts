import Database from 'better-sqlite3';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import {
  DEFAULT_ACHIEVEMENT_TEMPLATES,
  DEFAULT_THRESHOLDS,
  DEFAULT_VIOLATION_TEMPLATES,
  classifyScore,
} from './catalog';
import type { ClassificationThreshold } from '../src/types';

const dataDir = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'fpt_vinh_scoreboard.db');
export const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(':');
  if (!salt || !hash) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const hashBuf = Buffer.from(hash, 'hex');
  if (derived.length !== hashBuf.length) return false;
  return crypto.timingSafeEqual(derived, hashBuf);
}

export function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 14)}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function initSchema(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      user_id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      unit TEXT NOT NULL DEFAULT 'Trường TH, THCS và THPT FPT Vinh',
      requested_class_name TEXT NOT NULL DEFAULT '',
      school_year TEXT NOT NULL DEFAULT '2026-2027',
      role TEXT NOT NULL CHECK (role IN ('admin', 'gvcn')),
      account_status TEXT NOT NULL CHECK (account_status IN ('pending', 'active', 'rejected', 'locked', 'inactive')),
      rejection_reason TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      device_label TEXT NOT NULL DEFAULT 'Web Browser',
      created_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      reset_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      recovery_code_hash TEXT NOT NULL,
      created_by TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS classes (
      class_id TEXT PRIMARY KEY,
      class_name TEXT NOT NULL,
      school_year TEXT NOT NULL DEFAULT '2026-2027',
      homeroom_teacher_id TEXT,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
      thresholds_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (homeroom_teacher_id) REFERENCES users(user_id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS students (
      student_id TEXT PRIMARY KEY,
      student_code TEXT NOT NULL,
      full_name TEXT NOT NULL,
      class_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'transferred', 'dropped')),
      note TEXT,
      created_at TEXT NOT NULL,
      UNIQUE (class_id, student_code),
      FOREIGN KEY (class_id) REFERENCES classes(class_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS scoring_categories (
      category_id TEXT PRIMARY KEY,
      class_id TEXT NOT NULL,
      category_name TEXT NOT NULL,
      category_type TEXT NOT NULL CHECK (category_type IN ('violation', 'achievement')),
      group_name TEXT NOT NULL,
      point_value INTEGER NOT NULL CHECK (point_value >= 0),
      scope TEXT NOT NULL CHECK (scope IN ('individual', 'group', 'both')),
      competition_level TEXT,
      award_level TEXT,
      source_type TEXT NOT NULL DEFAULT 'default' CHECK (source_type IN ('default', 'custom')),
      is_customized INTEGER NOT NULL DEFAULT 0,
      original_name TEXT,
      original_point_value INTEGER,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (class_id) REFERENCES classes(class_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS four_week_cycles (
      cycle_id TEXT PRIMARY KEY,
      teacher_id TEXT NOT NULL,
      class_id TEXT NOT NULL,
      cycle_number INTEGER NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT,
      cycle_status TEXT NOT NULL DEFAULT 'in_progress' CHECK (cycle_status IN ('in_progress', 'ready_for_cleanup', 'cleaned')),
      reminder_sent_at TEXT,
      confirmed_at TEXT,
      deleted_at TEXT,
      FOREIGN KEY (class_id) REFERENCES classes(class_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS weekly_periods (
      week_id TEXT PRIMARY KEY,
      class_id TEXT NOT NULL,
      week_number INTEGER NOT NULL,
      start_date TEXT NOT NULL,
      end_date TEXT NOT NULL,
      cycle_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending_summary', 'locked')),
      locked_at TEXT,
      locked_by TEXT,
      FOREIGN KEY (class_id) REFERENCES classes(class_id) ON DELETE CASCADE,
      FOREIGN KEY (cycle_id) REFERENCES four_week_cycles(cycle_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS scoring_events (
      event_id TEXT PRIMARY KEY,
      class_id TEXT NOT NULL,
      week_id TEXT NOT NULL,
      category_id TEXT NOT NULL,
      category_name_snapshot TEXT NOT NULL,
      group_name_snapshot TEXT NOT NULL,
      event_type TEXT NOT NULL CHECK (event_type IN ('violation', 'achievement')),
      scope TEXT NOT NULL CHECK (scope IN ('individual', 'group')),
      event_date TEXT NOT NULL,
      event_time TEXT NOT NULL DEFAULT '07:30',
      competition_name TEXT,
      competition_level TEXT,
      award_level TEXT,
      description TEXT,
      evidence_note TEXT,
      point_value_snapshot INTEGER NOT NULL,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'cancelled')),
      cancelled_reason TEXT,
      FOREIGN KEY (class_id) REFERENCES classes(class_id) ON DELETE CASCADE,
      FOREIGN KEY (week_id) REFERENCES weekly_periods(week_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS event_students (
      id TEXT PRIMARY KEY,
      event_id TEXT NOT NULL,
      student_id TEXT NOT NULL,
      applied_point INTEGER NOT NULL,
      note TEXT,
      FOREIGN KEY (event_id) REFERENCES scoring_events(event_id) ON DELETE CASCADE,
      FOREIGN KEY (student_id) REFERENCES students(student_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS weekly_results (
      result_id TEXT PRIMARY KEY,
      student_id TEXT NOT NULL,
      week_id TEXT NOT NULL,
      class_id TEXT NOT NULL,
      starting_score INTEGER NOT NULL DEFAULT 100,
      total_deduction INTEGER NOT NULL DEFAULT 0,
      total_bonus INTEGER NOT NULL DEFAULT 0,
      final_score INTEGER NOT NULL DEFAULT 100,
      classification TEXT NOT NULL,
      teacher_comment TEXT NOT NULL DEFAULT '',
      comment_approved INTEGER NOT NULL DEFAULT 0,
      locked_at TEXT,
      UNIQUE (student_id, week_id),
      FOREIGN KEY (student_id) REFERENCES students(student_id) ON DELETE CASCADE,
      FOREIGN KEY (week_id) REFERENCES weekly_periods(week_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS cycle_summary_reports (
      report_id TEXT PRIMARY KEY,
      cycle_id TEXT NOT NULL,
      cycle_number INTEGER NOT NULL,
      class_id TEXT NOT NULL,
      student_id TEXT NOT NULL,
      student_code TEXT NOT NULL,
      student_name TEXT NOT NULL,
      weekly_scores_json TEXT NOT NULL,
      total_bonus INTEGER NOT NULL,
      total_deduction INTEGER NOT NULL,
      average_score REAL NOT NULL,
      approved_comments TEXT NOT NULL,
      report_created_at TEXT NOT NULL,
      UNIQUE (cycle_id, student_id),
      FOREIGN KEY (cycle_id) REFERENCES four_week_cycles(cycle_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      log_id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      user_name TEXT NOT NULL,
      user_role TEXT NOT NULL,
      action TEXT NOT NULL,
      object_type TEXT NOT NULL,
      object_id TEXT NOT NULL,
      reason TEXT,
      timestamp TEXT NOT NULL
    );
  `);
}

export function logAudit(params: {
  userId: string;
  userName: string;
  userRole: string;
  action: string;
  objectType: string;
  objectId: string;
  reason?: string | null;
}): void {
  db.prepare(`
    INSERT INTO audit_logs (log_id, user_id, user_name, user_role, action, object_type, object_id, reason, timestamp)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    generateId('log'),
    params.userId,
    params.userName,
    params.userRole,
    params.action,
    params.objectType,
    params.objectId,
    params.reason ?? null,
    nowIso()
  );
}

export function getClassThresholds(classId: string): ClassificationThreshold[] {
  const row = db.prepare('SELECT thresholds_json FROM classes WHERE class_id = ?').get(classId) as
    | { thresholds_json: string }
    | undefined;
  if (!row) return DEFAULT_THRESHOLDS;
  try {
    return JSON.parse(row.thresholds_json) as ClassificationThreshold[];
  } catch {
    return DEFAULT_THRESHOLDS;
  }
}

export function initClassScoringCatalog(classId: string): void {
  const existingCount = db
    .prepare('SELECT COUNT(*) as cnt FROM scoring_categories WHERE class_id = ?')
    .get(classId) as { cnt: number };
  if (existingCount.cnt > 0) return;

  const insertStmt = db.prepare(`
    INSERT INTO scoring_categories (
      category_id, class_id, category_name, category_type, group_name, point_value,
      scope, competition_level, award_level, source_type, is_customized,
      original_name, original_point_value, is_active, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'default', 0, ?, ?, 1, ?, ?)
  `);

  const now = nowIso();
  const templates = [...DEFAULT_VIOLATION_TEMPLATES, ...DEFAULT_ACHIEVEMENT_TEMPLATES];
  for (const t of templates) {
    insertStmt.run(
      generateId('cat'),
      classId,
      t.category_name,
      t.category_type,
      t.group_name,
      t.point_value,
      t.scope,
      t.competition_level ?? null,
      t.award_level ?? null,
      t.category_name,
      t.point_value,
      now,
      now
    );
  }
}

export function ensureInitialCycleAndWeekForClass(classId: string, teacherId: string): void {
  const existingWeek = db
    .prepare('SELECT COUNT(*) as cnt FROM weekly_periods WHERE class_id = ?')
    .get(classId) as { cnt: number };
  if (existingWeek.cnt > 0) return;

  const cycleId = generateId('cyc');
  const start = new Date();
  const startStr = start.toISOString().slice(0, 10);
  const end = new Date(start.getTime() + 6 * 86400000);
  const endStr = end.toISOString().slice(0, 10);

  db.prepare(`
    INSERT INTO four_week_cycles (cycle_id, teacher_id, class_id, cycle_number, start_date, cycle_status)
    VALUES (?, ?, ?, 1, ?, 'in_progress')
  `).run(cycleId, teacherId, classId, startStr);

  const weekId = generateId('wk');
  db.prepare(`
    INSERT INTO weekly_periods (week_id, class_id, week_number, start_date, end_date, cycle_id, status)
    VALUES (?, ?, 1, ?, ?, ?, 'active')
  `).run(weekId, classId, startStr, endStr, cycleId);

  recomputeWeekResults(classId, weekId);
}

export function recomputeWeekResults(classId: string, weekId: string): void {
  const weekRow = db
    .prepare('SELECT status, locked_at FROM weekly_periods WHERE week_id = ? AND class_id = ?')
    .get(weekId, classId) as { status: string; locked_at: string | null } | undefined;
  if (!weekRow) return;

  // Do not overwrite locked historical snapshots unless explicitly unlocked/re-locked
  const thresholds = getClassThresholds(classId);
  const students = db
    .prepare('SELECT student_id, status FROM students WHERE class_id = ?')
    .all(classId) as Array<{ student_id: string; status: string }>;

  const totalsRows = db
    .prepare(`
      SELECT
        es.student_id,
        SUM(CASE WHEN se.event_type = 'violation' THEN es.applied_point ELSE 0 END) AS total_deduction,
        SUM(CASE WHEN se.event_type = 'achievement' THEN es.applied_point ELSE 0 END) AS total_bonus
      FROM event_students es
      JOIN scoring_events se ON se.event_id = es.event_id
      WHERE se.class_id = ? AND se.week_id = ? AND se.status = 'active'
      GROUP BY es.student_id
    `)
    .all(classId, weekId) as Array<{
    student_id: string;
    total_deduction: number;
    total_bonus: number;
  }>;

  const totalsMap = new Map(
    totalsRows.map((r) => [
      r.student_id,
      {
        deduction: r.total_deduction || 0,
        bonus: r.total_bonus || 0,
      },
    ])
  );

  const existingResults = db
    .prepare('SELECT student_id, teacher_comment, comment_approved FROM weekly_results WHERE week_id = ?')
    .all(weekId) as Array<{
    student_id: string;
    teacher_comment: string;
    comment_approved: number;
  }>;
  const existingMap = new Map(existingResults.map((r) => [r.student_id, r]));

  const upsertStmt = db.prepare(`
    INSERT INTO weekly_results (
      result_id, student_id, week_id, class_id, starting_score,
      total_deduction, total_bonus, final_score, classification,
      teacher_comment, comment_approved, locked_at
    ) VALUES (?, ?, ?, ?, 100, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(student_id, week_id) DO UPDATE SET
      total_deduction = excluded.total_deduction,
      total_bonus = excluded.total_bonus,
      final_score = excluded.final_score,
      classification = excluded.classification,
      locked_at = excluded.locked_at
  `);

  for (const s of students) {
    const prev = existingMap.get(s.student_id);
    // Only create result rows for active students or students who already have a row in this week
    if (s.status !== 'active' && !prev) continue;
    const t = totalsMap.get(s.student_id) || { deduction: 0, bonus: 0 };
    const finalScore = Math.max(0, 100 - t.deduction + t.bonus);
    const classification = classifyScore(finalScore, thresholds);
    upsertStmt.run(
      generateId('res'),
      s.student_id,
      weekId,
      classId,
      t.deduction,
      t.bonus,
      finalScore,
      classification,
      prev?.teacher_comment ?? '',
      prev?.comment_approved ?? 0,
      weekRow.status === 'locked' ? weekRow.locked_at : null
    );
  }
}

export function updateCycleCompletionStatus(classId: string, cycleId: string): void {
  const countRow = db
    .prepare(`SELECT COUNT(*) as cnt FROM weekly_periods WHERE class_id = ? AND cycle_id = ? AND status = 'locked'`)
    .get(classId, cycleId) as { cnt: number };

  const cycle = db
    .prepare('SELECT cycle_status, reminder_sent_at FROM four_week_cycles WHERE cycle_id = ?')
    .get(cycleId) as { cycle_status: string; reminder_sent_at: string | null } | undefined;

  if (!cycle || cycle.cycle_status === 'cleaned') return;

  if (countRow.cnt >= 4) {
    const lastWeek = db
      .prepare('SELECT end_date FROM weekly_periods WHERE cycle_id = ? ORDER BY week_number DESC LIMIT 1')
      .get(cycleId) as { end_date: string } | undefined;

    db.prepare(`
      UPDATE four_week_cycles
      SET cycle_status = 'ready_for_cleanup',
          end_date = COALESCE(end_date, ?),
          reminder_sent_at = COALESCE(reminder_sent_at, ?)
      WHERE cycle_id = ?
    `).run(lastWeek?.end_date ?? nowIso().slice(0, 10), nowIso(), cycleId);
  } else {
    db.prepare(`
      UPDATE four_week_cycles
      SET cycle_status = 'in_progress'
      WHERE cycle_id = ?
    `).run(cycleId);
  }
}

export function seedInitialData(): void {
  const userCount = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
  if (userCount.cnt > 0) return;

  const seedTx = db.transaction(() => {
    const now = nowIso();
    const adminId = 'usr_admin_fptvinh';
    const gvcnId = 'usr_gvcn_10a1';
    const pendingId = 'usr_gvcn_pending';

    const defaultPassHash = hashPassword('FptVinh@2026');

    db.prepare(`
      INSERT INTO users (user_id, full_name, email, password_hash, phone, unit, requested_class_name, school_year, role, account_status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      adminId,
      'Quản trị viên FPT Vinh',
      'tutgt@fpt.edu.vn',
      defaultPassHash,
      '0238.730.8888',
      'Ban Giám hiệu - FPT Vinh',
      '',
      '2026-2027',
      'admin',
      'active',
      now,
      now
    );

    db.prepare(`
      INSERT INTO users (user_id, full_name, email, password_hash, phone, unit, requested_class_name, school_year, role, account_status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      gvcnId,
      'Nguyễn Minh Anh',
      'gvcn.10a1@fpt.edu.vn',
      defaultPassHash,
      '0912.345.678',
      'Khối THPT - FPT Vinh',
      '10A1',
      '2026-2027',
      'gvcn',
      'active',
      now,
      now
    );

    db.prepare(`
      INSERT INTO users (user_id, full_name, email, password_hash, phone, unit, requested_class_name, school_year, role, account_status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      pendingId,
      'Trần Thị Thảo',
      'thao.nt@fpt.edu.vn',
      defaultPassHash,
      '0987.654.321',
      'Khối THCS - FPT Vinh',
      '7A2',
      '2026-2027',
      'gvcn',
      'pending',
      now,
      now
    );

    const classId = 'cls_10a1_2627';
    db.prepare(`
      INSERT INTO classes (class_id, class_name, school_year, homeroom_teacher_id, status, thresholds_json, created_at)
      VALUES (?, '10A1', '2026-2027', ?, 'active', ?, ?)
    `).run(classId, gvcnId, JSON.stringify(DEFAULT_THRESHOLDS), now);

    // Extra unassigned class so Admin can assign pending teacher
    db.prepare(`
      INSERT INTO classes (class_id, class_name, school_year, homeroom_teacher_id, status, thresholds_json, created_at)
      VALUES ('cls_7a2_2627', '7A2', '2026-2027', NULL, 'active', ?, ?)
    `).run(JSON.stringify(DEFAULT_THRESHOLDS), now);

    initClassScoringCatalog(classId);
    initClassScoringCatalog('cls_7a2_2627');

    const sampleStudents = [
      ['HS2601', 'Nguyễn Gia Bảo'],
      ['HS2602', 'Trần Ngọc Khánh An'],
      ['HS2603', 'Lê Hoàng Minh Quân'],
      ['HS2604', 'Phạm Thảo Vy'],
      ['HS2605', 'Hoàng Đức Thịnh'],
      ['HS2606', 'Vũ Bảo Ngọc'],
      ['HS2607', 'Đặng Quang Huy'],
      ['HS2608', 'Bùi Phương Linh'],
      ['HS2609', 'Ngô Tiến Đạt'],
      ['HS2610', 'Đỗ Hải Yến'],
      ['HS2611', 'Phan Anh Tuấn'],
      ['HS2612', 'Hồ Minh Thư'],
      ['HS2613', 'Trương Gia Huy'],
      ['HS2614', 'Võ Nhật Minh'],
      ['HS2615', 'Lý Thu Hà'],
    ];

    const studentIds: string[] = [];
    for (const [code, name] of sampleStudents) {
      const sid = generateId('stu');
      studentIds.push(sid);
      db.prepare(`
        INSERT INTO students (student_id, student_code, full_name, class_id, status, created_at)
        VALUES (?, ?, ?, ?, 'active', ?)
      `).run(sid, code, name, classId, now);
    }

    const cycleId = 'cyc_10a1_1';
    db.prepare(`
      INSERT INTO four_week_cycles (cycle_id, teacher_id, class_id, cycle_number, start_date, cycle_status)
      VALUES (?, ?, ?, 1, '2026-10-19', 'in_progress')
    `).run(cycleId, gvcnId, classId);

    const weeks = [
      { id: 'wk_10a1_1', num: 1, start: '2026-10-19', end: '2026-10-25', status: 'locked', lockedAt: '2026-10-25T17:00:00.000Z' },
      { id: 'wk_10a1_2', num: 2, start: '2026-10-26', end: '2026-11-01', status: 'locked', lockedAt: '2026-11-01T17:00:00.000Z' },
      { id: 'wk_10a1_3', num: 3, start: '2026-11-02', end: '2026-11-08', status: 'locked', lockedAt: '2026-11-08T17:00:00.000Z' },
      { id: 'wk_10a1_4', num: 4, start: '2026-11-09', end: '2026-11-15', status: 'active', lockedAt: null },
    ];

    for (const w of weeks) {
      db.prepare(`
        INSERT INTO weekly_periods (week_id, class_id, week_number, start_date, end_date, cycle_id, status, locked_at, locked_by)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(w.id, classId, w.num, w.start, w.end, cycleId, w.status, w.lockedAt, w.lockedAt ? gvcnId : null);
    }

    const cats = db
      .prepare('SELECT category_id, category_name, group_name, category_type, point_value, competition_level, award_level FROM scoring_categories WHERE class_id = ?')
      .all(classId) as Array<{
      category_id: string;
      category_name: string;
      group_name: string;
      category_type: 'violation' | 'achievement';
      point_value: number;
      competition_level: string | null;
      award_level: string | null;
    }>;

    const findCat = (nameIncludes: string) =>
      cats.find((c) => c.category_name.includes(nameIncludes)) || cats[0];

    const addSampleEvent = (params: {
      weekId: string;
      catName: string;
      scope: 'individual' | 'group';
      date: string;
      time: string;
      targetIndices: number[];
      description: string;
      competitionName?: string;
    }) => {
      const cat = findCat(params.catName);
      const eventId = generateId('evt');
      db.prepare(`
        INSERT INTO scoring_events (
          event_id, class_id, week_id, category_id, category_name_snapshot, group_name_snapshot,
          event_type, scope, event_date, event_time, competition_name, competition_level, award_level,
          description, evidence_note, point_value_snapshot, created_by, created_at, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')
      `).run(
        eventId,
        classId,
        params.weekId,
        cat.category_id,
        cat.category_name,
        cat.group_name,
        cat.category_type,
        params.scope,
        params.date,
        params.time,
        params.competitionName ?? null,
        cat.competition_level,
        cat.award_level,
        params.description,
        null,
        cat.point_value,
        gvcnId,
        now
      );

      for (const idx of params.targetIndices) {
        db.prepare(`
          INSERT INTO event_students (id, event_id, student_id, applied_point, note)
          VALUES (?, ?, ?, ?, ?)
        `).run(generateId('es'), eventId, studentIds[idx], cat.point_value, params.description);
      }
    };

    // Week 1 events
    addSampleEvent({
      weekId: 'wk_10a1_1',
      catName: 'Đi học muộn',
      scope: 'individual',
      date: '2026-10-20',
      time: '07:20',
      targetIndices: [2, 6],
      description: 'Đến muộn 10 phút tiết chào cờ',
    });
    addSampleEvent({
      weekId: 'wk_10a1_1',
      catName: 'Giải Nhất (Phường / Nội bộ FSC) - Cá nhân',
      scope: 'individual',
      date: '2026-10-23',
      time: '15:30',
      targetIndices: [1],
      description: 'Đạt giải Nhất cuộc thi Hùng biện Tiếng Anh FSC',
      competitionName: 'FPT Speak Up 2026',
    });

    // Week 2 events
    addSampleEvent({
      weekId: 'wk_10a1_2',
      catName: 'Không trực nhật',
      scope: 'group',
      date: '2026-10-28',
      time: '16:45',
      targetIndices: [6, 8, 10],
      description: 'Tổ 2 chưa vệ sinh bảng và sàn lớp cuối buổi',
    });
    addSampleEvent({
      weekId: 'wk_10a1_2',
      catName: 'Sử dụng điện thoại',
      scope: 'individual',
      date: '2026-10-29',
      time: '09:15',
      targetIndices: [6],
      description: 'Dùng điện thoại trong giờ Toán',
    });

    // Week 3 events
    addSampleEvent({
      weekId: 'wk_10a1_3',
      catName: 'Không đeo thẻ học sinh',
      scope: 'individual',
      date: '2026-11-04',
      time: '07:15',
      targetIndices: [2, 8],
      description: 'Quên thẻ học sinh khi vào cổng trường',
    });
    addSampleEvent({
      weekId: 'wk_10a1_3',
      catName: 'Giải Nhì (Thành phố trực thuộc TW / Tỉnh / Sở, ngành) - Tập thể',
      scope: 'group',
      date: '2026-11-07',
      time: '14:00',
      targetIndices: [0, 3, 5, 11],
      description: 'Đội STEM lớp 10A1 đạt giải Nhì cấp Tỉnh',
      competitionName: 'STEM Robotics Nghệ An 2026',
    });

    // Week 4 (active) events
    addSampleEvent({
      weekId: 'wk_10a1_4',
      catName: 'Đi học muộn',
      scope: 'individual',
      date: '2026-11-11',
      time: '07:22',
      targetIndices: [6],
      description: 'Đi muộn tiết 1 thứ Tư',
    });
    addSampleEvent({
      weekId: 'wk_10a1_4',
      catName: 'Không làm bài tập về nhà',
      scope: 'individual',
      date: '2026-11-12',
      time: '08:05',
      targetIndices: [6, 8],
      description: 'Chưa hoàn thành bài tập môn Tiếng Anh',
    });
    addSampleEvent({
      weekId: 'wk_10a1_4',
      catName: 'Không đeo thẻ học sinh',
      scope: 'individual',
      date: '2026-11-13',
      time: '07:12',
      targetIndices: [2],
      description: 'Quên mang thẻ học sinh',
    });
    addSampleEvent({
      weekId: 'wk_10a1_4',
      catName: 'Giải Ba (Phường / Nội bộ FSC) - Cá nhân',
      scope: 'individual',
      date: '2026-11-14',
      time: '10:30',
      targetIndices: [3],
      description: 'Giải Ba cuộc thi Tin học trẻ cấp trường',
      competitionName: 'Tin học trẻ FSC 2026',
    });

    for (const w of weeks) {
      recomputeWeekResults(classId, w.id);
    }

    // Add initial teacher comments for Week 1-3 locked results
    db.prepare(`
      UPDATE weekly_results
      SET teacher_comment = 'Duy trì nề nếp ổn định, tích cực tham gia hoạt động lớp.',
          comment_approved = 1
      WHERE week_id IN ('wk_10a1_1', 'wk_10a1_2', 'wk_10a1_3') AND final_score >= 90
    `).run();

    db.prepare(`
      UPDATE weekly_results
      SET teacher_comment = 'Cần khắc phục việc đi học muộn và chú ý hoàn thành bài tập đầy đủ.',
          comment_approved = 1
      WHERE week_id IN ('wk_10a1_1', 'wk_10a1_2', 'wk_10a1_3') AND final_score < 90
    `).run();

    logAudit({
      userId: adminId,
      userName: 'Quản trị viên FPT Vinh',
      userRole: 'admin',
      action: 'Khởi tạo dữ liệu hệ thống năm học 2026-2027',
      objectType: 'system',
      objectId: classId,
      reason: 'Khởi tạo mẫu lớp 10A1 và danh mục quy định FPT Vinh',
    });
  });

  seedTx();
}
