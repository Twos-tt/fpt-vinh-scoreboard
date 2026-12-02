export interface AiCommentCommandInput {
  studentName: string;
  studentCode: string;
  weekNumber: number;
  startingScore: number;
  totalDeduction: number;
  totalBonus: number;
  finalScore: number;
  classification: string;
  style: string;
  violations: Array<{
    date: string;
    group: string;
    name: string;
    points: number;
    note?: string | null;
  }>;
  violationGroupCounts: Record<string, number>;
  achievements: Array<{
    date: string;
    level?: string | null;
    award?: string | null;
    competition?: string | null;
    points: number;
  }>;
  previousWeeks: Array<{
    week_number: number;
    final_score: number;
    classification: string;
    total_deduction: number;
    total_bonus: number;
  }>;
  previousComments: string[];
}
