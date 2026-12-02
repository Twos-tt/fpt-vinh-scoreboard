import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Download,
  Edit3,
  FileSpreadsheet,
  Search,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { downloadStudentImportTemplate, parseStudentsFromExcel } from '../../lib/export';
import type {
  ClassInfo,
  CycleSummaryReport,
  FourWeekCycle,
  ScoringEvent,
  Student,
  StudentStatus,
  WeeklyPeriod,
  WeeklyResult,
} from '../../types';

interface OverviewProps {
  classInfo: ClassInfo;
  currentWeek: WeeklyPeriod | null;
  results: WeeklyResult[];
  events: ScoringEvent[];
  activeCycle: FourWeekCycle | null;
  students: Student[];
  onNavigate: (tab: any) => void;
}

export function GvcnOverview({
  classInfo,
  currentWeek,
  results,
  events,
  activeCycle,
  students,
  onNavigate,
}: OverviewProps) {
  const activeStudentsCount = students.filter((s) => s.status === 'active').length;
  const activeEvents = events.filter((e) => e.status === 'active');
  const violationCount = activeEvents.filter((e) => e.event_type === 'violation').length;
  const achievementCount = activeEvents.filter((e) => e.event_type === 'achievement').length;

  const avgScore = useMemo(() => {
    if (results.length === 0) return 100;
    const sum = results.reduce((acc, r) => acc + r.final_score, 0);
    return Number((sum / results.length).toFixed(1));
  }, [results]);

  const thresholdCounts = useMemo(() => {
    return classInfo.thresholds.map((t) => ({
      ...t,
      count: results.filter((r) => r.classification === t.label).length,
    }));
  }, [classInfo.thresholds, results]);

  const studentsNeedingAttention = useMemo(() => {
    return [...results]
      .filter((r) => r.final_score < 90 || r.total_deduction > 0)
      .sort((a, b) => a.final_score - b.final_score)
      .slice(0, 6);
  }, [results]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">
            Tổng quan lớp {classInfo.class_name}
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            GVCN {classInfo.homeroom_teacher_name} · Năm học {classInfo.school_year}
            {currentWeek ? ` · Tuần ${currentWeek.week_number} (${currentWeek.start_date} – ${currentWeek.end_date})` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => onNavigate('violations')}
            className="px-4 py-2 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            + Ghi nhận vi phạm
          </button>
          <button
            onClick={() => onNavigate('achievements')}
            className="px-4 py-2 text-sm font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            + Ghi nhận thành tích
          </button>
        </div>
      </div>

      {/* 4-Week Cycle Ready Notification */}
      {activeCycle?.cycle_status === 'ready_for_cleanup' && (
        <div className="p-4 rounded-xl border border-orange-300 bg-orange-50 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-orange-600 shrink-0 mt-0.5" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Chu kỳ {activeCycle.cycle_number} đã hoàn thành đủ 4 tuần đánh giá
              </h3>
              <p className="text-sm text-slate-700 mt-0.5">
                Vui lòng kiểm tra báo cáo tổng hợp, xuất bản sao lưu Excel/PDF và xác nhận xử lý dữ liệu chi tiết.
              </p>
            </div>
          </div>
          <button
            onClick={() => onNavigate('cycles')}
            className="px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            Xử lý chu kỳ 4 tuần
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Sĩ số đang theo học</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-2">{activeStudentsCount}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Điểm TB lớp (tham khảo)</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-2">{avgScore}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Lượt vi phạm tuần này</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-red-600 mt-2">{violationCount}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Lượt thành tích tuần này</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-emerald-600 mt-2">{achievementCount}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs font-medium text-slate-500">Tiến độ chu kỳ 4 tuần</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-orange-600 mt-2">
            {activeCycle ? `${activeCycle.completed_weeks_count}/4` : '0/4'}
          </p>
        </div>
      </div>

      {/* Classification Breakdown */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-base font-bold text-slate-900">Phân bố xếp loại tuần hiện tại</h3>
          <button
            onClick={() => onNavigate('scoreboard')}
            className="text-xs font-semibold text-orange-600 hover:underline cursor-pointer"
          >
            Mở bảng điểm tuần
          </button>
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {thresholdCounts.map((t) => (
            <div key={t.id} className="p-4 border border-slate-200 rounded-lg bg-slate-50/50">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-900">{t.label}</span>
                <span className="text-xs font-mono text-slate-500">
                  {t.max_score === null ? `>= ${t.min_score}` : `${t.min_score}–${t.max_score}`}
                </span>
              </div>
              <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-2">
                {t.count} <span className="text-xs font-sans font-normal text-slate-500">HS</span>
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Two-Column Split: Attention Needed & Recent Events */}
      <div className="grid lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <h3 className="text-base font-bold text-slate-900 mb-4">Học sinh cần quan tâm</h3>
          {studentsNeedingAttention.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">
              Chưa có học sinh bị trừ điểm trong tuần này.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {studentsNeedingAttention.map((r) => (
                <div key={r.student_id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {r.student_name} <span className="font-mono text-xs text-slate-400">· {r.student_code}</span>
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Trừ: <span className="font-mono text-red-600">-{r.total_deduction}</span> · Cộng:{' '}
                      <span className="font-mono text-emerald-600">+{r.total_bonus}</span> · {r.classification}
                    </p>
                  </div>
                  <span className="text-lg font-bold font-mono tabular-nums text-slate-900">{r.final_score}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <h3 className="text-base font-bold text-slate-900 mb-4">Các sự kiện mới nhất</h3>
          {activeEvents.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">Chưa có sự kiện nào được ghi nhận trong tuần.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {activeEvents.slice(0, 6).map((e) => (
                <div key={e.event_id} className="py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 truncate">{e.category_name_snapshot}</p>
                    <p className="text-xs text-slate-500 mt-0.5 truncate">
                      {e.event_date} {e.event_time} · {e.students.map((s) => s.student_name).join(', ')}
                    </p>
                  </div>
                  <span
                    className={`font-mono tabular-nums text-sm font-bold shrink-0 ${
                      e.event_type === 'violation' ? 'text-red-600' : 'text-emerald-600'
                    }`}
                  >
                    {e.event_type === 'violation' ? `-${e.point_value_snapshot}` : `+${e.point_value_snapshot}`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface StudentsManagerProps {
  students: Student[];
  onRefresh: () => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export function StudentsManager({ students, onRefresh, onNotify }: StudentsManagerProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | StudentStatus>('all');
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingStudent, setEditingStudent] = useState<Student | null>(null);
  const [form, setForm] = useState<{ student_code: string; full_name: string; status: StudentStatus; note: string }>({
    student_code: '',
    full_name: '',
    status: 'active',
    note: '',
  });
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Bulk select & delete
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [showBulkDeleteModal, setShowBulkDeleteModal] = useState(false);
  const [deletingBulk, setDeletingBulk] = useState(false);

  // Student history modal
  const [historyData, setHistoryData] = useState<{
    student: Student;
    weeklyResults: any[];
    events: any[];
    cycleReports: CycleSummaryReport[];
  } | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter((s) => {
      const matchStatus = statusFilter === 'all' || s.status === statusFilter;
      const matchSearch =
        !q || s.full_name.toLowerCase().includes(q) || s.student_code.toLowerCase().includes(q);
      return matchStatus && matchSearch;
    });
  }, [students, search, statusFilter]);

  const validSelectedIds = useMemo(() => {
    const studentIdSet = new Set(students.map((s) => s.student_id));
    return selectedIds.filter((id) => studentIdSet.has(id));
  }, [selectedIds, students]);

  const selectedStudents = useMemo(() => {
    const selectedSet = new Set(validSelectedIds);
    return students.filter((s) => selectedSet.has(s.student_id));
  }, [students, validSelectedIds]);

  const allFilteredSelected =
    filtered.length > 0 && filtered.every((s) => validSelectedIds.includes(s.student_id));
  const someFilteredSelected =
    filtered.some((s) => validSelectedIds.includes(s.student_id)) && !allFilteredSelected;

  function toggleSelectStudent(studentId: string) {
    setSelectedIds((prev) =>
      prev.includes(studentId) ? prev.filter((id) => id !== studentId) : [...prev, studentId]
    );
  }

  function toggleSelectAllFiltered() {
    const filteredIds = filtered.map((s) => s.student_id);
    if (allFilteredSelected) {
      const filteredSet = new Set(filteredIds);
      setSelectedIds((prev) => prev.filter((id) => !filteredSet.has(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...filteredIds])));
    }
  }

  async function handleBulkDeleteConfirm() {
    if (validSelectedIds.length === 0) return;
    setDeletingBulk(true);
    try {
      const res = await apiFetch<{ deleted: number; message: string }>('/api/gvcn/students/bulk-delete', {
        method: 'POST',
        body: JSON.stringify({ student_ids: validSelectedIds }),
      });
      onNotify('success', res.message || `Đã xóa ${res.deleted} học sinh khỏi danh sách lớp.`);
      setSelectedIds([]);
      setShowBulkDeleteModal(false);
      onRefresh();
    } catch (err: any) {
      onNotify('error', err.message);
    } finally {
      setDeletingBulk(false);
    }
  }

  async function handleAddSubmit(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/gvcn/students', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      onNotify('success', `Đã thêm học sinh ${form.full_name}.`);
      setShowAddModal(false);
      setForm({ student_code: '', full_name: '', status: 'active', note: '' });
      onRefresh();
    } catch (err: any) {
      onNotify('error', err.message);
    }
  }

  async function handleEditSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingStudent) return;
    try {
      await apiFetch(`/api/gvcn/students/${editingStudent.student_id}`, {
        method: 'PATCH',
        body: JSON.stringify(form),
      });
      onNotify('success', 'Đã cập nhật thông tin học sinh.');
      setEditingStudent(null);
      onRefresh();
    } catch (err: any) {
      onNotify('error', err.message);
    }
  }

  async function handleExcelFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    try {
      const rows = await parseStudentsFromExcel(file);
      if (rows.length === 0) {
        onNotify('error', 'Không tìm thấy cột "Mã học sinh" và "Họ và tên" hợp lệ trong file Excel.');
        return;
      }
      const res = await apiFetch<{ inserted: number; skipped: number }>('/api/gvcn/students/import', {
        method: 'POST',
        body: JSON.stringify({ rows }),
      });
      onNotify('success', `Import Excel hoàn tất: Thêm ${res.inserted} học sinh, bỏ qua ${res.skipped} dòng.`);
      onRefresh();
    } catch (err: any) {
      onNotify('error', err.message);
    } finally {
      setImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function openHistory(student: Student) {
    try {
      const data = await apiFetch<any>(`/api/gvcn/students/${student.student_id}/history`);
      setHistoryData(data);
    } catch (err: any) {
      onNotify('error', err.message);
    }
  }

  const statusText: Record<StudentStatus, { label: string; cls: string }> = {
    active: { label: 'Đang học', cls: 'text-emerald-700' },
    transferred: { label: 'Chuyển lớp', cls: 'text-amber-700' },
    dropped: { label: 'Nghỉ học', cls: 'text-slate-500' },
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Quản lý danh sách học sinh</h2>
          <p className="text-sm text-slate-500 mt-1">
            Tổng số {students.length} hồ sơ · Học sinh chuyển lớp hoặc nghỉ học vẫn được giữ nguyên lịch sử tổng kết.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={downloadStudentImportTemplate}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Tải mẫu Excel
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleExcelFile}
            className="hidden"
          />
          <button
            type="button"
            disabled={importing}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
            {importing ? 'Đang nhập...' : 'Import Excel'}
          </button>
          <button
            type="button"
            onClick={() => {
              setForm({ student_code: '', full_name: '', status: 'active', note: '' });
              setShowAddModal(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            Thêm học sinh
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm theo họ tên hoặc mã học sinh..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-orange-500"
          />
        </div>
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {(['all', 'active', 'transferred', 'dropped'] as const).map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                statusFilter === st ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {st === 'all' ? 'Tất cả' : statusText[st].label}
            </button>
          ))}
        </div>
      </div>

      {/* Bulk Selection Action Bar */}
      {validSelectedIds.length > 0 && (
        <div className="bg-orange-50 border border-orange-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-sm text-slate-800">
            Đã chọn{' '}
            <span className="font-mono font-bold tabular-nums text-orange-700">{validSelectedIds.length}</span>{' '}
            học sinh
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              Bỏ chọn tất cả
            </button>
            <button
              type="button"
              onClick={() => setShowBulkDeleteModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Xóa học sinh đã chọn
            </button>
          </div>
        </div>
      )}

      {/* Students Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500">
            <Users className="w-8 h-8 text-slate-300 mx-auto mb-2" />
            Không tìm thấy học sinh phù hợp.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-600 text-xs border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4 w-10">
                    <input
                      type="checkbox"
                      aria-label="Chọn tất cả học sinh đang hiển thị"
                      checked={allFilteredSelected}
                      ref={(el) => {
                        if (el) el.indeterminate = someFilteredSelected;
                      }}
                      onChange={toggleSelectAllFiltered}
                      className="w-4 h-4 rounded border-slate-300 text-orange-600 focus:ring-orange-500 cursor-pointer"
                    />
                  </th>
                  <th className="py-3 px-4 font-semibold">STT</th>
                  <th className="py-3 px-4 font-semibold">Mã HS</th>
                  <th className="py-3 px-4 font-semibold">Họ và tên</th>
                  <th className="py-3 px-4 font-semibold">Trạng thái</th>
                  <th className="py-3 px-4 font-semibold">Ghi chú</th>
                  <th className="py-3 px-4 font-semibold text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((s, idx) => {
                  const isSelected = validSelectedIds.includes(s.student_id);
                  return (
                    <tr
                      key={s.student_id}
                      className={isSelected ? 'bg-orange-50/60 hover:bg-orange-50' : 'hover:bg-slate-50'}
                    >
                      <td className="py-3 px-4">
                        <input
                          type="checkbox"
                          aria-label={`Chọn học sinh ${s.full_name}`}
                          checked={isSelected}
                          onChange={() => toggleSelectStudent(s.student_id)}
                          className="w-4 h-4 rounded border-slate-300 text-orange-600 focus:ring-orange-500 cursor-pointer"
                        />
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-500">{idx + 1}</td>
                      <td className="py-3 px-4 font-mono font-semibold text-slate-900">{s.student_code}</td>
                      <td className="py-3 px-4 font-semibold text-slate-900">{s.full_name}</td>
                      <td className={`py-3 px-4 font-medium ${statusText[s.status].cls}`}>
                        {statusText[s.status].label}
                      </td>
                      <td className="py-3 px-4 text-slate-500">{s.note || '—'}</td>
                      <td className="py-3 px-4 text-right space-x-2 whitespace-nowrap">
                        <button
                          onClick={() => openHistory(s)}
                          className="px-2.5 py-1.5 text-xs font-semibold text-orange-700 bg-orange-50 hover:bg-orange-100 rounded-lg cursor-pointer"
                        >
                          Hồ sơ & Lịch sử
                        </button>
                        <button
                          onClick={() => {
                            setEditingStudent(s);
                            setForm({
                              student_code: s.student_code,
                              full_name: s.full_name,
                              status: s.status,
                              note: s.note || '',
                            });
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Sửa
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Bulk Delete Confirmation Modal */}
      {showBulkDeleteModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-6 h-6 text-red-600 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <h3 className="text-lg font-bold text-slate-900">
                  Xác nhận xóa {selectedStudents.length} học sinh
                </h3>
                <p className="text-sm text-slate-600 mt-1">
                  Học sinh bị xóa sẽ được loại khỏi danh sách lớp và các tuần đang mở (tự động tính lại điểm lớp). Báo cáo chu kỳ 4 tuần đã lưu trữ độc lập vẫn được giữ nguyên.
                </p>
              </div>
            </div>

            <div className="max-h-40 overflow-y-auto border border-slate-200 rounded-lg bg-slate-50 p-3 space-y-1.5 text-xs">
              {selectedStudents.slice(0, 10).map((st) => (
                <div key={st.student_id} className="flex items-center justify-between text-slate-700">
                  <span className="font-semibold text-slate-900">{st.full_name}</span>
                  <span className="font-mono text-slate-500">{st.student_code}</span>
                </div>
              ))}
              {selectedStudents.length > 10 && (
                <p className="text-slate-500 pt-1 border-t border-slate-200">
                  ...và {selectedStudents.length - 10} học sinh khác.
                </p>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={deletingBulk}
                onClick={() => setShowBulkDeleteModal(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={deletingBulk}
                onClick={handleBulkDeleteConfirm}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-lg cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                {deletingBulk ? 'Đang xóa...' : `Xác nhận xóa (${selectedStudents.length})`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add/Edit Modal */}
      {(showAddModal || editingStudent) && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={editingStudent ? handleEditSubmit : handleAddSubmit}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4"
          >
            <h3 className="text-lg font-bold text-slate-900">
              {editingStudent ? 'Cập nhật học sinh' : 'Thêm học sinh mới'}
            </h3>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Mã học sinh *</label>
              <input
                type="text"
                required
                value={form.student_code}
                onChange={(e) => setForm({ ...form, student_code: e.target.value })}
                placeholder="VD: HS2616"
                className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Họ và tên *</label>
              <input
                type="text"
                required
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                placeholder="Nguyễn Minh Khôi"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            {editingStudent && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Trạng thái học tập</label>
                <select
                  value={form.status}
                  onChange={(e) => setForm({ ...form, status: e.target.value as StudentStatus })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="active">Đang học</option>
                  <option value="transferred">Chuyển lớp</option>
                  <option value="dropped">Nghỉ học</option>
                </select>
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Ghi chú</label>
              <input
                type="text"
                value={form.note}
                onChange={(e) => setForm({ ...form, note: e.target.value })}
                placeholder="Ban cán sự, lưu ý..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowAddModal(false);
                  setEditingStudent(null);
                }}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg cursor-pointer"
              >
                {editingStudent ? 'Lưu cập nhật' : 'Thêm học sinh'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Student History Modal */}
      {historyData && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[88vh] flex flex-col">
            <div className="p-5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Hồ sơ rèn luyện: {historyData.student.full_name}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Mã HS: {historyData.student.student_code} · Trạng thái: {statusText[historyData.student.status].label}
                </p>
              </div>
              <button
                onClick={() => setHistoryData(null)}
                className="p-2 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-6">
              {/* Weekly results */}
              <div>
                <h4 className="text-sm font-bold text-slate-900 mb-3">Kết quả các tuần</h4>
                {historyData.weeklyResults.length === 0 ? (
                  <p className="text-sm text-slate-500">Chưa có dữ liệu tuần.</p>
                ) : (
                  <table className="w-full text-xs text-left border border-slate-200 rounded-lg overflow-hidden">
                    <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                      <tr>
                        <th className="py-2 px-3">Tuần</th>
                        <th className="py-2 px-3 text-right">Trừ</th>
                        <th className="py-2 px-3 text-right">Cộng</th>
                        <th className="py-2 px-3 text-right">Cuối tuần</th>
                        <th className="py-2 px-3">Xếp loại</th>
                        <th className="py-2 px-3">Nhận xét GVCN</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {historyData.weeklyResults.map((w) => (
                        <tr key={w.result_id}>
                          <td className="py-2 px-3 font-semibold">Tuần {w.week_number}</td>
                          <td className="py-2 px-3 text-right font-mono text-red-600">-{w.total_deduction}</td>
                          <td className="py-2 px-3 text-right font-mono text-emerald-600">+{w.total_bonus}</td>
                          <td className="py-2 px-3 text-right font-mono font-bold">{w.final_score}</td>
                          <td className="py-2 px-3 font-medium">{w.classification}</td>
                          <td className="py-2 px-3 text-slate-600">{w.teacher_comment || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              {/* Detailed Events still retained */}
              <div>
                <h4 className="text-sm font-bold text-slate-900 mb-3">
                  Sự kiện chi tiết còn lưu ({historyData.events.length})
                </h4>
                {historyData.events.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Không có sự kiện chi tiết (hoặc dữ liệu chi tiết các chu kỳ cũ đã được tổng hợp và dọn dẹp).
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                    {historyData.events.map((e) => (
                      <div key={e.event_id} className="p-3 flex items-center justify-between text-xs">
                        <div>
                          <span className="font-semibold text-slate-900">{e.category_name_snapshot}</span>
                          <span className="text-slate-500">
                            {' '}
                            · Tuần {e.week_number} · {e.event_date} {e.event_time}
                          </span>
                          {e.description && <p className="text-slate-500 mt-0.5">{e.description}</p>}
                        </div>
                        <span
                          className={`font-mono font-bold ${
                            e.event_type === 'violation' ? 'text-red-600' : 'text-emerald-600'
                          }`}
                        >
                          {e.event_type === 'violation' ? `-${e.applied_point}` : `+${e.applied_point}`}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Archived Cycle Summary Reports */}
              <div>
                <h4 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-1.5">
                  <Award className="w-4 h-4 text-orange-600" />
                  Báo cáo tổng hợp chu kỳ 4 tuần đã xử lý ({historyData.cycleReports.length})
                </h4>
                {historyData.cycleReports.length === 0 ? (
                  <p className="text-xs text-slate-500">Chưa có chu kỳ 4 tuần nào được tổng hợp và lưu trữ độc lập.</p>
                ) : (
                  <div className="space-y-3">
                    {historyData.cycleReports.map((rep) => (
                      <div key={rep.report_id} className="p-3.5 border border-slate-200 rounded-lg bg-slate-50">
                        <div className="flex items-center justify-between text-xs font-semibold text-slate-900">
                          <span>Chu kỳ {rep.cycle_number} (Báo cáo lưu trữ độc lập)</span>
                          <span className="font-mono">
                            TB: {rep.average_score} · Trừ: -{rep.total_deduction} · Cộng: +{rep.total_bonus}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 mt-1.5">{rep.approved_comments}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
