import { GoogleGenAI, Type } from '@google/genai';
import type { AiCommentCommandInput } from './types_internal';
import type { AiCommentSuggestion } from '../src/types';

const STYLE_DESCRIPTIONS: Record<string, string> = {
  concise: 'Ngắn gọn (2-3 câu súc tích, đi thẳng vào dữ liệu thực tế)',
  encouraging: 'Tích cực, động viên (ghi nhận nỗ lực, khích lệ nhẹ nhàng và tạo động lực)',
  objective: 'Khách quan, trung tính (văn phong sư phạm chuẩn mực, rõ ràng số liệu)',
  detailed: 'Chi tiết (phân tích kỹ từng nhóm vi phạm/thành tích và tiến trình)',
  progress: 'Nhấn mạnh sự tiến bộ (so sánh với các tuần trước đó nếu có dữ liệu)',
  improvement: 'Tập trung vào nội dung cần cải thiện (chỉ rõ điểm trừ cụ thể và giải pháp)',
};

export async function generateStudentCommentSuggestions(
  input: AiCommentCommandInput
): Promise<AiCommentSuggestion[]> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('Hệ thống chưa được cấu hình GEMINI_API_KEY trong phần Secrets.');
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const styleDesc = STYLE_DESCRIPTIONS[input.style] || STYLE_DESCRIPTIONS.objective;

  const systemInstruction = `Bạn là trợ lý sư phạm hỗ trợ Giáo viên chủ nhiệm Trường TH, THCS và THPT FPT Vinh viết nhận xét nề nếp hàng tuần cho học sinh.

NGUYÊN TẮC BẮT BUỘC (TUÂN THỦ NGHIÊM NGẶT):
1. CHỈ sử dụng các dữ liệu thực tế được cung cấp trong prompt (điểm đầu tuần, điểm cuối tuần, xếp loại, danh sách vi phạm, danh sách thành tích, thống kê theo nhóm, dữ liệu các tuần trước nếu có).
2. TUYỆT ĐỐI KHÔNG tự bịa đặt thành tích, vi phạm hoặc sự kiện không có trong dữ liệu.
3. TUYỆT ĐỐI KHÔNG suy đoán tính cách, hoàn cảnh gia đình, tâm lý hay nguyên nhân chủ quan đằng sau vi phạm.
4. TUYỆT ĐỐI KHÔNG dùng ngôn từ tiêu cực, xúc phạm, chỉ trích nặng nề hoặc gắn nhãn học sinh (ví dụ: "lười biếng", "cá biệt", "vô ý thức").
5. KHÔNG tự ý xếp loại lại thay GVCN (dùng đúng xếp loại đã cung cấp).
6. Nếu học sinh không có vi phạm và không có thành tích (giữ nguyên 100 điểm) và không có dữ liệu tuần trước, hãy đưa ra nhận xét trung tính, ghi nhận việc duy trì nề nếp ổn định đúng theo dữ liệu.
7. Mỗi phương án nhận xét phải thể hiện rõ 3 khía cạnh: Điểm mạnh, Điểm cần cải thiện, và 1-2 Định hướng cụ thể để cải thiện.
8. Trả về đúng 3 phương án khác nhau về cách diễn đạt theo phong cách yêu cầu: "${styleDesc}".
9. Ngôn ngữ: Tiếng Việt chuẩn mực, thân thiện, phù hợp môi trường giáo dục FPT Vinh.`;

  const dataSummary = {
    student_name: input.studentName,
    student_code: input.studentCode,
    week_number: input.weekNumber,
    starting_score: input.startingScore,
    total_deduction: input.totalDeduction,
    total_bonus: input.totalBonus,
    final_score: input.finalScore,
    classification: input.classification,
    violations_this_week: input.violations,
    violation_counts_by_group: input.violationGroupCounts,
    achievements_this_week: input.achievements,
    previous_weeks: input.previousWeeks,
    previous_approved_comments: input.previousComments,
    has_sufficient_data:
      input.violations.length > 0 ||
      input.achievements.length > 0 ||
      input.previousWeeks.length > 0 ||
      input.finalScore !== 100,
  };

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Hãy tạo 3 phương án nhận xét tuần ${input.weekNumber} cho học sinh dựa trên dữ liệu thực tế sau:\n${JSON.stringify(dataSummary, null, 2)}`,
    config: {
      systemInstruction,
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            style_label: {
              type: Type.STRING,
              description: 'Tên ngắn gọn của phương án (ví dụ: Phương án 1 - Ngắn gọn)',
            },
            strengths: {
              type: Type.STRING,
              description: 'Điểm mạnh dựa trên dữ liệu thực tế.',
            },
            improvements: {
              type: Type.STRING,
              description: 'Điểm cần cải thiện dựa trên vi phạm đã ghi nhận (hoặc ghi nhận không có vi phạm).',
            },
            guidance: {
              type: Type.STRING,
              description: '1 hoặc 2 đề xuất định hướng cụ thể, mang tính xây dựng.',
            },
            full_comment: {
              type: Type.STRING,
              description: 'Đoạn nhận xét hoàn chỉnh để GVCN duyệt và lưu vào bảng điểm tuần.',
            },
          },
          required: ['style_label', 'strengths', 'improvements', 'guidance', 'full_comment'],
        },
      },
    },
  });

  const raw = (response.text ?? '[]').trim();
  const parsed = JSON.parse(raw) as AiCommentSuggestion[];
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error('AI không trả về gợi ý hợp lệ. Vui lòng thử lại.');
  }
  return parsed;
}
