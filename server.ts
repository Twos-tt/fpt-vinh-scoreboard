import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { generateStudentCommentSuggestions } from './server/ai';
import { classifyScore, DEFAULT_THRESHOLDS, validateThresholds } from './server/catalog';
import {
  db,
  ensureInitialCycleAndWeekForClass,
  generateId,
  getClassThresholds,
  hashPassword,
  initClassScoringCatalog,
  initSchema,
  logAudit,
  nowIso,
  recomputeWeekResults,
  seedInitialData,
  updateCycleCompletionStatus,
  verifyPassword,
} from './server/db';
import type { ClassificationThreshold, UserProfile } from './src/types';

initSchema();
seedInitialData();

const app = express();
app.use(express.json({ limit: '5mb' }));

// --- SSE Connected Clients for Multi-Device Sync ---
interface SseClient {
  id: string;
  userId: string;
  role: string;
  classId: string | null;
  res: Response;
}

const sseClients = new Map<string, SseClient>();

function broadcastSync(scope: 'admin' | 'class' | 'user', targetId?: string | null): void {
  const payload = JSON.stringify({
    type: 'sync',
    scope,
    targetId: targetId ?? null,
    timestamp: nowIso(),
  });
  for (const client of sseClients.values()) {
    const shouldSend =
      scope === 'admin'
        ? client.role === 'admin'
        : scope === 'class'
          ? client.role === 'admin' || client.classId === targetId
          : client.userId === targetId || client.role === 'admin';
    if (shouldSend) {
      client.res.write(`data: ${payload}\n\n`);
    }
  }
}

// --- Auth Helpers ---
interface AuthedRequest extends Request {
  authUser?: UserProfile;
  authToken?: string;
}

function getUserProfileById(userId: string): UserProfile | null {
  const row = db
    .prepare(`
      SELECT
        u.user_id, u.full_name, u.email, u.phone, u.unit,
        u.requested_class_name, u.school_year, u.role, u.account_status,
        u.rejection_reason, u.created_at, u.updated_at,
        c.class_id AS assigned_class_id,
        c.class_name AS assigned_class_name
      FROM users u
      LEFT JOIN classes c ON c.homeroom_teacher_id = u.user_id AND c.status = 'active'
      WHERE u.user_id = ?
    `)
    .get(userId) as UserProfile | undefined;
  return row ?? null;
}

function authenticateToken(token: string | undefined): UserProfile | null {
  if (!token) return null;
  const session = db
    .prepare('SELECT user_id, expires_at FROM sessions WHERE token = ?')
    .get(token) as { user_id: string; expires_at: string } | undefined;
  if (!session) return null;
  if (new Date(session.expires_at).getTime() < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return null;
  }
  db.prepare('UPDATE sessions SET last_seen_at = ? WHERE token = ?').run(nowIso(), token);
  return getUserProfileById(session.user_id);
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : undefined;
  const user = authenticateToken(token);
  if (!user) {
    res.status(401).json({ error: 'Phiên đăng nhập không hợp lệ hoặc đã hết hạn.' });
    return;
  }
  req.authUser = user;
  req.authToken = token;
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.authUser || req.authUser.role !== 'admin' || req.authUser.account_status !== 'active') {
    res.status(403).json({ error: 'Chức năng này chỉ dành cho Quản trị viên (Admin).' });
    return;
  }
  next();
}

function requireActiveGvcn(req: AuthedRequest, res: Response, next: NextFunction): void {
  const user = req.authUser;
  if (!user || user.role !== 'gvcn') {
    res.status(403).json({ error: 'Chỉ Giáo viên chủ nhiệm mới có quyền thực hiện nghiệp vụ lớp học.' });
    return;
  }
  if (user.account_status !== 'active') {
    res.status(403).json({ error: 'Tài khoản của bạn hiện chưa được kích hoạt hoặc đang bị khóa.' });
    return;
  }
  if (!user.assigned_class_id) {
    res.status(403).json({ error: 'Tài khoản GVCN chưa được Admin gán lớp chủ nhiệm.' });
    return;
  }
  next();
}

// --- Health & SSE ---
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, timestamp: nowIso() });
});

app.get('/api/fonts/dejavu-sans.ttf', (_req, res) => {
  const fontPath = '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf';
  if (fs.existsSync(fontPath)) {
    res.sendFile(fontPath);
  } else {
    res.status(404).end();
  }
});

app.get('/api/fonts/dejavu-sans-bold.ttf', (_req, res) => {
  const fontPath = '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf';
  if (fs.existsSync(fontPath)) {
    res.sendFile(fontPath);
  } else {
    res.status(404).end();
  }
});

app.get('/api/sync/stream', (req, res) => {
  const token = typeof req.query.token === 'string' ? req.query.token : undefined;
  const user = authenticateToken(token);
  if (!user) {
    res.status(401).end();
    return;
  }

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  const clientId = generateId('sse');
  sseClients.set(clientId, {
    id: clientId,
    userId: user.user_id,
    role: user.role,
    classId: user.assigned_class_id ?? null,
    res,
  });

  res.write(`data: ${JSON.stringify({ type: 'connected', timestamp: nowIso() })}\n\n`);

  const keepAlive = setInterval(() => {
    res.write(': ping\n\n');
  }, 25000);

  req.on('close', () => {
    clearInterval(keepAlive);
    sseClients.delete(clientId);
  });
});

// --- Auth Endpoints ---
app.post('/api/auth/login', (req, res) => {
  const { email, password, deviceLabel } = req.body as {
    email?: string;
    password?: string;
    deviceLabel?: string;
  };
  if (!email || !password) {
    res.status(400).json({ error: 'Vui lòng nhập đầy đủ email và mật khẩu.' });
    return;
  }

  const userRow = db
    .prepare('SELECT user_id, password_hash, account_status FROM users WHERE LOWER(email) = LOWER(?)')
    .get(email.trim()) as { user_id: string; password_hash: string; account_status: string } | undefined;

  if (!userRow || !verifyPassword(password, userRow.password_hash)) {
    res.status(401).json({ error: 'Email hoặc mật khẩu không chính xác.' });
    return;
  }

  const token = crypto.randomBytes(32).toString('hex');
  const now = nowIso();
  const expiresAt = new Date(Date.now() + 14 * 86400000).toISOString();

  db.prepare(`
    INSERT INTO sessions (token, user_id, device_label, created_at, last_seen_at, expires_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(token, userRow.user_id, (deviceLabel || 'Trình duyệt web').slice(0, 100), now, now, expiresAt);

  const profile = getUserProfileById(userRow.user_id);
  res.json({ token, user: profile });
});

app.post('/api/auth/register', (req, res) => {
  const {
    full_name,
    email,
    phone,
    unit,
    requested_class_name,
    school_year,
    password,
  } = req.body as Record<string, string>;

  if (!full_name?.trim() || !email?.trim() || !requested_class_name?.trim() || !password) {
    res.status(400).json({ error: 'Vui lòng điền đầy đủ họ tên, email, lớp chủ nhiệm và mật khẩu.' });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: 'Mật khẩu phải có ít nhất 6 ký tự.' });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  const exists = db.prepare('SELECT user_id FROM users WHERE LOWER(email) = ?').get(normalizedEmail);
  if (exists) {
    res.status(409).json({ error: 'Email công việc này đã được đăng ký trong hệ thống.' });
    return;
  }

  const userId = generateId('usr');
  const now = nowIso();
  const passHash = hashPassword(password);

  db.prepare(`
    INSERT INTO users (
      user_id, full_name, email, password_hash, phone, unit,
      requested_class_name, school_year, role, account_status, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'gvcn', 'pending', ?, ?)
  `).run(
    userId,
    full_name.trim(),
    normalizedEmail,
    passHash,
    (phone || '').trim(),
    (unit || 'Trường TH, THCS và THPT FPT Vinh').trim(),
    requested_class_name.trim(),
    (school_year || '2026-2027').trim(),
    now,
    now
  );

  logAudit({
    userId,
    userName: full_name.trim(),
    userRole: 'gvcn',
    action: 'Gửi yêu cầu đăng ký tài khoản GVCN',
    objectType: 'user',
    objectId: userId,
    reason: `Đăng ký lớp ${requested_class_name.trim()}`,
  });

  broadcastSync('admin');
  res.status(201).json({
    message: 'Đăng ký thành công. Tài khoản đang ở trạng thái Chờ phê duyệt từ Admin.',
    user: getUserProfileById(userId),
  });
});

app.post('/api/auth/recover-password', (req, res) => {
  const { email, recoveryCode, newPassword } = req.body as {
    email?: string;
    recoveryCode?: string;
    newPassword?: string;
  };
  if (!email?.trim() || !recoveryCode?.trim() || !newPassword) {
    res.status(400).json({ error: 'Vui lòng nhập email, mã khôi phục và mật khẩu mới.' });
    return;
  }
  if (newPassword.length < 6) {
    res.status(400).json({ error: 'Mật khẩu mới phải có ít nhất 6 ký tự.' });
    return;
  }

  const user = db
    .prepare('SELECT user_id, full_name, role FROM users WHERE LOWER(email) = LOWER(?)')
    .get(email.trim()) as { user_id: string; full_name: string; role: string } | undefined;

  if (!user) {
    res.status(404).json({ error: 'Không tìm thấy tài khoản tương ứng với email này.' });
    return;
  }

  const resetRow = db
    .prepare(`
      SELECT reset_id, recovery_code_hash, expires_at
      FROM password_resets
      WHERE user_id = ? AND used_at IS NULL
      ORDER BY expires_at DESC LIMIT 1
    `)
    .get(user.user_id) as { reset_id: string; recovery_code_hash: string; expires_at: string } | undefined;

  if (!resetRow || new Date(resetRow.expires_at).getTime() < Date.now()) {
    res.status(400).json({ error: 'Mã khôi phục không tồn tại hoặc đã hết hạn. Vui lòng liên hệ Admin.' });
    return;
  }

  if (!verifyPassword(recoveryCode.trim().toUpperCase(), resetRow.recovery_code_hash)) {
    res.status(400).json({ error: 'Mã khôi phục không chính xác.' });
    return;
  }

  const tx = db.transaction(() => {
    db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE user_id = ?').run(
      hashPassword(newPassword),
      nowIso(),
      user.user_id
    );
    db.prepare('UPDATE password_resets SET used_at = ? WHERE reset_id = ?').run(nowIso(), resetRow.reset_id);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.user_id);
    logAudit({
      userId: user.user_id,
      userName: user.full_name,
      userRole: user.role,
      action: 'Khôi phục mật khẩu bằng mã xác thực',
      objectType: 'user',
      objectId: user.user_id,
    });
  });
  tx();

  res.json({ message: 'Đặt lại mật khẩu thành công. Vui lòng đăng nhập lại.' });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  res.json({ user: req.authUser });
});

app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res) => {
  if (req.authToken) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(req.authToken);
  }
  res.json({ ok: true });
});

app.post('/api/auth/logout-all', requireAuth, (req: AuthedRequest, res) => {
  if (req.authUser) {
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(req.authUser.user_id);
  }
  res.json({ ok: true });
});

app.get('/api/auth/sessions', requireAuth, (req: AuthedRequest, res) => {
  const rows = db
    .prepare('SELECT device_label, created_at, last_seen_at, token FROM sessions WHERE user_id = ? ORDER BY last_seen_at DESC')
    .all(req.authUser!.user_id) as Array<{
    device_label: string;
    created_at: string;
    last_seen_at: string;
    token: string;
  }>;
  res.json({
    sessions: rows.map((r) => ({
      device_label: r.device_label,
      created_at: r.created_at,
      last_seen_at: r.last_seen_at,
      is_current: r.token === req.authToken,
    })),
  });
});

app.post('/api/auth/change-password', requireAuth, (req: AuthedRequest, res) => {
  const { currentPassword, newPassword } = req.body as { currentPassword?: string; newPassword?: string };
  if (!currentPassword || !newPassword || newPassword.length < 6) {
    res.status(400).json({ error: 'Vui lòng nhập mật khẩu hiện tại và mật khẩu mới (>= 6 ký tự).' });
    return;
  }
  const row = db
    .prepare('SELECT password_hash FROM users WHERE user_id = ?')
    .get(req.authUser!.user_id) as { password_hash: string };
  if (!verifyPassword(currentPassword, row.password_hash)) {
    res.status(400).json({ error: 'Mật khẩu hiện tại không đúng.' });
    return;
  }
  db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE user_id = ?').run(
    hashPassword(newPassword),
    nowIso(),
    req.authUser!.user_id
  );
  res.json({ message: 'Đổi mật khẩu thành công.' });
});

// --- ADMIN ENDPOINTS ---
app.get('/api/admin/overview', requireAuth, requireAdmin, (_req, res) => {
  const users = db
    .prepare(`SELECT account_status, COUNT(*) as cnt FROM users WHERE role = 'gvcn' GROUP BY account_status`)
    .all() as Array<{ account_status: string; cnt: number }>;
  const map = new Map(users.map((u) => [u.account_status, u.cnt]));

  const assignedClasses = db
    .prepare(`SELECT COUNT(*) as cnt FROM classes WHERE homeroom_teacher_id IS NOT NULL AND status = 'active'`)
    .get() as { cnt: number };

  const cyclesReady = db
    .prepare(`SELECT COUNT(*) as cnt FROM four_week_cycles WHERE cycle_status = 'ready_for_cleanup'`)
    .get() as { cnt: number };

  const recentLogs = db
    .prepare(`SELECT * FROM audit_logs ORDER BY timestamp DESC LIMIT 10`)
    .all();

  res.json({
    stats: {
      total_gvcn: Array.from(map.values()).reduce((a, b) => a + b, 0),
      pending: map.get('pending') || 0,
      active: map.get('active') || 0,
      locked: map.get('locked') || 0,
      rejected: map.get('rejected') || 0,
      inactive: map.get('inactive') || 0,
      assigned_classes: assignedClasses.cnt,
      cycles_ready_for_cleanup: cyclesReady.cnt,
    },
    recentLogs,
  });
});

app.get('/api/admin/users', requireAuth, requireAdmin, (_req, res) => {
  const rows = db
    .prepare(`
      SELECT
        u.user_id, u.full_name, u.email, u.phone, u.unit,
        u.requested_class_name, u.school_year, u.role, u.account_status,
        u.rejection_reason, u.created_at, u.updated_at,
        c.class_id AS assigned_class_id,
        c.class_name AS assigned_class_name,
        cyc.cycle_status AS cycle_status,
        (
          SELECT COUNT(*) FROM weekly_periods wp
          WHERE wp.cycle_id = cyc.cycle_id AND wp.status = 'locked'
        ) AS completed_weeks_in_cycle
      FROM users u
      LEFT JOIN classes c ON c.homeroom_teacher_id = u.user_id AND c.status = 'active'
      LEFT JOIN four_week_cycles cyc ON cyc.class_id = c.class_id AND cyc.cycle_status != 'cleaned'
      WHERE u.role = 'gvcn'
      ORDER BY
        CASE u.account_status WHEN 'pending' THEN 0 WHEN 'active' THEN 1 ELSE 2 END,
        u.created_at DESC
    `)
    .all();
  res.json({ users: rows });
});

app.post('/api/admin/users/:id/approve', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const userId = req.params.id;
  const { class_id, create_class_name, school_year } = req.body as {
    class_id?: string;
    create_class_name?: string;
    school_year?: string;
  };

  const target = db.prepare('SELECT * FROM users WHERE user_id = ? AND role = ?').get(userId, 'gvcn') as
    | { user_id: string; full_name: string; requested_class_name: string; school_year: string }
    | undefined;
  if (!target) {
    res.status(404).json({ error: 'Không tìm thấy tài khoản GVCN.' });
    return;
  }

  const tx = db.transaction(() => {
    const now = nowIso();
    db.prepare(`
      UPDATE users SET account_status = 'active', rejection_reason = NULL, updated_at = ?
      WHERE user_id = ?
    `).run(now, userId);

    let assignedClassId = class_id;
    let assignedClassName = '';

    if (assignedClassId) {
      db.prepare('UPDATE classes SET homeroom_teacher_id = NULL WHERE homeroom_teacher_id = ?').run(userId);
      db.prepare('UPDATE classes SET homeroom_teacher_id = ? WHERE class_id = ?').run(userId, assignedClassId);
      const cls = db.prepare('SELECT class_name FROM classes WHERE class_id = ?').get(assignedClassId) as
        | { class_name: string }
        | undefined;
      assignedClassName = cls?.class_name ?? '';
    } else if (create_class_name?.trim() || target.requested_class_name) {
      const clsName = (create_class_name || target.requested_class_name).trim();
      const sy = (school_year || target.school_year || '2026-2027').trim();
      const existingCls = db
        .prepare('SELECT class_id FROM classes WHERE LOWER(class_name) = LOWER(?) AND school_year = ?')
        .get(clsName, sy) as { class_id: string } | undefined;

      if (existingCls) {
        assignedClassId = existingCls.class_id;
        db.prepare('UPDATE classes SET homeroom_teacher_id = ? WHERE class_id = ?').run(userId, assignedClassId);
      } else {
        assignedClassId = generateId('cls');
        db.prepare(`
          INSERT INTO classes (class_id, class_name, school_year, homeroom_teacher_id, status, thresholds_json, created_at)
          VALUES (?, ?, ?, ?, 'active', ?, ?)
        `).run(assignedClassId, clsName, sy, userId, JSON.stringify(DEFAULT_THRESHOLDS), now);
      }
      assignedClassName = clsName;
    }

    if (assignedClassId) {
      initClassScoringCatalog(assignedClassId);
      ensureInitialCycleAndWeekForClass(assignedClassId, userId);
    }

    logAudit({
      userId: req.authUser!.user_id,
      userName: req.authUser!.full_name,
      userRole: 'admin',
      action: 'Phê duyệt tài khoản GVCN',
      objectType: 'user',
      objectId: userId,
      reason: assignedClassName ? `Duyệt và gán lớp ${assignedClassName}` : 'Phê duyệt tài khoản',
    });
  });
  tx();

  broadcastSync('user', userId);
  broadcastSync('admin');
  res.json({ message: 'Đã phê duyệt tài khoản GVCN.' });
});

app.post('/api/admin/users/:id/reject', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const userId = req.params.id;
  const { reason } = req.body as { reason?: string };
  if (!reason?.trim()) {
    res.status(400).json({ error: 'Vui lòng nhập lý do từ chối đăng ký.' });
    return;
  }

  db.prepare(`
    UPDATE users SET account_status = 'rejected', rejection_reason = ?, updated_at = ?
    WHERE user_id = ? AND role = 'gvcn'
  `).run(reason.trim(), nowIso(), userId);

  logAudit({
    userId: req.authUser!.user_id,
    userName: req.authUser!.full_name,
    userRole: 'admin',
    action: 'Từ chối đăng ký tài khoản GVCN',
    objectType: 'user',
    objectId: userId,
    reason: reason.trim(),
  });

  broadcastSync('user', userId);
  broadcastSync('admin');
  res.json({ message: 'Đã từ chối yêu cầu đăng ký.' });
});

app.patch('/api/admin/users/:id/status', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const userId = req.params.id;
  const { account_status, reason } = req.body as { account_status?: string; reason?: string };
  if (!account_status || !['active', 'locked', 'inactive'].includes(account_status)) {
    res.status(400).json({ error: 'Trạng thái tài khoản không hợp lệ.' });
    return;
  }

  const tx = db.transaction(() => {
    db.prepare(`
      UPDATE users SET account_status = ?, updated_at = ?
      WHERE user_id = ? AND role = 'gvcn'
    `).run(account_status, nowIso(), userId);

    if (account_status === 'locked' || account_status === 'inactive') {
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
    }

    logAudit({
      userId: req.authUser!.user_id,
      userName: req.authUser!.full_name,
      userRole: 'admin',
      action: `Cập nhật trạng thái tài khoản sang "${account_status}"`,
      objectType: 'user',
      objectId: userId,
      reason: reason?.trim() || null,
    });
  });
  tx();

  broadcastSync('user', userId);
  broadcastSync('admin');
  res.json({ message: 'Đã cập nhật trạng thái tài khoản.' });
});

app.patch('/api/admin/users/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const userId = req.params.id;
  const { full_name, phone, unit, school_year, requested_class_name } = req.body as Record<string, string>;
  if (!full_name?.trim()) {
    res.status(400).json({ error: 'Họ và tên không được để trống.' });
    return;
  }
  db.prepare(`
    UPDATE users
    SET full_name = ?, phone = ?, unit = ?, school_year = ?, requested_class_name = ?, updated_at = ?
    WHERE user_id = ? AND role = 'gvcn'
  `).run(
    full_name.trim(),
    (phone || '').trim(),
    (unit || '').trim(),
    (school_year || '2026-2027').trim(),
    (requested_class_name || '').trim(),
    nowIso(),
    userId
  );

  logAudit({
    userId: req.authUser!.user_id,
    userName: req.authUser!.full_name,
    userRole: 'admin',
    action: 'Cập nhật thông tin GVCN',
    objectType: 'user',
    objectId: userId,
    reason: full_name.trim(),
  });

  broadcastSync('user', userId);
  broadcastSync('admin');
  res.json({ message: 'Đã cập nhật thông tin giáo viên.' });
});

app.post('/api/admin/users/:id/recovery-code', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const userId = req.params.id;
  const target = db.prepare('SELECT full_name FROM users WHERE user_id = ?').get(userId) as
    | { full_name: string }
    | undefined;
  if (!target) {
    res.status(404).json({ error: 'Không tìm thấy người dùng.' });
    return;
  }

  const rawCode = crypto.randomBytes(4).toString('hex').toUpperCase();
  const expiresAt = new Date(Date.now() + 24 * 3600000).toISOString();

  db.prepare(`
    INSERT INTO password_resets (reset_id, user_id, recovery_code_hash, created_by, expires_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(generateId('rst'), userId, hashPassword(rawCode), req.authUser!.user_id, expiresAt);

  logAudit({
    userId: req.authUser!.user_id,
    userName: req.authUser!.full_name,
    userRole: 'admin',
    action: 'Cấp mã khôi phục quyền truy cập',
    objectType: 'user',
    objectId: userId,
    reason: `Cấp mã khôi phục cho ${target.full_name}`,
  });

  res.json({ recoveryCode: rawCode, expiresAt });
});

app.get('/api/admin/classes', requireAuth, requireAdmin, (_req, res) => {
  const rows = db
    .prepare(`
      SELECT
        c.class_id, c.class_name, c.school_year, c.homeroom_teacher_id,
        c.status, c.created_at,
        u.full_name AS homeroom_teacher_name,
        u.email AS homeroom_teacher_email,
        (SELECT COUNT(*) FROM students s WHERE s.class_id = c.class_id AND s.status = 'active') AS active_student_count
      FROM classes c
      LEFT JOIN users u ON u.user_id = c.homeroom_teacher_id
      ORDER BY c.school_year DESC, c.class_name ASC
    `)
    .all();
  res.json({ classes: rows });
});

app.post('/api/admin/classes', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const { class_name, school_year, homeroom_teacher_id } = req.body as {
    class_name?: string;
    school_year?: string;
    homeroom_teacher_id?: string | null;
  };
  if (!class_name?.trim()) {
    res.status(400).json({ error: 'Vui lòng nhập tên lớp.' });
    return;
  }
  const sy = (school_year || '2026-2027').trim();
  const dup = db
    .prepare('SELECT class_id FROM classes WHERE LOWER(class_name) = LOWER(?) AND school_year = ?')
    .get(class_name.trim(), sy);
  if (dup) {
    res.status(409).json({ error: `Lớp ${class_name.trim()} (${sy}) đã tồn tại.` });
    return;
  }

  const classId = generateId('cls');
  const now = nowIso();
  const tx = db.transaction(() => {
    if (homeroom_teacher_id) {
      db.prepare('UPDATE classes SET homeroom_teacher_id = NULL WHERE homeroom_teacher_id = ?').run(
        homeroom_teacher_id
      );
    }
    db.prepare(`
      INSERT INTO classes (class_id, class_name, school_year, homeroom_teacher_id, status, thresholds_json, created_at)
      VALUES (?, ?, ?, ?, 'active', ?, ?)
    `).run(classId, class_name.trim(), sy, homeroom_teacher_id || null, JSON.stringify(DEFAULT_THRESHOLDS), now);

    initClassScoringCatalog(classId);
    if (homeroom_teacher_id) {
      ensureInitialCycleAndWeekForClass(classId, homeroom_teacher_id);
    }

    logAudit({
      userId: req.authUser!.user_id,
      userName: req.authUser!.full_name,
      userRole: 'admin',
      action: 'Tạo lớp học mới',
      objectType: 'class',
      objectId: classId,
      reason: `Lớp ${class_name.trim()} (${sy})`,
    });
  });
  tx();

  broadcastSync('admin');
  if (homeroom_teacher_id) broadcastSync('user', homeroom_teacher_id);
  res.status(201).json({ class_id: classId });
});

app.post('/api/admin/classes/:id/assign', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
  const classId = req.params.id;
  const { homeroom_teacher_id } = req.body as { homeroom_teacher_id?: string | null };

  const cls = db.prepare('SELECT class_name FROM classes WHERE class_id = ?').get(classId) as
    | { class_name: string }
    | undefined;
  if (!cls) {
    res.status(404).json({ error: 'Không tìm thấy lớp học.' });
    return;
  }

  const tx = db.transaction(() => {
    if (homeroom_teacher_id) {
      db.prepare('UPDATE classes SET homeroom_teacher_id = NULL WHERE homeroom_teacher_id = ?').run(
        homeroom_teacher_id
      );
    }
    db.prepare('UPDATE classes SET homeroom_teacher_id = ? WHERE class_id = ?').run(
      homeroom_teacher_id || null,
      classId
    );

    if (homeroom_teacher_id) {
      initClassScoringCatalog(classId);
      ensureInitialCycleAndWeekForClass(classId, homeroom_teacher_id);
    }

    logAudit({
      userId: req.authUser!.user_id,
      userName: req.authUser!.full_name,
      userRole: 'admin',
      action: homeroom_teacher_id ? 'Phân công GVCN chủ nhiệm lớp' : 'Gỡ phân công GVCN khỏi lớp',
      objectType: 'class',
      objectId: classId,
      reason: `Lớp ${cls.class_name}`,
    });
  });
  tx();

  broadcastSync('admin');
  broadcastSync('class', classId);
  res.json({ message: 'Đã cập nhật phân công lớp chủ nhiệm.' });
});

app.get('/api/admin/cycles', requireAuth, requireAdmin, (_req, res) => {
  const rows = db
    .prepare(`
      SELECT
        cyc.*,
        c.class_name,
        c.school_year,
        u.full_name AS teacher_name,
        u.email AS teacher_email,
        (SELECT COUNT(*) FROM weekly_periods wp WHERE wp.cycle_id = cyc.cycle_id AND wp.status = 'locked') AS completed_weeks_count,
        (SELECT COUNT(*) FROM scoring_events se WHERE se.class_id = cyc.class_id AND se.week_id IN (SELECT week_id FROM weekly_periods WHERE cycle_id = cyc.cycle_id)) AS detail_events_count
      FROM four_week_cycles cyc
      JOIN classes c ON c.class_id = cyc.class_id
      LEFT JOIN users u ON u.user_id = c.homeroom_teacher_id
      ORDER BY cyc.cycle_status = 'ready_for_cleanup' DESC, cyc.start_date DESC
    `)
    .all();
  res.json({ cycles: rows });
});

app.get('/api/admin/audit-logs', requireAuth, requireAdmin, (_req, res) => {
  const logs = db
    .prepare('SELECT * FROM audit_logs ORDER BY timestamp DESC LIMIT 200')
    .all();
  res.json({ logs });
});

// --- GVCN WORKSPACE ENDPOINTS ---
app.get('/api/gvcn/workspace', requireAuth, requireActiveGvcn, (req: AuthedRequest, res) => {
  const classId = req.authUser!.assigned_class_id!;
  const clsRow = db
    .prepare(`
      SELECT c.*, u.full_name AS homeroom_teacher_name
      FROM classes c
      LEFT JOIN users u ON u.user_id = c.homeroom_teacher_id
      WHERE c.class_id = ?
    `)
    .get(classId) as {
    class_id: string;
    class_name: string;
    school_year: string;
    homeroom_teacher_id: string;
    homeroom_teacher_name: string;
    status: 'active' | 'archived';
    thresholds_json: string;
    created_at: string;
  };

  ensureInitialCycleAndWeekForClass(classId, req.authUser!.user_id);

  const weeks = db
    .prepare(`
      SELECT wp.*, u.full_name AS locked_by_name
      FROM weekly_periods wp
      LEFT JOIN users u ON u.user_id = wp.locked_by
      WHERE wp.class_id = ?
      ORDER BY wp.week_number ASC
    `)
    .all(classId);

  const cycles = db
    .prepare(`
      SELECT
        cyc.*,
        (SELECT COUNT(*) FROM weekly_periods wp WHERE wp.cycle_id = cyc.cycle_id AND wp.status = 'locked') AS completed_weeks_count,
        (SELECT COUNT(*) FROM scoring_events se WHERE se.class_id = cyc.class_id AND se.week_id IN (SELECT week_id FROM weekly_periods WHERE cycle_id = cyc.cycle_id)) AS detail_events_count,
        (SELECT COUNT(*) FROM event_students es WHERE es.event_id IN (SELECT event_id FROM scoring_events se WHERE se.class_id = cyc.class_id AND se.week_id IN (SELECT week_id FROM weekly_periods WHERE cycle_id = cyc.cycle_id))) AS detail_links_count
      FROM four_week_cycles cyc
      WHERE cyc.class_id = ?
      ORDER BY cyc.cycle_number DESC
    `)
    .all(classId);

  const thresholds = JSON.parse(clsRow.thresholds_json) as ClassificationThreshold[];

  res.json({
    classInfo: {
      class_id: clsRow.class_id,
      class_name: clsRow.class_name,
      school_year: clsRow.school_year,
      homeroom_teacher_id: clsRow.homeroom_teacher_id,
      homeroom_teacher_name: clsRow.homeroom_teacher_name,
      status: clsRow.status,
      thresholds,
      created_at: clsRow.created_at,
    },
    weeks,
    cycles,
  });
});

// Students
app.get('/api/gvcn/students', requireAuth, requireActiveGvcn, (req: AuthedRequest, res) => {
  const classId = req.authUser!.assigned_class_id!;
  const students = db
    .prepare('SELECT * FROM students WHERE class_id = ? ORDER BY student_code ASC, full_name ASC')
    .all(classId);
  res.json({ students });
});

app.post('/api/gvcn/students', requireAuth, requireActiveGvcn, (req: AuthedRequest, res) => {
  const classId = req.authUser!.assigned_class_id!;
  const { student_code, full_name, note } = req.body as {
    student_code?: string;
    full_name?: string;
    note?: string;
  };
  if (!student_code?.trim() || !full_name?.trim()) {
    res.status(400).json({ error: 'Vui lòng nhập đầy đủ mã học sinh và họ tên.' });
    return;
  }

  const dup = db
    .prepare('SELECT student_id FROM students WHERE class_id = ? AND LOWER(student_code) = LOWER(?)')
    .get(classId, student_code.trim());
  if (dup) {
    res.status(409).json({ error: `Mã học sinh ${student_code.trim()} đã tồn tại trong lớp.` });
    return;
  }

  const studentId = generateId('stu');
  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO students (student_id, student_code, full_name, class_id, status, note, created_at)
      VALUES (?, ?, ?, ?, 'active', ?, ?)
    `).run(studentId, student_code.trim().toUpperCase(), full_name.trim(), classId, note?.trim() || null, nowIso());

    // Add to active / non-locked weeks
    const openWeeks = db
      .prepare(`SELECT week_id FROM weekly_periods WHERE class_id = ? AND status != 'locked'`)
      .all(classId) as Array<{ week_id: string }>;
    for (const w of openWeeks) {
      recomputeWeekResults(classId, w.week_id);
    }
  });
  tx();

  broadcastSync('class', classId);
  res.status(201).json({ student_id: studentId });
});

app.patch('/api/gvcn/students/:id', requireAuth, requireActiveGvcn, (req: AuthedRequest, res) => {
  const classId = req.authUser!.assigned_class_id!;
  const studentId = req.params.id;
  const { student_code, full_name, status, note } = req.body as {
    student_code?: string;
    full_name?: string;
    status?: 'active' | 'transferred' | 'dropped';
    note?: string;
  };

  const existing = db
    .prepare('SELECT * FROM students WHERE student_id = ? AND class_id = ?')
    .get(studentId, classId) as { student_id: string } | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Không tìm thấy học sinh trong lớp chủ nhiệm.' });
    return;
  }

  if (!full_name?.trim() || !student_code?.trim()) {
    res.status(400).json({ error: 'Mã học sinh và họ tên không được để trống.' });
    return;
  }

  db.prepare(`
    UPDATE students
    SET student_code = ?, full_name = ?, status = ?, note = ?
    WHERE student_id = ? AND class_id = ?
  `).run(
    student_code.trim().toUpperCase(),
    full_name.trim(),
    status || 'active',
    note?.trim() || null,
    studentId,
    classId
  );

  broadcastSync('class', classId);
  res.json({ message: 'Đã cập nhật thông tin học sinh.' });
});

app.post('/api/gvcn/students/bulk-delete', requireAuth, requireActiveGvcn, (req: AuthedRequest, res) => {
  const classId = req.authUser!.assigned_class_id!;
  const { student_ids } = req.body as { student_ids?: string[] };

  if (!Array.isArray(student_ids) || student_ids.length === 0) {
    res.status(400).json({ error: 'Vui lòng tích chọn ít nhất 1 học sinh để xóa.' });
    return;
  }

  const uniqueIds = Array.from(new Set(student_ids.map((id) => String(id).trim()).filter(Boolean)));
  if (uniqueIds.length === 0) {
    res.status(400).json({ error: 'Danh sách học sinh được chọn không hợp lệ.' });
    return;
  }

  const placeholders = uniqueIds.map(() => '?').join(',');
  const targets = db
    .prepare(`SELECT student_id, full_name, student_code FROM students WHERE class_id = ? AND student_id IN (${placeholders})`)
    .all(classId, ...uniqueIds) as Array<{ student_id: string; full_name: string; student_code: string }>;

  if (targets.length === 0) {
    res.status(404).json({ error: 'Không tìm thấy học sinh thuộc lớp chủ nhiệm.' });
    return;
  }

  let deletedCount = 0;
  const tx = db.transaction(() => {
    const delRes = db
      .prepare(`DELETE FROM students WHERE class_id = ? AND student_id IN (${placeholders})`)
      .run(classId, ...uniqueIds);
    deletedCount = delRes.changes;

    // Remove any scoring_events that no longer have any linked students
    db.prepare(`
      DELETE FROM scoring_events
      WHERE class_id = ?
        AND event_id NOT IN (SELECT DISTINCT event_id FROM event_students)
    `).run(classId);

    const openWeeks = db
      .prepare(`SELECT week_id FROM weekly_periods WHERE class_id = ? AND status != 'locked'`)
      .all(classId) as Array<{ week_id: string }>;
    for (const w of openWeeks) {
      recomputeWeekResults(classId, w.week_id);
    }

    logAudit({
      userId: req.authUser!.user_id,
      userName: req.authUser!.full_name,
      userRole: 'gvcn',
      action: `Xóa ${deletedCount} học sinh theo tích chọn`,
      objectType: 'class',
      objectId: classId,
      reason: targets.map((t) => `${t.student_code}-${t.full_name}`).slice(0, 10).join(', '),
    });
  });
  tx();

  broadcastSync('class', classId);
  res.json({ deleted: deletedCount, message: `Đã xóa ${deletedCount} học sinh khỏi danh sách lớp.` });
});

app.post('/api/gvcn/students/import', requireAuth, requireActiveGvcn, (req: AuthedRequest, res) => {
  const classId = req.authUser!.assigned_class_id!;
  const { rows } = req.body as {
    rows?: Array<{ student_code?: string; full_name?: string; note?: string }>;
  };
  if (!Array.isArray(rows) || rows.length === 0) {
    res.status(400).json({ error: 'File Excel không có dữ liệu học sinh hợp lệ.' });
    return;
  }

  let inserted = 0;
  let skipped = 0;

  const tx = db.transaction(() => {
    const checkStmt = db.prepare(
      'SELECT student_id FROM students WHERE class_id = ? AND LOWER(student_code) = LOWER(?)'
    );
    const insertStmt = db.prepare(`
      INSERT INTO students (student_id, student_code, full_name, class_id, status, note, created_at)
      VALUES (?, ?, ?, ?, 'active', ?, ?)
    `);

    const now = nowIso();
    for (const r of rows) {
      const code = String(r.student_code || '').trim().toUpperCase();
      const name = String(r.full_name || '').trim();
      if (!code || !name) {
        skipped++;
        continue;
      }
      if (checkStmt.get(classId, code)) {
        skipped++;
        continue;
      }
      insertStmt.run(generateId('stu'), code, name, classId, r.note ? String(r.note).trim() : null, now);
      inserted++;
    }

    const openWeeks = db
      .prepare(`SELECT week_id FROM weekly_periods WHERE class_id = ? AND status != 'locked'`)
      .all(classId) as Array<{ week_id: string }>;
    for (const w of openWeeks) {
      recomputeWeekResults(classId, w.week_id);
    }

    logAudit({
      userId: req.authUser!.user_id,
      userName: req.authUser!.full_name,
      userRole: 'gvcn',
      action: 'Nhập danh sách học sinh từ Excel',
      objectType: 'class',
      objectId: classId,
      reason: `Thêm mới ${inserted} học sinh, bỏ qua ${skipped} dòng trùng/thiếu`,
    });
  });
  tx();

  broadcastSync('class', classId);
  res.json({ inserted, skipped });
});

app.get('/api/gvcn/students/:id/history', requireAuth, requireActiveGvcn, (req: AuthedRequest, res) => {
  const classId = req.authUser!.assigned_class_id!;
  const studentId = req.params.id;
  const student = db
    .prepare('SELECT * FROM students WHERE student_id = ? AND class_id = ?')
    .get(studentId, classId);
  if (!student) {
    res.status(404).json({ error: 'Không tìm thấy học sinh.' });
    return;
  }

  const weeklyResults = db
    .prepare(`
      SELECT wr.*, wp.week_number, wp.start_date, wp.end_date, wp.status AS week_status
      FROM weekly_results wr
      JOIN weekly_periods wp ON wp.week_id = wr.week_id
      WHERE wr.student_id = ? AND wr.class_id = ?
      ORDER BY wp.week_number DESC
    `)
    .all(studentId, classId);

  const events = db
    .prepare(`
      SELECT se.*, es.applied_point, es.note AS student_note, wp.week_number
      FROM event_students es
      JOIN scoring_events se ON se.event_id = es.event_id
      JOIN weekly_periods wp ON wp.week_id = se.week_id
      WHERE es.student_id = ? AND se.class_id = ? AND se.status = 'active'
      ORDER BY se.event_date DESC, se.event_time DESC
    `)
    .all(studentId, classId);

  const cycleReports = db
    .prepare(`
      SELECT csr.*, cyc.start_date, cyc.end_date, cyc.deleted_at
      FROM cycle_summary_reports csr
      JOIN four_week_cycles cyc ON cyc.cycle_id = csr.cycle_id
      WHERE csr.student_id = ? AND csr.class_id = ?
      ORDER BY csr.cycle_number DESC
    `)
    .all(studentId, classId)
    .map((r: any) => ({
      ...r,
      weekly_scores: JSON.parse(r.weekly_scores_json),
    }));

  res.json({ student, weeklyResults, events, cycleReports });
});

// Categories
app.get('/api/gvcn/categories', requireAuth, requireActiveGvcn, (req: AuthedRequest, res) => {
  const classId = req.authUser!.assigned_class_id!;
  initClassScoringCatalog(classId);
  const categories = db
    .prepare('SELECT * FROM scoring_categories WHERE class_id = ? ORDER BY category_type DESC, group_name ASC, point_value ASC')
    .all(classId);
  res.json({ categories });
});

app.post('/api/gvcn/categories', requireAuth, requireActiveGvcn, (req: AuthedRequest, res) => {
  const classId = req.authUser!.assigned_class_id!;
  const { category_name, category_type, group_name, point_value, scope, competition_level, award_level } =
    req.body as Record<string, any>;

  if (!category_name?.trim() || !group_name?.trim() || !['violation', 'achievement'].includes(category_type)) {
    res.status(400).json({ error: 'Vui lòng nhập đầy đủ thông tin danh mục.' });
    return;
  }
  const pts = Number(point_value);
  if (Number.isNaN(pts) || pts < 0) {
    res.status(400).json({ error: 'Mức điểm phải là số nguyên >= 0.' });
    return;
  }

  const categoryId = generateId('cat');
  const now = nowIso();
  db.prepare(`
    INSERT INTO scoring_categories (
      category_id, class_id, category_name, category_type, group_name, point_value,
      scope, competition_level, award_level, source_type, is_customized, is_active, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'custom', 0, 1, ?, ?)
  `).run(
    categoryId,
    classId,
    category_name.trim(),
    category_type,
    group_name.trim(),
    pts,
    scope || 'both',
    competition_level || null,
    award_level || null,
    now,
    now
  );

  logAudit({
    userId: req.authUser!.user_id,
    userName: req.authUser!.full_name,
    userRole: 'gvcn',
    action: 'Thêm danh mục chấm điểm mới',
    objectType: 'category',
    objectId: categoryId,
    reason: `${category_name.trim()} (${pts} điểm)`,
  });

  broadcastSync('class', classId);
  res.status(201).json({ category_id: categoryId });
});

app.patch('/api/gvcn/categories/:id', requireAuth, requireActiveGvcn, (req: AuthedRequest, res) => {
  const classId = req.authUser!.assigned_class_id!;
  const categoryId = req.params.id;
  const existing = db
    .prepare('SELECT * FROM scoring_categories WHERE category_id = ? AND class_id = ?')
    .get(categoryId, classId) as any;

  if (!existing) {
    res.status(404).json({ error: 'Không tìm thấy danh mục.' });
    return;
  }

  const { category_name, group_name, point_value, scope, is_active } = req.body as Record<string, any>;
  const newName = category_name !== undefined ? String(category_name).trim() : existing.category_name;
  const newGroup = group_name !== undefined ? String(group_name).trim() : existing.group_name;
  const newPoints = point_value !== undefined ? Number(point_value) : existing.point_value;
  const newScope = scope !== undefined ? scope : existing.scope;
  const newActive = is_active !== undefined ? (is_active ? 1 : 0) : existing.is_active;

  if (!newName || !newGroup || Number.isNaN(newPoints) || newPoints < 0) {
    res.status(400).json({ error: 'Thông tin danh mục cập nhật không hợp lệ.' });
    return;
  }

  const isCustomized =
    existing.source_type === 'default' &&
    (newName !== existing.original_name || newPoints !== existing.original_point_value)
      ? 1
      : existing.is_customized;

  db.prepare(`
    UPDATE scoring_categories
    SET category_name = ?, group_name = ?, point_value = ?, scope = ?, is_active = ?, is_customized = ?, updated_at = ?
    WHERE category_id = ? AND class_id = ?
  `).run(newName, newGroup, newPoints, newScope, newActive, isCustomized, nowIso(), categoryId, classId);

  logAudit({
    userId: req.authUser!.user_id,
    userName: req.authUser!.full_name,
    userRole: 'gvcn',
    action: 'Cập nhật danh mục chấm điểm',
    objectType: 'category',
    objectId: categoryId,
    reason: `Trước: "${existing.category_name}" (${existing.point_value}đ, active=${existing.is_active}) -> Sau: "${newName}" (${newPoints}đ, active=${newActive})`,
  });

  broadcastSync('class', classId);
  res.json({ message: 'Đã cập nhật danh mục (không thay đổi điểm các sự kiện đã ghi trước đó).' });
});

// Events (Violations & Achievements)
function hydrateEvents(rows: any[]) {
  if (rows.length === 0) return [];
  const ids = rows.map((r) => r.event_id);
  const placeholders = ids.map(() => '?').join(',');
  const studentRows = db
    .prepare(`
      SELECT es.*, s.full_name AS student_name, s.student_code
      FROM event_students es
      JOIN students s ON s.student_id = es.student_id
      WHERE es.event_id IN (${placeholders})
    `)
    .all(...ids) as any[];

  const grouped = new Map<string, any[]>();
  for (const sr of studentRows) {
    const arr = grouped.get(sr.event_id) || [];
    arr.push(sr);
    grouped.set(sr.event_id, arr);
  }

  return rows.map((r) => ({
    ...r,
    students: grouped.get(r.event_id) || [],
  }));
}

app.get('/api/gvcn/events', requireAuth, requireActiveGvcn, (req: AuthedRequest, res) => {
  const classId = req.authUser!.assigned_class_id!;
  const weekId = typeof req.query.weekId === 'string' ? req.query.weekId : undefined;
  const eventType = typeof req.query.eventType === 'string' ? req.query.eventType : undefined;

  let sql = `
    SELECT se.*, wp.week_number, u.full_name AS created_by_name
    FROM scoring_events se
    JOIN weekly_periods wp ON wp.week_id = se.week_id
    LEFT JOIN users u ON u.user_id = se.created_by
    WHERE se.class_id = ?
  `;
  const params: any[] = [classId];
  if (weekId) {
    sql += ' AND se.week_id = ?';
    params.push(weekId);
  }
  if (eventType) {
    sql += ' AND se.event_type = ?';
    params.push(eventType);
  }
  sql += ' ORDER BY se.event_date DESC, se.event_time DESC, se.created_at DESC';

  const rows = db.prepare(sql).all(...params);
  res.json({ events: hydrateEvents(rows) });
});

app.post('/api/gvcn/events', requireAuth, requireActiveGvcn, (req: AuthedRequest, res) => {
  const classId = req.authUser!.assigned_class_id!;
  const {
    week_id,
    category_id,
    is_custom_event,
    custom_category_name,
    custom_group_name,
    custom_point_value,
    event_type: reqEventType,
    scope,
    event_date,
    event_time,
    student_ids,
    competition_name,
    description,
    evidence_note,
    confirmDuplicate,
  } = req.body as {
    week_id?: string;
    category_id?: string;
    is_custom_event?: boolean;
    custom_category_name?: string;
    custom_group_name?: string;
    custom_point_value?: number | string | null;
    event_type?: 'violation' | 'achievement';
    scope?: 'individual' | 'group';
    event_date?: string;
    event_time?: string;
    student_ids?: string[];
    competition_name?: string;
    description?: string;
    evidence_note?: string;
    confirmDuplicate?: boolean;
  };

  if (!week_id || !event_date || !Array.isArray(student_ids) || student_ids.length === 0) {
    res.status(400).json({ error: 'Vui lòng chọn tuần, ngày và ít nhất 1 học sinh.' });
    return;
  }

  const week = db
    .prepare('SELECT * FROM weekly_periods WHERE week_id = ? AND class_id = ?')
    .get(week_id, classId) as { week_id: string; status: string } | undefined;
  if (!week) {
    res.status(404).json({ error: 'Không tìm thấy tuần đánh giá.' });
    return;
  }
  if (week.status === 'locked') {
    res.status(409).json({ error: 'Tuần đánh giá này đã khóa. Hãy mở khóa và nhập lý do nếu cần chỉnh sửa.' });
    return;
  }

  let resolvedCategoryId = '';
  let resolvedCategoryName = '';
  let resolvedGroupName = '';
  let resolvedEventType: 'violation' | 'achievement' = reqEventType === 'achievement' ? 'achievement' : 'violation';
  let resolvedPointValue = 0;
  let resolvedCompLevel: string | null = null;
  let resolvedAwardLevel: string | null = null;

  if (is_custom_event) {
    if (!custom_category_name?.trim()) {
      res.status(400).json({ error: 'Vui lòng nhập tên lỗi ngoài danh mục.' });
      return;
    }
    const pts = Number(custom_point_value);
    if (!Number.isFinite(pts) || !Number.isInteger(pts) || pts <= 0 || pts > 500) {
      res.status(400).json({ error: 'Điểm trừ ngoài phải là số nguyên từ 1 đến 500.' });
      return;
    }
    resolvedCategoryId = 'custom_adhoc';
    resolvedCategoryName = custom_category_name.trim();
    resolvedGroupName = custom_group_name?.trim() || 'Lỗi ngoài danh mục';
    resolvedEventType = reqEventType === 'achievement' ? 'achievement' : 'violation';
    resolvedPointValue = pts;
  } else {
    if (!category_id) {
      res.status(400).json({ error: 'Vui lòng chọn nội dung chấm điểm.' });
      return;
    }
    const cat = db
      .prepare('SELECT * FROM scoring_categories WHERE category_id = ? AND class_id = ?')
      .get(category_id, classId) as any;
    if (!cat) {
      res.status(404).json({ error: 'Không tìm thấy danh mục chấm điểm.' });
      return;
    }
    resolvedCategoryId = cat.category_id;
    resolvedCategoryName = cat.category_name;
    resolvedGroupName = cat.group_name;
    resolvedEventType = cat.category_type;
    resolvedCompLevel = cat.competition_level || null;
    resolvedAwardLevel = cat.award_level || null;

    if (custom_point_value !== undefined && custom_point_value !== null && custom_point_value !== '') {
      const overridePts = Number(custom_point_value);
      if (!Number.isFinite(overridePts) || !Number.isInteger(overridePts) || overridePts <= 0 || overridePts > 500) {
        res.status(400).json({ error: 'Mức điểm tùy chỉnh phải là số nguyên từ 1 đến 500.' });
        return;
      }
      resolvedPointValue = overridePts;
    } else {
      resolvedPointValue = cat.point_value;
    }
  }

  // Validate students belong to class
  const placeholders = student_ids.map(() => '?').join(',');
  const validStudents = db
    .prepare(`SELECT student_id, full_name FROM students WHERE class_id = ? AND student_id IN (${placeholders})`)
    .all(classId, ...student_ids) as Array<{ student_id: string; full_name: string }>;

  if (validStudents.length !== student_ids.length) {
    res.status(400).json({ error: 'Danh sách học sinh không hợp lệ hoặc không thuộc lớp chủ nhiệm.' });
    return;
  }

  // Duplicate & highest-award check
  if (!confirmDuplicate) {
    const warnings: string[] = [];
    if (resolvedEventType === 'violation') {
      const dupRows = db
        .prepare(`
          SELECT s.full_name, se.event_time
          FROM event_students es
          JOIN scoring_events se ON se.event_id = es.event_id
          JOIN students s ON s.student_id = es.student_id
          WHERE se.class_id = ? AND se.week_id = ?
            AND LOWER(TRIM(se.category_name_snapshot)) = LOWER(TRIM(?))
            AND se.event_date = ? AND se.status = 'active'
            AND es.student_id IN (${placeholders})
        `)
        .all(classId, week_id, resolvedCategoryName, event_date, ...student_ids) as Array<{
        full_name: string;
        event_time: string;
      }>;
      if (dupRows.length > 0) {
        const names = dupRows.map((d) => `${d.full_name} (${d.event_time})`).join(', ');
        warnings.push(
          `Cảnh báo trùng lặp: Trong ngày ${event_date}, đã có sự kiện "${resolvedCategoryName}" cho: ${names}.`
        );
      }
    } else if (resolvedEventType === 'achievement' && competition_name?.trim()) {
      const dupAch = db
        .prepare(`
          SELECT s.full_name, se.award_level, se.point_value_snapshot, se.scope
          FROM event_students es
          JOIN scoring_events se ON se.event_id = es.event_id
          JOIN students s ON s.student_id = es.student_id
          WHERE se.class_id = ? AND se.status = 'active' AND se.event_type = 'achievement'
            AND LOWER(TRIM(se.competition_name)) = LOWER(TRIM(?))
            AND se.scope = ?
            AND es.student_id IN (${placeholders})
        `)
        .all(classId, competition_name.trim(), scope || 'individual', ...student_ids) as Array<{
        full_name: string;
        award_level: string | null;
        point_value_snapshot: number;
        scope: string;
      }>;
      if (dupAch.length > 0) {
        const names = dupAch
          .map((d) => `${d.full_name} (đã ghi ${d.award_level || 'giải'} +${d.point_value_snapshot}đ)`)
          .join(', ');
        warnings.push(
          `Lưu ý quy định cộng một lần cho giải thưởng cao nhất: Học sinh sau đã được ghi nhận thành tích trong cuộc thi "${competition_name.trim()}": ${names}.`
        );
      }
    }

    if (warnings.length > 0) {
      res.status(200).json({ requiresConfirmation: true, warnings });
      return;
    }
  }

  const eventId = generateId('evt');
  const eventScope = scope || (validStudents.length > 1 ? 'group' : 'individual');
  const now = nowIso();

  const tx = db.transaction(() => {
    db.prepare(`
      INSERT INTO scoring_events (
        event_id, class_id, week_id, category_id, category_name_snapshot, group_name_snapshot,
        event_type, scope, event_date, event_time, competition_name, competition_level, award_level,
        description, evidence_note, point_value_snapshot, created_by, created_at, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')
    `).run(
      eventId,
      classId,
      week_id,
      resolvedCategoryId,
      resolvedCategoryName,
      resolvedGroupName,
      resolvedEventType,
      eventScope,
      event_date,
      event_time || '07:30',
      competition_name?.trim() || null,
      resolvedCompLevel,
      resolvedAwardLevel,
      description?.trim() || null,
      evidence_note?.trim() || null,
      resolvedPointValue,
      req.authUser!.user_id,
      now
    );

    const esStmt = db.prepare(`
      INSERT INTO event_students (id, event_id, student_id, applied_point, note)
      VALUES (?, ?, ?, ?, ?)
    `);
    for (const st of validStudents) {
      esStmt.run(generateId('es'), eventId, st.student_id, resolvedPointValue, description?.trim() || null);
    }

    recomputeWeekResults(classId, week_id);
  });
  tx();

  broadcastSync('class', classId);
  res.status(201).json({ event_id: eventId, requiresConfirmation: false });
});

app.patch('/api/gvcn/events/:id', requireAuth, requireActiveGvcn, (req: AuthedRequest, res) => {
  const classId = req.authUser!.assigned_class_id!;
  const eventId = req.params.id;
  const event = db
    .prepare('SELECT * FROM scoring_events WHERE event_id = ? AND class_id = ?')
    .get(eventId, classId) as any;

  if (!event) {
    res.status(404).json({ error: 'Không tìm thấy sự kiện.' });
    return;
  }

  const week = db.prepare('SELECT status FROM weekly_periods WHERE week_id = ?').get(event.week_id) as {
    status: string;
  };
  if (week.status === 'locked') {
    res.status(409).json({ error: 'Tuần đã khóa, không thể sửa sự kiện trực tiếp.' });
    return;
  }

  const { event_date, event_time, description, evidence_note, competition_name } = req.body as Record<string, string>;
  db.prepare(`
    UPDATE scoring_events
    SET event_date = ?, event_time = ?, description = ?, evidence_note = ?, competition_name = ?
    WHERE event_id = ? AND class_id = ?
  `).run(
    event_date || event.event_date,
    event_time || event.event_time,
    description !== undefined ? description.trim() : event.description,
    evidence_note !== undefined ? evidence_note.trim() : event.evidence_note,
    competition_name !== undefined ? competition_name.trim() : event.competition_name,
    eventId,
    classId
  );

  broadcastSync('class', classId);
  res.json({ message: 'Đã cập nhật thông tin sự kiện.' });
});

app.post('/api/gvcn/events/:id/cancel', requireAuth, requireActiveGvcn, (req: AuthedRequest, res) => {
  const classId = req.authUser!.assigned_class_id!;
  const eventId = req.params.id;
  const { reason } = req.body as { reason?: string };

  const event = db
    .prepare('SELECT * FROM scoring_events WHERE event_id = ? AND class_id = ?')
    .get(eventId, classId) as any;
  if (!event) {
    res.status(404).json({ error: 'Không tìm thấy sự kiện.' });
    return;
  }

  const week = db.prepare('SELECT status FROM weekly_periods WHERE week_id = ?').get(event.week_id) as {
    status: string;
  };
  if (week.status === 'locked') {
    res.status(409).json({ error: 'Tuần đã khóa. Vui lòng mở khóa tuần trước khi hủy sự kiện.' });
    return;
  }

  const tx = db.transaction(() => {
    db.prepare(`
      UPDATE scoring_events SET status = 'cancelled', cancelled_reason = ?
      WHERE event_id = ? AND class_id = ?
    `).run(reason?.trim() || 'GVCN hủy sự kiện', eventId, classId);

    recomputeWeekResults(classId, event.week_id);

    logAudit({
      userId: req.authUser!.user_id,
      userName: req.authUser!.full_name,
      userRole: 'gvcn',
      action: 'Hủy sự kiện điểm nề nếp',
      objectType: 'event',
      objectId: eventId,
      reason: reason?.trim() || event.category_name_snapshot,
    });
  });
  tx();

  broadcastSync('class', classId);
  res.json({ message: 'Đã hủy sự kiện và tính lại điểm tuần cho học sinh liên quan.' });
});

// Weekly Scoreboard & Comments & Lock/Unlock & New Week
app.get('/api/gvcn/weeks/:weekId/scoreboard', requireAuth, requireActiveGvcn, (req: AuthedRequest, res) => {
  const classId = req.authUser!.assigned_class_id!;
  const weekId = req.params.weekId;

  const week = db
    .prepare(`
      SELECT wp.*, u.full_name AS locked_by_name
      FROM weekly_periods wp
      LEFT JOIN users u ON u.user_id = wp.locked_by
      WHERE wp.week_id = ? AND wp.class_id = ?
    `)
    .get(weekId, classId) as any;
  if (!week) {
    res.status(404).json({ error: 'Không tìm thấy tuần đánh giá.' });
    return;
  }

  if (week.status !== 'locked') {
    recomputeWeekResults(classId, weekId);
  }

  const results = db
    .prepare(`
      SELECT wr.*, s.student_code, s.full_name AS student_name, s.status AS student_status
      FROM weekly_results wr
      JOIN students s ON s.student_id = wr.student_id
      WHERE wr.week_id = ? AND wr.class_id = ?
      ORDER BY s.student_code ASC, s.full_name ASC
    `)
    .all(weekId, classId);

  const eventRows = db
    .prepare(`
      SELECT se.*, u.full_name AS created_by_name
      FROM scoring_events se
      LEFT JOIN users u ON u.user_id = se.created_by
      WHERE se.week_id = ? AND se.class_id = ?
      ORDER BY se.event_date DESC, se.event_time DESC
    `)
    .all(weekId, classId);

  res.json({
    week,
    results,
    events: hydrateEvents(eventRows),
  });
});

app.patch('/api/gvcn/weeks/:weekId/comment', requireAuth, requireActiveGvcn, (req: AuthedRequest, res) => {
  const classId = req.authUser!.assigned_class_id!;
  const weekId = req.params.weekId;
  const { student_id, teacher_comment, comment_approved } = req.body as {
    student_id?: string;
    teacher_comment?: string;
    comment_approved?: boolean;
  };

  if (!student_id) {
    res.status(400).json({ error: 'Thiếu thông tin học sinh.' });
    return;
  }

  const week = db
    .prepare('SELECT status FROM weekly_periods WHERE week_id = ? AND class_id = ?')
    .get(weekId, classId) as { status: string } | undefined;
  if (!week) {
    res.status(404).json({ error: 'Không tìm thấy tuần đánh giá.' });
    return;
  }
  if (week.status === 'locked') {
    res.status(409).json({ error: 'Tuần đã khóa, hãy mở khóa để chỉnh sửa nhận xét.' });
    return;
  }

  db.prepare(`
    UPDATE weekly_results
    SET teacher_comment = ?, comment_approved = ?
    WHERE week_id = ? AND student_id = ? AND class_id = ?
  `).run(
    (teacher_comment || '').trim(),
    comment_approved ? 1 : 0,
    weekId,
    student_id,
    classId
  );

  broadcastSync('class', classId);
  res.json({ message: 'Đã lưu nhận xét học sinh.' });
});

app.post('/api/gvcn/weeks/:weekId/status', requireAuth, requireActiveGvcn, (req: AuthedRequest, res) => {
  const classId = req.authUser!.assigned_class_id!;
  const weekId = req.params.weekId;
  const { action, reason } = req.body as { action?: 'pending_summary' | 'lock' | 'unlock'; reason?: string };

  const week = db
    .prepare('SELECT * FROM weekly_periods WHERE week_id = ? AND class_id = ?')
    .get(weekId, classId) as any;
  if (!week) {
    res.status(404).json({ error: 'Không tìm thấy tuần đánh giá.' });
    return;
  }

  if (action === 'unlock' && !reason?.trim()) {
    res.status(400).json({ error: 'Khi mở khóa tuần đã chốt, GVCN bắt buộc phải nhập lý do.' });
    return;
  }

  const tx = db.transaction(() => {
    const now = nowIso();
    if (action === 'pending_summary') {
      db.prepare(`UPDATE weekly_periods SET status = 'pending_summary' WHERE week_id = ?`).run(weekId);
    } else if (action === 'lock') {
      db.prepare(`
        UPDATE weekly_periods SET status = 'locked', locked_at = ?, locked_by = ?
        WHERE week_id = ?
      `).run(now, req.authUser!.user_id, weekId);
      recomputeWeekResults(classId, weekId);
      logAudit({
        userId: req.authUser!.user_id,
        userName: req.authUser!.full_name,
        userRole: 'gvcn',
        action: `Khóa bảng điểm Tuần ${week.week_number}`,
        objectType: 'week',
        objectId: weekId,
        reason: reason?.trim() || 'Tổng kết và khóa tuần',
      });
    } else if (action === 'unlock') {
      db.prepare(`
        UPDATE weekly_periods SET status = 'active', locked_at = NULL, locked_by = NULL
        WHERE week_id = ?
      `).run(weekId);
      recomputeWeekResults(classId, weekId);
      logAudit({
        userId: req.authUser!.user_id,
        userName: req.authUser!.full_name,
        userRole: 'gvcn',
        action: `Mở khóa Tuần ${week.week_number}`,
        objectType: 'week',
        objectId: weekId,
        reason: reason!.trim(),
      });
    }

    updateCycleCompletionStatus(classId, week.cycle_id);
  });
  tx();

  broadcastSync('class', classId);
  broadcastSync('admin');
  res.json({ message: 'Đã cập nhật trạng thái tuần.' });
});

app.post('/api/gvcn/weeks/new', requireAuth, requireActiveGvcn, (req: AuthedRequest, res) => {
  const classId = req.authUser!.assigned_class_id!;
  const { start_date, end_date } = req.body as { start_date?: string; end_date?: string };

  const lastWeek = db
    .prepare('SELECT * FROM weekly_periods WHERE class_id = ? ORDER BY week_number DESC LIMIT 1')
    .get(classId) as any;

  if (lastWeek && lastWeek.status !== 'locked') {
    res.status(409).json({
      error: `Tuần ${lastWeek.week_number} chưa được khóa. Vui lòng khóa tuần hiện tại trước khi bắt đầu tuần mới.`,
    });
    return;
  }

  let nextWeekNumber = lastWeek ? lastWeek.week_number + 1 : 1;
  let cycleId = lastWeek?.cycle_id;

  const tx = db.transaction(() => {
    const startStr =
      start_date ||
      (lastWeek
        ? new Date(new Date(lastWeek.end_date).getTime() + 86400000).toISOString().slice(0, 10)
        : nowIso().slice(0, 10));
    const endStr =
      end_date || new Date(new Date(startStr).getTime() + 6 * 86400000).toISOString().slice(0, 10);

    if (!cycleId) {
      cycleId = generateId('cyc');
      db.prepare(`
        INSERT INTO four_week_cycles (cycle_id, teacher_id, class_id, cycle_number, start_date, cycle_status)
        VALUES (?, ?, ?, 1, ?, 'in_progress')
      `).run(cycleId, req.authUser!.user_id, classId, startStr);
    } else {
      const weeksInCycle = db
        .prepare('SELECT COUNT(*) as cnt FROM weekly_periods WHERE cycle_id = ?')
        .get(cycleId) as { cnt: number };
      if (weeksInCycle.cnt >= 4) {
        const lastCycle = db
          .prepare('SELECT cycle_number FROM four_week_cycles WHERE cycle_id = ?')
          .get(cycleId) as { cycle_number: number };
        cycleId = generateId('cyc');
        db.prepare(`
          INSERT INTO four_week_cycles (cycle_id, teacher_id, class_id, cycle_number, start_date, cycle_status)
          VALUES (?, ?, ?, ?, ?, 'in_progress')
        `).run(cycleId, req.authUser!.user_id, classId, lastCycle.cycle_number + 1, startStr);
      }
    }

    const weekId = generateId('wk');
    db.prepare(`
      INSERT INTO weekly_periods (week_id, class_id, week_number, start_date, end_date, cycle_id, status)
      VALUES (?, ?, ?, ?, ?, ?, 'active')
    `).run(weekId, classId, nextWeekNumber, startStr, endStr, cycleId);

    recomputeWeekResults(classId, weekId);

    logAudit({
      userId: req.authUser!.user_id,
      userName: req.authUser!.full_name,
      userRole: 'gvcn',
      action: `Khởi tạo Tuần ${nextWeekNumber} (100 điểm đầu tuần)`,
      objectType: 'week',
      objectId: weekId,
      reason: `${startStr} -> ${endStr}`,
    });
  });
  tx();

  broadcastSync('class', classId);
  res.status(201).json({ message: `Đã tạo Tuần ${nextWeekNumber} với 100 điểm cho mỗi học sinh.` });
});

// Threshold Configuration
app.put('/api/gvcn/thresholds', requireAuth, requireActiveGvcn, (req: AuthedRequest, res) => {
  const classId = req.authUser!.assigned_class_id!;
  const { thresholds } = req.body as { thresholds?: ClassificationThreshold[] };

  if (!thresholds) {
    res.status(400).json({ error: 'Thiếu dữ liệu ngưỡng xếp loại.' });
    return;
  }

  const errMsg = validateThresholds(thresholds);
  if (errMsg) {
    res.status(400).json({ error: errMsg });
    return;
  }

  const prev = getClassThresholds(classId);
  const tx = db.transaction(() => {
    db.prepare('UPDATE classes SET thresholds_json = ? WHERE class_id = ?').run(
      JSON.stringify(thresholds),
      classId
    );

    // Recompute ONLY non-locked weeks so locked reports preserve classification at lock time!
    const openWeeks = db
      .prepare(`SELECT week_id FROM weekly_periods WHERE class_id = ? AND status != 'locked'`)
      .all(classId) as Array<{ week_id: string }>;
    for (const w of openWeeks) {
      recomputeWeekResults(classId, w.week_id);
    }

    logAudit({
      userId: req.authUser!.user_id,
      userName: req.authUser!.full_name,
      userRole: 'gvcn',
      action: 'Thay đổi cấu hình ngưỡng xếp loại',
      objectType: 'class',
      objectId: classId,
      reason: `Trước: ${prev.map((p) => `${p.label}(>=${p.min_score})`).join(', ')} | Sau: ${thresholds.map((t) => `${t.label}(>=${t.min_score})`).join(', ')}`,
    });
  });
  tx();

  broadcastSync('class', classId);
  res.json({ message: 'Đã cập nhật ngưỡng xếp loại (các tuần đã khóa vẫn giữ nguyên xếp loại lịch sử).' });
});

// 4-Week Cycle Data Management & Confirmed Cleanup
app.get('/api/gvcn/cycles', requireAuth, requireActiveGvcn, (req: AuthedRequest, res) => {
  const classId = req.authUser!.assigned_class_id!;
  const cycles = db
    .prepare(`
      SELECT
        cyc.*,
        (SELECT COUNT(*) FROM weekly_periods wp WHERE wp.cycle_id = cyc.cycle_id AND wp.status = 'locked') AS completed_weeks_count,
        (SELECT COUNT(*) FROM scoring_events se WHERE se.class_id = cyc.class_id AND se.week_id IN (SELECT week_id FROM weekly_periods WHERE cycle_id = cyc.cycle_id)) AS detail_events_count,
        (SELECT COUNT(*) FROM event_students es WHERE es.event_id IN (SELECT event_id FROM scoring_events se WHERE se.class_id = cyc.class_id AND se.week_id IN (SELECT week_id FROM weekly_periods WHERE cycle_id = cyc.cycle_id))) AS detail_links_count
      FROM four_week_cycles cyc
      WHERE cyc.class_id = ?
      ORDER BY cyc.cycle_number DESC
    `)
    .all(classId);

  const summaryReports = db
    .prepare('SELECT * FROM cycle_summary_reports WHERE class_id = ? ORDER BY cycle_number DESC, student_code ASC')
    .all(classId)
    .map((r: any) => ({
      ...r,
      weekly_scores: JSON.parse(r.weekly_scores_json),
    }));

  res.json({ cycles, summaryReports });
});

app.post('/api/gvcn/cycles/:cycleId/confirm-cleanup', requireAuth, requireActiveGvcn, (req: AuthedRequest, res) => {
  const classId = req.authUser!.assigned_class_id!;
  const cycleId = req.params.cycleId;
  const { confirmationText } = req.body as { confirmationText?: string };

  if (confirmationText?.trim().toUpperCase() !== 'XÁC NHẬN XÓA') {
    res.status(400).json({ error: 'Vui lòng nhập chính xác "XÁC NHẬN XÓA" để thực hiện.' });
    return;
  }

  const cycle = db
    .prepare('SELECT * FROM four_week_cycles WHERE cycle_id = ? AND class_id = ?')
    .get(cycleId, classId) as any;
  if (!cycle) {
    res.status(404).json({ error: 'Không tìm thấy chu kỳ 4 tuần.' });
    return;
  }
  if (cycle.cycle_status === 'cleaned') {
    res.status(409).json({ error: 'Chu kỳ này đã được xử lý và xóa dữ liệu chi tiết trước đó.' });
    return;
  }

  const weeks = db
    .prepare('SELECT * FROM weekly_periods WHERE cycle_id = ? AND class_id = ? ORDER BY week_number ASC')
    .all(cycleId, classId) as any[];
  const lockedWeeks = weeks.filter((w) => w.status === 'locked');
  if (lockedWeeks.length < 4) {
    res.status(400).json({ error: 'Chu kỳ cần đủ 4 tuần đã khóa hoàn tất trước khi xử lý xóa dữ liệu.' });
    return;
  }

  const tx = db.transaction(() => {
    const now = nowIso();
    const weekIds = weeks.map((w) => w.week_id);
    const weekPlaceholders = weekIds.map(() => '?').join(',');

    // 1. Build independent Cycle_Summary_Reports for every student who participated in those weeks
    const students = db
      .prepare('SELECT DISTINCT s.student_id, s.student_code, s.full_name FROM students s JOIN weekly_results wr ON wr.student_id = s.student_id WHERE wr.week_id IN (' + weekPlaceholders + ')')
      .all(...weekIds) as Array<{ student_id: string; student_code: string; full_name: string }>;

    const upsertReport = db.prepare(`
      INSERT INTO cycle_summary_reports (
        report_id, cycle_id, cycle_number, class_id, student_id, student_code, student_name,
        weekly_scores_json, total_bonus, total_deduction, average_score, approved_comments, report_created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(cycle_id, student_id) DO UPDATE SET
        weekly_scores_json = excluded.weekly_scores_json,
        total_bonus = excluded.total_bonus,
        total_deduction = excluded.total_deduction,
        average_score = excluded.average_score,
        approved_comments = excluded.approved_comments
    `);

    for (const st of students) {
      const wrRows = db
        .prepare(`
          SELECT wr.*, wp.week_number
          FROM weekly_results wr
          JOIN weekly_periods wp ON wp.week_id = wr.week_id
          WHERE wr.student_id = ? AND wr.week_id IN (${weekPlaceholders})
          ORDER BY wp.week_number ASC
        `)
        .all(st.student_id, ...weekIds) as any[];

      const weeklyScores = wrRows.map((r) => ({
        week_id: r.week_id,
        week_number: r.week_number,
        starting_score: r.starting_score,
        total_deduction: r.total_deduction,
        total_bonus: r.total_bonus,
        final_score: r.final_score,
        classification: r.classification,
        teacher_comment: r.teacher_comment,
      }));

      const totalBonus = wrRows.reduce((s, r) => s + (r.total_bonus || 0), 0);
      const totalDeduction = wrRows.reduce((s, r) => s + (r.total_deduction || 0), 0);
      const avgScore =
        wrRows.length > 0
          ? Number((wrRows.reduce((s, r) => s + r.final_score, 0) / wrRows.length).toFixed(1))
          : 100;
      const combinedComments = wrRows
        .filter((r) => r.teacher_comment?.trim())
        .map((r) => `Tuần ${r.week_number}: ${r.teacher_comment.trim()}`)
        .join(' | ');

      upsertReport.run(
        generateId('rep'),
        cycleId,
        cycle.cycle_number,
        classId,
        st.student_id,
        st.student_code,
        st.full_name,
        JSON.stringify(weeklyScores),
        totalBonus,
        totalDeduction,
        avgScore,
        combinedComments || 'Chưa có nhận xét tuần được lưu.',
        now
      );
    }

    // 2. Delete detailed events and event_students for this cycle ONLY
    db.prepare(`
      DELETE FROM event_students
      WHERE event_id IN (SELECT event_id FROM scoring_events WHERE class_id = ? AND week_id IN (${weekPlaceholders}))
    `).run(classId, ...weekIds);

    const deletedEventsInfo = db
      .prepare(`DELETE FROM scoring_events WHERE class_id = ? AND week_id IN (${weekPlaceholders})`)
      .run(classId, ...weekIds);

    // 3. Mark cycle cleaned (students, weekly_results, cycle_summary_reports, categories remain intact)
    db.prepare(`
      UPDATE four_week_cycles
      SET cycle_status = 'cleaned', confirmed_at = ?, deleted_at = ?
      WHERE cycle_id = ?
    `).run(now, now, cycleId);

    // 4. Audit log stores ONLY action metadata, NEVER deleted event details (PRD V.6 & VIII.11)
    logAudit({
      userId: req.authUser!.user_id,
      userName: req.authUser!.full_name,
      userRole: 'gvcn',
      action: `Xác nhận xóa dữ liệu chi tiết Chu kỳ ${cycle.cycle_number} (4 tuần)`,
      objectType: 'cycle',
      objectId: cycleId,
      reason: `Đã lưu báo cáo tổng hợp và xóa ${deletedEventsInfo.changes} sự kiện chi tiết theo xác nhận của GVCN.`,
    });
  });
  tx();

  broadcastSync('class', classId);
  broadcastSync('admin');
  res.json({
    message: `Đã xử lý Chu kỳ ${cycle.cycle_number}: lưu báo cáo tổng hợp độc lập và xóa dữ liệu chi tiết.`,
  });
});

// Reports & History
app.get('/api/gvcn/reports', requireAuth, requireActiveGvcn, (req: AuthedRequest, res) => {
  const classId = req.authUser!.assigned_class_id!;

  const weeks = db
    .prepare(`
      SELECT
        wp.*,
        cyc.cycle_number,
        cyc.cycle_status,
        (SELECT COUNT(*) FROM scoring_events se WHERE se.week_id = wp.week_id AND se.status = 'active') AS active_events_count
      FROM weekly_periods wp
      JOIN four_week_cycles cyc ON cyc.cycle_id = wp.cycle_id
      WHERE wp.class_id = ?
      ORDER BY wp.week_number ASC
    `)
    .all(classId);

  const weeklyResults = db
    .prepare(`
      SELECT wr.*, s.student_code, s.full_name AS student_name, s.status AS student_status,
             wp.week_number, wp.start_date, wp.end_date, wp.cycle_id, cyc.cycle_status
      FROM weekly_results wr
      JOIN students s ON s.student_id = wr.student_id
      JOIN weekly_periods wp ON wp.week_id = wr.week_id
      JOIN four_week_cycles cyc ON cyc.cycle_id = wp.cycle_id
      WHERE wr.class_id = ?
      ORDER BY wp.week_number DESC, s.student_code ASC
    `)
    .all(classId);

  const cycleReports = db
    .prepare(`
      SELECT csr.*, cyc.start_date, cyc.end_date, cyc.cycle_status, cyc.deleted_at
      FROM cycle_summary_reports csr
      JOIN four_week_cycles cyc ON cyc.cycle_id = csr.cycle_id
      WHERE csr.class_id = ?
      ORDER BY csr.cycle_number DESC, csr.student_code ASC
    `)
    .all(classId)
    .map((r: any) => ({
      ...r,
      weekly_scores: JSON.parse(r.weekly_scores_json),
    }));

  res.json({ weeks, weeklyResults, cycleReports });
});

// AI Comment Suggestion Endpoint (Server-Side Gemini API)
app.post('/api/ai/suggest-comment', requireAuth, requireActiveGvcn, async (req: AuthedRequest, res) => {
  const classId = req.authUser!.assigned_class_id!;
  const { week_id, student_id, style } = req.body as {
    week_id?: string;
    student_id?: string;
    style?: string;
  };

  if (!week_id || !student_id) {
    res.status(400).json({ error: 'Thiếu thông tin tuần hoặc học sinh.' });
    return;
  }

  const week = db
    .prepare('SELECT * FROM weekly_periods WHERE week_id = ? AND class_id = ?')
    .get(week_id, classId) as { week_id: string; week_number: number } | undefined;
  const student = db
    .prepare('SELECT * FROM students WHERE student_id = ? AND class_id = ?')
    .get(student_id, classId) as { student_id: string; full_name: string; student_code: string } | undefined;

  if (!week || !student) {
    res.status(404).json({ error: 'Không tìm thấy dữ liệu học sinh hoặc tuần trong lớp.' });
    return;
  }

  recomputeWeekResults(classId, week_id);

  const currentResult = db
    .prepare('SELECT * FROM weekly_results WHERE week_id = ? AND student_id = ?')
    .get(week_id, student_id) as any;

  const events = db
    .prepare(`
      SELECT se.event_type, se.event_date, se.group_name_snapshot, se.category_name_snapshot,
             se.competition_level, se.award_level, se.competition_name, es.applied_point, es.note
      FROM event_students es
      JOIN scoring_events se ON se.event_id = es.event_id
      WHERE se.week_id = ? AND es.student_id = ? AND se.status = 'active'
      ORDER BY se.event_date ASC
    `)
    .all(week_id, student_id) as any[];

  const violations = events
    .filter((e) => e.event_type === 'violation')
    .map((e) => ({
      date: e.event_date,
      group: e.group_name_snapshot,
      name: e.category_name_snapshot,
      points: e.applied_point,
      note: e.note,
    }));

  const violationGroupCounts: Record<string, number> = {};
  for (const v of violations) {
    violationGroupCounts[v.group] = (violationGroupCounts[v.group] || 0) + 1;
  }

  const achievements = events
    .filter((e) => e.event_type === 'achievement')
    .map((e) => ({
      date: e.event_date,
      level: e.competition_level,
      award: e.award_level,
      competition: e.competition_name,
      points: e.applied_point,
    }));

  const previousWeeks = db
    .prepare(`
      SELECT wp.week_number, wr.final_score, wr.classification, wr.total_deduction, wr.total_bonus, wr.teacher_comment
      FROM weekly_results wr
      JOIN weekly_periods wp ON wp.week_id = wr.week_id
      WHERE wr.student_id = ? AND wr.class_id = ? AND wp.week_number < ?
      ORDER BY wp.week_number DESC LIMIT 4
    `)
    .all(student_id, classId, week.week_number) as any[];

  const previousComments = previousWeeks
    .filter((w) => w.teacher_comment?.trim())
    .map((w) => `Tuần ${w.week_number}: ${w.teacher_comment.trim()}`);

  try {
    const suggestions = await generateStudentCommentSuggestions({
      studentName: student.full_name,
      studentCode: student.student_code,
      weekNumber: week.week_number,
      startingScore: currentResult?.starting_score ?? 100,
      totalDeduction: currentResult?.total_deduction ?? 0,
      totalBonus: currentResult?.total_bonus ?? 0,
      finalScore: currentResult?.final_score ?? 100,
      classification: currentResult?.classification ?? 'Tốt',
      style: style || 'objective',
      violations,
      violationGroupCounts,
      achievements,
      previousWeeks: previousWeeks.map((w) => ({
        week_number: w.week_number,
        final_score: w.final_score,
        classification: w.classification,
        total_deduction: w.total_deduction,
        total_bonus: w.total_bonus,
      })),
      previousComments,
    });

    res.json({ suggestions });
  } catch (err: any) {
    console.error('AI Suggest Error:', err);
    res.status(500).json({
      error: err?.message || 'Không thể kết nối dịch vụ AI gợi ý nhận xét. Vui lòng thử lại.',
    });
  }
});

// --- Server & Vite Middleware ---
async function startServer() {
  const PORT = Number(process.env.PORT || 3000);
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve('dist/index.html'));

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.resolve('dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve('dist/index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FPT Vinh Scoreboard running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
