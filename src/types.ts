export type UserRole = 'student' | 'admin';
export type DifficultyLevel = 'Easy' | 'Medium' | 'Hard';
export type PerformanceLevel = 'Beginner' | 'Intermediate' | 'Advanced';

export interface AuthUser {
  userId?: number;
  id?: number;
  name: string;
  email: string;
  role: UserRole;
  studentId?: number;
  adminId?: number;
}

export interface MLModelInfo {
  algorithm: string;
  version: string;
  trainedAt: string;
  nEstimators: number;
  maxDepth: number;
  trainingSamples: number;
  validationAccuracy: number;
  featureNames: string[];
  featureImportances: Record<string, number>;
}

export interface MLPrediction {
  level: PerformanceLevel;
  recommendedDifficulty: DifficultyLevel;
  probabilities: {
    Beginner: number;
    Intermediate: number;
    Advanced: number;
  };
  confidence: number;
  reasoning: string;
}

export interface SubjectCatalogItem {
  subject: string;
  totalQuestions: number;
  topics: Array<{
    topic: string;
    count: number;
    difficulties: Record<string, number>;
  }>;
}

export interface QuizQuestionPublic {
  id: number;
  subject: string;
  topic: string;
  question_text: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  difficulty: DifficultyLevel;
  marks: number;
}

export interface QuestionFull extends QuizQuestionPublic {
  correct_option: 'A' | 'B' | 'C' | 'D';
  explanation: string;
  status: 'published' | 'draft';
  created_at?: string;
}

export interface QuizSessionData {
  mode: string;
  quizId: number | null;
  subject: string;
  topic: string;
  durationMinutes: number;
  mlRecommendation: MLPrediction;
  questions: QuizQuestionPublic[];
}

export interface QuizSubmissionResult {
  attemptId: number;
  totalQuestions: number;
  correctCount: number;
  incorrectCount: number;
  score: number;
  maxScore: number;
  accuracyPct: number;
  grade: string;
  remark: string;
  celebrationTier: 'chocolate' | 'stars' | 'encourage';
  performanceLevel: PerformanceLevel;
  recommendedDifficulty: DifficultyLevel;
  mlPrediction: MLPrediction;
  timeTakenSec: number;
  earnedXp: number;
  totalXp: number;
  newLevel: number;
  newStreak: number;
  unlockedDifficulty: DifficultyLevel;
  newlyAwardedBadges: Array<{
    id: number;
    title: string;
    description: string;
    xp_reward: number;
    is_certificate: number;
  }>;
  review: Array<{
    questionId: number;
    subject: string;
    topic: string;
    questionText: string;
    options: Record<string, string>;
    selectedOption: string;
    correctOption: string;
    isCorrect: boolean;
    explanation: string;
    difficulty: DifficultyLevel;
    marks: number;
    responseTimeSec: number;
  }>;
}

export interface StudentDashboardData {
  student: {
    id: number;
    name: string;
    email: string;
    xp: number;
    level: number;
    streak_days: number;
    daily_goal: number;
    current_level_label: PerformanceLevel;
    unlocked_difficulty: DifficultyLevel;
  };
  stats: {
    totalQuizzes: number;
    highestScore: number;
    avgScore: number;
    currentGrade: string;
    todayQuizzes: number;
    retryableIncorrectCount: number;
  };
  attempts: Array<{
    id: number;
    subject: string;
    topic: string;
    mode: string;
    total_questions: number;
    correct_count: number;
    incorrect_count: number;
    score: number;
    max_score: number;
    accuracy_pct: number;
    grade: string;
    performance_level: PerformanceLevel;
    recommended_difficulty: DifficultyLevel;
    time_taken_sec: number;
    created_at: string;
  }>;
  topicPerformance: Array<{
    subject: string;
    topic: string;
    attempts_count: number;
    total_answered: number;
    correct_count: number;
    avg_score_pct: number;
    avg_response_time_sec: number;
    mastery_level: string;
    is_weak_topic: number;
  }>;
  achievements: Array<{
    id: number;
    title: string;
    description: string;
    icon: string;
    criteria_type: string;
    criteria_value: number;
    xp_reward: number;
    is_certificate: number;
    earned: number;
    awarded_at: string | null;
    awarded_by: string | null;
  }>;
  mlPrediction: MLPrediction;
  recommendedTopics: Array<{
    subject: string;
    topic: string;
    avgScore: number | null;
    reason: string;
  }>;
}

export interface AnnouncementItem {
  id: number;
  title: string;
  message: string;
  priority: 'normal' | 'highlight';
  created_at: string;
}

export interface QuizMeta {
  id: number;
  title: string;
  subject: string;
  topics: string[];
  duration_minutes: number;
  total_marks: number;
  question_count: number;
  is_active: number;
}
