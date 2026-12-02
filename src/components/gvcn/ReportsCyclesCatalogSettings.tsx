import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Download,
  Edit3,
  FileSpreadsheet,
  KeyRound,
  LogOut,
  Plus,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import {
  exportCycleReportExcel,
  exportCycleReportPdf,
  exportWeeklyScoreboardExcel,
  exportWeeklyScoreboardPdf,
} from '../../lib/export';
import { VIOLATION_GROUPS } from '../../../server/catalog';
import type {
  ClassInfo,
  ClassificationThreshold,
  CycleSummaryReport,
  FourWeekCycle,
  ScoringCategory,
  WeeklyPeriod,
  WeeklyResult,
} from '../../types';

// --- MODULE 8: REPORTS ---
interface ReportsViewProps {
  classInfo: ClassInfo;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export function ReportsView({ classInfo, onNotify }: ReportsViewProps) {
  const [mode, setMode] = useState<'week' | 'cycle' | 'month' | 'student'>('week');
  const [data, setData] = useState<{
    weeks: (WeeklyPeriod & { cycle_number: number; cycle_status: string; active_events_count: number })[];
    weeklyResults: (WeeklyResult & { week_number: number; start_date: string; end_date: string; cycle_id: string; cycle_status: string })[];
    cycleReports: CycleSummaryReport[];
  } | null>(null);
  const [selectedWeekId, setSelectedWeekId] = useState<string>('');
  const [selectedCycleNum, setSelectedCycleNum] = useState<number>(1);
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [selectedMonth, setSelectedMonth] = useState<string>('');

  useEffect(() => {
    apiFetch<any>('/api/gvcn/reports')
      .then((res) => {
        setData(res);
        if (res.weeks.length > 0) setSelectedWeekId(res.weeks[res.weeks.length - 1].week_id);
        if (res.cycleReports.length > 0) setSelectedCycleNum(res.cycleReports[0].cycle_number);
        const months = Array.from(new Set(res.weeks.map((w: any) => w.start_date.slice(0, 7)))) as string[];
        if (months.length > 0) setSelectedMonth(months[months.length - 1]);
      })
      .catch((err) => onNotify('error', err.message));
  }, [onNotify]);

  const monthsList = useMemo(() => {
    if (!data) return [];
    return Array.from(new Set(data.weeks.map((w) => w.start_date.slice(0, 7))));
  }, [data]);

  const uniqueStudents = useMemo(() => {
    if (!data) return [];
    const map = new Map<string, { id: string; code: string; name: string }>();
    for (const r of data.weeklyResults) {
      map.set(r.student_id, { id: r.student_id, code: r.student_code, name: r.student_name });
    }
    return Array.from(map.values());
  }, [data]);

  if (!data) {
    return <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">Đang tải báo cáo...</div>;
  }

  const weekMeta = data.weeks.find((w) => w.week_id === selectedWeekId);
  const weekRows = data.weeklyResults.filter((r) => r.week_id === selectedWeekId);
  const cycleNumbers = Array.from(new Set(data.cycleReports.map((c) => c.cycle_number)));
  const cycleRows = data.cycleReports.filter((c) => c.cycle_number === selectedCycleNum);

  const monthRows = useMemo(() => {
    const map = new Map<
      string,
      { code: string; name: string; weeks: number; deduction: number; bonus: number; sumScore: number }
    >();
    for (const r of data.weeklyResults) {
      if (selectedMonth && !r.start_date.startsWith(selectedMonth)) continue;
      const cur = map.get(r.student_id) || {
        code: r.student_code,
        name: r.student_name,
        weeks: 0,
        deduction: 0,
        bonus: 0,
        sumScore: 0,
      };
      cur.weeks += 1;
      cur.deduction += r.total_deduction;
      cur.bonus += r.total_bonus;
      cur.sumScore += r.final_score;
      map.set(r.student_id, cur);
    }
    return Array.from(map.values());
  }, [data, selectedMonth]);

  const effectiveStuId = selectedStudentId || uniqueStudents[0]?.id || '';
  const studentWeeklyRows = data.weeklyResults.filter((r) => r.student_id === effectiveStuId);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Báo cáo & Lịch sử rèn luyện</h2>
          <p className="text-sm text-slate-500 mt-1">
            Phân biệt rõ dữ liệu chi tiết còn lưu và báo cáo tổng hợp được giữ lại độc lập sau khi xóa chu kỳ 4 tuần.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          {[
            { id: 'week', label: 'Theo tuần' },
            { id: 'cycle', label: 'Chu kỳ 4 tuần' },
            { id: 'month', label: 'Tháng / Học kỳ' },
            { id: 'student', label: 'Từng học sinh' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setMode(t.id as any)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap cursor-pointer ${
                mode === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {mode === 'week' && weekMeta && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <select
                value={selectedWeekId}
                onChange={(e) => setSelectedWeekId(e.target.value)}
                className="px-3 py-2 text-sm font-medium border border-slate-300 rounded-lg bg-white"
              >
                {data.weeks.map((w) => (
                  <option key={w.week_id} value={w.week_id}>
                    Tuần {w.week_number} ({w.start_date} – {w.end_date})
                  </option>
                ))}
              </select>
              <span className="text-xs font-medium text-slate-600">
                {weekMeta.cycle_status === 'cleaned'
                  ? 'Báo cáo tổng hợp được giữ lại (dữ liệu sự kiện chi tiết đã xóa theo chu kỳ 4 tuần)'
                  : `Dữ liệu chi tiết còn lưu (${weekMeta.active_events_count} sự kiện)`}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() =>
                  exportWeeklyScoreboardExcel({
                    className: classInfo.class_name,
                    schoolYear: classInfo.school_year,
                    week: weekMeta,
                    results: weekRows,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
              >
                <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                Excel
              </button>
              <button
                onClick={() =>
                  exportWeeklyScoreboardPdf({
                    className: classInfo.class_name,
                    schoolYear: classInfo.school_year,
                    teacherName: classInfo.homeroom_teacher_name || '',
                    week: weekMeta,
                    results: weekRows,
                  })
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                PDF
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-600 text-xs border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4 font-semibold">Mã HS</th>
                  <th className="py-3 px-4 font-semibold">Họ và tên</th>
                  <th className="py-3 px-4 font-semibold text-right">Điểm trừ</th>
                  <th className="py-3 px-4 font-semibold text-right">Điểm cộng</th>
                  <th className="py-3 px-4 font-semibold text-right">Điểm cuối tuần</th>
                  <th className="py-3 px-4 font-semibold">Xếp loại</th>
                  <th className="py-3 px-4 font-semibold">Nhận xét đã lưu</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {weekRows.map((r) => (
                  <tr key={r.result_id}>
                    <td className="py-3 px-4 font-mono text-xs">{r.student_code}</td>
                    <td className="py-3 px-4 font-semibold text-slate-900">{r.student_name}</td>
                    <td className="py-3 px-4 text-right font-mono text-red-600">-{r.total_deduction}</td>
                    <td className="py-3 px-4 text-right font-mono text-emerald-600">+{r.total_bonus}</td>
                    <td className="py-3 px-4 text-right font-mono font-bold">{r.final_score}</td>
                    <td className="py-3 px-4 font-medium">{r.classification}</td>
                    <td className="py-3 px-4 text-xs text-slate-600">{r.teacher_comment || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {mode === 'cycle' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          {cycleNumbers.length === 0 ? (
            <div className="p-10 text-center text-sm text-slate-500">
              <Archive className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              Chưa có báo cáo tổng hợp chu kỳ 4 tuần nào được chốt. Khi hoàn tất 4 tuần và xác nhận xử lý dữ liệu ở mục "Chu kỳ dữ liệu", báo cáo tổng hợp độc lập sẽ hiển thị tại đây.
            </div>
          ) : (
            <>
              <div className="p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <select
                    value={selectedCycleNum}
                    onChange={(e) => setSelectedCycleNum(Number(e.target.value))}
                    className="px-3 py-2 text-sm font-medium border border-slate-300 rounded-lg bg-white"
                  >
                    {cycleNumbers.map((n) => (
                      <option key={n} value={n}>
                        Chu kỳ {n} (Báo cáo tổng hợp độc lập)
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() =>
                      exportCycleReportExcel({
                        className: classInfo.class_name,
                        schoolYear: classInfo.school_year,
                        cycleNumber: selectedCycleNum,
                        reports: cycleRows,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                    Excel
                  </button>
                  <button
                    onClick={() =>
                      exportCycleReportPdf({
                        className: classInfo.class_name,
                        schoolYear: classInfo.school_year,
                        teacherName: classInfo.homeroom_teacher_name || '',
                        cycleNumber: selectedCycleNum,
                        reports: cycleRows,
                      })
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    PDF
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-50 text-slate-600 text-xs border-b border-slate-200">
                    <tr>
                      <th className="py-3 px-4 font-semibold">Học sinh</th>
                      <th className="py-3 px-4 font-semibold text-right">Điểm TB chu kỳ</th>
                      <th className="py-3 px-4 font-semibold text-right">Tổng trừ</th>
                      <th className="py-3 px-4 font-semibold text-right">Tổng cộng</th>
                      <th className="py-3 px-4 font-semibold">Chi tiết 4 tuần</th>
                      <th className="py-3 px-4 font-semibold">Nhận xét tổng hợp</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {cycleRows.map((r) => (
                      <tr key={r.report_id}>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{r.student_name}</div>
                          <div className="text-xs font-mono text-slate-400">{r.student_code}</div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-bold">{r.average_score}</td>
                        <td className="py-3 px-4 text-right font-mono text-red-600">-{r.total_deduction}</td>
                        <td className="py-3 px-4 text-right font-mono text-emerald-600">+{r.total_bonus}</td>
                        <td className="py-3 px-4 text-xs font-mono text-slate-600">
                          {r.weekly_scores.map((w) => `T${w.week_number}: ${w.final_score}`).join(' · ')}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 max-w-xs">{r.approved_comments}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {mode === 'month' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <label className="text-xs font-semibold text-slate-700">Phạm vi thời gian:</label>
              <select
                value={selectedMonth}
                onChange={(e) => setSelectedMonth(e.target.value)}
                className="px-3 py-1.5 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="">Toàn bộ học kỳ ({data.weeks.length} tuần)</option>
                {monthsList.map((m) => (
                  <option key={m} value={m}>
                    Tháng {m}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-600 text-xs border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4 font-semibold">Mã HS</th>
                  <th className="py-3 px-4 font-semibold">Học sinh</th>
                  <th className="py-3 px-4 font-semibold text-right">Số tuần</th>
                  <th className="py-3 px-4 font-semibold text-right">Tổng điểm trừ</th>
                  <th className="py-3 px-4 font-semibold text-right">Tổng điểm cộng</th>
                  <th className="py-3 px-4 font-semibold text-right">Điểm TB</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {monthRows.map((m) => (
                  <tr key={m.code}>
                    <td className="py-3 px-4 font-mono text-xs">{m.code}</td>
                    <td className="py-3 px-4 font-semibold text-slate-900">{m.name}</td>
                    <td className="py-3 px-4 text-right font-mono">{m.weeks}</td>
                    <td className="py-3 px-4 text-right font-mono text-red-600">-{m.deduction}</td>
                    <td className="py-3 px-4 text-right font-mono text-emerald-600">+{m.bonus}</td>
                    <td className="py-3 px-4 text-right font-mono font-bold">
                      {(m.sumScore / Math.max(1, m.weeks)).toFixed(1)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {mode === 'student' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="p-5 border-b border-slate-200 flex items-center gap-3">
            <label className="text-xs font-semibold text-slate-700">Chọn học sinh:</label>
            <select
              value={effectiveStuId}
              onChange={(e) => setSelectedStudentId(e.target.value)}
              className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              {uniqueStudents.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.code})
                </option>
              ))}
            </select>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-600 text-xs border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4 font-semibold">Tuần</th>
                  <th className="py-3 px-4 font-semibold">Nguồn dữ liệu</th>
                  <th className="py-3 px-4 font-semibold text-right">Điểm trừ</th>
                  <th className="py-3 px-4 font-semibold text-right">Điểm cộng</th>
                  <th className="py-3 px-4 font-semibold text-right">Điểm cuối tuần</th>
                  <th className="py-3 px-4 font-semibold">Xếp loại</th>
                  <th className="py-3 px-4 font-semibold">Nhận xét</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {studentWeeklyRows.map((r) => (
                  <tr key={r.result_id}>
                    <td className="py-3 px-4 font-semibold">Tuần {r.week_number}</td>
                    <td className="py-3 px-4 text-xs text-slate-500">
                      {r.cycle_status === 'cleaned' ? 'Tổng hợp đã lưu trữ' : 'Dữ liệu chi tiết còn lưu'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-red-600">-{r.total_deduction}</td>
                    <td className="py-3 px-4 text-right font-mono text-emerald-600">+{r.total_bonus}</td>
                    <td className="py-3 px-4 text-right font-mono font-bold">{r.final_score}</td>
                    <td className="py-3 px-4 font-medium">{r.classification}</td>
                    <td className="py-3 px-4 text-xs text-slate-600">{r.teacher_comment || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

// --- MODULE 9: 4-WEEK DATA CYCLE MANAGEMENT ---
interface CyclesManagerProps {
  classInfo: ClassInfo;
  weeks: WeeklyPeriod[];
  onRefresh: () => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export function CyclesManagerView({ classInfo, weeks, onRefresh, onNotify }: CyclesManagerProps) {
  const [cycles, setCycles] = useState<FourWeekCycle[]>([]);
  const [reports, setReports] = useState<CycleSummaryReport[]>([]);
  const [previewCycle, setPreviewCycle] = useState<FourWeekCycle | null>(null);
  const [confirmModalCycle, setConfirmModalCycle] = useState<FourWeekCycle | null>(null);
  const [confirmText, setConfirmText] = useState('');
  const [processing, setProcessing] = useState(false);

  const loadCycles = async () => {
    try {
      const res = await apiFetch<{ cycles: FourWeekCycle[]; summaryReports: CycleSummaryReport[] }>('/api/gvcn/cycles');
      setCycles(res.cycles);
      setReports(res.summaryReports);
    } catch (err: any) {
      onNotify('error', err.message);
    }
  };

  useEffect(() => {
    loadCycles();
  }, [weeks]);

  async function handleConfirmPurge(e: React.FormEvent) {
    e.preventDefault();
    if (!confirmModalCycle) return;
    setProcessing(true);
    try {
      const res = await apiFetch<{ message: string }>(
        `/api/gvcn/cycles/${confirmModalCycle.cycle_id}/confirm-cleanup`,
        {
          method: 'POST',
          body: JSON.stringify({ confirmationText: confirmText }),
        }
      );
      onNotify('success', res.message);
      setConfirmModalCycle(null);
      setConfirmText('');
      await loadCycles();
      onRefresh();
    } catch (err: any) {
      onNotify('error', err.message);
    } finally {
      setProcessing(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">Quản lý chu kỳ dữ liệu 4 tuần</h2>
        <p className="text-sm text-slate-500 mt-1">
          Sau khi hoàn tất 4 tuần liên tiếp, hệ thống nhắc GVCN xuất báo cáo và xác nhận xóa dữ liệu chi tiết. Dữ liệu chỉ bị xóa sau khi GVCN xác nhận.
        </p>
      </div>

      <div className="space-y-4">
        {cycles.map((cyc) => {
          const cycleWeeks = weeks.filter((w) => w.cycle_id === cyc.cycle_id);
          const cycleReps = reports.filter((r) => r.cycle_id === cyc.cycle_id);
          const isReady = cyc.cycle_status === 'ready_for_cleanup';
          const isCleaned = cyc.cycle_status === 'cleaned';

          return (
            <div key={cyc.cycle_id} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
                <div>
                  <div className="flex items-center gap-3">
                    <h3 className="text-lg font-bold text-slate-900">Chu kỳ {cyc.cycle_number}</h3>
                    <span
                      className={`text-xs font-semibold px-2.5 py-0.5 rounded border ${
                        isCleaned
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                          : isReady
                            ? 'bg-orange-50 border-orange-300 text-orange-700'
                            : 'bg-slate-100 border-slate-200 text-slate-700'
                      }`}
                    >
                      {isCleaned
                        ? 'Đã xử lý & lưu tổng hợp'
                        : isReady
                          ? 'Đủ 4 tuần — Chờ xác nhận xử lý'
                          : 'Đang diễn ra'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Bắt đầu: {cyc.start_date} · Hoàn thành: <span className="font-mono font-semibold">{cyc.completed_weeks_count}/4</span> tuần
                    {cyc.reminder_sent_at ? ` · Nhắc xử lý: ${new Date(cyc.reminder_sent_at).toLocaleDateString('vi-VN')}` : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => setPreviewCycle(previewCycle?.cycle_id === cyc.cycle_id ? null : cyc)}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                  >
                    {previewCycle?.cycle_id === cyc.cycle_id ? 'Ẩn xem trước' : 'Xem trước dữ liệu'}
                  </button>
                  {cycleReps.length > 0 && (
                    <>
                      <button
                        onClick={() =>
                          exportCycleReportExcel({
                            className: classInfo.class_name,
                            schoolYear: classInfo.school_year,
                            cycleNumber: cyc.cycle_number,
                            reports: cycleReps,
                          })
                        }
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                        Xuất Excel
                      </button>
                      <button
                        onClick={() =>
                          exportCycleReportPdf({
                            className: classInfo.class_name,
                            schoolYear: classInfo.school_year,
                            teacherName: classInfo.homeroom_teacher_name || '',
                            cycleNumber: cyc.cycle_number,
                            reports: cycleReps,
                          })
                        }
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Xuất PDF
                      </button>
                    </>
                  )}
                  {isReady && (
                    <button
                      onClick={() => {
                        setConfirmModalCycle(cyc);
                        setConfirmText('');
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Xác nhận xóa dữ liệu chi tiết
                    </button>
                  )}
                </div>
              </div>

              {/* Detail Grid */}
              <div className="grid sm:grid-cols-2 gap-4 text-xs">
                <div className="p-4 rounded-lg border border-red-200 bg-red-50/40">
                  <p className="font-bold text-red-800">Dữ liệu chi tiết sẽ bị xóa khi xác nhận:</p>
                  <ul className="mt-1.5 space-y-1 text-slate-700">
                    <li>• Bản ghi sự kiện vi phạm & thành tích: <span className="font-mono font-bold">{cyc.detail_events_count ?? 0}</span> sự kiện</li>
                    <li>• Bản ghi liên kết sự kiện - học sinh: <span className="font-mono font-bold">{cyc.detail_links_count ?? 0}</span> dòng</li>
                    <li>• Không thể khôi phục chi tiết từ giao diện sau khi xóa.</li>
                  </ul>
                </div>

                <div className="p-4 rounded-lg border border-emerald-200 bg-emerald-50/40">
                  <p className="font-bold text-emerald-800">Dữ liệu được giữ lại độc lập:</p>
                  <ul className="mt-1.5 space-y-1 text-slate-700">
                    <li>• Toàn bộ danh sách và hồ sơ học sinh lớp {classInfo.class_name}</li>
                    <li>• Điểm tổng hợp từng tuần, xếp loại & nhận xét đã duyệt</li>
                    <li>• Báo cáo tổng hợp Chu kỳ {cyc.cycle_number} và cấu hình danh mục</li>
                  </ul>
                </div>
              </div>

              {previewCycle?.cycle_id === cyc.cycle_id && (
                <div className="pt-3 border-t border-slate-100">
                  <p className="text-xs font-bold text-slate-800 mb-2">Các tuần thuộc Chu kỳ {cyc.cycle_number}:</p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {cycleWeeks.map((w) => (
                      <div key={w.week_id} className="p-3 border border-slate-200 rounded-lg text-xs">
                        <p className="font-bold text-slate-900">Tuần {w.week_number}</p>
                        <p className="text-slate-500 mt-0.5">{w.start_date}</p>
                        <p className={`mt-1 font-semibold ${w.status === 'locked' ? 'text-emerald-700' : 'text-amber-700'}`}>
                          {w.status === 'locked' ? 'Đã khóa' : 'Chưa khóa'}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Confirm Deletion Modal */}
      {confirmModalCycle && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
          <form onSubmit={handleConfirmPurge} className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-6 h-6 text-red-600 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Xác nhận xóa dữ liệu Chu kỳ {confirmModalCycle.cycle_number}
                </h3>
                <p className="text-sm text-slate-600 mt-1">
                  Hệ thống sẽ lưu vĩnh viễn báo cáo tổng hợp Chu kỳ {confirmModalCycle.cycle_number} (điểm tuần, xếp loại, nhận xét) và xóa{' '}
                  <span className="font-mono font-bold text-red-600">{confirmModalCycle.detail_events_count}</span> sự kiện chi tiết. Thao tác này không thể hoàn tác.
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Nhập chính xác cụm từ <span className="font-mono text-red-600">XÁC NHẬN XÓA</span> để tiếp tục:
              </label>
              <input
                type="text"
                required
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder="XÁC NHẬN XÓA"
                className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-500"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmModalCycle(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg cursor-pointer"
              >
                Hủy thao tác
              </button>
              <button
                type="submit"
                disabled={processing || confirmText.trim().toUpperCase() !== 'XÁC NHẬN XÓA'}
                className="px-4 py-2 text-sm font-semibold text-white bg-red-600 hover:bg-red-700 disabled:opacity-50 rounded-lg cursor-pointer"
              >
                {processing ? 'Đang xử lý...' : 'Xác nhận xóa dữ liệu'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

// --- MODULE 10A: SCORING CATALOG MANAGER ---
interface CatalogManagerProps {
  categories: ScoringCategory[];
  onRefresh: () => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export function CatalogManagerView({ categories, onRefresh, onNotify }: CatalogManagerProps) {
  const [tab, setTab] = useState<'violation' | 'achievement'>('violation');
  const [editing, setEditing] = useState<ScoringCategory | null>(null);
  const [showAdd, setShowAdd] = useState(false);

  const [form, setForm] = useState({
    category_name: '',
    group_name: VIOLATION_GROUPS[0] as string,
    point_value: 5,
    scope: 'both' as 'individual' | 'group' | 'both',
  });

  const list = useMemo(() => categories.filter((c) => c.category_type === tab), [categories, tab]);

  async function handleSaveNew(e: React.FormEvent) {
    e.preventDefault();
    try {
      await apiFetch('/api/gvcn/categories', {
        method: 'POST',
        body: JSON.stringify({
          ...form,
          category_type: tab,
        }),
      });
      onNotify('success', 'Đã thêm danh mục chấm điểm mới.');
      setShowAdd(false);
      onRefresh();
    } catch (err: any) {
      onNotify('error', err.message);
    }
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    try {
      await apiFetch(`/api/gvcn/categories/${editing.category_id}`, {
        method: 'PATCH',
        body: JSON.stringify(form),
      });
      onNotify('success', 'Đã cập nhật danh mục (điểm các sự kiện cũ giữ nguyên).');
      setEditing(null);
      onRefresh();
    } catch (err: any) {
      onNotify('error', err.message);
    }
  }

  async function toggleActive(cat: ScoringCategory) {
    try {
      await apiFetch(`/api/gvcn/categories/${cat.category_id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_active: cat.is_active === 1 ? 0 : 1 }),
      });
      onRefresh();
    } catch (err: any) {
      onNotify('error', err.message);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Danh mục chấm điểm</h2>
          <p className="text-sm text-slate-500 mt-1">
            Khởi tạo theo quy định FPT Vinh 2026–2027. Thay đổi danh mục không ảnh hưởng điểm các sự kiện đã ghi trước đó.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              onClick={() => setTab('violation')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                tab === 'violation' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Vi phạm (8 nhóm)
            </button>
            <button
              onClick={() => setTab('achievement')}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                tab === 'achievement' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Thành tích (4 cấp)
            </button>
          </div>
          <button
            onClick={() => {
              setForm({
                category_name: '',
                group_name: tab === 'violation' ? VIOLATION_GROUPS[0] : 'Phường / Nội bộ FSC',
                point_value: tab === 'violation' ? 5 : 10,
                scope: 'both',
              });
              setShowAdd(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Thêm danh mục
          </button>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-slate-50 text-slate-600 text-xs border-b border-slate-200">
              <tr>
                <th className="py-3 px-4 font-semibold">Nhóm / Cấp</th>
                <th className="py-3 px-4 font-semibold">Nội dung</th>
                <th className="py-3 px-4 font-semibold">Nguồn</th>
                <th className="py-3 px-4 font-semibold text-right">Mức điểm</th>
                <th className="py-3 px-4 font-semibold">Trạng thái</th>
                <th className="py-3 px-4 font-semibold text-right">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {list.map((c) => (
                <tr key={c.category_id} className={c.is_active === 0 ? 'opacity-50' : ''}>
                  <td className="py-3 px-4 text-xs font-medium text-slate-600">{c.group_name}</td>
                  <td className="py-3 px-4 font-semibold text-slate-900">
                    {c.category_name}
                    {c.is_customized === 1 && (
                      <span className="ml-2 text-xs font-normal text-amber-700">
                        (Đã sửa từ gốc: {c.original_point_value}đ)
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-500">
                    {c.source_type === 'default' ? 'Mặc định FPT Vinh' : 'GVCN tự thêm'}
                  </td>
                  <td
                    className={`py-3 px-4 text-right font-mono font-bold ${
                      tab === 'violation' ? 'text-red-600' : 'text-emerald-600'
                    }`}
                  >
                    {tab === 'violation' ? `-${c.point_value}` : `+${c.point_value}`}
                  </td>
                  <td className="py-3 px-4 text-xs font-medium">
                    {c.is_active === 1 ? (
                      <span className="text-emerald-700">Đang dùng</span>
                    ) : (
                      <span className="text-slate-500">Tạm ngừng</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                    <button
                      onClick={() => {
                        setEditing(c);
                        setForm({
                          category_name: c.category_name,
                          group_name: c.group_name,
                          point_value: c.point_value,
                          scope: c.scope,
                        });
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                    >
                      <Edit3 className="w-3 h-3" />
                      Sửa
                    </button>
                    <button
                      onClick={() => toggleActive(c)}
                      className="px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                    >
                      {c.is_active === 1 ? 'Tạm ngừng' : 'Kích hoạt'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {(showAdd || editing) && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form
            onSubmit={editing ? handleSaveEdit : handleSaveNew}
            className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4"
          >
            <h3 className="text-lg font-bold text-slate-900">
              {editing ? 'Chỉnh sửa danh mục' : 'Thêm danh mục chấm điểm'}
            </h3>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Nhóm / Cấp</label>
              <input
                type="text"
                required
                value={form.group_name}
                onChange={(e) => setForm({ ...form, group_name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Tên nội dung *</label>
              <input
                type="text"
                required
                value={form.category_name}
                onChange={(e) => setForm({ ...form, category_name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Mức điểm (&gt;= 0)</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={form.point_value}
                  onChange={(e) => setForm({ ...form, point_value: Number(e.target.value) })}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Phạm vi</label>
                <select
                  value={form.scope}
                  onChange={(e) => setForm({ ...form, scope: e.target.value as any })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="both">Cá nhân & Tập thể</option>
                  <option value="individual">Cá nhân</option>
                  <option value="group">Tập thể</option>
                </select>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setShowAdd(false);
                  setEditing(null);
                }}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg cursor-pointer"
              >
                Lưu danh mục
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

// --- MODULE 10B: ACCOUNT & THRESHOLD SETTINGS ---
interface AccountSettingsProps {
  classInfo: ClassInfo;
  onRefresh: () => void;
  onLogoutAll: () => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export function AccountSettingsView({
  classInfo,
  onRefresh,
  onLogoutAll,
  onNotify,
}: AccountSettingsProps) {
  const [thresholds, setThresholds] = useState<ClassificationThreshold[]>(classInfo.thresholds);
  const [savingThresholds, setSavingThresholds] = useState(false);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [sessions, setSessions] = useState<any[]>([]);

  useEffect(() => {
    setThresholds(classInfo.thresholds);
  }, [classInfo.thresholds]);

  useEffect(() => {
    apiFetch<{ sessions: any[] }>('/api/auth/sessions')
      .then((res) => setSessions(res.sessions))
      .catch(() => {});
  }, []);

  async function handleSaveThresholds(e: React.FormEvent) {
    e.preventDefault();
    setSavingThresholds(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/gvcn/thresholds', {
        method: 'PUT',
        body: JSON.stringify({ thresholds }),
      });
      onNotify('success', res.message);
      onRefresh();
    } catch (err: any) {
      onNotify('error', err.message);
    } finally {
      setSavingThresholds(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      onNotify('success', res.message);
      setCurrentPassword('');
      setNewPassword('');
    } catch (err: any) {
      onNotify('error', err.message);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900">Cấu hình lớp học & Tài khoản</h2>
        <p className="text-sm text-slate-500 mt-1">
          Lớp {classInfo.class_name} · Năm học {classInfo.school_year} · Ngưỡng xếp loại không được chồng lấn hoặc bỏ trống khoảng điểm.
        </p>
      </div>

      {/* Thresholds Configuration */}
      <form onSubmit={handleSaveThresholds} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-bold text-slate-900">Cấu hình ngưỡng xếp loại</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Các tuần đã khóa giữ nguyên xếp loại tại thời điểm tổng kết; mọi thay đổi ngưỡng đều được ghi nhật ký.
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              setThresholds((prev) => [
                ...prev,
                { id: `th_${Date.now()}`, label: 'Mức mới', min_score: 0, max_score: 0, color_key: 'slate' },
              ])
            }
            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Thêm mức
          </button>
        </div>

        <div className="space-y-2.5">
          {thresholds.map((t, idx) => (
            <div key={t.id} className="grid grid-cols-12 gap-3 items-center p-3 border border-slate-200 rounded-lg">
              <div className="col-span-5">
                <label className="block text-[11px] text-slate-500 mb-1">Tên xếp loại</label>
                <input
                  type="text"
                  required
                  value={t.label}
                  onChange={(e) => {
                    const copy = [...thresholds];
                    copy[idx] = { ...copy[idx], label: e.target.value };
                    setThresholds(copy);
                  }}
                  className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-md"
                />
              </div>
              <div className="col-span-3">
                <label className="block text-[11px] text-slate-500 mb-1">Từ điểm</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={t.min_score}
                  onChange={(e) => {
                    const copy = [...thresholds];
                    copy[idx] = { ...copy[idx], min_score: Number(e.target.value) };
                    setThresholds(copy);
                  }}
                  className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-md"
                />
              </div>
              <div className="col-span-3">
                <label className="block text-[11px] text-slate-500 mb-1">Đến điểm (trống = không giới hạn)</label>
                <input
                  type="number"
                  min={0}
                  value={t.max_score ?? ''}
                  placeholder="Không giới hạn"
                  onChange={(e) => {
                    const copy = [...thresholds];
                    copy[idx] = {
                      ...copy[idx],
                      max_score: e.target.value === '' ? null : Number(e.target.value),
                    };
                    setThresholds(copy);
                  }}
                  className="w-full px-2.5 py-1.5 text-sm font-mono border border-slate-300 rounded-md"
                />
              </div>
              <div className="col-span-1 text-right pt-4">
                {thresholds.length > 2 && (
                  <button
                    type="button"
                    onClick={() => setThresholds((prev) => prev.filter((_, i) => i !== idx))}
                    className="p-1.5 text-red-600 hover:bg-red-50 rounded cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingThresholds}
            className="px-4 py-2 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg cursor-pointer"
          >
            {savingThresholds ? 'Đang lưu...' : 'Lưu cấu hình xếp loại'}
          </button>
        </div>
      </form>

      {/* Password & Sessions */}
      <div className="grid lg:grid-cols-2 gap-6">
        <form onSubmit={handleChangePassword} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-orange-600" />
            Đổi mật khẩu
          </h3>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Mật khẩu hiện tại</label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Mật khẩu mới (&gt;= 6 ký tự)</label>
            <input
              type="password"
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            Cập nhật mật khẩu
          </button>
        </form>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900">Thiết bị đang đăng nhập</h3>
            <button
              type="button"
              onClick={onLogoutAll}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 rounded-lg cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              Đăng xuất mọi thiết bị
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {sessions.map((s, idx) => (
              <div key={idx} className="py-2.5 flex items-center justify-between text-xs">
                <div>
                  <p className="font-semibold text-slate-900">
                    {s.device_label} {s.is_current ? '· Thiết bị hiện tại' : ''}
                  </p>
                  <p className="text-slate-500">Hoạt động gần nhất: {new Date(s.last_seen_at).toLocaleString('vi-VN')}</p>
                </div>
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
