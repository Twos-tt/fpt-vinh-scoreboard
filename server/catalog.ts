import type { ClassificationThreshold } from '../src/types';

export interface DefaultCategoryTemplate {
  category_name: string;
  category_type: 'violation' | 'achievement';
  group_name: string;
  point_value: number;
  scope: 'individual' | 'group' | 'both';
  competition_level?: string;
  award_level?: string;
}

export const DEFAULT_THRESHOLDS: ClassificationThreshold[] = [
  { id: 'tot', label: 'Tốt', min_score: 90, max_score: null, color_key: 'emerald' },
  { id: 'kha', label: 'Khá', min_score: 80, max_score: 89, color_key: 'amber' },
  { id: 'dat', label: 'Đạt', min_score: 65, max_score: 79, color_key: 'orange' },
  { id: 'ccg', label: 'Cần cố gắng', min_score: 0, max_score: 64, color_key: 'red' },
];

export const VIOLATION_GROUPS = [
  'Giờ giấc',
  'Trang phục, tác phong',
  'Vệ sinh',
  'Ý thức đạo đức',
  'An toàn giao thông',
  'Bảo vệ của công',
  'Học tập',
  'Phong trào',
] as const;

export const DEFAULT_VIOLATION_TEMPLATES: DefaultCategoryTemplate[] = [
  // 1. Giờ giấc
  { category_name: 'Đi học muộn', category_type: 'violation', group_name: 'Giờ giấc', point_value: 5, scope: 'individual' },
  { category_name: 'Vào lớp muộn sau hiệu lệnh trống', category_type: 'violation', group_name: 'Giờ giấc', point_value: 5, scope: 'both' },
  { category_name: 'Nghỉ học không phép', category_type: 'violation', group_name: 'Giờ giấc', point_value: 15, scope: 'individual' },
  { category_name: 'Trốn tiết, bỏ giờ học', category_type: 'violation', group_name: 'Giờ giấc', point_value: 25, scope: 'both' },

  // 2. Trang phục, tác phong
  { category_name: 'Không đeo thẻ học sinh', category_type: 'violation', group_name: 'Trang phục, tác phong', point_value: 5, scope: 'individual' },
  { category_name: 'Mặc sai đồng phục quy định', category_type: 'violation', group_name: 'Trang phục, tác phong', point_value: 5, scope: 'both' },
  { category_name: 'Nhuộm tóc màu nổi, trang điểm sai quy định', category_type: 'violation', group_name: 'Trang phục, tác phong', point_value: 10, scope: 'individual' },
  { category_name: 'Đi dép lê trong giờ học', category_type: 'violation', group_name: 'Trang phục, tác phong', point_value: 5, scope: 'individual' },

  // 3. Vệ sinh
  { category_name: 'Xả rác không đúng nơi quy định', category_type: 'violation', group_name: 'Vệ sinh', point_value: 5, scope: 'both' },
  { category_name: 'Không trực nhật, để phòng học bẩn', category_type: 'violation', group_name: 'Vệ sinh', point_value: 10, scope: 'group' },
  { category_name: 'Mang đồ ăn có mùi vào phòng học', category_type: 'violation', group_name: 'Vệ sinh', point_value: 5, scope: 'both' },

  // 4. Ý thức đạo đức
  { category_name: 'Nói tục, chửi bậy trong khuôn viên trường', category_type: 'violation', group_name: 'Ý thức đạo đức', point_value: 10, scope: 'both' },
  { category_name: 'Thiếu tôn trọng, vô lễ với cán bộ giáo viên', category_type: 'violation', group_name: 'Ý thức đạo đức', point_value: 30, scope: 'individual' },
  { category_name: 'Gian lận trong kiểm tra, thi cử', category_type: 'violation', group_name: 'Ý thức đạo đức', point_value: 50, scope: 'individual' },
  { category_name: 'Đánh nhau, gây mất đoàn kết nghiêm trọng', category_type: 'violation', group_name: 'Ý thức đạo đức', point_value: 100, scope: 'both' },
  { category_name: 'Mang vật sắc nhọn hoặc chất cấm vào trường', category_type: 'violation', group_name: 'Ý thức đạo đức', point_value: 100, scope: 'individual' },

  // 5. An toàn giao thông
  { category_name: 'Không đội mũ bảo hiểm khi đi xe đạp điện/xe máy', category_type: 'violation', group_name: 'An toàn giao thông', point_value: 15, scope: 'individual' },
  { category_name: 'Đi hàng hai, hàng ba gây cản trở cổng trường', category_type: 'violation', group_name: 'An toàn giao thông', point_value: 10, scope: 'both' },
  { category_name: 'Điều khiển xe phân khối lớn khi chưa đủ tuổi', category_type: 'violation', group_name: 'An toàn giao thông', point_value: 50, scope: 'individual' },

  // 6. Bảo vệ của công
  { category_name: 'Vẽ bậy, làm bẩn bàn ghế, tường lớp học', category_type: 'violation', group_name: 'Bảo vệ của công', point_value: 10, scope: 'both' },
  { category_name: 'Làm hư hỏng trang thiết bị lớp học', category_type: 'violation', group_name: 'Bảo vệ của công', point_value: 30, scope: 'both' },
  { category_name: 'Cố ý phá hoại tài sản chung nhà trường', category_type: 'violation', group_name: 'Bảo vệ của công', point_value: 50, scope: 'both' },

  // 7. Học tập
  { category_name: 'Không làm bài tập về nhà', category_type: 'violation', group_name: 'Học tập', point_value: 5, scope: 'individual' },
  { category_name: 'Quên sách vở, dụng cụ học tập', category_type: 'violation', group_name: 'Học tập', point_value: 5, scope: 'individual' },
  { category_name: 'Làm việc riêng, ngủ gật trong giờ học', category_type: 'violation', group_name: 'Học tập', point_value: 10, scope: 'individual' },
  { category_name: 'Sử dụng điện thoại sai quy định trong tiết học', category_type: 'violation', group_name: 'Học tập', point_value: 20, scope: 'individual' },

  // 8. Phong trào
  { category_name: 'Vắng mặt không lý do trong hoạt động tập thể bắt buộc', category_type: 'violation', group_name: 'Phong trào', point_value: 10, scope: 'both' },
  { category_name: 'Gây mất trật tự khi chào cờ, sinh hoạt chung', category_type: 'violation', group_name: 'Phong trào', point_value: 10, scope: 'both' },
  { category_name: 'Không tham gia hoặc thiếu ý thức trong phong trào thi đua', category_type: 'violation', group_name: 'Phong trào', point_value: 15, scope: 'both' },
];

export const COMPETITION_LEVELS = [
  'Phường / Nội bộ FSC',
  'Thành phố trực thuộc TW / Tỉnh / Sở, ngành',
  'Quốc gia / Khu vực / Cấp bộ',
  'Quốc tế',
] as const;

export const AWARD_LEVELS = [
  'Nhất / HCV',
  'Nhì / HCB',
  'Ba / HCĐ',
  'Khuyến khích',
] as const;

const ACHIEVEMENT_MATRIX: Record<string, Record<string, { individual: number; group: number }>> = {
  'Phường / Nội bộ FSC': {
    'Nhất / HCV': { individual: 15, group: 20 },
    'Nhì / HCB': { individual: 12, group: 15 },
    'Ba / HCĐ': { individual: 10, group: 12 },
    'Khuyến khích': { individual: 5, group: 8 },
  },
  'Thành phố trực thuộc TW / Tỉnh / Sở, ngành': {
    'Nhất / HCV': { individual: 25, group: 30 },
    'Nhì / HCB': { individual: 20, group: 25 },
    'Ba / HCĐ': { individual: 15, group: 20 },
    'Khuyến khích': { individual: 10, group: 15 },
  },
  'Quốc gia / Khu vực / Cấp bộ': {
    'Nhất / HCV': { individual: 40, group: 50 },
    'Nhì / HCB': { individual: 35, group: 40 },
    'Ba / HCĐ': { individual: 30, group: 35 },
    'Khuyến khích': { individual: 20, group: 25 },
  },
  'Quốc tế': {
    'Nhất / HCV': { individual: 60, group: 80 },
    'Nhì / HCB': { individual: 50, group: 65 },
    'Ba / HCĐ': { individual: 40, group: 50 },
    'Khuyến khích': { individual: 30, group: 40 },
  },
};

export const DEFAULT_ACHIEVEMENT_TEMPLATES: DefaultCategoryTemplate[] = COMPETITION_LEVELS.flatMap((level) =>
  AWARD_LEVELS.flatMap((award) => {
    const pts = ACHIEVEMENT_MATRIX[level][award];
    return [
      {
        category_name: `Giải ${award} (${level}) - Cá nhân`,
        category_type: 'achievement' as const,
        group_name: level,
        point_value: pts.individual,
        scope: 'individual' as const,
        competition_level: level,
        award_level: award,
      },
      {
        category_name: `Giải ${award} (${level}) - Tập thể`,
        category_type: 'achievement' as const,
        group_name: level,
        point_value: pts.group,
        scope: 'group' as const,
        competition_level: level,
        award_level: award,
      },
    ];
  })
);

export function validateThresholds(thresholds: ClassificationThreshold[]): string | null {
  if (!Array.isArray(thresholds) || thresholds.length < 2) {
    return 'Cần ít nhất 2 mức xếp loại.';
  }
  for (const t of thresholds) {
    if (!t.label || !t.label.trim()) return 'Tên mức xếp loại không được để trống.';
    if (typeof t.min_score !== 'number' || Number.isNaN(t.min_score) || t.min_score < 0) {
      return `Điểm tối thiểu của "${t.label}" phải là số >= 0.`;
    }
    if (t.max_score !== null && (typeof t.max_score !== 'number' || t.max_score < t.min_score)) {
      return `Khoảng điểm của "${t.label}" không hợp lệ (max phải >= min).`;
    }
  }

  const sorted = [...thresholds].sort((a, b) => a.min_score - b.min_score);
  if (sorted[0].min_score !== 0) {
    return 'Khoảng điểm thấp nhất phải bắt đầu từ 0 để không bỏ trống học sinh điểm thấp.';
  }
  for (let i = 0; i < sorted.length - 1; i++) {
    const curr = sorted[i];
    const next = sorted[i + 1];
    if (curr.max_score === null) {
      return `Mức "${curr.label}" không giới hạn trên nên phải là mức cao nhất.`;
    }
    if (curr.max_score >= next.min_score) {
      return `Khoảng điểm giữa "${curr.label}" và "${next.label}" bị chồng lấn.`;
    }
    if (curr.max_score + 1 !== next.min_score) {
      return `Có khoảng trống điểm số giữa "${curr.label}" (${curr.max_score}) và "${next.label}" (${next.min_score}).`;
    }
  }
  if (sorted[sorted.length - 1].max_score !== null) {
    return `Mức cao nhất "${sorted[sorted.length - 1].label}" cần để không giới hạn trên (trên ${sorted[sorted.length - 1].min_score} điểm).`;
  }
  return null;
}

export function classifyScore(score: number, thresholds: ClassificationThreshold[]): string {
  const sorted = [...thresholds].sort((a, b) => b.min_score - a.min_score);
  for (const t of sorted) {
    const meetsMin = score >= t.min_score;
    const meetsMax = t.max_score === null || score <= t.max_score;
    if (meetsMin && meetsMax) return t.label;
  }
  return sorted[sorted.length - 1]?.label || 'Chưa xếp loại';
}
