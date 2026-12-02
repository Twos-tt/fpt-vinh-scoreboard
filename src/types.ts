export type UserRole = 'admin' | 'gvcn';

export type AccountStatus = 'pending' | 'active' | 'rejected' | 'locked' | 'inactive';

export type StudentStatus = 'active' | 'transferred' | 'dropped';

export type WeekStatus = 'active' | 'pending_summary' | 'locked';

export type CycleStatus = 'in_progress' | 'ready_for_cleanup' | 'cleaned';

export type EventType = 'violation' | 'achievement';

export type EventScope = 'individual' | 'group';

export type AiCommentStyle =
  | 'concise'
  | 'encouraging'
  | 'objective'
  | 'detailed'
  | 'progress'
  | 'improvement';

export interface ClassificationThreshold {
  id: string;
  label: string;
  min_score: number;
  max_score: number | null; // null means unbounded upper (e.g. >= 90)
  color_key: 'emerald' | 'amber' | 'orange' | 'red' | 'slate';
}

export interface UserProfile {
  user_id: string;
  full_name: string;
  email: string;
  phone: string;
  unit: string;
  requested_class_name: string;
  school_year: string;
  role: UserRole;
  account_status: AccountStatus;
  rejection_reason?: string | null;
  assigned_class_id?: string | null;
  assigned_class_name?: string | null;
  cycle_status?: CycleStatus | null;
  completed_weeks_in_cycle?: number;
  created_at: string;
  updated_at: string;
}

export interface ClassInfo {
  class_id: string;
  class_name: string;
  school_year: string;
  homeroom_teacher_id: string | null;
  homeroom_teacher_name?: string | null;
  homeroom_teacher_email?: string | null;
  status: 'active' | 'archived';
  thresholds: ClassificationThreshold[];
  created_at: string;
}

export interface Student {
  student_id: string;
  student_code: string;
  full_name: string;
  class_id: string;
  status: StudentStatus;
  note?: string | null;
  created_at: string;
}

export interface ScoringCategory {
  category_id: string;
  class_id: string;
  category_name: string;
  category_type: EventType;
  group_name: string;
  point_value: number;
  scope: 'individual' | 'group' | 'both';
  competition_level?: string | null;
  award_level?: string | null;
  source_type: 'default' | 'custom';
  is_customized: number;
  original_name?: string | null;
  original_point_value?: number | null;
  is_active: number;
  created_at: string;
  updated_at: string;
}

export interface WeeklyPeriod {
  week_id: string;
  class_id: string;
  week_number: number;
  start_date: string;
  end_date: string;
  cycle_id: string;
  status: WeekStatus;
  locked_at?: string | null;
  locked_by?: string | null;
  locked_by_name?: string | null;
}

export interface EventStudentItem {
  id: string;
  event_id: string;
  student_id: string;
  student_name: string;
  student_code: string;
  applied_point: number;
  note?: string | null;
}

export interface ScoringEvent {
  event_id: string;
  class_id: string;
  week_id: string;
  week_number?: number;
  category_id: string;
  category_name_snapshot: string;
  group_name_snapshot: string;
  event_type: EventType;
  scope: EventScope;
  event_date: string;
  event_time: string;
  competition_name?: string | null;
  competition_level?: string | null;
  award_level?: string | null;
  description?: string | null;
  evidence_note?: string | null;
  point_value_snapshot: number;
  created_by: string;
  created_by_name?: string;
  created_at: string;
  status: 'active' | 'cancelled';
  cancelled_reason?: string | null;
  students: EventStudentItem[];
}

export interface WeeklyResult {
  result_id: string;
  student_id: string;
  student_code: string;
  student_name: string;
  student_status: StudentStatus;
  week_id: string;
  class_id: string;
  starting_score: number;
  total_deduction: number;
  total_bonus: number;
  final_score: number;
  classification: string;
  teacher_comment: string;
  comment_approved: number;
  locked_at?: string | null;
}

export interface FourWeekCycle {
  cycle_id: string;
  teacher_id: string;
  class_id: string;
  class_name?: string;
  teacher_name?: string;
  cycle_number: number;
  start_date: string;
  end_date?: string | null;
  cycle_status: CycleStatus;
  completed_weeks_count: number;
  detail_events_count?: number;
  detail_links_count?: number;
  reminder_sent_at?: string | null;
  confirmed_at?: string | null;
  deleted_at?: string | null;
}

export interface CycleWeeklyScoreItem {
  week_id: string;
  week_number: number;
  starting_score: number;
  total_deduction: number;
  total_bonus: number;
  final_score: number;
  classification: string;
  teacher_comment: string;
}

export interface CycleSummaryReport {
  report_id: string;
  cycle_id: string;
  cycle_number: number;
  class_id: string;
  student_id: string;
  student_code: string;
  student_name: string;
  weekly_scores: CycleWeeklyScoreItem[];
  total_bonus: number;
  total_deduction: number;
  average_score: number;
  approved_comments: string;
  report_created_at: string;
}

export interface AuditLog {
  log_id: string;
  user_id: string;
  user_name: string;
  user_role: UserRole;
  action: string;
  object_type: string;
  object_id: string;
  reason?: string | null;
  timestamp: string;
}

export interface AiCommentSuggestion {
  style_label: string;
  strengths: string;
  improvements: string;
  guidance: string;
  full_comment: string;
}
