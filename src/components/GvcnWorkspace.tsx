import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Award,
  BarChart3,
  BookOpen,
  ClipboardList,
  Database,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import { EventRecorder } from './gvcn/EventRecorder';
import { GvcnOverview, StudentsManager } from './gvcn/OverviewAndStudents';
import {
  AccountSettingsView,
  CatalogManagerView,
  CyclesManagerView,
  ReportsView,
} from './gvcn/ReportsCyclesCatalogSettings';
import { AiCommentsWorkspace, WeeklyScoreboardView } from './gvcn/WeeklyScoreboardAndAi';
import type {
  ClassInfo,
  FourWeekCycle,
  ScoringCategory,
  ScoringEvent,
  Student,
  UserProfile,
  WeeklyPeriod,
  WeeklyResult,
} from '../types';

export type GvcnTab =
  | 'overview'
  | 'students'
  | 'violations'
  | 'achievements'
  | 'scoreboard'
  | 'ai_comments'
  | 'reports'
  | 'cycles'
  | 'categories'
  | 'settings';

interface GvcnWorkspaceProps {
  currentUser: UserProfile;
  syncTick: number;
  isOffline: boolean;
  onLogout: () => void;
  onLogoutAll: () => void;
}

export function GvcnWorkspace({
  currentUser,
  syncTick,
  isOffline,
  onLogout,
  onLogoutAll,
}: GvcnWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<GvcnTab>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [classInfo, setClassInfo] = useState<ClassInfo | null>(null);
  const [weeks, setWeeks] = useState<WeeklyPeriod[]>([]);
  const [cycles, setCycles] = useState<FourWeekCycle[]>([]);
  const [students, setStudents] = useState<Student[]>([]);
  const [categories, setCategories] = useState<ScoringCategory[]>([]);
  const [selectedWeekId, setSelectedWeekId] = useState<string>('');
  const [weekResults, setWeekResults] = useState<WeeklyResult[]>([]);
  const [weekEvents, setWeekEvents] = useState<ScoringEvent[]>([]);
  const [aiInitialStudentId, setAiInitialStudentId] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const notify = useCallback((type: 'success' | 'error', text: string) => {
    setBanner({ type, text });
  }, []);

  const loadWorkspace = useCallback(async () => {
    try {
      const [ws, stu, cat] = await Promise.all([
        apiFetch<{ classInfo: ClassInfo; weeks: WeeklyPeriod[]; cycles: FourWeekCycle[] }>(
          '/api/gvcn/workspace'
        ),
        apiFetch<{ students: Student[] }>('/api/gvcn/students'),
        apiFetch<{ categories: ScoringCategory[] }>('/api/gvcn/categories'),
      ]);
      setClassInfo(ws.classInfo);
      setWeeks(ws.weeks);
      setCycles(ws.cycles);
      setStudents(stu.students);
      setCategories(cat.categories);

      setSelectedWeekId((prev) => {
        if (prev && ws.weeks.some((w) => w.week_id === prev)) return prev;
        return ws.weeks[ws.weeks.length - 1]?.week_id || '';
      });
    } catch (err: any) {
      notify('error', err.message);
    } finally {
      setLoading(false);
    }
  }, [notify]);

  const loadSelectedWeekData = useCallback(async (weekId: string) => {
    if (!weekId) return;
    try {
      const sb = await apiFetch<{
        week: WeeklyPeriod;
        results: WeeklyResult[];
        events: ScoringEvent[];
      }>(`/api/gvcn/weeks/${weekId}/scoreboard`);
      setWeekResults(sb.results);
      setWeekEvents(sb.events);
    } catch (err: any) {
      notify('error', err.message);
    }
  }, [notify]);

  useEffect(() => {
    loadWorkspace();
  }, [loadWorkspace, syncTick]);

  useEffect(() => {
    if (selectedWeekId) {
      loadSelectedWeekData(selectedWeekId);
    }
  }, [selectedWeekId, loadSelectedWeekData, syncTick]);

  const activeCycle = useMemo(() => {
    return cycles.find((c) => c.cycle_status !== 'cleaned') || cycles[0] || null;
  }, [cycles]);

  const currentWeek = useMemo(
    () => weeks.find((w) => w.week_id === selectedWeekId) || weeks[weeks.length - 1] || null,
    [weeks, selectedWeekId]
  );

  // Exact 10 Menu items from PRD Section X.2
  const navItems: { id: GvcnTab; label: string; icon: React.ReactNode; alert?: boolean }[] = [
    { id: 'overview', label: 'Tổng quan', icon: <LayoutDashboard className="w-4 h-4" /> },
    { id: 'students', label: 'Học sinh', icon: <Users className="w-4 h-4" /> },
    { id: 'violations', label: 'Ghi nhận vi phạm', icon: <AlertCircle className="w-4 h-4" /> },
    { id: 'achievements', label: 'Ghi nhận thành tích', icon: <Award className="w-4 h-4" /> },
    { id: 'scoreboard', label: 'Bảng điểm tuần', icon: <ClipboardList className="w-4 h-4" /> },
    { id: 'ai_comments', label: 'Nhận xét AI', icon: <Sparkles className="w-4 h-4" /> },
    { id: 'reports', label: 'Báo cáo', icon: <BarChart3 className="w-4 h-4" /> },
    {
      id: 'cycles',
      label: 'Chu kỳ dữ liệu',
      icon: <Database className="w-4 h-4" />,
      alert: activeCycle?.cycle_status === 'ready_for_cleanup',
    },
    { id: 'categories', label: 'Danh mục chấm điểm', icon: <BookOpen className="w-4 h-4" /> },
    { id: 'settings', label: 'Cấu hình tài khoản', icon: <Settings className="w-4 h-4" /> },
  ];

  const handleRefreshAll = useCallback(() => {
    loadWorkspace();
    if (selectedWeekId) loadSelectedWeekData(selectedWeekId);
  }, [loadWorkspace, loadSelectedWeekData, selectedWeekId]);

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {/* Desktop Left Navy Sidebar */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col bg-slate-900 text-slate-100 shrink-0 border-r border-slate-800">
        <div className="p-5 border-b border-slate-800">
          <div className="h-1 w-10 bg-orange-500 rounded-full mb-3" />
          <h1 className="text-base font-bold text-white tracking-tight whitespace-nowrap">
            FPT Vinh Scoreboard
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Lớp {classInfo?.class_name || currentUser.assigned_class_name} · {classInfo?.school_year || '2026–2027'}
          </p>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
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
              {item.alert && (
                <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-amber-500 text-slate-950">
                  4 tuần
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
          <aside className="relative w-72 bg-slate-900 text-white flex flex-col h-full p-4 overflow-y-auto">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <span className="font-bold text-base">
                Lớp {classInfo?.class_name || currentUser.assigned_class_name}
              </span>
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
                  {item.alert && (
                    <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-amber-500 text-slate-950">
                      4 tuần
                    </span>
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
        {/* Top Bar Contract */}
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
              <span className="font-semibold text-slate-900 whitespace-nowrap">
                Lớp {classInfo?.class_name || currentUser.assigned_class_name}
              </span>
              <span aria-hidden="true">/</span>
              <span className="truncate">{navItems.find((n) => n.id === activeTab)?.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {currentWeek && (
              <span className="hidden sm:inline text-xs font-medium text-slate-600 whitespace-nowrap">
                Tuần {currentWeek.week_number} ·{' '}
                {currentWeek.status === 'locked' ? 'Đã khóa' : 'Đang diễn ra'}
              </span>
            )}
            <button
              onClick={() => setActiveTab('scoreboard')}
              className="px-3.5 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-700 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
            >
              Bảng điểm tuần
            </button>
          </div>
        </header>

        {isOffline && (
          <div className="bg-amber-50 border-b border-amber-200 px-6 py-2.5 text-xs font-medium text-amber-800 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Mất kết nối máy chủ trực tuyến. Dữ liệu sẽ tự động đồng bộ lại khi có mạng.</span>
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
              <button onClick={() => setBanner(null)} className="text-xs font-semibold hover:underline cursor-pointer">
                Đóng
              </button>
            </div>
          )}

          {loading || !classInfo ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-sm text-slate-500">
              Đang tải dữ liệu lớp chủ nhiệm...
            </div>
          ) : (
            <>
              {activeTab === 'overview' && (
                <GvcnOverview
                  classInfo={classInfo}
                  currentWeek={currentWeek}
                  results={weekResults}
                  events={weekEvents}
                  activeCycle={activeCycle}
                  students={students}
                  onNavigate={setActiveTab}
                />
              )}

              {activeTab === 'students' && (
                <StudentsManager
                  students={students}
                  onRefresh={handleRefreshAll}
                  onNotify={notify}
                />
              )}

              {activeTab === 'violations' && (
                <EventRecorder
                  mode="violation"
                  weeks={weeks}
                  selectedWeekId={selectedWeekId}
                  onSelectWeek={setSelectedWeekId}
                  students={students}
                  categories={categories}
                  events={weekEvents}
                  onRefresh={handleRefreshAll}
                  onNotify={notify}
                />
              )}

              {activeTab === 'achievements' && (
                <EventRecorder
                  mode="achievement"
                  weeks={weeks}
                  selectedWeekId={selectedWeekId}
                  onSelectWeek={setSelectedWeekId}
                  students={students}
                  categories={categories}
                  events={weekEvents}
                  onRefresh={handleRefreshAll}
                  onNotify={notify}
                />
              )}

              {activeTab === 'scoreboard' && (
                <WeeklyScoreboardView
                  classInfo={classInfo}
                  weeks={weeks}
                  selectedWeekId={selectedWeekId}
                  onSelectWeek={setSelectedWeekId}
                  results={weekResults}
                  events={weekEvents}
                  onRefresh={handleRefreshAll}
                  onNotify={notify}
                  onOpenAiForStudent={(sid) => {
                    setAiInitialStudentId(sid);
                    setActiveTab('ai_comments');
                  }}
                />
              )}

              {activeTab === 'ai_comments' && (
                <AiCommentsWorkspace
                  weeks={weeks}
                  selectedWeekId={selectedWeekId}
                  onSelectWeek={setSelectedWeekId}
                  results={weekResults}
                  events={weekEvents}
                  initialStudentId={aiInitialStudentId}
                  onRefresh={handleRefreshAll}
                  onNotify={notify}
                />
              )}

              {activeTab === 'reports' && (
                <ReportsView classInfo={classInfo} onNotify={notify} />
              )}

              {activeTab === 'cycles' && (
                <CyclesManagerView
                  classInfo={classInfo}
                  weeks={weeks}
                  onRefresh={handleRefreshAll}
                  onNotify={notify}
                />
              )}

              {activeTab === 'categories' && (
                <CatalogManagerView
                  categories={categories}
                  onRefresh={handleRefreshAll}
                  onNotify={notify}
                />
              )}

              {activeTab === 'settings' && (
                <AccountSettingsView
                  classInfo={classInfo}
                  onRefresh={handleRefreshAll}
                  onLogoutAll={onLogoutAll}
                  onNotify={notify}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
