import { ChangeEvent, FormEvent, useEffect, useState } from 'react';
import {
  Chart as ChartJS,
  ArcElement,
  BarElement,
  CategoryScale,
  Legend,
  LinearScale,
  Tooltip,
} from 'chart.js';
import { Bar, Doughnut } from 'react-chartjs-2';
import {
  Award,
  BookOpen,
  Brain,
  Check,
  Edit3,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Sun,
  Trash2,
  Users,
} from 'lucide-react';
import { apiRequest } from '../api';
import type { AnnouncementItem, AuthUser, DifficultyLevel, MLModelInfo, QuestionFull, QuizMeta } from '../types';

ChartJS.register(CategoryScale, LinearScale, BarElement, ArcElement, Tooltip, Legend);

interface AdminDashboardProps {
  token: string;
  user: AuthUser;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onLogout: () => void;
}

type AdminTab = 'overview' | 'questions' | 'ai-gen' | 'students' | 'quizzes' | 'achievements';

interface OverviewResponse {
  metrics: {
    totalStudents: number;
    totalQuizzes: number;
    totalQuestions: number;
    avgStudentScore: number;
  };
  difficultyBreakdown: Array<{ difficulty: string; count: number }>;
  weeklyParticipation: Array<{ day: string; attempts: number; avg_accuracy: number }>;
  mostAttemptedQuestions: Array<{
    id: number;
    question_text: string;
    subject: string;
    topic: string;
    difficulty: string;
    attempts: number;
    wrong_count: number;
  }>;
  hardestQuestions: Array<{
    id: number;
    question_text: string;
    subject: string;
    topic: string;
    difficulty: string;
    attempts: number;
    incorrect_rate: number;
  }>;
}

interface StudentMonitorRow {
  student_id: number;
  name: string;
  email: string;
  xp: number;
  level: number;
  streak_days: number;
  current_level_label: string;
  unlocked_difficulty: string;
  attempts_count: number;
  avg_score: number;
  best_score: number;
  grade: string;
  needsPractice: boolean;
  weakTopics: Array<{ topic: string; avg_score_pct: number }>;
}

const SAMPLE_CSV = `subject,topic,question_text,option_a,option_b,option_c,option_d,correct_option,difficulty,explanation,marks
Mathematics,Geometry,What is the sum of interior angles in a triangle?,90 degrees,180 degrees,270 degrees,360 degrees,B,Easy,In Euclidean geometry the three interior angles of any triangle always sum to 180 degrees.,10
Computer Science,Databases,Which SQL clause filters grouped aggregate results?,WHERE,GROUP BY,HAVING,ORDER BY,C,Medium,HAVING filters rows after GROUP BY aggregation whereas WHERE filters rows prior to grouping.,15`;

export function AdminDashboard({
  token,
  user,
  darkMode,
  onToggleDarkMode,
  onLogout,
}: AdminDashboardProps) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [mlInfo, setMlInfo] = useState<MLModelInfo | null>(null);
  const [questions, setQuestions] = useState<QuestionFull[]>([]);
  const [students, setStudents] = useState<StudentMonitorRow[]>([]);
  const [quizzes, setQuizzes] = useState<QuizMeta[]>([]);
  const [achievements, setAchievements] = useState<
    Array<{
      id: number;
      title: string;
      description: string;
      xp_reward: number;
      is_certificate: number;
      criteria_type: string;
    }>
  >([]);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);

  const [qSearch, setQSearch] = useState('');
  const [qSubjectFilter, setQSubjectFilter] = useState('');
  const [qDifficultyFilter, setQDifficultyFilter] = useState('');

  // Question Modal state
  const [editingQuestion, setEditingQuestion] = useState<Partial<QuestionFull> | null>(null);
  const [showCsvPanel, setShowCsvPanel] = useState(false);
  const [csvText, setCsvText] = useState('');

  // AI Generator state
  const [aiSubject, setAiSubject] = useState('Computer Science');
  const [aiTopic, setAiTopic] = useState('Neural Networks');
  const [aiDifficulty, setAiDifficulty] = useState<DifficultyLevel>('Medium');
  const [aiCount, setAiCount] = useState(3);
  const [aiGenerating, setAiGenerating] = useState(false);
  const [aiSuggestions, setAiSuggestions] = useState<Array<Omit<QuestionFull, 'id' | 'status'> & { approved?: boolean }>>([]);

  // Quiz Creation state
  const [newQuizTitle, setNewQuizTitle] = useState('');
  const [newQuizSubject, setNewQuizSubject] = useState('Mathematics');
  const [newQuizTopic, setNewQuizTopic] = useState('Algebra');
  const [newQuizDuration, setNewQuizDuration] = useState(10);
  const [newQuizMarks, setNewQuizMarks] = useState(60);
  const [newQuizCount, setNewQuizCount] = useState(5);

  // Achievement & Award state
  const [newAchTitle, setNewAchTitle] = useState('');
  const [newAchDesc, setNewAchDesc] = useState('');
  const [newAchXp, setNewAchXp] = useState(150);
  const [newAchCert, setNewAchCert] = useState(false);
  const [awardStudentId, setAwardStudentId] = useState<number>(0);
  const [awardAchId, setAwardAchId] = useState<number>(0);

  // Announcement state
  const [annTitle, setAnnTitle] = useState('');
  const [annMessage, setAnnMessage] = useState('');

  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const loadOverview = async () => {
    const [ov, ml] = await Promise.all([
      apiRequest<OverviewResponse>('/api/admin/overview', { token }),
      apiRequest<MLModelInfo>('/api/ml/info'),
    ]);
    setOverview(ov);
    setMlInfo(ml);
  };

  const loadQuestions = async () => {
    const params = new URLSearchParams();
    if (qSearch) params.set('search', qSearch);
    if (qSubjectFilter) params.set('subject', qSubjectFilter);
    if (qDifficultyFilter) params.set('difficulty', qDifficultyFilter);
    const res = await apiRequest<{ questions: QuestionFull[] }>(`/api/admin/questions?${params.toString()}`, {
      token,
    });
    setQuestions(res.questions);
  };

  const loadAll = async () => {
    setErrorMsg('');
    try {
      const [ov, ml, qs, sts, qzs, achs, anns] = await Promise.all([
        apiRequest<OverviewResponse>('/api/admin/overview', { token }),
        apiRequest<MLModelInfo>('/api/ml/info'),
        apiRequest<{ questions: QuestionFull[] }>('/api/admin/questions', { token }),
        apiRequest<{ students: StudentMonitorRow[] }>('/api/admin/students', { token }),
        apiRequest<{ quizzes: QuizMeta[] }>('/api/admin/quizzes', { token }),
        apiRequest<{ achievements: typeof achievements }>('/api/admin/achievements', { token }),
        apiRequest<{ announcements: AnnouncementItem[] }>('/api/announcements'),
      ]);
      setOverview(ov);
      setMlInfo(ml);
      setQuestions(qs.questions);
      setStudents(sts.students);
      setQuizzes(qzs.quizzes);
      setAchievements(achs.achievements);
      setAnnouncements(anns.announcements);
      if (sts.students.length > 0 && !awardStudentId) setAwardStudentId(sts.students[0].student_id);
      if (achs.achievements.length > 0 && !awardAchId) setAwardAchId(achs.achievements[0].id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load admin data.');
    }
  };

  useEffect(() => {
    void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  useEffect(() => {
    if (tab === 'questions') {
      void loadQuestions();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qSearch, qSubjectFilter, qDifficultyFilter]);

  const flashSuccess = (msg: string) => {
    setStatusMsg(msg);
    setErrorMsg('');
    setTimeout(() => setStatusMsg(''), 4000);
  };

  const handleSaveQuestion = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingQuestion) return;
    try {
      if (editingQuestion.id) {
        await apiRequest(`/api/admin/questions/${editingQuestion.id}`, {
          method: 'PUT',
          token,
          body: editingQuestion,
        });
        flashSuccess('Question updated.');
      } else {
        await apiRequest('/api/admin/questions', {
          method: 'POST',
          token,
          body: editingQuestion,
        });
        flashSuccess('Question added to question bank.');
      }
      setEditingQuestion(null);
      await Promise.all([loadQuestions(), loadOverview()]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save question.');
    }
  };

  const handleDeleteQuestion = async (id: number) => {
    try {
      await apiRequest(`/api/admin/questions/${id}`, { method: 'DELETE', token });
      flashSuccess('Question deleted.');
      await Promise.all([loadQuestions(), loadOverview()]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to delete question.');
    }
  };

  const handleCsvFile = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      setCsvText(String(reader.result || ''));
    };
    reader.readAsText(file);
  };

  const handleImportCsv = async () => {
    setErrorMsg('');
    try {
      const res = await apiRequest<{ importedCount: number; skippedRows: number[] }>(
        '/api/admin/questions/import-csv',
        {
          method: 'POST',
          token,
          body: { csv: csvText },
        }
      );
      flashSuccess(
        `Imported ${res.importedCount} questions.${
          res.skippedRows.length ? ` Skipped rows: ${res.skippedRows.join(', ')}` : ''
        }`
      );
      setCsvText('');
      setShowCsvPanel(false);
      await Promise.all([loadQuestions(), loadOverview()]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'CSV import failed.');
    }
  };

  const handleAiGenerate = async (e: FormEvent) => {
    e.preventDefault();
    setAiGenerating(true);
    setErrorMsg('');
    try {
      const res = await apiRequest<{ suggestions: Array<Omit<QuestionFull, 'id' | 'status'>> }>(
        '/api/admin/ai-generate-questions',
        {
          method: 'POST',
          token,
          body: { subject: aiSubject, topic: aiTopic, difficulty: aiDifficulty, count: aiCount },
        }
      );
      setAiSuggestions(res.suggestions);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'AI question generation failed.');
    } finally {
      setAiGenerating(false);
    }
  };

  const approveAiSuggestion = async (index: number) => {
    const item = aiSuggestions[index];
    if (!item || item.approved) return;
    try {
      await apiRequest('/api/admin/questions', {
        method: 'POST',
        token,
        body: { ...item, status: 'published' },
      });
      setAiSuggestions((prev) => prev.map((q, idx) => (idx === index ? { ...q, approved: true } : q)));
      flashSuccess('AI-generated question published to question bank.');
      await Promise.all([loadQuestions(), loadOverview()]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to publish suggestion.');
    }
  };

  const handleCreateQuiz = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/quizzes', {
        method: 'POST',
        token,
        body: {
          title: newQuizTitle,
          subject: newQuizSubject,
          topics: newQuizTopic.split(',').map((s) => s.trim()).filter(Boolean),
          duration_minutes: newQuizDuration,
          total_marks: newQuizMarks,
          question_count: newQuizCount,
        },
      });
      setNewQuizTitle('');
      flashSuccess('New quiz created and activated.');
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create quiz.');
    }
  };

  const toggleQuizActive = async (id: number, current: number) => {
    await apiRequest(`/api/admin/quizzes/${id}`, {
      method: 'PATCH',
      token,
      body: { is_active: current ? 0 : 1 },
    });
    await loadAll();
  };

  const deleteQuiz = async (id: number) => {
    await apiRequest(`/api/admin/quizzes/${id}`, { method: 'DELETE', token });
    await loadAll();
  };

  const handleCreateAchievement = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/achievements', {
        method: 'POST',
        token,
        body: {
          title: newAchTitle,
          description: newAchDesc,
          xp_reward: newAchXp,
          is_certificate: newAchCert,
          criteria_type: 'manual',
          criteria_value: 1,
        },
      });
      setNewAchTitle('');
      setNewAchDesc('');
      flashSuccess('Achievement created.');
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create achievement.');
    }
  };

  const handleAwardBadge = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/award-badge', {
        method: 'POST',
        token,
        body: { studentId: awardStudentId, achievementId: awardAchId },
      });
      flashSuccess('Badge/certificate awarded to student.');
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not award badge.');
    }
  };

  const handlePostAnnouncement = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/announcements', {
        method: 'POST',
        token,
        body: { title: annTitle, message: annMessage, priority: 'highlight' },
      });
      setAnnTitle('');
      setAnnMessage('');
      flashSuccess('Announcement published.');
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to publish announcement.');
    }
  };

  const handleRetrainMl = async () => {
    const res = await apiRequest<MLModelInfo>('/api/admin/ml/retrain', { method: 'POST', token });
    setMlInfo(res);
    flashSuccess(`Random Forest model retrained (${res.validationAccuracy}% validation accuracy).`);
  };

  const chartTextColor = darkMode ? '#E9DDFB' : '#39334D';
  const chartGridColor = darkMode ? 'rgba(255,255,255,0.08)' : 'rgba(57,51,77,0.08)';

  const weeklyChartData = {
    labels: overview?.weeklyParticipation.length
      ? overview.weeklyParticipation.map((d) => d.day)
      : ['Today'],
    datasets: [
      {
        label: 'Quiz Attempts',
        data: overview?.weeklyParticipation.length
          ? overview.weeklyParticipation.map((d) => d.attempts)
          : [0],
        backgroundColor: '#E9DDFB',
        borderColor: '#6B57A8',
        borderWidth: 1.5,
        borderRadius: 10,
      },
    ],
  };

  const diffChartData = {
    labels: overview?.difficultyBreakdown.map((d) => d.difficulty) || ['Easy', 'Medium', 'Hard'],
    datasets: [
      {
        data: overview?.difficultyBreakdown.map((d) => d.count) || [0, 0, 0],
        backgroundColor: ['#DDF5E5', '#DDEEFF', '#FFDDE8'],
        borderColor: ['#2E7D52', '#2B5E94', '#A8325A'],
        borderWidth: 1.5,
      },
    ],
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#FFF9EF] text-[#39334D] lg:flex-row dark:bg-[#161421] dark:text-[#F4F0FA]">
      {/* Sidebar */}
      <aside className="w-full shrink-0 border-b border-[#39334D]/10 bg-white/75 p-5 lg:w-[260px] lg:border-r lg:border-b-0 dark:border-white/10 dark:bg-[#1D1A2B]">
        <div>
          <p className="font-display text-xl font-bold tracking-tight">LuminaLearn</p>
          <p className="mt-0.5 text-xs text-[#39334D]/65 dark:text-[#F4F0FA]/65">Admin Console · {user.name}</p>
        </div>

        <nav className="mt-6 grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-1">
          {[
            { id: 'overview', label: 'Activity Overview', icon: LayoutDashboard },
            { id: 'questions', label: 'Question Bank', icon: BookOpen },
            { id: 'ai-gen', label: 'AI Question Studio', icon: Sparkles },
            { id: 'students', label: 'Student Monitor', icon: Users },
            { id: 'quizzes', label: 'Quiz Manager', icon: Brain },
            { id: 'achievements', label: 'Badges & Notices', icon: Award },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id as AdminTab)}
                className={`flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#E9DDFB] text-[#39334D] dark:bg-[#2E2547] dark:text-white'
                    : 'text-[#39334D]/75 hover:bg-[#39334D]/5 dark:text-[#F4F0FA]/75 dark:hover:bg-white/5'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="mt-8 hidden space-y-2.5 border-t border-[#39334D]/10 pt-5 lg:block dark:border-white/10">
          <button
            onClick={onToggleDarkMode}
            className="flex w-full items-center gap-2 rounded-xl border border-[#39334D]/12 px-3.5 py-2 text-xs font-semibold hover:bg-[#39334D]/5 dark:border-white/10 cursor-pointer"
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            <span>{darkMode ? 'Light Mode' : 'Dark Mode'}</span>
          </button>

          <button
            onClick={onLogout}
            className="flex w-full items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-[#FFDDE8]/60 dark:text-rose-300 cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-5 md:p-8">
        <div className="mb-4 flex items-center justify-end gap-2 lg:hidden">
          <button onClick={onToggleDarkMode} className="rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer">
            {darkMode ? 'Light' : 'Dark'}
          </button>
          <button onClick={onLogout} className="rounded-xl bg-[#FFDDE8] px-3 py-1.5 text-xs font-semibold text-rose-900 cursor-pointer">
            Sign Out
          </button>
        </div>

        {statusMsg && (
          <div className="mb-5 rounded-2xl bg-[#DDF5E5] px-4 py-3 text-xs font-semibold text-emerald-900 dark:bg-[#1D362A] dark:text-[#B9E9CA]">
            {statusMsg}
          </div>
        )}
        {errorMsg && (
          <div className="mb-5 rounded-2xl bg-[#FFDDE8] px-4 py-3 text-xs font-semibold text-rose-900 dark:bg-rose-950/60 dark:text-rose-200">
            {errorMsg}
          </div>
        )}

        {tab === 'overview' && overview && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="font-display text-2xl font-bold">Admin Activity & Analytics Dashboard</h1>
                <p className="text-sm opacity-75">Platform participation, question difficulty distribution, and ML engine health.</p>
              </div>
              <button
                onClick={handleRetrainMl}
                className="inline-flex items-center gap-2 rounded-2xl bg-[#E9DDFB] px-4 py-2.5 text-xs font-semibold text-[#39334D] hover:bg-[#ddd0f7] dark:bg-[#2E2547] dark:text-white cursor-pointer"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>Retrain Random Forest ({mlInfo?.validationAccuracy ?? 94}%)</span>
              </button>
            </div>

            <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
              <div className="rounded-3xl border border-[#39334D]/10 bg-[#DDEEFF]/70 p-5 dark:border-white/10 dark:bg-[#1E3148]">
                <p className="text-xs opacity-75">Total Students</p>
                <p className="font-mono-num mt-1 text-2xl font-bold">{overview.metrics.totalStudents}</p>
              </div>
              <div className="rounded-3xl border border-[#39334D]/10 bg-[#E9DDFB]/70 p-5 dark:border-white/10 dark:bg-[#2E2547]">
                <p className="text-xs opacity-75">Total Quizzes</p>
                <p className="font-mono-num mt-1 text-2xl font-bold">{overview.metrics.totalQuizzes}</p>
              </div>
              <div className="rounded-3xl border border-[#39334D]/10 bg-[#DDF5E5]/70 p-5 dark:border-white/10 dark:bg-[#1D362A]">
                <p className="text-xs opacity-75">Total Questions</p>
                <p className="font-mono-num mt-1 text-2xl font-bold">{overview.metrics.totalQuestions}</p>
              </div>
              <div className="rounded-3xl border border-[#39334D]/10 bg-[#FFE6D5]/70 p-5 dark:border-white/10 dark:bg-[#402B22]">
                <p className="text-xs opacity-75">Avg Student Score</p>
                <p className="font-mono-num mt-1 text-2xl font-bold">{overview.metrics.avgStudentScore}%</p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
              <div className="rounded-3xl border border-[#39334D]/10 bg-white/85 p-6 lg:col-span-7 dark:border-white/10 dark:bg-[#211E30]">
                <h2 className="font-display text-base font-bold">Weekly Quiz Participation</h2>
                <div className="mt-4 h-60">
                  <Bar
                    data={weeklyChartData}
                    options={{
                      responsive: true,
                      maintainAspectRatio: false,
                      plugins: { legend: { labels: { color: chartTextColor } } },
                      scales: {
                        y: { beginAtZero: true, ticks: { color: chartTextColor, stepSize: 1 }, grid: { color: chartGridColor } },
                        x: { ticks: { color: chartTextColor }, grid: { color: chartGridColor } },
                      },
                    }}
                  />
                </div>
              </div>

              <div className="rounded-3xl border border-[#39334D]/10 bg-white/85 p-6 lg:col-span-5 dark:border-white/10 dark:bg-[#211E30]">
                <h2 className="font-display text-base font-bold">Question Difficulty Distribution</h2>
                <div className="mt-4 h-60">
                  <Doughnut
                    data={diffChartData}
                    options={{
                      responsive: true,
                      maintainAspectRatio: false,
                      plugins: { legend: { position: 'bottom', labels: { color: chartTextColor } } },
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Question Bank Analytics */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <div className="rounded-3xl border border-[#39334D]/10 bg-white/85 p-6 dark:border-white/10 dark:bg-[#211E30]">
                <h2 className="font-display text-base font-bold">Most Attempted Questions</h2>
                <div className="mt-4 space-y-2.5">
                  {overview.mostAttemptedQuestions.length === 0 ? (
                    <p className="text-xs opacity-70">Attempts will appear once students complete quizzes.</p>
                  ) : (
                    overview.mostAttemptedQuestions.map((q) => (
                      <div key={q.id} className="rounded-2xl bg-[#FFF9EF] p-3.5 text-xs dark:bg-[#161421]">
                        <p className="font-semibold line-clamp-1">{q.question_text}</p>
                        <p className="font-mono-num mt-1 opacity-70">
                          {q.subject} · {q.difficulty} · {q.attempts} attempts
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="rounded-3xl border border-[#39334D]/10 bg-white/85 p-6 dark:border-white/10 dark:bg-[#211E30]">
                <h2 className="font-display text-base font-bold">Highest Incorrect-Answer Rate</h2>
                <div className="mt-4 space-y-2.5">
                  {overview.hardestQuestions.length === 0 ? (
                    <p className="text-xs opacity-70">Answer statistics will populate as students submit quizzes.</p>
                  ) : (
                    overview.hardestQuestions.map((q) => (
                      <div key={q.id} className="flex items-center justify-between rounded-2xl bg-[#FFDDE8]/50 p-3.5 text-xs dark:bg-[#3F2334]">
                        <div className="pr-3">
                          <p className="font-semibold line-clamp-1">{q.question_text}</p>
                          <p className="mt-1 opacity-75">
                            {q.topic} · {q.difficulty}
                          </p>
                        </div>
                        <span className="font-mono-num shrink-0 font-bold text-rose-800 dark:text-rose-200">
                          {q.incorrect_rate}% wrong
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === 'questions' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h1 className="font-display text-2xl font-bold">Question Bank Management</h1>
                <p className="text-sm opacity-75">{questions.length} questions matching filter.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => setShowCsvPanel(!showCsvPanel)}
                  className="inline-flex items-center gap-2 rounded-2xl border border-[#39334D]/15 bg-[#DDEEFF] px-4 py-2.5 text-xs font-semibold text-[#1E3148] dark:border-white/15 dark:bg-[#1E3148] dark:text-white cursor-pointer"
                >
                  <FileSpreadsheet className="h-4 w-4" />
                  <span>Import CSV</span>
                </button>
                <button
                  onClick={() =>
                    setEditingQuestion({
                      subject: 'Mathematics',
                      topic: 'Algebra',
                      difficulty: 'Medium',
                      correct_option: 'A',
                      marks: 15,
                      status: 'published',
                    })
                  }
                  className="inline-flex items-center gap-2 rounded-2xl bg-[#39334D] px-4 py-2.5 text-xs font-semibold text-[#FFF9EF] dark:bg-[#E9DDFB] dark:text-[#231E33] cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>Add Question</span>
                </button>
              </div>
            </div>

            {showCsvPanel && (
              <div className="rounded-3xl border border-[#39334D]/10 bg-white/90 p-6 dark:border-white/10 dark:bg-[#211E30]">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-display text-base font-bold">Bulk Import Questions via CSV</h2>
                  <button
                    onClick={() => setCsvText(SAMPLE_CSV)}
                    className="text-xs font-semibold underline cursor-pointer"
                  >
                    Load Sample CSV Template
                  </button>
                </div>
                <p className="mt-1 text-xs opacity-75">
                  Required columns: subject, topic, question_text, option_a, option_b, option_c, option_d, correct_option, difficulty
                </p>
                <input type="file" accept=".csv" onChange={handleCsvFile} className="mt-3 block text-xs" />
                <textarea
                  rows={5}
                  value={csvText}
                  onChange={(e) => setCsvText(e.target.value)}
                  placeholder="Paste CSV lines here..."
                  className="mt-3 w-full rounded-2xl border border-[#39334D]/15 bg-[#FFF9EF] p-3 font-mono text-xs dark:border-white/15 dark:bg-[#161421]"
                />
                <div className="mt-3 flex justify-end gap-2">
                  <button
                    onClick={() => setShowCsvPanel(false)}
                    className="rounded-xl border px-4 py-2 text-xs font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleImportCsv}
                    className="rounded-xl bg-[#39334D] px-4 py-2 text-xs font-semibold text-white dark:bg-[#E9DDFB] dark:text-[#231E33] cursor-pointer"
                  >
                    Import Questions
                  </button>
                </div>
              </div>
            )}

            {/* Search & Filter */}
            <div className="grid grid-cols-1 gap-3 rounded-3xl border border-[#39334D]/10 bg-white/85 p-4 md:grid-cols-4 dark:border-white/10 dark:bg-[#211E30]">
              <div className="relative md:col-span-2">
                <Search className="absolute top-3 left-3.5 h-4 w-4 opacity-50" />
                <input
                  value={qSearch}
                  onChange={(e) => setQSearch(e.target.value)}
                  placeholder="Search question text or topic..."
                  className="w-full rounded-xl border border-[#39334D]/15 bg-[#FFF9EF] py-2 pr-3 pl-10 text-sm dark:border-white/15 dark:bg-[#161421]"
                />
              </div>
              <select
                value={qSubjectFilter}
                onChange={(e) => setQSubjectFilter(e.target.value)}
                className="rounded-xl border border-[#39334D]/15 bg-[#FFF9EF] px-3 py-2 text-sm dark:border-white/15 dark:bg-[#161421]"
              >
                <option value="">All Subjects</option>
                <option value="Mathematics">Mathematics</option>
                <option value="Computer Science">Computer Science</option>
                <option value="Science">Science</option>
              </select>
              <select
                value={qDifficultyFilter}
                onChange={(e) => setQDifficultyFilter(e.target.value)}
                className="rounded-xl border border-[#39334D]/15 bg-[#FFF9EF] px-3 py-2 text-sm dark:border-white/15 dark:bg-[#161421]"
              >
                <option value="">All Difficulties</option>
                <option value="Easy">Easy</option>
                <option value="Medium">Medium</option>
                <option value="Hard">Hard</option>
              </select>
            </div>

            <div className="space-y-3">
              {questions.map((q) => (
                <div
                  key={q.id}
                  className="rounded-2xl border border-[#39334D]/10 bg-white/85 p-5 dark:border-white/10 dark:bg-[#211E30]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="flex-1">
                      <p className="text-xs font-semibold text-[#6B57A8] dark:text-[#CBBCE8]">
                        {q.subject} · {q.topic} · {q.difficulty} · {q.marks} marks
                      </p>
                      <p className="mt-1 font-medium text-sm">{q.question_text}</p>
                      <p className="mt-2 text-xs opacity-75">
                        A: {q.option_a} · B: {q.option_b} · C: {q.option_c} · D: {q.option_d} (Ans: {q.correct_option})
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setEditingQuestion(q)}
                        aria-label="Edit question"
                        className="rounded-xl bg-[#DDEEFF] p-2 text-[#1E3148] hover:bg-[#cbe3fc] dark:bg-[#1E3148] dark:text-white cursor-pointer"
                      >
                        <Edit3 className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => handleDeleteQuestion(q.id)}
                        aria-label="Delete question"
                        className="rounded-xl bg-[#FFDDE8] p-2 text-rose-900 hover:bg-[#f9cad9] dark:bg-[#3F2334] dark:text-rose-200 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === 'ai-gen' && (
          <div className="space-y-6">
            <div className="rounded-3xl border border-[#39334D]/10 bg-white/85 p-7 dark:border-white/10 dark:bg-[#211E30]">
              <h1 className="font-display text-2xl font-bold">AI Question Generator</h1>
              <p className="mt-1 text-sm opacity-75">
                Generate tailored multiple-choice questions for any topic and difficulty, then review and approve before publishing.
              </p>

              <form onSubmit={handleAiGenerate} className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-5">
                <div>
                  <label className="mb-1 block text-xs font-semibold">Subject</label>
                  <input
                    required
                    value={aiSubject}
                    onChange={(e) => setAiSubject(e.target.value)}
                    className="w-full rounded-xl border border-[#39334D]/15 bg-[#FFF9EF] px-3 py-2 text-sm dark:border-white/15 dark:bg-[#161421]"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="mb-1 block text-xs font-semibold">Topic</label>
                  <input
                    required
                    value={aiTopic}
                    onChange={(e) => setAiTopic(e.target.value)}
                    placeholder="e.g. Decision Trees, Linear Algebra, Cell Division"
                    className="w-full rounded-xl border border-[#39334D]/15 bg-[#FFF9EF] px-3 py-2 text-sm dark:border-white/15 dark:bg-[#161421]"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Difficulty</label>
                  <select
                    value={aiDifficulty}
                    onChange={(e) => setAiDifficulty(e.target.value as DifficultyLevel)}
                    className="w-full rounded-xl border border-[#39334D]/15 bg-[#FFF9EF] px-3 py-2 text-sm dark:border-white/15 dark:bg-[#161421]"
                  >
                    <option value="Easy">Easy</option>
                    <option value="Medium">Medium</option>
                    <option value="Hard">Hard</option>
                  </select>
                </div>
                <div className="flex items-end gap-2">
                  <select
                    aria-label="Question count"
                    value={aiCount}
                    onChange={(e) => setAiCount(Number(e.target.value))}
                    className="rounded-xl border border-[#39334D]/15 bg-[#FFF9EF] px-3 py-2 text-sm dark:border-white/15 dark:bg-[#161421]"
                  >
                    <option value={2}>2 Qs</option>
                    <option value={3}>3 Qs</option>
                    <option value={5}>5 Qs</option>
                  </select>
                  <button
                    type="submit"
                    disabled={aiGenerating}
                    className="flex-1 rounded-2xl bg-[#39334D] py-2.5 text-xs font-semibold text-[#FFF9EF] disabled:opacity-60 dark:bg-[#E9DDFB] dark:text-[#231E33] cursor-pointer"
                  >
                    {aiGenerating ? 'Generating...' : 'Generate'}
                  </button>
                </div>
              </form>
            </div>

            {aiSuggestions.length > 0 && (
              <div className="space-y-4">
                <h2 className="font-display text-lg font-bold">Review Suggested Questions</h2>
                {aiSuggestions.map((s, idx) => (
                  <div
                    key={idx}
                    className="rounded-3xl border border-[#39334D]/10 bg-white/90 p-6 dark:border-white/10 dark:bg-[#211E30]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <span className="text-xs font-semibold text-[#6B57A8] dark:text-[#CBBCE8]">
                        {s.subject} · {s.topic} · {s.difficulty} · {s.marks} marks
                      </span>
                      <button
                        disabled={s.approved}
                        onClick={() => approveAiSuggestion(idx)}
                        className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer ${
                          s.approved
                            ? 'bg-[#DDF5E5] text-emerald-900 dark:bg-[#1D362A] dark:text-[#B9E9CA]'
                            : 'bg-[#39334D] text-[#FFF9EF] dark:bg-[#E9DDFB] dark:text-[#231E33]'
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" />
                        <span>{s.approved ? 'Published' : 'Approve & Publish'}</span>
                      </button>
                    </div>

                    <input
                      value={s.question_text}
                      onChange={(e) =>
                        setAiSuggestions((prev) =>
                          prev.map((item, i) => (i === idx ? { ...item, question_text: e.target.value } : item))
                        )
                      }
                      className="mt-3 w-full rounded-xl border border-[#39334D]/15 bg-[#FFF9EF] px-3 py-2 text-sm font-medium dark:border-white/15 dark:bg-[#161421]"
                    />

                    <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {(['A', 'B', 'C', 'D'] as const).map((letter) => {
                        const field = `option_${letter.toLowerCase()}` as 'option_a' | 'option_b' | 'option_c' | 'option_d';
                        return (
                          <div key={letter} className="flex items-center gap-2 text-xs">
                            <span className="font-mono-num font-bold">{letter}:</span>
                            <input
                              value={s[field]}
                              onChange={(e) =>
                                setAiSuggestions((prev) =>
                                  prev.map((item, i) => (i === idx ? { ...item, [field]: e.target.value } : item))
                                )
                              }
                              className="w-full rounded-lg border border-[#39334D]/12 bg-[#FFF9EF] px-2.5 py-1.5 dark:border-white/10 dark:bg-[#161421]"
                            />
                          </div>
                        );
                      })}
                    </div>

                    <p className="mt-3 text-xs opacity-80">
                      Correct: <span className="font-bold">{s.correct_option}</span> · Explanation: {s.explanation}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'students' && (
          <div className="rounded-3xl border border-[#39334D]/10 bg-white/85 p-7 dark:border-white/10 dark:bg-[#211E30]">
            <h1 className="font-display text-2xl font-bold">Student Performance Monitoring</h1>
            <p className="mt-1 text-sm opacity-75">
              Track individual grades, ML tiers, and identify students who need additional practice.
            </p>

            <div className="mt-5 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-[#39334D]/10 text-xs opacity-70 dark:border-white/10">
                    <th className="py-2.5 pr-4">Student</th>
                    <th className="py-2.5 pr-4">ML Tier</th>
                    <th className="py-2.5 pr-4 text-right">Attempts</th>
                    <th className="py-2.5 pr-4 text-right">Avg Score</th>
                    <th className="py-2.5 pr-4">Grade</th>
                    <th className="py-2.5 pr-4">Weak Topics</th>
                    <th className="py-2.5">Support Status</th>
                  </tr>
                </thead>
                <tbody>
                  {students.map((st) => (
                    <tr key={st.student_id} className="border-b border-[#39334D]/6 dark:border-white/5">
                      <td className="py-3 pr-4">
                        <p className="font-semibold">{st.name}</p>
                        <p className="text-xs opacity-65">{st.email}</p>
                      </td>
                      <td className="py-3 pr-4 text-xs font-medium">{st.current_level_label}</td>
                      <td className="font-mono-num py-3 pr-4 text-right">{st.attempts_count}</td>
                      <td className="font-mono-num py-3 pr-4 text-right font-semibold">{st.avg_score}%</td>
                      <td className="font-mono-num py-3 pr-4 font-bold">{st.grade}</td>
                      <td className="py-3 pr-4 text-xs">
                        {st.weakTopics.length ? st.weakTopics.map((w) => w.topic).join(', ') : 'None'}
                      </td>
                      <td className="py-3 text-xs font-semibold">
                        {st.needsPractice ? (
                          <span className="text-rose-700 dark:text-rose-300">Needs Additional Practice</span>
                        ) : (
                          <span className="text-emerald-700 dark:text-emerald-300">On Track</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === 'quizzes' && (
          <div className="space-y-6">
            <div className="rounded-3xl border border-[#39334D]/10 bg-white/85 p-7 dark:border-white/10 dark:bg-[#211E30]">
              <h1 className="font-display text-2xl font-bold">Create New Quiz</h1>
              <form onSubmit={handleCreateQuiz} className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
                <input
                  required
                  value={newQuizTitle}
                  onChange={(e) => setNewQuizTitle(e.target.value)}
                  placeholder="Quiz Title"
                  className="rounded-xl border border-[#39334D]/15 bg-[#FFF9EF] px-3 py-2.5 text-sm dark:border-white/15 dark:bg-[#161421]"
                />
                <input
                  required
                  value={newQuizSubject}
                  onChange={(e) => setNewQuizSubject(e.target.value)}
                  placeholder="Subject"
                  className="rounded-xl border border-[#39334D]/15 bg-[#FFF9EF] px-3 py-2.5 text-sm dark:border-white/15 dark:bg-[#161421]"
                />
                <input
                  required
                  value={newQuizTopic}
                  onChange={(e) => setNewQuizTopic(e.target.value)}
                  placeholder="Topics (comma-separated)"
                  className="rounded-xl border border-[#39334D]/15 bg-[#FFF9EF] px-3 py-2.5 text-sm dark:border-white/15 dark:bg-[#161421]"
                />
                <input
                  type="number"
                  min={1}
                  value={newQuizDuration}
                  onChange={(e) => setNewQuizDuration(Number(e.target.value))}
                  placeholder="Duration (min)"
                  className="rounded-xl border border-[#39334D]/15 bg-[#FFF9EF] px-3 py-2.5 text-sm dark:border-white/15 dark:bg-[#161421]"
                />
                <input
                  type="number"
                  min={10}
                  value={newQuizMarks}
                  onChange={(e) => setNewQuizMarks(Number(e.target.value))}
                  placeholder="Total Marks"
                  className="rounded-xl border border-[#39334D]/15 bg-[#FFF9EF] px-3 py-2.5 text-sm dark:border-white/15 dark:bg-[#161421]"
                />
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={newQuizCount}
                    onChange={(e) => setNewQuizCount(Number(e.target.value))}
                    placeholder="Questions"
                    className="w-24 rounded-xl border border-[#39334D]/15 bg-[#FFF9EF] px-3 py-2.5 text-sm dark:border-white/15 dark:bg-[#161421]"
                  />
                  <button
                    type="submit"
                    className="flex-1 rounded-2xl bg-[#39334D] text-xs font-semibold text-[#FFF9EF] dark:bg-[#E9DDFB] dark:text-[#231E33] cursor-pointer"
                  >
                    Create Quiz
                  </button>
                </div>
              </form>
            </div>

            <div className="rounded-3xl border border-[#39334D]/10 bg-white/85 p-7 dark:border-white/10 dark:bg-[#211E30]">
              <h2 className="font-display text-xl font-bold">Configured Quizzes</h2>
              <div className="mt-4 space-y-3">
                {quizzes.map((qz) => (
                  <div
                    key={qz.id}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-[#FFF9EF] p-4 dark:bg-[#161421]"
                  >
                    <div>
                      <p className="font-semibold text-sm">{qz.title}</p>
                      <p className="font-mono-num mt-0.5 text-xs opacity-75">
                        {qz.subject} · {qz.topics.join(', ')} · {qz.duration_minutes}m · {qz.total_marks} marks ·{' '}
                        {qz.is_active ? 'Active' : 'Paused'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => toggleQuizActive(qz.id, qz.is_active)}
                        className="rounded-xl bg-[#DDEEFF] px-3.5 py-2 text-xs font-semibold text-[#1E3148] dark:bg-[#1E3148] dark:text-white cursor-pointer"
                      >
                        {qz.is_active ? 'Deactivate' : 'Activate'}
                      </button>
                      <button
                        onClick={() => deleteQuiz(qz.id)}
                        aria-label="Delete quiz"
                        className="rounded-xl bg-[#FFDDE8] p-2 text-rose-900 dark:bg-[#3F2334] dark:text-rose-200 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {tab === 'achievements' && (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="space-y-6">
              <div className="rounded-3xl border border-[#39334D]/10 bg-white/85 p-6 dark:border-white/10 dark:bg-[#211E30]">
                <h2 className="font-display text-lg font-bold">Create Badge or Certificate</h2>
                <form onSubmit={handleCreateAchievement} className="mt-4 space-y-3">
                  <input
                    required
                    value={newAchTitle}
                    onChange={(e) => setNewAchTitle(e.target.value)}
                    placeholder="Badge or Certificate Title"
                    className="w-full rounded-xl border border-[#39334D]/15 bg-[#FFF9EF] px-3 py-2 text-sm dark:border-white/15 dark:bg-[#161421]"
                  />
                  <input
                    required
                    value={newAchDesc}
                    onChange={(e) => setNewAchDesc(e.target.value)}
                    placeholder="Milestone description"
                    className="w-full rounded-xl border border-[#39334D]/15 bg-[#FFF9EF] px-3 py-2 text-sm dark:border-white/15 dark:bg-[#161421]"
                  />
                  <div className="flex items-center gap-4">
                    <input
                      type="number"
                      min={10}
                      value={newAchXp}
                      onChange={(e) => setNewAchXp(Number(e.target.value))}
                      className="w-28 rounded-xl border border-[#39334D]/15 bg-[#FFF9EF] px-3 py-2 text-sm dark:border-white/15 dark:bg-[#161421]"
                    />
                    <label className="flex items-center gap-2 text-xs font-semibold">
                      <input
                        type="checkbox"
                        checked={newAchCert}
                        onChange={(e) => setNewAchCert(e.target.checked)}
                      />
                      <span>Certificate</span>
                    </label>
                    <button
                      type="submit"
                      className="ml-auto rounded-2xl bg-[#39334D] px-5 py-2 text-xs font-semibold text-[#FFF9EF] dark:bg-[#E9DDFB] dark:text-[#231E33] cursor-pointer"
                    >
                      Create
                    </button>
                  </div>
                </form>
              </div>

              <div className="rounded-3xl border border-[#39334D]/10 bg-white/85 p-6 dark:border-white/10 dark:bg-[#211E30]">
                <h2 className="font-display text-lg font-bold">Recognize Top-Performing Student</h2>
                <form onSubmit={handleAwardBadge} className="mt-4 space-y-3">
                  <select
                    value={awardStudentId}
                    onChange={(e) => setAwardStudentId(Number(e.target.value))}
                    className="w-full rounded-xl border border-[#39334D]/15 bg-[#FFF9EF] px-3 py-2 text-sm dark:border-white/15 dark:bg-[#161421]"
                  >
                    {students.map((s) => (
                      <option key={s.student_id} value={s.student_id}>
                        {s.name} ({s.avg_score}% avg · {s.xp} XP)
                      </option>
                    ))}
                  </select>
                  <select
                    value={awardAchId}
                    onChange={(e) => setAwardAchId(Number(e.target.value))}
                    className="w-full rounded-xl border border-[#39334D]/15 bg-[#FFF9EF] px-3 py-2 text-sm dark:border-white/15 dark:bg-[#161421]"
                  >
                    {achievements.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.title} (+{a.xp_reward} XP)
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    className="w-full rounded-2xl bg-[#DDF5E5] py-2.5 text-xs font-semibold text-emerald-900 dark:bg-[#1D362A] dark:text-[#B9E9CA] cursor-pointer"
                  >
                    Award Badge / Certificate
                  </button>
                </form>
              </div>
            </div>

            <div className="rounded-3xl border border-[#39334D]/10 bg-white/85 p-6 dark:border-white/10 dark:bg-[#211E30]">
              <h2 className="font-display flex items-center gap-2 text-lg font-bold">
                <Megaphone className="h-4 w-4" />
                <span>Platform Announcements</span>
              </h2>
              <form onSubmit={handlePostAnnouncement} className="mt-4 space-y-3">
                <input
                  required
                  value={annTitle}
                  onChange={(e) => setAnnTitle(e.target.value)}
                  placeholder="Announcement Title"
                  className="w-full rounded-xl border border-[#39334D]/15 bg-[#FFF9EF] px-3 py-2 text-sm dark:border-white/15 dark:bg-[#161421]"
                />
                <textarea
                  required
                  rows={3}
                  value={annMessage}
                  onChange={(e) => setAnnMessage(e.target.value)}
                  placeholder="Message for students..."
                  className="w-full rounded-xl border border-[#39334D]/15 bg-[#FFF9EF] px-3 py-2 text-sm dark:border-white/15 dark:bg-[#161421]"
                />
                <button
                  type="submit"
                  className="rounded-2xl bg-[#39334D] px-5 py-2 text-xs font-semibold text-[#FFF9EF] dark:bg-[#E9DDFB] dark:text-[#231E33] cursor-pointer"
                >
                  Post Announcement
                </button>
              </form>

              <div className="mt-6 space-y-2.5">
                {announcements.map((a) => (
                  <div key={a.id} className="flex items-start justify-between rounded-2xl bg-[#FFF9EF] p-3.5 text-xs dark:bg-[#161421]">
                    <div>
                      <p className="font-semibold">{a.title}</p>
                      <p className="mt-1 opacity-75">{a.message}</p>
                    </div>
                    <button
                      onClick={async () => {
                        await apiRequest(`/api/admin/announcements/${a.id}`, { method: 'DELETE', token });
                        await loadAll();
                      }}
                      className="text-rose-700 dark:text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Add/Edit Question Modal */}
        {editingQuestion && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
            <form
              onSubmit={handleSaveQuestion}
              className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-3xl border border-[#39334D]/15 bg-[#FFF9EF] p-6 text-[#39334D] shadow-xl dark:border-white/15 dark:bg-[#211E30] dark:text-[#F4F0FA]"
            >
              <h2 className="font-display text-xl font-bold">
                {editingQuestion.id ? 'Edit Question' : 'Add New Question'}
              </h2>

              <div className="mt-4 grid grid-cols-2 gap-3">
                <input
                  required
                  value={editingQuestion.subject || ''}
                  onChange={(e) => setEditingQuestion({ ...editingQuestion, subject: e.target.value })}
                  placeholder="Subject"
                  className="rounded-xl border border-[#39334D]/15 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#161421]"
                />
                <input
                  required
                  value={editingQuestion.topic || ''}
                  onChange={(e) => setEditingQuestion({ ...editingQuestion, topic: e.target.value })}
                  placeholder="Topic"
                  className="rounded-xl border border-[#39334D]/15 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#161421]"
                />
              </div>

              <textarea
                required
                rows={2}
                value={editingQuestion.question_text || ''}
                onChange={(e) => setEditingQuestion({ ...editingQuestion, question_text: e.target.value })}
                placeholder="Question prompt..."
                className="mt-3 w-full rounded-xl border border-[#39334D]/15 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#161421]"
              />

              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                {(['A', 'B', 'C', 'D'] as const).map((letter) => {
                  const key = `option_${letter.toLowerCase()}` as 'option_a' | 'option_b' | 'option_c' | 'option_d';
                  return (
                    <input
                      key={letter}
                      required
                      value={editingQuestion[key] || ''}
                      onChange={(e) => setEditingQuestion({ ...editingQuestion, [key]: e.target.value })}
                      placeholder={`Option ${letter}`}
                      className="rounded-xl border border-[#39334D]/15 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#161421]"
                    />
                  );
                })}
              </div>

              <div className="mt-3 grid grid-cols-3 gap-3">
                <select
                  value={editingQuestion.correct_option || 'A'}
                  onChange={(e) =>
                    setEditingQuestion({ ...editingQuestion, correct_option: e.target.value as 'A' | 'B' | 'C' | 'D' })
                  }
                  className="rounded-xl border border-[#39334D]/15 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#161421]"
                >
                  <option value="A">Correct: A</option>
                  <option value="B">Correct: B</option>
                  <option value="C">Correct: C</option>
                  <option value="D">Correct: D</option>
                </select>
                <select
                  value={editingQuestion.difficulty || 'Medium'}
                  onChange={(e) =>
                    setEditingQuestion({ ...editingQuestion, difficulty: e.target.value as DifficultyLevel })
                  }
                  className="rounded-xl border border-[#39334D]/15 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#161421]"
                >
                  <option value="Easy">Easy</option>
                  <option value="Medium">Medium</option>
                  <option value="Hard">Hard</option>
                </select>
                <input
                  type="number"
                  min={1}
                  value={editingQuestion.marks || 10}
                  onChange={(e) => setEditingQuestion({ ...editingQuestion, marks: Number(e.target.value) })}
                  placeholder="Marks"
                  className="rounded-xl border border-[#39334D]/15 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#161421]"
                />
              </div>

              <textarea
                rows={2}
                value={editingQuestion.explanation || ''}
                onChange={(e) => setEditingQuestion({ ...editingQuestion, explanation: e.target.value })}
                placeholder="Explanation for the correct answer..."
                className="mt-3 w-full rounded-xl border border-[#39334D]/15 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-[#161421]"
              />

              <div className="mt-5 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setEditingQuestion(null)}
                  className="rounded-xl border px-4 py-2 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-xl bg-[#39334D] px-5 py-2 text-xs font-semibold text-[#FFF9EF] dark:bg-[#E9DDFB] dark:text-[#231E33] cursor-pointer"
                >
                  Save Question
                </button>
              </div>
            </form>
          </div>
        )}
      </main>
    </div>
  );
}
