import React, { useMemo, useState } from 'react';
import {
  ArrowUpDown,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Lock,
  Plus,
  Search,
  Sparkles,
  Unlock,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { exportWeeklyScoreboardExcel, exportWeeklyScoreboardPdf } from '../../lib/export';
import type {
  AiCommentStyle,
  AiCommentSuggestion,
  ClassInfo,
  ScoringEvent,
  WeeklyPeriod,
  WeeklyResult,
} from '../../types';

interface WeeklyScoreboardProps {
  classInfo: ClassInfo;
  weeks: WeeklyPeriod[];
  selectedWeekId: string;
  onSelectWeek: (weekId: string) => void;
  results: WeeklyResult[];
  events: ScoringEvent[];
  onRefresh: () => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
  onOpenAiForStudent: (studentId: string) => void;
}

export function WeeklyScoreboardView({
  classInfo,
  weeks,
  selectedWeekId,
  onSelectWeek,
  results,
  events,
  onRefresh,
  onNotify,
  onOpenAiForStudent,
}: WeeklyScoreboardProps) {
  const week = weeks.find((w) => w.week_id === selectedWeekId) || null;
  const isLocked = week?.status === 'locked';

  const [search, setSearch] = useState('');
  const [classFilter, setClassFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'code' | 'score_desc' | 'score_asc'>('code');

  const [detailResult, setDetailResult] = useState<WeeklyResult | null>(null);
  const [commentText, setCommentText] = useState('');
  const [savingComment, setSavingComment] = useState(false);

  const [unlockModal, setUnlockModal] = useState(false);
  const [unlockReason, setUnlockReason] = useState('');

  const [newWeekModal, setNewWeekModal] = useState(false);
  const [newStart, setNewStart] = useState('');
  const [newEnd, setNewEnd] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const arr = results.filter((r) => {
      const matchSearch =
        !q || r.student_name.toLowerCase().includes(q) || r.student_code.toLowerCase().includes(q);
      const matchClass = classFilter === 'all' || r.classification === classFilter;
      return matchSearch && matchClass;
    });

    if (sortBy === 'score_desc') {
      arr.sort((a, b) => b.final_score - a.final_score);
    } else if (sortBy === 'score_asc') {
      arr.sort((a, b) => a.final_score - b.final_score);
    } else {
      arr.sort((a, b) => a.student_code.localeCompare(b.student_code));
    }
    return arr;
  }, [results, search, classFilter, sortBy]);

  const studentEvents = useMemo(() => {
    if (!detailResult) return [];
    return events.filter(
      (e) =>
        e.week_id === selectedWeekId &&
        e.status === 'active' &&
        e.students.some((s) => s.student_id === detailResult.student_id)
    );
  }, [detailResult, events, selectedWeekId]);

  async function handleSaveComment(approve: boolean) {
    if (!detailResult || !week) return;
    setSavingComment(true);
    try {
      await apiFetch(`/api/gvcn/weeks/${week.week_id}/comment`, {
        method: 'PATCH',
        body: JSON.stringify({
          student_id: detailResult.student_id,
          teacher_comment: commentText,
          comment_approved: approve,
        }),
      });
      onNotify('success', 'Đã lưu nhận xét vào bảng điểm tuần.');
      setDetailResult(null);
      onRefresh();
    } catch (err: any) {
      onNotify('error', err.message);
    } finally {
      setSavingComment(false);
    }
  }

  async function handleWeekStatus(action: 'pending_summary' | 'lock' | 'unlock', reason?: string) {
    if (!week) return;
    try {
      await apiFetch(`/api/gvcn/weeks/${week.week_id}/status`, {
        method: 'POST',
        body: JSON.stringify({ action, reason }),
      });
      onNotify(
        'success',
        action === 'lock'
          ? `Đã tổng kết và khóa Tuần ${week.week_number}.`
          : action === 'unlock'
            ? `Đã mở khóa Tuần ${week.week_number}.`
            : `Đã chuyển Tuần ${week.week_number} sang Chờ tổng kết.`
      );
      setUnlockModal(false);
      setUnlockReason('');
      onRefresh();
    } catch (err: any) {
      onNotify('error', err.message);
    }
  }

  async function handleCreateNewWeek(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiFetch<{ message: string }>('/api/gvcn/weeks/new', {
        method: 'POST',
        body: JSON.stringify({ start_date: newStart || undefined, end_date: newEnd || undefined }),
      });
      onNotify('success', res.message);
      setNewWeekModal(false);
      onRefresh();
    } catch (err: any) {
      onNotify('error', err.message);
    }
  }

  const weekStatusText =
    week?.status === 'locked'
      ? { label: 'Đã khóa', cls: 'text-red-700 bg-red-50 border-red-200' }
      : week?.status === 'pending_summary'
        ? { label: 'Chờ tổng kết', cls: 'text-amber-700 bg-amber-50 border-amber-200' }
        : { label: 'Đang diễn ra', cls: 'text-emerald-700 bg-emerald-50 border-emerald-200' };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-2xl font-bold text-slate-900">Bảng điểm tuần</h2>
            {week && (
              <span className={`px-2.5 py-1 text-xs font-semibold border rounded-md ${weekStatusText.cls}`}>
                {weekStatusText.label}
              </span>
            )}
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Công thức: Điểm cuối tuần = Max(0, 100 - Tổng điểm trừ + Tổng điểm cộng)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedWeekId}
            onChange={(e) => onSelectWeek(e.target.value)}
            className="px-3 py-2 text-sm font-medium border border-slate-300 rounded-lg bg-white"
          >
            {weeks.map((w) => (
              <option key={w.week_id} value={w.week_id}>
                Tuần {w.week_number} ({w.start_date})
              </option>
            ))}
          </select>

          {week && (
            <>
              <button
                onClick={() =>
                  exportWeeklyScoreboardExcel({
                    className: classInfo.class_name,
                    schoolYear: classInfo.school_year,
                    week,
                    results: filtered,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                Xuất Excel
              </button>
              <button
                onClick={() =>
                  exportWeeklyScoreboardPdf({
                    className: classInfo.class_name,
                    schoolYear: classInfo.school_year,
                    teacherName: classInfo.homeroom_teacher_name || '',
                    week,
                    results: filtered,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-4 h-4 text-slate-600" />
                Xuất PDF
              </button>
            </>
          )}

          {week && !isLocked && (
            <button
              onClick={() => handleWeekStatus('lock')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Lock className="w-3.5 h-3.5" />
              Tổng kết & Khóa tuần
            </button>
          )}

          {week && isLocked && (
            <>
              <button
                onClick={() => setUnlockModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-300 hover:bg-amber-100 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Unlock className="w-3.5 h-3.5" />
                Mở khóa tuần
              </button>
              <button
                onClick={() => {
                  const lastEnd = weeks[weeks.length - 1]?.end_date;
                  if (lastEnd) {
                    const s = new Date(new Date(lastEnd).getTime() + 86400000);
                    const e = new Date(s.getTime() + 6 * 86400000);
                    setNewStart(s.toISOString().slice(0, 10));
                    setNewEnd(e.toISOString().slice(0, 10));
                  }
                  setNewWeekModal(true);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Bắt đầu tuần mới
              </button>
            </>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row gap-3 md:items-center justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm học sinh theo tên hoặc mã..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              onClick={() => setClassFilter('all')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                classFilter === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Tất cả
            </button>
            {classInfo.thresholds.map((t) => (
              <button
                key={t.id}
                onClick={() => setClassFilter(t.label)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                  classFilter === t.label ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <button
            onClick={() =>
              setSortBy((prev) =>
                prev === 'code' ? 'score_desc' : prev === 'score_desc' ? 'score_asc' : 'code'
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <ArrowUpDown className="w-3.5 h-3.5" />
            {sortBy === 'code'
              ? 'Sắp xếp: Mã HS'
              : sortBy === 'score_desc'
                ? 'Điểm: Cao -> Thấp'
                : 'Điểm: Thấp -> Cao'}
          </button>
        </div>
      </div>

      {/* 7-Column Scoreboard Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-600 text-xs border-b border-slate-200">
              <tr>
                <th className="py-3 px-4 font-semibold">STT</th>
                <th className="py-3 px-4 font-semibold">Học sinh</th>
                <th className="py-3 px-4 font-semibold text-right">Điểm đầu tuần</th>
                <th className="py-3 px-4 font-semibold text-right">Điểm trừ</th>
                <th className="py-3 px-4 font-semibold text-right">Điểm cộng</th>
                <th className="py-3 px-4 font-semibold text-right">Điểm cuối tuần</th>
                <th className="py-3 px-4 font-semibold">Xếp loại</th>
                <th className="py-3 px-4 font-semibold text-right">Chi tiết & Nhận xét</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((r, i) => (
                <tr key={r.result_id} className="hover:bg-slate-50">
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-500">{i + 1}</td>
                  <td className="py-3 px-4">
                    <div className="font-semibold text-slate-900">{r.student_name}</div>
                    <div className="text-xs font-mono text-slate-400">{r.student_code}</div>
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                    {r.starting_score}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-red-600 font-medium">
                    {r.total_deduction > 0 ? `-${r.total_deduction}` : '0'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-600 font-medium">
                    {r.total_bonus > 0 ? `+${r.total_bonus}` : '0'}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-base font-bold text-slate-900">
                    {r.final_score}
                  </td>
                  <td className="py-3 px-4">
                    <span
                      className={`font-semibold text-xs ${
                        r.final_score >= 90
                          ? 'text-emerald-700'
                          : r.final_score >= 80
                            ? 'text-amber-700'
                            : r.final_score >= 65
                              ? 'text-orange-700'
                              : 'text-red-700'
                      }`}
                    >
                      {r.classification}
                    </span>
                    {r.teacher_comment && (
                      <p className="text-xs text-slate-500 truncate max-w-[200px] mt-0.5">
                        {r.teacher_comment}
                      </p>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                    <button
                      onClick={() => {
                        setDetailResult(r);
                        setCommentText(r.teacher_comment || '');
                      }}
                      className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                    >
                      Chi tiết / Nhận xét
                    </button>
                    {!isLocked && (
                      <button
                        onClick={() => onOpenAiForStudent(r.student_id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-orange-700 bg-orange-50 hover:bg-orange-100 rounded-lg cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        AI gợi ý
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Student Detail & Comment Modal */}
      {detailResult && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-2xl max-h-[88vh] flex flex-col">
            <div className="p-5 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  {detailResult.student_name} · Tuần {week?.week_number}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Điểm cuối tuần: <span className="font-mono font-bold text-slate-900">{detailResult.final_score}</span> · Xếp loại: {detailResult.classification}
                </p>
              </div>
              <button
                onClick={() => setDetailResult(null)}
                className="p-1.5 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-5">
              <div>
                <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                  Chi tiết sự kiện trong tuần ({studentEvents.length})
                </h4>
                {studentEvents.length === 0 ? (
                  <p className="text-sm text-slate-500">Không có sự kiện phát sinh trong tuần.</p>
                ) : (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
                    {studentEvents.map((e) => (
                      <div key={e.event_id} className="p-3 flex items-center justify-between text-xs">
                        <div>
                          <span className="font-semibold text-slate-900">{e.category_name_snapshot}</span>
                          <span className="text-slate-500"> · {e.event_date} {e.event_time}</span>
                          {e.description && <p className="text-slate-500 mt-0.5">{e.description}</p>}
                        </div>
                        <span
                          className={`font-mono font-bold ${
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

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-slate-700">Nhận xét của GVCN</label>
                  {!isLocked && (
                    <button
                      type="button"
                      onClick={() => {
                        setDetailResult(null);
                        onOpenAiForStudent(detailResult.student_id);
                      }}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-orange-600 hover:underline cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      Gọi AI gợi ý nhận xét
                    </button>
                  )}
                </div>
                <textarea
                  rows={4}
                  disabled={isLocked}
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  placeholder="Nhập nhận xét tuần cho học sinh..."
                  className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
                />
              </div>
            </div>

            <div className="p-4 border-t border-slate-200 flex justify-end gap-2">
              <button
                onClick={() => setDetailResult(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg cursor-pointer"
              >
                Đóng
              </button>
              {!isLocked && (
                <button
                  disabled={savingComment}
                  onClick={() => handleSaveComment(true)}
                  className="px-4 py-2 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg cursor-pointer"
                >
                  {savingComment ? 'Đang lưu...' : 'Xác nhận & Lưu nhận xét'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Unlock Reason Modal */}
      {unlockModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900">Mở khóa Tuần {week?.week_number}</h3>
            <p className="text-sm text-slate-600">
              Thao tác mở khóa tuần đã tổng kết sẽ được ghi nhận vào nhật ký hệ thống. Vui lòng nhập lý do rõ ràng.
            </p>
            <textarea
              rows={3}
              required
              value={unlockReason}
              onChange={(e) => setUnlockReason(e.target.value)}
              placeholder="VD: Bổ sung minh chứng giải thưởng cấp Tỉnh cho học sinh..."
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => setUnlockModal(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg cursor-pointer"
              >
                Hủy
              </button>
              <button
                disabled={!unlockReason.trim()}
                onClick={() => handleWeekStatus('unlock', unlockReason)}
                className="px-4 py-2 text-sm font-semibold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-50 rounded-lg cursor-pointer"
              >
                Xác nhận mở khóa
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Start New Week Modal */}
      {newWeekModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreateNewWeek} className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900">Bắt đầu tuần đánh giá mới</h3>
            <p className="text-sm text-slate-600">
              Mỗi học sinh đang theo học sẽ được khởi tạo <span className="font-mono font-bold">100</span> điểm đầu tuần. Không chuyển điểm cộng/trừ từ tuần trước và vẫn giữ nguyên toàn bộ lịch sử.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Ngày bắt đầu</label>
                <input
                  type="date"
                  required
                  value={newStart}
                  onChange={(e) => setNewStart(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Ngày kết thúc</label>
                <input
                  type="date"
                  required
                  value={newEnd}
                  onChange={(e) => setNewEnd(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setNewWeekModal(false)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg cursor-pointer"
              >
                Khởi tạo tuần mới
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

interface AiCommentsWorkspaceProps {
  weeks: WeeklyPeriod[];
  selectedWeekId: string;
  onSelectWeek: (weekId: string) => void;
  results: WeeklyResult[];
  events: ScoringEvent[];
  initialStudentId?: string | null;
  onRefresh: () => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

const AI_STYLE_OPTIONS: { id: AiCommentStyle; label: string }[] = [
  { id: 'concise', label: 'Ngắn gọn' },
  { id: 'encouraging', label: 'Tích cực, động viên' },
  { id: 'objective', label: 'Khách quan, trung tính' },
  { id: 'detailed', label: 'Chi tiết' },
  { id: 'progress', label: 'Nhấn mạnh sự tiến bộ' },
  { id: 'improvement', label: 'Tập trung cải thiện' },
];

export function AiCommentsWorkspace({
  weeks,
  selectedWeekId,
  onSelectWeek,
  results,
  events,
  initialStudentId,
  onRefresh,
  onNotify,
}: AiCommentsWorkspaceProps) {
  const week = weeks.find((w) => w.week_id === selectedWeekId) || null;
  const isLocked = week?.status === 'locked';

  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    initialStudentId || results[0]?.student_id || ''
  );

  const effectiveStudentId =
    results.some((r) => r.student_id === selectedStudentId)
      ? selectedStudentId
      : results[0]?.student_id || '';

  const currentResult = results.find((r) => r.student_id === effectiveStudentId) || null;

  const [style, setStyle] = useState<AiCommentStyle>('objective');
  const [generating, setGenerating] = useState(false);
  const [suggestions, setSuggestions] = useState<AiCommentSuggestion[]>([]);
  const [draftComment, setDraftComment] = useState('');
  const [saving, setSaving] = useState(false);

  const studentEvents = useMemo(() => {
    if (!effectiveStudentId) return [];
    return events.filter(
      (e) =>
        e.week_id === selectedWeekId &&
        e.status === 'active' &&
        e.students.some((s) => s.student_id === effectiveStudentId)
    );
  }, [events, selectedWeekId, effectiveStudentId]);

  async function handleGenerate() {
    if (!effectiveStudentId || !selectedWeekId) return;
    setGenerating(true);
    setSuggestions([]);
    try {
      const res = await apiFetch<{ suggestions: AiCommentSuggestion[] }>('/api/ai/suggest-comment', {
        method: 'POST',
        body: JSON.stringify({
          week_id: selectedWeekId,
          student_id: effectiveStudentId,
          style,
        }),
      });
      setSuggestions(res.suggestions);
      if (res.suggestions[0]) {
        setDraftComment(res.suggestions[0].full_comment);
      }
    } catch (err: any) {
      onNotify('error', err.message);
    } finally {
      setGenerating(false);
    }
  }

  async function handleSaveApprovedComment() {
    if (!effectiveStudentId || !selectedWeekId) return;
    setSaving(true);
    try {
      await apiFetch(`/api/gvcn/weeks/${selectedWeekId}/comment`, {
        method: 'PATCH',
        body: JSON.stringify({
          student_id: effectiveStudentId,
          teacher_comment: draftComment,
          comment_approved: true,
        }),
      });
      onNotify('success', `Đã duyệt và lưu nhận xét cho ${currentResult?.student_name}.`);
      onRefresh();
    } catch (err: any) {
      onNotify('error', err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">AI gợi ý nhận xét học sinh</h2>
          <p className="text-sm text-slate-500 mt-1">
            AI phân tích dữ liệu điểm, vi phạm, thành tích thực tế và đề xuất 3 khía cạnh để GVCN lựa chọn, chỉnh sửa và duyệt.
          </p>
        </div>
        <select
          value={selectedWeekId}
          onChange={(e) => onSelectWeek(e.target.value)}
          className="px-3 py-2 text-sm font-medium border border-slate-300 rounded-lg bg-white"
        >
          {weeks.map((w) => (
            <option key={w.week_id} value={w.week_id}>
              Tuần {w.week_number} ({w.status === 'locked' ? 'Đã khóa' : 'Đang mở'})
            </option>
          ))}
        </select>
      </div>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Left: Student List & Actual Data */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-4 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Chọn học sinh</label>
            <select
              value={effectiveStudentId}
              onChange={(e) => {
                const id = e.target.value;
                setSelectedStudentId(id);
                setSuggestions([]);
                const found = results.find((r) => r.student_id === id);
                setDraftComment(found?.teacher_comment || '');
              }}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {results.map((r) => (
                <option key={r.student_id} value={r.student_id}>
                  {r.student_name} ({r.final_score}đ · {r.classification})
                </option>
              ))}
            </select>
          </div>

          {currentResult && (
            <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Điểm cuối tuần:</span>
                <span className="font-mono font-bold text-slate-900">{currentResult.final_score} / 100</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Xếp loại hiện tại:</span>
                <span className="font-semibold text-slate-900">{currentResult.classification}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Điểm trừ / cộng:</span>
                <span className="font-mono">
                  <span className="text-red-600">-{currentResult.total_deduction}</span> /{' '}
                  <span className="text-emerald-600">+{currentResult.total_bonus}</span>
                </span>
              </div>
              <div className="pt-2 border-t border-slate-200">
                <p className="font-semibold text-slate-700 mb-1">Dữ liệu thực tế tuần này:</p>
                {studentEvents.length === 0 ? (
                  <p className="text-slate-500">Không phát sinh vi phạm hoặc thành tích.</p>
                ) : (
                  <ul className="space-y-1 text-slate-600">
                    {studentEvents.map((ev) => (
                      <li key={ev.event_id}>
                        • {ev.category_name_snapshot} (
                        {ev.event_type === 'violation' ? `-${ev.point_value_snapshot}` : `+${ev.point_value_snapshot}`})
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-2">Phong cách nhận xét</label>
            <div className="grid grid-cols-1 gap-1.5">
              {AI_STYLE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setStyle(opt.id)}
                  className={`px-3 py-2 text-left text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                    style === opt.id
                      ? 'bg-orange-50 border-orange-400 text-orange-800 font-semibold'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            disabled={generating || !effectiveStudentId}
            onClick={handleGenerate}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            {generating ? 'Đang phân tích dữ liệu...' : 'Gợi ý nhận xét bằng AI'}
          </button>
        </div>

        {/* Right: AI Output & Teacher Approval */}
        <div className="lg:col-span-8 space-y-5">
          {suggestions.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-sm font-bold text-slate-900">Các phương án AI đề xuất (chọn 1 mẫu để chỉnh sửa)</h3>
              <div className="grid gap-3">
                {suggestions.map((sug, i) => (
                  <div
                    key={i}
                    className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-900">{sug.style_label}</span>
                      <button
                        type="button"
                        onClick={() => setDraftComment(sug.full_comment)}
                        className="px-3 py-1 text-xs font-semibold text-orange-700 bg-orange-50 hover:bg-orange-100 rounded-lg cursor-pointer"
                      >
                        Chọn mẫu này
                      </button>
                    </div>
                    <div className="grid sm:grid-cols-3 gap-2 text-xs text-slate-600 bg-slate-50 p-3 rounded-lg">
                      <div>
                        <p className="font-semibold text-slate-800">Điểm mạnh</p>
                        <p className="mt-0.5">{sug.strengths}</p>
                      </div>
                      <div>
                        <p className="font-semibold text-slate-800">Cần cải thiện</p>
                        <p className="mt-0.5">{sug.improvements}</p>
                      </div>
                      <div>
                        <p className="font-semibold text-slate-800">Định hướng</p>
                        <p className="mt-0.5">{sug.guidance}</p>
                      </div>
                    </div>
                    <p className="text-sm text-slate-800 leading-relaxed">{sug.full_comment}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">Chỉnh sửa & Xác nhận nhận xét cuối cùng</h3>
              {currentResult?.comment_approved === 1 && (
                <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Đã duyệt lưu
                </span>
              )}
            </div>

            <textarea
              rows={5}
              disabled={isLocked}
              value={draftComment}
              onChange={(e) => setDraftComment(e.target.value)}
              placeholder="Chọn gợi ý từ AI hoặc tự soạn nhận xét cho học sinh..."
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg disabled:bg-slate-50"
            />

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-slate-100">
              <p className="text-xs text-slate-500">
                Nguyên tắc an toàn: AI không tự xếp loại, không tự gửi phụ huynh. GVCN chịu trách nhiệm duyệt nội dung cuối cùng.
              </p>
              {!isLocked && (
                <button
                  type="button"
                  disabled={saving || !draftComment.trim()}
                  onClick={handleSaveApprovedComment}
                  className="px-4 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {saving ? 'Đang lưu...' : 'Duyệt & Lưu vào báo cáo tuần'}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
