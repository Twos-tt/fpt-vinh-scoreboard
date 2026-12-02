import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BookOpenCheck,
  Check,
  Edit3,
  History,
  KeyRound,
  LayoutDashboard,
  Lock,
  LogOut,
  Menu,
  Plus,
  RefreshCw,
  Shield,
  Unlock,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { AuditLog, ClassInfo, FourWeekCycle, UserProfile } from '../types';

type AdminTab = 'overview' | 'requests' | 'accounts' | 'classes' | 'cycles' | 'logs';

interface AdminConsoleProps {
  currentUser: UserProfile;
  syncTick: number;
  isOffline: boolean;
  onLogout: () => void;
}

export function AdminConsole({ currentUser, syncTick, isOffline, onLogout }: AdminConsoleProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [stats, setStats] = useState<any>(null);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [classes, setClasses] = useState<(ClassInfo & { active_student_count?: number })[]>([]);
  const [cycles, setCycles] = useState<(FourWeekCycle & { teacher_email?: string; school_year?: string })[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Modals
  const [approveTarget, setApproveTarget] = useState<UserProfile | null>(null);
  const [approveClassId, setApproveClassId] = useState<string>('');
  const [approveCreateName, setApproveCreateName] = useState<string>('');

  const [rejectTarget, setRejectTarget] = useState<UserProfile | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  const [editUserTarget, setEditUserTarget] = useState<UserProfile | null>(null);
  const [editForm, setEditForm] = useState({ full_name: '', phone: '', unit: '', school_year: '', requested_class_name: '' });

  const [recoveryInfo, setRecoveryInfo] = useState<{ userName: string; code: string; expiresAt: string } | null>(null);

  // New class form
  const [newClassName, setNewClassName] = useState('');
  const [newClassYear, setNewClassYear] = useState('2026-2027');
  const [newClassTeacherId, setNewClassTeacherId] = useState('');

  const loadData = useCallback(async () => {
    try {
      const [ov, usr, cls, cyc, lg] = await Promise.all([
        apiFetch<{ stats: any; recentLogs: AuditLog[] }>('/api/admin/overview'),
        apiFetch<{ users: UserProfile[] }>('/api/admin/users'),
        apiFetch<{ classes: any[] }>('/api/admin/classes'),
        apiFetch<{ cycles: any[] }>('/api/admin/cycles'),
        apiFetch<{ logs: AuditLog[] }>('/api/admin/audit-logs'),
      ]);
      setStats(ov.stats);
      setUsers(usr.users);
      setClasses(cls.classes);
      setCycles(cyc.cycles);
      setLogs(lg.logs);
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData, syncTick]);

  const pendingUsers = users.filter((u) => u.account_status === 'pending');

  const navItems: { id: AdminTab; label: string; icon: React.ReactNode; count?: number }[] = [
    { id: 'overview', label: 'Tổng quan quản trị', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'requests', label: 'Yêu cầu đăng ký', icon: <UserCheck className="w-4 h-4" />, count: pendingUsers.length },
    { id: 'accounts', label: 'Quản lý tài khoản GVCN', icon: <Users className="w-4 h-4" /> },
    { id: 'classes', label: 'Quản lý phân công lớp', icon: <BookOpenCheck className="w-4 h-4" /> },
    { id: 'cycles', label: 'Theo dõi chu kỳ dữ liệu', icon: <RefreshCw className="w-4 h-4" /> },
    { id: 'logs', label: 'Nhật ký hệ thống', icon: <History className="w-4 h-4" /> },
  ];

  async function handleApproveSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!approveTarget) return;
    try {
      await apiFetch(`/api/admin/users/${approveTarget.user_id}/approve`, {
        method: 'POST',
        body: JSON.stringify({
          class_id: approveClassId || undefined,
          create_class_name: approveClassId ? undefined : approveCreateName,
          school_year: approveTarget.school_year,
        }),
      });
      setBanner({ type: 'success', text: `Đã phê duyệt tài khoản ${approveTarget.full_name}.` });
      setApproveTarget(null);
      loadData();
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message });
    }
  }

  async function handleRejectSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!rejectTarget) return;
    try {
      await apiFetch(`/api/admin/users/${rejectTarget.user_id}/reject`, {
        method: 'POST',
        body: JSON.stringify({ reason: rejectReason }),
      });
      setBanner({ type: 'success', text: `Đã từ chối đăng ký của ${rejectTarget.full_name}.` });
      setRejectTarget(null);
      setRejectReason('');
      loadData();
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message });
    }
  }

  async function handleStatusChange(user: UserProfile, status: 'active' | 'locked' | 'inactive') {
    try {
      await apiFetch(`/api/admin/users/${user.user_id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ account_status: status }),
      });
      setBanner({ type: 'success', text: `Đã cập nhật trạng thái tài khoản ${user.full_name}.` });
      loadData();
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message });
    }
  }

  async function handleEditUserSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!editUserTarget) return;
    try {
      await apiFetch(`/api/admin/users/${editUserTarget.user_id}`, {
        method: 'PATCH',
        body: JSON.stringify(editForm),
      });
      setBanner({ type: 'success', text: 'Đã cập nhật thông tin GVCN.' });
      setEditUserTarget(null);
      loadData();
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message });
    }
  }

  async function handleIssueRecoveryCode(user: UserProfile) {
    try {
      const res = await apiFetch<{ recoveryCode: string; expiresAt: string }>(
        `/api/admin/users/${user.user_id}/recovery-code`,
        { method: 'POST' }
      );
      setRecoveryInfo({ userName: user.full_name, code: res.recoveryCode, expiresAt: res.expiresAt });
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message });
    }
  }

  async function handleCreateClass(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/admin/classes', {
        method: 'POST',
        body: JSON.stringify({
          class_name: newClassName,
          school_year: newClassYear,
          homeroom_teacher_id: newClassTeacherId || null,
        }),
      });
      setBanner({ type: 'success', text: `Đã tạo lớp ${newClassName}.` });
      setNewClassName('');
      setNewClassTeacherId('');
      loadData();
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message });
    }
  }

  async function handleAssignTeacher(classId: string, teacherId: string) {
    try {
      await apiFetch(`/api/admin/classes/${classId}/assign`, {
        method: 'POST',
        body: JSON.stringify({ homeroom_teacher_id: teacherId || null }),
      });
      setBanner({ type: 'success', text: 'Đã cập nhật phân công GVCN.' });
      loadData();
    } catch (err: any) {
      setBanner({ type: 'error', text: err.message });
    }
  }

  const statusLabel: Record<string, { text: string; cls: string }> = {
    pending: { text: 'Chờ phê duyệt', cls: 'text-amber-700' },
    active: { text: 'Đang hoạt động', cls: 'text-emerald-700' },
    rejected: { text: 'Bị từ chối', cls: 'text-red-700' },
    locked: { text: 'Tạm khóa', cls: 'text-red-700' },
    inactive: { text: 'Ngừng hoạt động', cls: 'text-slate-500' },
  };

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col bg-slate-900 text-slate-100 shrink-0 border-r border-slate-800">
        <div className="p-5 border-b border-slate-800">
          <div className="h-1 w-10 bg-orange-500 rounded-full mb-3" />
          <h1 className="text-base font-bold text-white tracking-tight whitespace-nowrap">FPT Vinh Scoreboard</h1>
          <p className="text-xs text-slate-400 mt-1">Cổng Quản trị · 2026–2027</p>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === item.id
                  ? 'bg-orange-600 text-white'
                  : 'text-slate-300 hover:bg-slate-800 hover:text-white'
              }`}
            >
              <span className="flex items-center gap-2.5 truncate">
                {item.icon}
                <span className="truncate">{item.label}</span>
              </span>
              {typeof item.count === 'number' && item.count > 0 && (
                <span className="font-mono tabular-nums text-xs font-semibold px-1.5 py-0.5 rounded bg-slate-800 text-orange-300">
                  {item.count}
                </span>
              )}
            </button>
          ))}
        </nav>

        <div className="p-4 border-t border-slate-800">
          <p className="text-xs font-semibold text-white truncate">{currentUser.full_name}</p>
          <p className="text-xs text-slate-400 truncate mt-0.5">{currentUser.email}</p>
          <button
            onClick={onLogout}
            className="mt-3 w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            Đăng xuất
          </button>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-slate-900/60" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative w-72 bg-slate-900 text-white flex flex-col h-full p-4">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <span className="font-bold text-base">Quản trị FPT Vinh</span>
              <button onClick={() => setMobileMenuOpen(false)} className="p-1.5 text-slate-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 mt-4 space-y-1">
              {navItems.map((item) => (
                <button
                  key={item.id}
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-lg ${
                    activeTab === item.id ? 'bg-orange-600 text-white' : 'text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    {item.icon}
                    <span>{item.label}</span>
                  </span>
                  {typeof item.count === 'number' && item.count > 0 && (
                    <span className="font-mono text-xs">{item.count}</span>
                  )}
                </button>
              ))}
            </nav>
            <button
              onClick={onLogout}
              className="mt-4 w-full inline-flex items-center justify-center gap-2 px-3 py-2.5 text-sm font-medium text-white bg-slate-800 rounded-lg"
            >
              <LogOut className="w-4 h-4" />
              Đăng xuất
            </button>
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-slate-200 px-4 sm:px-8 h-16 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900"
              aria-label="Mở menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm text-slate-500 truncate">
              <span className="font-medium text-slate-900 whitespace-nowrap">Quản trị hệ thống</span>
              <span aria-hidden="true">/</span>
              <span className="truncate">{navItems.find((n) => n.id === activeTab)?.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden sm:inline-flex items-center gap-1.5 text-xs font-medium text-slate-600">
              <Shield className="w-3.5 h-3.5 text-orange-600" />
              Giới hạn quyền: Admin không tự chỉnh điểm học sinh
            </span>
          </div>
        </header>

        {isOffline && (
          <div className="bg-amber-50 border-b border-amber-200 px-6 py-2.5 text-xs font-medium text-amber-800 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Mất kết nối đồng bộ máy chủ trực tuyến. Hệ thống đang thử kết nối lại...</span>
          </div>
        )}

        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto space-y-6">
          {banner && (
            <div
              className={`p-3.5 rounded-lg border text-sm flex items-center justify-between gap-3 ${
                banner.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              <span>{banner.text}</span>
              <button onClick={() => setBanner(null)} className="text-xs font-semibold hover:underline">
                Đóng
              </button>
            </div>
          )}

          {loading ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
              Đang tải dữ liệu quản trị...
            </div>
          ) : (
            <>
              {activeTab === 'overview' && stats && (
                <div className="space-y-6">
                  <div>
                    <h2 className="text-2xl font-bold text-slate-900">Tổng quan quản trị hệ thống</h2>
                    <p className="text-sm text-slate-500 mt-1">
                      Theo dõi tài khoản GVCN, phân công lớp chủ nhiệm và trạng thái chu kỳ 4 tuần toàn trường.
                    </p>
                  </div>

                  <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
                    {[
                      { label: 'Tổng tài khoản GVCN', value: stats.total_gvcn, tone: 'text-slate-900' },
                      { label: 'Chờ phê duyệt', value: stats.pending, tone: 'text-amber-600' },
                      { label: 'Đang hoạt động', value: stats.active, tone: 'text-emerald-600' },
                      { label: 'Tài khoản bị khóa', value: stats.locked, tone: 'text-red-600' },
                      { label: 'Lớp đã gán GVCN', value: stats.assigned_classes, tone: 'text-slate-900' },
                      { label: 'Chu kỳ cần xử lý', value: stats.cycles_ready_for_cleanup, tone: 'text-orange-600' },
                    ].map((card) => (
                      <div key={card.label} className="bg-white border border-slate-200 rounded-xl p-4">
                        <p className="text-xs font-medium text-slate-500">{card.label}</p>
                        <p className={`text-2xl font-bold font-mono tabular-nums mt-2 ${card.tone}`}>
                          {card.value}
                        </p>
                      </div>
                    ))}
                  </div>

                  <div className="grid lg:grid-cols-2 gap-6">
                    <div className="bg-white border border-slate-200 rounded-xl p-6">
                      <div className="flex items-center justify-between mb-4">
                        <h3 className="text-base font-bold text-slate-900">Yêu cầu đăng ký chờ duyệt</h3>
                        <button
                          onClick={() => setActiveTab('requests')}
                          className="text-xs font-semibold text-orange-600 hover:underline cursor-pointer"
                        >
                          Xem tất cả
                        </button>
                      </div>
                      {pendingUsers.length === 0 ? (
                        <p className="text-sm text-slate-500 py-6 text-center">Không có yêu cầu đăng ký nào đang chờ.</p>
                      ) : (
                        <div className="divide-y divide-slate-100">
                          {pendingUsers.map((u) => (
                            <div key={u.user_id} className="py-3 flex items-center justify-between gap-3">
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-slate-900 truncate">{u.full_name}</p>
                                <p className="text-xs text-slate-500 truncate">
                                  {u.email} · Lớp {u.requested_class_name} · {u.school_year}
                                </p>
                              </div>
                              <button
                                onClick={() => {
                                  setApproveTarget(u);
                                  const match = classes.find(
                                    (c) => c.class_name.toLowerCase() === u.requested_class_name.toLowerCase()
                                  );
                                  setApproveClassId(match ? match.class_id : '');
                                  setApproveCreateName(u.requested_class_name);
                                }}
                                className="px-3 py-1.5 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                              >
                                Duyệt
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="bg-white border border-slate-200 rounded-xl p-6">
                      <div className="flex items-center justify-between mb-4">
                        <h3 className="text-base font-bold text-slate-900">Nhật ký hoạt động gần nhất</h3>
                        <button
                          onClick={() => setActiveTab('logs')}
                          className="text-xs font-semibold text-orange-600 hover:underline cursor-pointer"
                        >
                          Chi tiết nhật ký
                        </button>
                      </div>
                      <div className="divide-y divide-slate-100">
                        {logs.slice(0, 5).map((l) => (
                          <div key={l.log_id} className="py-2.5">
                            <p className="text-sm font-medium text-slate-900">{l.action}</p>
                            <p className="text-xs text-slate-500 mt-0.5">
                              {l.user_name} · {new Date(l.timestamp).toLocaleString('vi-VN')}
                              {l.reason ? ` · ${l.reason}` : ''}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'requests' && (
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="p-6 border-b border-slate-200">
                    <h2 className="text-lg font-bold text-slate-900">Yêu cầu đăng ký tài khoản GVCN</h2>
                    <p className="text-sm text-slate-500 mt-0.5">
                      Kiểm tra thông tin công tác, phê duyệt kèm phân công lớp hoặc từ chối đăng ký.
                    </p>
                  </div>
                  {pendingUsers.length === 0 ? (
                    <div className="p-10 text-center text-sm text-slate-500">
                      Hiện không có yêu cầu đăng ký nào ở trạng thái Chờ phê duyệt.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm text-left">
                        <thead className="bg-slate-50 text-slate-600 text-xs border-b border-slate-200">
                          <tr>
                            <th className="py-3 px-4 font-semibold">Giáo viên</th>
                            <th className="py-3 px-4 font-semibold">Email & SĐT</th>
                            <th className="py-3 px-4 font-semibold">Đơn vị công tác</th>
                            <th className="py-3 px-4 font-semibold">Lớp khai báo</th>
                            <th className="py-3 px-4 font-semibold text-right">Thao tác</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {pendingUsers.map((u) => (
                            <tr key={u.user_id} className="hover:bg-slate-50">
                              <td className="py-3 px-4 font-medium text-slate-900">{u.full_name}</td>
                              <td className="py-3 px-4 text-slate-600">
                                <div>{u.email}</div>
                                <div className="text-xs text-slate-400">{u.phone || 'Chưa nhập SĐT'}</div>
                              </td>
                              <td className="py-3 px-4 text-slate-600">{u.unit}</td>
                              <td className="py-3 px-4 font-medium text-slate-900">
                                {u.requested_class_name} · {u.school_year}
                              </td>
                              <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                                <button
                                  onClick={() => {
                                    setApproveTarget(u);
                                    const match = classes.find(
                                      (c) => c.class_name.toLowerCase() === u.requested_class_name.toLowerCase()
                                    );
                                    setApproveClassId(match ? match.class_id : '');
                                    setApproveCreateName(u.requested_class_name);
                                  }}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                  Phê duyệt
                                </button>
                                <button
                                  onClick={() => {
                                    setRejectTarget(u);
                                    setRejectReason('');
                                  }}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg cursor-pointer"
                                >
                                  <X className="w-3.5 h-3.5" />
                                  Từ chối
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'accounts' && (
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="p-6 border-b border-slate-200">
                    <h2 className="text-lg font-bold text-slate-900">Quản lý tài khoản GVCN</h2>
                    <p className="text-sm text-slate-500 mt-0.5">
                      Cập nhật thông tin, khóa/mở tài khoản hoặc cấp mã khôi phục quyền truy cập.
                    </p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead className="bg-slate-50 text-slate-600 text-xs border-b border-slate-200">
                        <tr>
                          <th className="py-3 px-4 font-semibold">Họ và tên</th>
                          <th className="py-3 px-4 font-semibold">Email · SĐT</th>
                          <th className="py-3 px-4 font-semibold">Lớp chủ nhiệm</th>
                          <th className="py-3 px-4 font-semibold">Trạng thái</th>
                          <th className="py-3 px-4 font-semibold text-right">Thao tác quản trị</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {users.map((u) => {
                          const st = statusLabel[u.account_status] || statusLabel.pending;
                          return (
                            <tr key={u.user_id} className="hover:bg-slate-50">
                              <td className="py-3 px-4">
                                <div className="font-semibold text-slate-900">{u.full_name}</div>
                                <div className="text-xs text-slate-500">{u.unit}</div>
                              </td>
                              <td className="py-3 px-4 text-slate-600">
                                <div>{u.email}</div>
                                <div className="text-xs text-slate-400">{u.phone || '—'}</div>
                              </td>
                              <td className="py-3 px-4 font-medium text-slate-800">
                                {u.assigned_class_name ? `Lớp ${u.assigned_class_name}` : `Chưa gán (YC: ${u.requested_class_name || '—'})`}
                              </td>
                              <td className={`py-3 px-4 font-semibold ${st.cls}`}>{st.text}</td>
                              <td className="py-3 px-4 text-right space-x-1.5 whitespace-nowrap">
                                <button
                                  onClick={() => {
                                    setEditUserTarget(u);
                                    setEditForm({
                                      full_name: u.full_name,
                                      phone: u.phone,
                                      unit: u.unit,
                                      school_year: u.school_year,
                                      requested_class_name: u.requested_class_name,
                                    });
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                  Sửa
                                </button>
                                <button
                                  onClick={() => handleIssueRecoveryCode(u)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                                >
                                  <KeyRound className="w-3.5 h-3.5" />
                                  Cấp mã MK
                                </button>
                                {u.account_status === 'active' ? (
                                  <button
                                    onClick={() => handleStatusChange(u, 'locked')}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-lg cursor-pointer"
                                  >
                                    <Lock className="w-3.5 h-3.5" />
                                    Khóa
                                  </button>
                                ) : (
                                  <button
                                    onClick={() => handleStatusChange(u, 'active')}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg cursor-pointer"
                                  >
                                    <Unlock className="w-3.5 h-3.5" />
                                    Kích hoạt
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {activeTab === 'classes' && (
                <div className="space-y-6">
                  <form
                    onSubmit={handleCreateClass}
                    className="bg-white border border-slate-200 rounded-xl p-6 grid sm:grid-cols-4 gap-4 items-end"
                  >
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Tên lớp mới *</label>
                      <input
                        type="text"
                        required
                        value={newClassName}
                        onChange={(e) => setNewClassName(e.target.value)}
                        placeholder="VD: 12A1"
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Năm học</label>
                      <input
                        type="text"
                        value={newClassYear}
                        onChange={(e) => setNewClassYear(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Gán GVCN (tùy chọn)</label>
                      <select
                        value={newClassTeacherId}
                        onChange={(e) => setNewClassTeacherId(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                      >
                        <option value="">-- Chưa phân công --</option>
                        {users
                          .filter((u) => u.account_status === 'active')
                          .map((u) => (
                            <option key={u.user_id} value={u.user_id}>
                              {u.full_name} ({u.email})
                            </option>
                          ))}
                      </select>
                    </div>
                    <button
                      type="submit"
                      className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-4 h-4" />
                      Tạo lớp
                    </button>
                  </form>

                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="p-6 border-b border-slate-200">
                      <h2 className="text-lg font-bold text-slate-900">Danh sách lớp và phân công chủ nhiệm</h2>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm text-left">
                        <thead className="bg-slate-50 text-slate-600 text-xs border-b border-slate-200">
                          <tr>
                            <th className="py-3 px-4 font-semibold">Lớp</th>
                            <th className="py-3 px-4 font-semibold">Năm học</th>
                            <th className="py-3 px-4 font-semibold text-right">Sĩ số</th>
                            <th className="py-3 px-4 font-semibold">GVCN phụ trách</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {classes.map((c) => (
                            <tr key={c.class_id} className="hover:bg-slate-50">
                              <td className="py-3 px-4 font-bold text-slate-900">{c.class_name}</td>
                              <td className="py-3 px-4 text-slate-600">{c.school_year}</td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-800">
                                {c.active_student_count ?? 0}
                              </td>
                              <td className="py-3 px-4">
                                <select
                                  value={c.homeroom_teacher_id || ''}
                                  onChange={(e) => handleAssignTeacher(c.class_id, e.target.value)}
                                  className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-orange-500"
                                >
                                  <option value="">-- Chưa gán GVCN --</option>
                                  {users
                                    .filter((u) => u.account_status === 'active')
                                    .map((u) => (
                                      <option key={u.user_id} value={u.user_id}>
                                        {u.full_name} ({u.email})
                                      </option>
                                    ))}
                                </select>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'cycles' && (
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="p-6 border-b border-slate-200">
                    <h2 className="text-lg font-bold text-slate-900">Theo dõi chu kỳ xử lý dữ liệu 4 tuần</h2>
                    <p className="text-sm text-slate-500 mt-0.5">
                      Admin giám sát tiến độ xử lý dữ liệu định kỳ của từng lớp; chỉ GVCN chủ nhiệm mới có quyền xác nhận xóa.
                    </p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead className="bg-slate-50 text-slate-600 text-xs border-b border-slate-200">
                        <tr>
                          <th className="py-3 px-4 font-semibold">Lớp · Chu kỳ</th>
                          <th className="py-3 px-4 font-semibold">GVCN</th>
                          <th className="py-3 px-4 font-semibold text-right">Tuần hoàn thành</th>
                          <th className="py-3 px-4 font-semibold text-right">Sự kiện chi tiết</th>
                          <th className="py-3 px-4 font-semibold">Trạng thái xử lý</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {cycles.map((cyc) => {
                          const statusTxt =
                            cyc.cycle_status === 'cleaned'
                              ? 'Đã xóa dữ liệu chi tiết'
                              : cyc.cycle_status === 'ready_for_cleanup'
                                ? 'Chờ GVCN xác nhận xử lý'
                                : 'Đang trong chu kỳ';
                          const statusCls =
                            cyc.cycle_status === 'cleaned'
                              ? 'text-emerald-700'
                              : cyc.cycle_status === 'ready_for_cleanup'
                                ? 'text-orange-600 font-semibold'
                                : 'text-slate-600';
                          return (
                            <tr key={cyc.cycle_id} className="hover:bg-slate-50">
                              <td className="py-3 px-4 font-semibold text-slate-900">
                                Lớp {cyc.class_name} · Chu kỳ {cyc.cycle_number}
                              </td>
                              <td className="py-3 px-4 text-slate-600">{cyc.teacher_name || 'Chưa gán'}</td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums">
                                {cyc.completed_weeks_count}/4
                              </td>
                              <td className="py-3 px-4 text-right font-mono tabular-nums">
                                {cyc.detail_events_count ?? 0}
                              </td>
                              <td className={`py-3 px-4 ${statusCls}`}>{statusTxt}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {activeTab === 'logs' && (
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="p-6 border-b border-slate-200">
                    <h2 className="text-lg font-bold text-slate-900">Nhật ký hệ thống</h2>
                    <p className="text-sm text-slate-500 mt-0.5">
                      Lưu vết mọi thao tác quản trị, khóa/mở tuần, thay đổi ngưỡng xếp loại và xác nhận xóa chu kỳ.
                    </p>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm text-left">
                      <thead className="bg-slate-50 text-slate-600 text-xs border-b border-slate-200">
                        <tr>
                          <th className="py-3 px-4 font-semibold">Thời gian</th>
                          <th className="py-3 px-4 font-semibold">Người thực hiện</th>
                          <th className="py-3 px-4 font-semibold">Hành động</th>
                          <th className="py-3 px-4 font-semibold">Chi tiết / Lý do</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {logs.map((l) => (
                          <tr key={l.log_id} className="hover:bg-slate-50">
                            <td className="py-3 px-4 font-mono text-xs text-slate-500 whitespace-nowrap">
                              {new Date(l.timestamp).toLocaleString('vi-VN')}
                            </td>
                            <td className="py-3 px-4 font-medium text-slate-800">
                              {l.user_name} · <span className="text-xs text-slate-500 uppercase">{l.user_role}</span>
                            </td>
                            <td className="py-3 px-4 font-semibold text-slate-900">{l.action}</td>
                            <td className="py-3 px-4 text-slate-600">{l.reason || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      {/* Approve Modal */}
      {approveTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleApproveSubmit} className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900">Phê duyệt tài khoản GVCN</h3>
            <p className="text-sm text-slate-600">
              Giáo viên: <span className="font-semibold text-slate-900">{approveTarget.full_name}</span> ({approveTarget.email})
            </p>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Gán vào lớp có sẵn</label>
              <select
                value={approveClassId}
                onChange={(e) => setApproveClassId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">-- Tạo mới theo tên lớp bên dưới --</option>
                {classes.map((c) => (
                  <option key={c.class_id} value={c.class_id}>
                    Lớp {c.class_name} ({c.school_year})
                  </option>
                ))}
              </select>
            </div>
            {!approveClassId && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Tên lớp mới sẽ khởi tạo</label>
                <input
                  type="text"
                  required
                  value={approveCreateName}
                  onChange={(e) => setApproveCreateName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setApproveTarget(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg cursor-pointer"
              >
                Xác nhận duyệt
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Reject Modal */}
      {rejectTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleRejectSubmit} className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900">Từ chối đăng ký GVCN</h3>
            <p className="text-sm text-slate-600">Tài khoản: {rejectTarget.full_name}</p>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Lý do từ chối *</label>
              <textarea
                required
                rows={3}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="VD: Email chưa khớp danh sách phân công chủ nhiệm"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
              >
                Xác nhận từ chối
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit User Modal */}
      {editUserTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleEditUserSubmit} className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-3.5">
            <h3 className="text-lg font-bold text-slate-900">Cập nhật thông tin GVCN</h3>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Họ và tên</label>
              <input
                type="text"
                required
                value={editForm.full_name}
                onChange={(e) => setEditForm({ ...editForm, full_name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Số điện thoại</label>
              <input
                type="text"
                value={editForm.phone}
                onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Đơn vị công tác</label>
              <input
                type="text"
                value={editForm.unit}
                onChange={(e) => setEditForm({ ...editForm, unit: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditUserTarget(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg cursor-pointer"
              >
                Lưu thay đổi
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Recovery Code Display Modal */}
      {recoveryInfo && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900">Mã khôi phục quyền truy cập</h3>
            <p className="text-sm text-slate-600">
              Gửi mã dùng 1 lần này cho giáo viên <span className="font-semibold text-slate-900">{recoveryInfo.userName}</span> để đặt lại mật khẩu tại màn hình đăng nhập:
            </p>
            <div className="p-4 bg-slate-100 border border-slate-200 rounded-lg text-center">
              <span className="text-2xl font-mono font-bold tracking-widest text-slate-900">
                {recoveryInfo.code}
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Hiệu lực đến: {new Date(recoveryInfo.expiresAt).toLocaleString('vi-VN')}
            </p>
            <div className="flex justify-end">
              <button
                onClick={() => setRecoveryInfo(null)}
                className="px-4 py-2 text-sm font-semibold text-white bg-slate-900 rounded-lg cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
