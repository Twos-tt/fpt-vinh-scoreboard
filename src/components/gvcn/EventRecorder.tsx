import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Check,
  Edit3,
  Lock,
  Search,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { AWARD_LEVELS, COMPETITION_LEVELS, VIOLATION_GROUPS } from '../../../server/catalog';
import type { ScoringCategory, ScoringEvent, Student, WeeklyPeriod } from '../../types';

interface EventRecorderProps {
  mode: 'violation' | 'achievement';
  weeks: WeeklyPeriod[];
  selectedWeekId: string;
  onSelectWeek: (weekId: string) => void;
  students: Student[];
  categories: ScoringCategory[];
  events: ScoringEvent[];
  onRefresh: () => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

export function EventRecorder({
  mode,
  weeks,
  selectedWeekId,
  onSelectWeek,
  students,
  categories,
  events,
  onRefresh,
  onNotify,
}: EventRecorderProps) {
  const activeStudents = useMemo(() => students.filter((s) => s.status === 'active'), [students]);
  const selectedWeek = weeks.find((w) => w.week_id === selectedWeekId) || null;
  const isLocked = selectedWeek?.status === 'locked';

  const activeCategories = useMemo(
    () => categories.filter((c) => c.category_type === mode && c.is_active === 1),
    [categories, mode]
  );

  // Violation selectors
  const violationGroups = useMemo(
    () => Array.from(new Set(activeCategories.map((c) => c.group_name))),
    [activeCategories]
  );
  const [selectedGroup, setSelectedGroup] = useState<string>('');
  const effectiveGroup = selectedGroup && violationGroups.includes(selectedGroup) ? selectedGroup : violationGroups[0] || '';

  const categoriesInGroup = useMemo(
    () => activeCategories.filter((c) => c.group_name === effectiveGroup),
    [activeCategories, effectiveGroup]
  );

  // Achievement selectors
  const [compLevel, setCompLevel] = useState<string>(COMPETITION_LEVELS[0]);
  const [awardLevel, setAwardLevel] = useState<string>(AWARD_LEVELS[0]);
  const [scope, setScope] = useState<'individual' | 'group'>('individual');
  const [competitionName, setCompetitionName] = useState('');

  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('');
  const resolvedCategory = useMemo(() => {
    if (mode === 'violation') {
      return (
        categoriesInGroup.find((c) => c.category_id === selectedCategoryId) ||
        categoriesInGroup[0] ||
        null
      );
    } else {
      return (
        activeCategories.find(
          (c) =>
            c.competition_level === compLevel &&
            c.award_level === awardLevel &&
            (c.scope === scope || c.scope === 'both')
        ) ||
        activeCategories.find((c) => c.category_id === selectedCategoryId) ||
        activeCategories[0] ||
        null
      );
    }
  }, [mode, categoriesInGroup, activeCategories, selectedCategoryId, compLevel, awardLevel, scope]);

  // Custom violation & custom deduction point states
  const [violationSourceMode, setViolationSourceMode] = useState<'catalog' | 'custom'>('catalog');
  const [overrideCatalogPoints, setOverrideCatalogPoints] = useState(false);
  const [customOverridePoints, setCustomOverridePoints] = useState<string>('10');
  const [customViolationName, setCustomViolationName] = useState('');
  const [customViolationGroup, setCustomViolationGroup] = useState<string>('Lỗi ngoài danh mục');
  const [customViolationPoints, setCustomViolationPoints] = useState<string>('10');

  const customGroupOptions = useMemo(
    () => Array.from(new Set(['Lỗi ngoài danh mục', ...VIOLATION_GROUPS, ...violationGroups])),
    [violationGroups]
  );

  const isCustomViolation = mode === 'violation' && violationSourceMode === 'custom';

  const effectivePointValue = useMemo(() => {
    if (isCustomViolation) {
      const n = Number(customViolationPoints);
      return Number.isFinite(n) && n > 0 ? Math.trunc(n) : 0;
    }
    if (mode === 'violation' && overrideCatalogPoints) {
      const n = Number(customOverridePoints);
      return Number.isFinite(n) && n > 0 ? Math.trunc(n) : 0;
    }
    return resolvedCategory?.point_value ?? 0;
  }, [isCustomViolation, customViolationPoints, mode, overrideCatalogPoints, customOverridePoints, resolvedCategory]);

  const [studentSearch, setStudentSearch] = useState('');
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [eventDate, setEventDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [eventTime, setEventTime] = useState('07:30');
  const [description, setDescription] = useState('');
  const [evidenceNote, setEvidenceNote] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Duplicate confirmation modal
  const [dupWarnings, setDupWarnings] = useState<string[] | null>(null);

  // Edit event modal
  const [editingEvent, setEditingEvent] = useState<ScoringEvent | null>(null);
  const [editDesc, setEditDesc] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('');
  const [editEvidence, setEditEvidence] = useState('');

  const filteredStudents = useMemo(() => {
    const q = studentSearch.trim().toLowerCase();
    return activeStudents.filter(
      (s) => !q || s.full_name.toLowerCase().includes(q) || s.student_code.toLowerCase().includes(q)
    );
  }, [activeStudents, studentSearch]);

  function toggleStudent(id: string) {
    if (scope === 'individual') {
      setSelectedStudentIds((prev) => (prev.includes(id) ? [] : [id]));
    } else {
      setSelectedStudentIds((prev) =>
        prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
      );
    }
  }

  async function submitEvent(confirmDuplicate = false) {
    if (!selectedWeekId) {
      onNotify('error', 'Vui lòng chọn tuần đánh giá.');
      return;
    }

    let customPtsToSend: number | undefined = undefined;
    if (isCustomViolation) {
      if (!customViolationName.trim()) {
        onNotify('error', 'Vui lòng nhập tên lỗi ngoài danh mục.');
        return;
      }
      const pts = Number(customViolationPoints);
      if (!Number.isFinite(pts) || !Number.isInteger(pts) || pts < 1 || pts > 500) {
        onNotify('error', 'Điểm trừ ngoài phải là số nguyên từ 1 đến 500.');
        return;
      }
      customPtsToSend = pts;
    } else {
      if (!resolvedCategory) {
        onNotify('error', 'Vui lòng chọn nội dung chấm điểm.');
        return;
      }
      if (mode === 'violation' && overrideCatalogPoints) {
        const pts = Number(customOverridePoints);
        if (!Number.isFinite(pts) || !Number.isInteger(pts) || pts < 1 || pts > 500) {
          onNotify('error', 'Điểm trừ ngoài phải là số nguyên từ 1 đến 500.');
          return;
        }
        customPtsToSend = pts;
      }
    }

    if (selectedStudentIds.length === 0) {
      onNotify('error', 'Vui lòng chọn ít nhất 1 học sinh.');
      return;
    }

    const appliedPointsDisplay = customPtsToSend ?? resolvedCategory?.point_value ?? 0;

    setSubmitting(true);
    try {
      const res = await apiFetch<{ requiresConfirmation?: boolean; warnings?: string[] }>(
        '/api/gvcn/events',
        {
          method: 'POST',
          body: JSON.stringify({
            week_id: selectedWeekId,
            category_id: isCustomViolation ? undefined : resolvedCategory?.category_id,
            is_custom_event: isCustomViolation,
            custom_category_name: isCustomViolation ? customViolationName.trim() : undefined,
            custom_group_name: isCustomViolation ? customViolationGroup : undefined,
            custom_point_value: customPtsToSend,
            event_type: mode,
            scope,
            event_date: eventDate,
            event_time: eventTime,
            student_ids: selectedStudentIds,
            competition_name: mode === 'achievement' ? competitionName : undefined,
            description,
            evidence_note: evidenceNote,
            confirmDuplicate,
          }),
        }
      );

      if (res.requiresConfirmation && res.warnings) {
        setDupWarnings(res.warnings);
        return;
      }

      setDupWarnings(null);
      onNotify(
        'success',
        mode === 'violation'
          ? `Đã ghi nhận vi phạm (-${appliedPointsDisplay} điểm) cho ${selectedStudentIds.length} học sinh.`
          : `Đã ghi nhận thành tích (+${appliedPointsDisplay} điểm) cho ${selectedStudentIds.length} học sinh.`
      );
      setSelectedStudentIds([]);
      setDescription('');
      setEvidenceNote('');
      setCompetitionName('');
      setCustomViolationName('');
      setOverrideCatalogPoints(false);
      onRefresh();
    } catch (err: any) {
      onNotify('error', err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancelEvent(eventId: string) {
    try {
      await apiFetch(`/api/gvcn/events/${eventId}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'GVCN hủy sự kiện trên bảng theo dõi' }),
      });
      onNotify('success', 'Đã hủy sự kiện và tự động tính lại điểm tuần.');
      onRefresh();
    } catch (err: any) {
      onNotify('error', err.message);
    }
  }

  async function handleEditEventSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingEvent) return;
    try {
      await apiFetch(`/api/gvcn/events/${editingEvent.event_id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          event_date: editDate,
          event_time: editTime,
          description: editDesc,
          evidence_note: editEvidence,
        }),
      });
      onNotify('success', 'Đã cập nhật chi tiết sự kiện.');
      setEditingEvent(null);
      onRefresh();
    } catch (err: any) {
      onNotify('error', err.message);
    }
  }

  const weekEvents = useMemo(
    () => events.filter((e) => e.week_id === selectedWeekId && e.event_type === mode),
    [events, selectedWeekId, mode]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">
            {mode === 'violation' ? 'Ghi nhận vi phạm' : 'Ghi nhận thành tích'}
          </h2>
          <p className="text-sm text-slate-500 mt-1">
            {mode === 'violation'
              ? 'Áp dụng cho cá nhân hoặc danh sách học sinh cụ thể (không tự động trừ toàn lớp).'
              : 'Chỉ cộng điểm cho học sinh trực tiếp tham gia hoặc được GVCN xác nhận.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs font-medium text-slate-600 whitespace-nowrap">Tuần ghi nhận:</label>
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
      </div>

      {isLocked && (
        <div className="p-4 rounded-xl border border-red-200 bg-red-50 flex items-center gap-3 text-sm text-red-700">
          <Lock className="w-4 h-4 shrink-0" />
          <span>
            Tuần {selectedWeek?.week_number} đã khóa. Không thể ghi nhận hoặc chỉnh sửa sự kiện trực tiếp (hãy mở khóa ở mục Bảng điểm tuần nếu cần).
          </span>
        </div>
      )}

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Left: Form */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          {/* Scope Selector */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-2">Hình thức ghi nhận</label>
            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => {
                  setScope('individual');
                  if (selectedStudentIds.length > 1) {
                    setSelectedStudentIds(selectedStudentIds.slice(0, 1));
                  }
                }}
                className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  scope === 'individual' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Cá nhân (1 học sinh)
              </button>
              <button
                type="button"
                onClick={() => setScope('group')}
                className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                  scope === 'group' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Tập thể (Chọn nhiều HS)
              </button>
            </div>
          </div>

          {mode === 'violation' ? (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-2">Nguồn nội dung vi phạm</label>
                <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setViolationSourceMode('catalog')}
                    className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      violationSourceMode === 'catalog' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    Chọn từ danh mục
                  </button>
                  <button
                    type="button"
                    onClick={() => setViolationSourceMode('custom')}
                    className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      violationSourceMode === 'custom' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    Lỗi ngoài danh mục
                  </button>
                </div>
              </div>

              {violationSourceMode === 'catalog' ? (
                <div className="space-y-3">
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">Nhóm vi phạm</label>
                      <select
                        value={effectiveGroup}
                        onChange={(e) => {
                          setSelectedGroup(e.target.value);
                          setSelectedCategoryId('');
                        }}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        {violationGroups.map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">Nội dung vi phạm</label>
                      <select
                        value={resolvedCategory?.category_id || ''}
                        onChange={(e) => setSelectedCategoryId(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        {categoriesInGroup.map((c) => (
                          <option key={c.category_id} value={c.category_id}>
                            {c.category_name} (-{c.point_value}đ)
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Optional Custom Deduction Point Override */}
                  <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={overrideCatalogPoints}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setOverrideCatalogPoints(checked);
                          if (checked && resolvedCategory) {
                            setCustomOverridePoints(String(resolvedCategory.point_value));
                          }
                        }}
                        className="w-4 h-4 rounded border-slate-300 text-orange-600 focus:ring-orange-500 cursor-pointer"
                      />
                      <span>Nhập điểm trừ ngoài (tùy chỉnh mức trừ cho lần ghi nhận này)</span>
                    </label>
                    {overrideCatalogPoints && (
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-xs font-semibold text-red-600">-</span>
                        <input
                          type="number"
                          min={1}
                          max={500}
                          step={1}
                          value={customOverridePoints}
                          onChange={(e) => setCustomOverridePoints(e.target.value)}
                          className="w-24 px-2.5 py-1.5 text-sm font-mono tabular-nums border border-slate-300 rounded-lg bg-white"
                        />
                        <span className="text-xs text-slate-600">điểm</span>
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Tên lỗi ngoài danh mục *
                    </label>
                    <input
                      type="text"
                      value={customViolationName}
                      onChange={(e) => setCustomViolationName(e.target.value)}
                      placeholder="VD: Không chuẩn bị bảng tên khi tham gia ngoại khóa"
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div className="grid sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">Nhóm phân loại</label>
                      <select
                        value={customViolationGroup}
                        onChange={(e) => setCustomViolationGroup(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                      >
                        {customGroupOptions.map((g) => (
                          <option key={g} value={g}>
                            {g}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Điểm trừ ngoài * (1–500)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={500}
                        step={1}
                        value={customViolationPoints}
                        onChange={(e) => setCustomViolationPoints(e.target.value)}
                        className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Cấp tổ chức</label>
                  <select
                    value={compLevel}
                    onChange={(e) => setCompLevel(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {COMPETITION_LEVELS.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">Giải thưởng</label>
                  <select
                    value={awardLevel}
                    onChange={(e) => setAwardLevel(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {AWARD_LEVELS.map((aw) => (
                      <option key={aw} value={aw}>
                        {aw}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Tên cuộc thi / Sự kiện *</label>
                <input
                  type="text"
                  value={competitionName}
                  onChange={(e) => setCompetitionName(e.target.value)}
                  placeholder="VD: Cuộc thi Robotics FSC 2026"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          )}

          {/* Auto Point Display */}
          {(isCustomViolation || resolvedCategory) && (
            <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-between gap-3">
              <div className="text-xs text-slate-600 min-w-0">
                <span className="font-semibold text-slate-900">
                  {isCustomViolation
                    ? customViolationName.trim() || 'Lỗi ngoài danh mục (chưa nhập tên)'
                    : resolvedCategory?.category_name}
                </span>
                <span className="ml-2">
                  · Nhóm: {isCustomViolation ? customViolationGroup : resolvedCategory?.group_name}
                </span>
                {isCustomViolation ? (
                  <span className="ml-2 text-orange-700 font-medium">· Ngoài danh mục</span>
                ) : (
                  mode === 'violation' &&
                  overrideCatalogPoints &&
                  resolvedCategory && (
                    <span className="ml-2 text-orange-700 font-medium">
                      · Điểm trừ ngoài (mặc định -{resolvedCategory.point_value}đ)
                    </span>
                  )
                )}
              </div>
              <span
                className={`text-lg font-bold font-mono tabular-nums shrink-0 ${
                  mode === 'violation' ? 'text-red-600' : 'text-emerald-600'
                }`}
              >
                {mode === 'violation' ? `-${effectivePointValue}` : `+${effectivePointValue}`} điểm
              </span>
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Ngày ghi nhận</label>
              <input
                type="date"
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Thời điểm</label>
              <input
                type="time"
                value={eventTime}
                onChange={(e) => setEventTime(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Ghi chú chi tiết</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Mô tả ngắn gọn tình huống..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Minh chứng (link / mô tả)</label>
              <input
                type="text"
                value={evidenceNote}
                onChange={(e) => setEvidenceNote(e.target.value)}
                placeholder="Số quyết định, ảnh sổ đầu bài..."
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="pt-2 flex items-center justify-between border-t border-slate-100">
            <span className="text-xs text-slate-600">
              Đã chọn <span className="font-mono font-bold text-slate-900">{selectedStudentIds.length}</span> học sinh
            </span>
            <button
              type="button"
              disabled={submitting || isLocked || selectedStudentIds.length === 0}
              onClick={() => submitEvent(false)}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 disabled:opacity-50 rounded-lg transition-colors cursor-pointer"
            >
              {submitting
                ? 'Đang lưu...'
                : mode === 'violation'
                  ? 'Xác nhận ghi nhận vi phạm'
                  : 'Xác nhận ghi nhận thành tích'}
            </button>
          </div>
        </div>

        {/* Right: Student Picker */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col max-h-[540px]">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-slate-900">
              Chọn học sinh {scope === 'individual' ? '(1 em)' : '(nhiều em)'}
            </h3>
            {selectedStudentIds.length > 0 && (
              <button
                type="button"
                onClick={() => setSelectedStudentIds([])}
                className="text-xs font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                Bỏ chọn
              </button>
            )}
          </div>

          <div className="relative mb-3">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={studentSearch}
              onChange={(e) => setStudentSearch(e.target.value)}
              placeholder="Tìm tên hoặc mã HS..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
            {filteredStudents.map((st) => {
              const checked = selectedStudentIds.includes(st.student_id);
              return (
                <button
                  key={st.student_id}
                  type="button"
                  onClick={() => toggleStudent(st.student_id)}
                  className={`w-full px-3.5 py-2.5 flex items-center justify-between text-left text-sm transition-colors cursor-pointer ${
                    checked ? 'bg-orange-50 text-slate-900' : 'hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <div>
                    <span className="font-medium">{st.full_name}</span>
                    <span className="ml-2 font-mono text-xs text-slate-400">{st.student_code}</span>
                  </div>
                  <span
                    className={`w-5 h-5 rounded flex items-center justify-center border ${
                      checked ? 'bg-orange-600 border-orange-600 text-white' : 'border-slate-300 bg-white'
                    }`}
                  >
                    {checked && <Check className="w-3.5 h-3.5" />}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Events recorded in selected week */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-5 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900">
            Danh sách {mode === 'violation' ? 'vi phạm' : 'thành tích'} trong Tuần {selectedWeek?.week_number} ({weekEvents.length})
          </h3>
        </div>
        {weekEvents.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-500">
            Chưa có sự kiện nào trong tuần này.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="bg-slate-50 text-slate-600 text-xs border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4 font-semibold">Ngày giờ</th>
                  <th className="py-3 px-4 font-semibold">Nội dung</th>
                  <th className="py-3 px-4 font-semibold">Học sinh liên quan</th>
                  <th className="py-3 px-4 font-semibold text-right">Điểm</th>
                  <th className="py-3 px-4 font-semibold">Trạng thái</th>
                  <th className="py-3 px-4 font-semibold text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {weekEvents.map((ev) => (
                  <tr key={ev.event_id} className={ev.status === 'cancelled' ? 'opacity-55 bg-slate-50/50' : ''}>
                    <td className="py-3 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {ev.event_date} · {ev.event_time}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">
                        {ev.category_name_snapshot}
                        {ev.category_id === 'custom_adhoc' && (
                          <span className="ml-2 text-xs font-medium text-orange-700">· Ngoài danh mục</span>
                        )}
                      </div>
                      <div className="text-xs text-slate-500">
                        {ev.competition_name ? `${ev.competition_name} · ` : ''}
                        {ev.description || ev.group_name_snapshot}
                        {ev.evidence_note ? ` · Minh chứng: ${ev.evidence_note}` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-700">
                      {ev.students.map((s) => s.student_name).join(', ')}
                    </td>
                    <td
                      className={`py-3 px-4 text-right font-mono font-bold tabular-nums ${
                        ev.event_type === 'violation' ? 'text-red-600' : 'text-emerald-600'
                      }`}
                    >
                      {ev.event_type === 'violation' ? `-${ev.point_value_snapshot}` : `+${ev.point_value_snapshot}`}
                    </td>
                    <td className="py-3 px-4 text-xs font-medium">
                      {ev.status === 'active' ? (
                        <span className="text-emerald-700">Hợp lệ</span>
                      ) : (
                        <span className="text-slate-500">Đã hủy</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                      {ev.status === 'active' && !isLocked && (
                        <>
                          <button
                            onClick={() => {
                              setEditingEvent(ev);
                              setEditDate(ev.event_date);
                              setEditTime(ev.event_time);
                              setEditDesc(ev.description || '');
                              setEditEvidence(ev.evidence_note || '');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" />
                            Sửa
                          </button>
                          <button
                            onClick={() => handleCancelEvent(ev.event_id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 rounded-lg cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                            Hủy
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Duplicate Warning Confirmation Modal */}
      {dupWarnings && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-6 h-6 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-base font-bold text-slate-900">Cảnh báo khả năng ghi nhận trùng lặp</h3>
                <div className="mt-2 space-y-2 text-sm text-slate-700">
                  {dupWarnings.map((w, i) => (
                    <p key={i}>{w}</p>
                  ))}
                </div>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDupWarnings(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg cursor-pointer"
              >
                Kiểm tra lại
              </button>
              <button
                type="button"
                onClick={() => submitEvent(true)}
                className="px-4 py-2 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg cursor-pointer"
              >
                Vẫn xác nhận ghi nhận
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Event Modal */}
      {editingEvent && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <form onSubmit={handleEditEventSubmit} className="bg-white border border-slate-200 rounded-xl w-full max-w-md p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900">Chỉnh sửa thông tin sự kiện</h3>
            <p className="text-xs text-slate-500">{editingEvent.category_name_snapshot}</p>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Ngày</label>
                <input
                  type="date"
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Thời điểm</label>
                <input
                  type="time"
                  value={editTime}
                  onChange={(e) => setEditTime(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Ghi chú</label>
              <input
                type="text"
                value={editDesc}
                onChange={(e) => setEditDesc(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Minh chứng</label>
              <input
                type="text"
                value={editEvidence}
                onChange={(e) => setEditEvidence(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingEvent(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-lg cursor-pointer"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-sm font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg cursor-pointer"
              >
                Lưu chỉnh sửa
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
