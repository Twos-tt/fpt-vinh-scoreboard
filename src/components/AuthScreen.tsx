import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  KeyRound,
  Lock,
  LogOut,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { apiFetch, getDeviceLabel, setAuthToken } from '../lib/api';
import type { UserProfile } from '../types';

interface AuthScreenProps {
  currentUser: UserProfile | null;
  onAuthenticated: (user: UserProfile) => void;
  onLogout: () => void;
}

type AuthTab = 'login' | 'register' | 'recover';

export function AuthScreen({ currentUser, onAuthenticated, onLogout }: AuthScreenProps) {
  const [tab, setTab] = useState<AuthTab>('login');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Login form
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Register form
  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [regUnit, setRegUnit] = useState('Trường TH, THCS và THPT FPT Vinh');
  const [regClass, setRegClass] = useState('');
  const [regYear, setRegYear] = useState('2026-2027');
  const [regPassword, setRegPassword] = useState('');

  // Recover form
  const [recEmail, setRecEmail] = useState('');
  const [recCode, setRecCode] = useState('');
  const [recNewPass, setRecNewPass] = useState('');

  if (currentUser && currentUser.account_status !== 'active') {
    const statusMap: Record<string, { title: string; desc: string; icon: React.ReactNode; tone: string }> = {
      pending: {
        title: 'Tài khoản đang chờ Admin phê duyệt',
        desc: `Yêu cầu đăng ký chủ nhiệm lớp ${currentUser.requested_class_name || 'của bạn'} (năm học ${currentUser.school_year}) đã được gửi tới Quản trị viên FPT Vinh. Hệ thống sẽ tự động mở khóa ngay khi Admin phê duyệt và phân công lớp.`,
        icon: <Clock className="w-6 h-6 text-amber-600" />,
        tone: 'border-amber-200 bg-amber-50/70',
      },
      rejected: {
        title: 'Yêu cầu đăng ký chưa được phê duyệt',
        desc: currentUser.rejection_reason
          ? `Lý do từ Admin: ${currentUser.rejection_reason}`
          : 'Vui lòng liên hệ Quản trị viên FPT Vinh để biết thêm chi tiết.',
        icon: <AlertCircle className="w-6 h-6 text-red-600" />,
        tone: 'border-red-200 bg-red-50/70',
      },
      locked: {
        title: 'Tài khoản đang bị tạm khóa',
        desc: 'Tài khoản của bạn hiện đang tạm khóa quyền truy cập. Vui lòng liên hệ Admin nhà trường để mở lại.',
        icon: <Lock className="w-6 h-6 text-red-600" />,
        tone: 'border-red-200 bg-red-50/70',
      },
      inactive: {
        title: 'Tài khoản đã ngừng hoạt động',
        desc: 'Tài khoản này đã chuyển sang trạng thái ngừng hoạt động.',
        icon: <AlertCircle className="w-6 h-6 text-slate-600" />,
        tone: 'border-slate-200 bg-slate-100',
      },
    };

    const info = statusMap[currentUser.account_status] || statusMap.pending;

    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl p-8">
          <div className="flex items-center justify-between mb-6 pb-4 border-b border-slate-100">
            <div>
              <p className="text-xs font-medium text-orange-600">FPT Vinh Scoreboard</p>
              <h1 className="text-xl font-bold text-slate-900 mt-0.5">{currentUser.full_name}</h1>
              <p className="text-sm text-slate-500">{currentUser.email}</p>
            </div>
            <button
              onClick={onLogout}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-4 h-4" />
              Đăng xuất
            </button>
          </div>

          <div className={`border rounded-lg p-5 ${info.tone}`}>
            <div className="flex items-start gap-3.5">
              <div className="mt-0.5 shrink-0">{info.icon}</div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">{info.title}</h2>
                <p className="text-sm text-slate-700 mt-1.5 leading-relaxed">{info.desc}</p>
              </div>
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-slate-100 flex flex-wrap items-center gap-4 text-xs text-slate-500">
            <span>Đơn vị: {currentUser.unit}</span>
            <span aria-hidden="true">·</span>
            <span>Lớp đăng ký: {currentUser.requested_class_name || 'Chưa khai báo'}</span>
            <span aria-hidden="true">·</span>
            <span>Năm học: {currentUser.school_year}</span>
          </div>
        </div>
      </div>
    );
  }

  if (currentUser && currentUser.role === 'gvcn' && !currentUser.assigned_class_id) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl p-8">
          <div className="flex items-center justify-between mb-6 pb-4 border-b border-slate-100">
            <div>
              <p className="text-xs font-medium text-orange-600">FPT Vinh Scoreboard</p>
              <h1 className="text-xl font-bold text-slate-900 mt-0.5">{currentUser.full_name}</h1>
              <p className="text-sm text-slate-500">{currentUser.email}</p>
            </div>
            <button
              onClick={onLogout}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-4 h-4" />
              Đăng xuất
            </button>
          </div>
          <div className="border border-amber-200 bg-amber-50/70 rounded-lg p-5">
            <div className="flex items-start gap-3">
              <Clock className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-base font-semibold text-slate-900">Chưa được gán lớp chủ nhiệm</h2>
                <p className="text-sm text-slate-700 mt-1 leading-relaxed">
                  Tài khoản của bạn đã được kích hoạt nhưng chưa có lớp chủ nhiệm được Admin phân công. Khi Admin gán lớp, giao diện sẽ tự động cập nhật.
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: UserProfile }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          email: loginEmail,
          password: loginPassword,
          deviceLabel: getDeviceLabel(),
        }),
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          full_name: regName,
          email: regEmail,
          phone: regPhone,
          unit: regUnit,
          requested_class_name: regClass,
          school_year: regYear,
          password: regPassword,
        }),
      });
      setSuccessMsg(res.message);
      setTab('login');
      setLoginEmail(regEmail);
      setLoginPassword('');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function handleRecover(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccessMsg(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/recover-password', {
        method: 'POST',
        body: JSON.stringify({
          email: recEmail,
          recoveryCode: recCode,
          newPassword: recNewPass,
        }),
      });
      setSuccessMsg(res.message);
      setTab('login');
      setLoginEmail(recEmail);
      setLoginPassword('');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function fillSampleAccount(email: string) {
    setTab('login');
    setLoginEmail(email);
    setLoginPassword('FptVinh@2026');
    setError(null);
  }

  return (
    <div className="min-h-screen bg-slate-50 grid lg:grid-cols-12">
      {/* Left Authority Panel */}
      <div className="lg:col-span-5 bg-slate-900 text-white p-8 lg:p-12 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-slate-800">
        <div>
          <div className="h-1 w-14 bg-orange-500 rounded-full mb-8" />
          <p className="text-sm font-medium text-orange-400">
            Trường TH, THCS và THPT FPT Vinh · Năm học 2026–2027
          </p>
          <h1 className="text-3xl lg:text-4xl font-bold tracking-tight text-white mt-3 text-balance">
            FPT Vinh Scoreboard
          </h1>
          <p className="text-slate-300 mt-4 text-base leading-relaxed max-w-md">
            Hệ thống quản lý điểm nề nếp, ghi nhận vi phạm, thành tích và tổng hợp nhận xét học sinh theo tuần dành cho Giáo viên chủ nhiệm và Quản trị viên.
          </p>

          <div className="mt-10 space-y-5 border-t border-slate-800 pt-8">
            <div>
              <h3 className="text-sm font-semibold text-white">01. Khởi tạo 100 điểm mỗi tuần</h3>
              <p className="text-sm text-slate-400 mt-1">
                Công thức chuẩn Max(0, 100 - Trừ + Cộng) tính riêng từng học sinh, đồng bộ tức thì mọi thiết bị.
              </p>
            </div>
            <div>
              <h3 className="text-sm font-semibold text-white">02. AI gợi ý nhận xét sư phạm</h3>
              <p className="text-sm text-slate-400 mt-1">
                Phân tích dữ liệu vi phạm, thành tích thực tế với 6 phong cách ngôn ngữ, GVCN kiểm duyệt trước khi lưu.
              </p>
            </div>
            <div>
              <h3 className="text-sm font-semibold text-white">03. Chu kỳ 4 tuần & lưu trữ độc lập</h3>
              <p className="text-sm text-slate-400 mt-1">
                Chủ động xuất Excel/PDF và dọn dữ liệu chi tiết có xác nhận, giữ nguyên báo cáo tổng hợp xuyên suốt năm học.
              </p>
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-500 mt-10 pt-6 border-t border-slate-800">
          Hệ thống lưu trữ trực tuyến · Phân quyền theo lớp chủ nhiệm
        </p>
      </div>

      {/* Right Interactive Auth Panel */}
      <div className="lg:col-span-7 flex items-center justify-center p-6 lg:p-12">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-6 sm:p-8">
          {/* Segmented Tab Controls */}
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg mb-6">
            <button
              type="button"
              onClick={() => {
                setTab('login');
                setError(null);
              }}
              className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Đăng nhập
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('register');
                setError(null);
              }}
              className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Đăng ký GVCN
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('recover');
                setError(null);
              }}
              className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === 'recover' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Khôi phục MK
            </button>
          </div>

          {error && (
            <div className="mb-5 p-3.5 rounded-lg border border-red-200 bg-red-50 text-sm text-red-700 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {successMsg && (
            <div className="mb-5 p-3.5 rounded-lg border border-emerald-200 bg-emerald-50 text-sm text-emerald-800 flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{successMsg}</span>
            </div>
          )}

          {tab === 'login' && (
            <>
              <h2 className="text-xl font-bold text-slate-900">Đăng nhập hệ thống</h2>
              <p className="text-sm text-slate-500 mt-1">
                Sử dụng email công việc FPT Edu để đồng bộ dữ liệu trên mọi thiết bị.
              </p>

              <form onSubmit={handleLogin} className="mt-5 space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">Email công việc</label>
                  <input
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="ten.gv@fpt.edu.vn"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1.5">Mật khẩu</label>
                  <input
                    type="password"
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500 focus:border-orange-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                >
                  {loading ? 'Đang xác thực...' : 'Đăng nhập'}
                </button>
              </form>

              <div className="mt-6 pt-5 border-t border-slate-200">
                <p className="text-xs font-medium text-slate-500 mb-2.5">
                  Tài khoản kiểm thử nhanh (Mật khẩu mặc định: <span className="font-mono text-slate-800">FptVinh@2026</span>)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => fillSampleAccount('tutgt@fpt.edu.vn')}
                    className="flex items-center justify-between px-3 py-2 text-left text-xs border border-slate-200 hover:border-orange-400 hover:bg-orange-50/40 rounded-lg transition-colors cursor-pointer"
                  >
                    <div>
                      <p className="font-semibold text-slate-900">Admin hệ thống</p>
                      <p className="text-slate-500 truncate">tutgt@fpt.edu.vn</p>
                    </div>
                    <ShieldCheck className="w-4 h-4 text-slate-600 shrink-0" />
                  </button>
                  <button
                    type="button"
                    onClick={() => fillSampleAccount('gvcn.10a1@fpt.edu.vn')}
                    className="flex items-center justify-between px-3 py-2 text-left text-xs border border-slate-200 hover:border-orange-400 hover:bg-orange-50/40 rounded-lg transition-colors cursor-pointer"
                  >
                    <div>
                      <p className="font-semibold text-slate-900">GVCN Lớp 10A1</p>
                      <p className="text-slate-500 truncate">gvcn.10a1@fpt.edu.vn</p>
                    </div>
                    <UserPlus className="w-4 h-4 text-orange-600 shrink-0" />
                  </button>
                </div>
              </div>
            </>
          )}

          {tab === 'register' && (
            <>
              <h2 className="text-xl font-bold text-slate-900">Đăng ký tài khoản GVCN</h2>
              <p className="text-sm text-slate-500 mt-1">
                Yêu cầu sẽ ở trạng thái Chờ phê duyệt cho đến khi Admin xác nhận và gán lớp.
              </p>

              <form onSubmit={handleRegister} className="mt-5 space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Họ và tên *</label>
                    <input
                      type="text"
                      required
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      placeholder="Nguyễn Văn A"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Số điện thoại</label>
                    <input
                      type="tel"
                      value={regPhone}
                      onChange={(e) => setRegPhone(e.target.value)}
                      placeholder="09xx.xxx.xxx"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Email công việc *</label>
                  <input
                    type="email"
                    required
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="giaovien@fpt.edu.vn"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Đơn vị công tác</label>
                  <input
                    type="text"
                    value={regUnit}
                    onChange={(e) => setRegUnit(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Lớp chủ nhiệm *</label>
                    <input
                      type="text"
                      required
                      value={regClass}
                      onChange={(e) => setRegClass(e.target.value)}
                      placeholder="VD: 11A3"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">Năm học</label>
                    <input
                      type="text"
                      value={regYear}
                      onChange={(e) => setRegYear(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Mật khẩu (tối thiểu 6 ký tự) *</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                >
                  {loading ? 'Đang gửi yêu cầu...' : 'Gửi yêu cầu đăng ký'}
                </button>
              </form>
            </>
          )}

          {tab === 'recover' && (
            <>
              <h2 className="text-xl font-bold text-slate-900">Khôi phục quyền truy cập</h2>
              <p className="text-sm text-slate-500 mt-1">
                Nhập mã khôi phục 8 ký tự do Admin nhà trường cấp để đặt lại mật khẩu an toàn.
              </p>

              <form onSubmit={handleRecover} className="mt-5 space-y-4">
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Email tài khoản</label>
                  <input
                    type="email"
                    required
                    value={recEmail}
                    onChange={(e) => setRecEmail(e.target.value)}
                    placeholder="giaovien@fpt.edu.vn"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Mã khôi phục từ Admin</label>
                  <input
                    type="text"
                    required
                    value={recCode}
                    onChange={(e) => setRecCode(e.target.value)}
                    placeholder="VD: A1B2C3D4"
                    className="w-full px-3.5 py-2.5 text-sm font-mono uppercase border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-slate-700 mb-1">Mật khẩu mới</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={recNewPass}
                    onChange={(e) => setRecNewPass(e.target.value)}
                    placeholder="Tối thiểu 6 ký tự"
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500"
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
                >
                  <KeyRound className="w-4 h-4" />
                  {loading ? 'Đang xử lý...' : 'Đặt lại mật khẩu'}
                </button>
              </form>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
