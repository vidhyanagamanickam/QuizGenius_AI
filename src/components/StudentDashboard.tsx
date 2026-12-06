import { useEffect, useMemo, useState } from 'react';
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Title,
  Tooltip,
  Legend,
  Filler,
} from 'chart.js';
import { Line, Bar } from 'react-chartjs-2';
import {
  Award,
  BarChart3,
  BookOpen,
  Brain,
  CheckCircle2,
  Download,
  Flame,
  LayoutDashboard,
  Lock,
  LogOut,
  Megaphone,
  Moon,
  Play,
  RefreshCw,
  Sparkles,
  Sun,
  Target,
  Trophy,
} from 'lucide-react';
import { apiRequest } from '../api';
import { QuizPlayer } from './QuizPlayer';
import type {
  AnnouncementItem,
  AuthUser,
  QuizMeta,
  QuizSessionData,
  StudentDashboardData,
  SubjectCatalogItem,
} from '../types';

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Title,
  Tooltip,
  Legend,
  Filler
);

interface StudentDashboardProps {
  token: string;
  user: AuthUser;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onLogout: () => void;
}

const MOTIVATIONAL_QUOTES = [
  'Every expert was once a beginner!',
  'Believe in yourself. You are capable of amazing things!',
  'Mistakes are proof that you are trying!',
  'Small steps every day lead to big success!',
];

type StudentTab = 'overview' | 'quizzes' | 'progress' | 'achievements';

export function StudentDashboard({
  token,
  user,
  darkMode,
  onToggleDarkMode,
  onLogout,
}: StudentDashboardProps) {
  const [tab, setTab] = useState<StudentTab>('overview');
  const [dashboard, setDashboard] = useState<StudentDashboardData | null>(null);
  const [subjects, setSubjects] = useState<SubjectCatalogItem[]>([]);
  const [quizzes, setQuizzes] = useState<QuizMeta[]>([]);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [leaderboard, setLeaderboard] = useState<
    Array<{
      student_id: number;
      name: string;
      xp: number;
      level: number;
      streak_days: number;
      current_level_label: string;
      quizzes_count: number;
      avg_accuracy: number;
    }>
  >([]);

  const [selectedSubject, setSelectedSubject] = useState('All Subjects');
  const [selectedTopic, setSelectedTopic] = useState('All Topics');
  const [activeSession, setActiveSession] = useState<QuizSessionData | null>(null);
  const [loading, setLoading] = useState(true);
  const [startingQuiz, setStartingQuiz] = useState(false);
  const [error, setError] = useState('');
  const [certificateModal, setCertificateModal] = useState<{ title: string; awardedAt: string | null } | null>(null);

  const quote = useMemo(() => {
    const idx = new Date().getDate() % MOTIVATIONAL_QUOTES.length;
    return MOTIVATIONAL_QUOTES[idx];
  }, []);

  const loadAll = async () => {
    setLoading(true);
    setError('');
    try {
      const [dashRes, subjRes, quizRes, annRes, lbRes] = await Promise.all([
        apiRequest<StudentDashboardData>('/api/student/dashboard', { token }),
        apiRequest<{ subjects: SubjectCatalogItem[] }>('/api/subjects'),
        apiRequest<{ quizzes: QuizMeta[] }>('/api/student/quizzes', { token }),
        apiRequest<{ announcements: AnnouncementItem[] }>('/api/announcements'),
        apiRequest<{ leaderboard: typeof leaderboard }>('/api/leaderboard'),
      ]);
      setDashboard(dashRes);
      setSubjects(subjRes.subjects);
      setQuizzes(quizRes.quizzes);
      setAnnouncements(annRes.announcements);
      setLeaderboard(lbRes.leaderboard);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  const availableTopics = useMemo(() => {
    if (selectedSubject === 'All Subjects') return [];
    const found = subjects.find((s) => s.subject === selectedSubject);
    return found ? found.topics.map((t) => t.topic) : [];
  }, [subjects, selectedSubject]);

  const startQuiz = async (opts: {
    mode: 'adaptive' | 'quiz' | 'daily' | 'revision' | 'retry_incorrect';
    subject?: string;
    topic?: string;
    quizId?: number;
  }) => {
    setStartingQuiz(true);
    setError('');
    try {
      const res = await apiRequest<{ session: QuizSessionData }>('/api/student/quiz/start', {
        method: 'POST',
        token,
        body: {
          mode: opts.mode,
          subject: opts.subject ?? selectedSubject,
          topic: opts.topic ?? selectedTopic,
          quizId: opts.quizId,
          count: 5,
        },
      });
      setActiveSession(res.session);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to start quiz.');
    } finally {
      setStartingQuiz(false);
    }
  };

  const updateDailyGoal = async (goal: number) => {
    try {
      await apiRequest('/api/student/goal', {
        method: 'PUT',
        token,
        body: { dailyGoal: goal },
      });
      await loadAll();
    } catch {
      // ignore
    }
  };

  const downloadReport = () => {
    if (!dashboard) return;
    const lines = [
      'LuminaLearn Student Performance Report',
      `Student,${dashboard.student.name}`,
      `Email,${dashboard.student.email}`,
      `ML Classification,${dashboard.mlPrediction.level} (Recommended: ${dashboard.mlPrediction.recommendedDifficulty})`,
      `Total Quizzes,${dashboard.stats.totalQuizzes}`,
      `Average Score,${dashboard.stats.avgScore}%`,
      `Highest Score,${dashboard.stats.highestScore}%`,
      `Current Grade,${dashboard.stats.currentGrade}`,
      `XP / Level,${dashboard.student.xp} XP (Level ${dashboard.student.level})`,
      '',
      'Recent Quiz Attempts',
      'Date,Subject,Topic,Mode,Score,Max Score,Accuracy %,Grade,Difficulty',
      ...dashboard.attempts.map(
        (a) =>
          `${a.created_at},${a.subject},${a.topic},${a.mode},${a.score},${a.max_score},${a.accuracy_pct},${a.grade},${a.recommended_difficulty}`
      ),
      '',
      'Topic-Wise Performance',
      'Subject,Topic,Attempts,Accuracy %,Avg Response Sec,Mastery,Weak Topic',
      ...dashboard.topicPerformance.map(
        (t) =>
          `${t.subject},${t.topic},${t.attempts_count},${t.avg_score_pct},${t.avg_response_time_sec},${t.mastery_level},${t.is_weak_topic ? 'Yes' : 'No'}`
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `luminalearn-report-${dashboard.student.name.toLowerCase().replace(/\s+/g, '-')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadCertificateSvg = (title: string) => {
    const safeName = (dashboard?.student.name || user.name).replace(/[<>&]/g, '');
    const safeTitle = title.replace(/[<>&]/g, '');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="600" viewBox="0 0 900 600">
      <rect width="900" height="600" fill="#FFF9EF"/>
      <rect x="28" y="28" width="844" height="544" rx="24" fill="none" stroke="#6B57A8" stroke-width="4"/>
      <rect x="44" y="44" width="812" height="512" rx="16" fill="#E9DDFB" fill-opacity="0.35"/>
      <text x="450" y="130" text-anchor="middle" font-family="Georgia, serif" font-size="22" fill="#5E547A">LUMINALEARN ADAPTIVE LEARNING PLATFORM</text>
      <text x="450" y="195" text-anchor="middle" font-family="Georgia, serif" font-size="42" font-weight="bold" fill="#39334D">Certificate of Achievement</text>
      <text x="450" y="265" text-anchor="middle" font-family="sans-serif" font-size="18" fill="#5E547A">PROUDLY PRESENTED TO</text>
      <text x="450" y="330" text-anchor="middle" font-family="Georgia, serif" font-size="38" font-weight="bold" fill="#39334D">${safeName}</text>
      <text x="450" y="395" text-anchor="middle" font-family="sans-serif" font-size="20" fill="#39334D">For earning the milestone: ${safeTitle}</text>
      <text x="450" y="485" text-anchor="middle" font-family="sans-serif" font-size="16" fill="#5E547A">Issued ${new Date().toLocaleDateString()} · Verified by LuminaLearn</text>
    </svg>`;
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `certificate-${safeTitle.toLowerCase().replace(/\s+/g, '-')}.svg`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (activeSession) {
    return (
      <div className="min-h-screen bg-[#FFF9EF] p-4 text-[#39334D] md:p-8 dark:bg-[#161421] dark:text-[#F4F0FA]">
        <QuizPlayer
          token={token}
          session={activeSession}
          onExit={() => {
            setActiveSession(null);
            void loadAll();
          }}
          onCompleted={() => {
            void loadAll();
          }}
        />
      </div>
    );
  }

  const orderedAttempts = [...(dashboard?.attempts || [])].reverse();
  const chartTextColor = darkMode ? '#E9DDFB' : '#39334D';
  const chartGridColor = darkMode ? 'rgba(255,255,255,0.08)' : 'rgba(57,51,77,0.08)';

  const progressChartData = {
    labels: orderedAttempts.length
      ? orderedAttempts.map((a, idx) => `#${idx + 1} ${a.topic.slice(0, 10)}`)
      : ['No attempts'],
    datasets: [
      {
        label: 'Accuracy %',
        data: orderedAttempts.length ? orderedAttempts.map((a) => a.accuracy_pct) : [0],
        borderColor: '#6B57A8',
        backgroundColor: 'rgba(233, 221, 251, 0.55)',
        tension: 0.35,
        fill: true,
      },
    ],
  };

  const topicChartData = {
    labels: dashboard?.topicPerformance.length
      ? dashboard.topicPerformance.map((t) => t.topic)
      : ['No topics yet'],
    datasets: [
      {
        label: 'Topic Mastery %',
        data: dashboard?.topicPerformance.length
          ? dashboard.topicPerformance.map((t) => t.avg_score_pct)
          : [0],
        backgroundColor: ['#DDF5E5', '#DDEEFF', '#FFE6D5', '#FFDDE8', '#E9DDFB'],
        borderColor: '#39334D',
        borderWidth: 1,
        borderRadius: 10,
      },
    ],
  };

  const difficultyChartData = {
    labels: orderedAttempts.length
      ? orderedAttempts.map((_, idx) => `Quiz ${idx + 1}`)
      : ['Quiz 1'],
    datasets: [
      {
        label: 'ML Recommended Tier (1=Easy, 2=Med, 3=Hard)',
        data: orderedAttempts.length
          ? orderedAttempts.map((a) =>
              a.recommended_difficulty === 'Hard' ? 3 : a.recommended_difficulty === 'Medium' ? 2 : 1
            )
          : [1],
        borderColor: '#2E7D52',
        backgroundColor: 'rgba(221, 245, 229, 0.6)',
        stepped: true,
        fill: true,
      },
    ],
  };

  const xpIntoLevel = (dashboard?.student.xp || 0) % 200;
  const xpProgressPct = Math.round((xpIntoLevel / 200) * 100);
  const weakTopics = dashboard?.topicPerformance.filter((t) => t.is_weak_topic === 1) || [];

  return (
    <div className="flex min-h-screen flex-col bg-[#FFF9EF] text-[#39334D] lg:flex-row dark:bg-[#161421] dark:text-[#F4F0FA]">
      {/* Sidebar */}
      <aside className="w-full shrink-0 border-b border-[#39334D]/10 bg-white/75 p-5 lg:w-[260px] lg:border-r lg:border-b-0 dark:border-white/10 dark:bg-[#1D1A2B]">
        <div className="flex items-center justify-between lg:block">
          <p className="font-display text-xl font-bold tracking-tight">LuminaLearn</p>
          <p className="mt-0.5 text-xs text-[#39334D]/65 dark:text-[#F4F0FA]/65">Student Workspace</p>
        </div>

        <nav className="mt-6 grid grid-cols-2 gap-1.5 sm:grid-cols-4 lg:grid-cols-1">
          {[
            { id: 'overview', label: 'Overview', icon: LayoutDashboard },
            { id: 'quizzes', label: 'Start Quiz', icon: BookOpen },
            { id: 'progress', label: 'Analytics', icon: BarChart3 },
            { id: 'achievements', label: 'Badges & Rank', icon: Trophy },
          ].map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id as StudentTab)}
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

        <div className="mt-8 hidden space-y-3 border-t border-[#39334D]/10 pt-5 lg:block dark:border-white/10">
          <div className="rounded-2xl bg-[#FFF9EF] p-4 dark:bg-[#161421]">
            <p className="text-xs font-semibold">{dashboard?.student.name || user.name}</p>
            <p className="font-mono-num mt-1 text-xs text-[#6B57A8] dark:text-[#CBBCE8]">
              Level {dashboard?.student.level ?? 1} · {dashboard?.student.xp ?? 0} XP
            </p>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#39334D]/10 dark:bg-white/10">
              <div className="h-full rounded-full bg-[#6B57A8] dark:bg-[#BFA8F5]" style={{ width: `${xpProgressPct}%` }} />
            </div>
          </div>

          <button
            onClick={onToggleDarkMode}
            className="flex w-full items-center gap-2 rounded-xl border border-[#39334D]/12 px-3.5 py-2 text-xs font-semibold hover:bg-[#39334D]/5 dark:border-white/10 dark:hover:bg-white/5 cursor-pointer"
          >
            {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            <span>{darkMode ? 'Light Mode' : 'Dark Mode'}</span>
          </button>

          <button
            onClick={onLogout}
            className="flex w-full items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold text-rose-700 hover:bg-[#FFDDE8]/60 dark:text-rose-300 dark:hover:bg-rose-950/40 cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-5 md:p-8">
        {/* Mobile top actions */}
        <div className="mb-4 flex items-center justify-end gap-2 lg:hidden">
          <button
            onClick={onToggleDarkMode}
            className="rounded-xl border border-[#39334D]/15 px-3 py-1.5 text-xs font-semibold dark:border-white/15 cursor-pointer"
          >
            {darkMode ? 'Light' : 'Dark'}
          </button>
          <button
            onClick={onLogout}
            className="rounded-xl bg-[#FFDDE8] px-3 py-1.5 text-xs font-semibold text-rose-900 dark:bg-rose-950 dark:text-rose-200 cursor-pointer"
          >
            Sign Out
          </button>
        </div>

        {error && (
          <div className="mb-5 rounded-2xl bg-[#FFDDE8] px-4 py-3 text-xs font-semibold text-rose-900 dark:bg-rose-950/60 dark:text-rose-200">
            {error}
          </div>
        )}

        {loading && !dashboard ? (
          <div className="space-y-4">
            <div className="h-32 animate-pulse rounded-3xl bg-[#E9DDFB]/50 dark:bg-white/5" />
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div className="h-28 animate-pulse rounded-3xl bg-[#DDEEFF]/50 dark:bg-white/5" />
              <div className="h-28 animate-pulse rounded-3xl bg-[#DDF5E5]/50 dark:bg-white/5" />
              <div className="h-28 animate-pulse rounded-3xl bg-[#FFE6D5]/50 dark:bg-white/5" />
            </div>
          </div>
        ) : dashboard ? (
          <>
            {tab === 'overview' && (
              <div className="space-y-6">
                {/* Welcome Banner */}
                <div className="rounded-3xl border border-[#39334D]/10 bg-gradient-to-br from-[#E9DDFB] via-[#DDEEFF] to-[#DDF5E5] p-7 dark:border-white/10 dark:from-[#2E2547] dark:via-[#1E3148] dark:to-[#1D362A]">
                  <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
                    <div>
                      <p className="text-xs font-semibold text-[#5E547A] dark:text-[#D5C7F2]">
                        Daily Inspiration · "{quote}"
                      </p>
                      <h1 className="font-display mt-2 text-2xl font-bold tracking-tight md:text-3xl">
                        Welcome back, Superstar! {dashboard.student.name}
                      </h1>
                      <p className="mt-1.5 text-sm text-[#39334D]/80 dark:text-[#F4F0FA]/80">
                        {dashboard.mlPrediction.reasoning}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-3 shrink-0">
                      <button
                        disabled={startingQuiz}
                        onClick={() => startQuiz({ mode: 'adaptive', subject: 'All Subjects', topic: 'All Topics' })}
                        className="inline-flex items-center gap-2 rounded-2xl bg-[#39334D] px-5 py-3 text-sm font-semibold text-[#FFF9EF] hover:bg-[#2A253A] dark:bg-white dark:text-[#231E33] whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Play className="h-4 w-4" />
                        <span>Start Adaptive Quiz</span>
                      </button>
                      <button
                        disabled={startingQuiz}
                        onClick={() => startQuiz({ mode: 'daily' })}
                        className="inline-flex items-center gap-2 rounded-2xl border border-[#39334D]/20 bg-white/80 px-4 py-3 text-sm font-semibold text-[#39334D] hover:bg-white dark:border-white/15 dark:bg-black/25 dark:text-white whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Sparkles className="h-4 w-4" />
                        <span>Daily Quiz</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* KPI Strip */}
                <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                  <div className="rounded-3xl border border-[#39334D]/10 bg-[#FFE6D5]/70 p-5 dark:border-white/10 dark:bg-[#402B22]">
                    <div className="flex items-center justify-between text-xs font-semibold opacity-75">
                      <span>Learning Streak</span>
                      <Flame className="h-4 w-4 text-orange-600 dark:text-orange-300" />
                    </div>
                    <p className="font-mono-num mt-2 text-2xl font-bold">{dashboard.student.streak_days} Days</p>
                  </div>

                  <div className="rounded-3xl border border-[#39334D]/10 bg-[#DDEEFF]/70 p-5 dark:border-white/10 dark:bg-[#1E3148]">
                    <div className="flex items-center justify-between text-xs font-semibold opacity-75">
                      <span>Daily Goal</span>
                      <Target className="h-4 w-4 text-sky-700 dark:text-sky-300" />
                    </div>
                    <div className="mt-2 flex items-baseline justify-between">
                      <p className="font-mono-num text-2xl font-bold">
                        {dashboard.stats.todayQuizzes}/{dashboard.student.daily_goal}
                      </p>
                      <select
                        aria-label="Daily quiz goal"
                        value={dashboard.student.daily_goal}
                        onChange={(e) => updateDailyGoal(Number(e.target.value))}
                        className="rounded-lg bg-white/70 px-2 py-0.5 text-xs font-semibold dark:bg-black/30"
                      >
                        {[1, 2, 3, 4, 5].map((n) => (
                          <option key={n} value={n}>
                            Goal: {n}/day
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="rounded-3xl border border-[#39334D]/10 bg-[#DDF5E5]/70 p-5 dark:border-white/10 dark:bg-[#1D362A]">
                    <div className="flex items-center justify-between text-xs font-semibold opacity-75">
                      <span>ML Performance Tier</span>
                      <Brain className="h-4 w-4 text-emerald-700 dark:text-emerald-300" />
                    </div>
                    <p className="font-display mt-2 text-2xl font-bold">{dashboard.mlPrediction.level}</p>
                  </div>

                  <div className="rounded-3xl border border-[#39334D]/10 bg-[#FFDDE8]/70 p-5 dark:border-white/10 dark:bg-[#3F2334]">
                    <div className="flex items-center justify-between text-xs font-semibold opacity-75">
                      <span>Average Score · Grade</span>
                      <Award className="h-4 w-4 text-rose-700 dark:text-rose-300" />
                    </div>
                    <p className="font-mono-num mt-2 text-2xl font-bold">
                      {dashboard.stats.avgScore}% ({dashboard.stats.currentGrade})
                    </p>
                  </div>
                </div>

                {/* Smart Revision, Difficulty Unlocking & Announcements */}
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  <div className="space-y-4 rounded-3xl border border-[#39334D]/10 bg-white/85 p-6 lg:col-span-7 dark:border-white/10 dark:bg-[#211E30]">
                    <h2 className="font-display text-lg font-bold">Smart Learning Modes & Difficulty Unlocking</h2>

                    <div className="grid grid-cols-3 gap-3">
                      {(['Easy', 'Medium', 'Hard'] as const).map((tier) => {
                        const unlockedOrder = { Easy: 1, Medium: 2, Hard: 3 };
                        const isUnlocked =
                          unlockedOrder[dashboard.student.unlocked_difficulty] >= unlockedOrder[tier];
                        return (
                          <div
                            key={tier}
                            className={`rounded-2xl border p-3.5 ${
                              isUnlocked
                                ? 'border-emerald-300 bg-[#DDF5E5]/65 dark:border-emerald-800 dark:bg-[#1D362A]'
                                : 'border-[#39334D]/10 bg-[#FFF9EF] opacity-65 dark:border-white/10 dark:bg-[#161421]'
                            }`}
                          >
                            <div className="flex items-center justify-between text-xs font-semibold">
                              <span>{tier}</span>
                              {isUnlocked ? (
                                <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-300" />
                              ) : (
                                <Lock className="h-4 w-4" />
                              )}
                            </div>
                            <p className="mt-1 text-[11px] opacity-75">
                              {isUnlocked ? 'Unlocked' : 'Score 65%+ to unlock'}
                            </p>
                          </div>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-2">
                      <button
                        disabled={startingQuiz}
                        onClick={() => startQuiz({ mode: 'revision' })}
                        className="flex items-center justify-between rounded-2xl border border-[#39334D]/12 bg-[#DDEEFF]/55 p-4 text-left transition-colors hover:bg-[#DDEEFF] dark:border-white/10 dark:bg-[#1E3148] cursor-pointer"
                      >
                        <div>
                          <p className="text-sm font-semibold">Smart Revision Mode</p>
                          <p className="mt-0.5 text-xs opacity-75">
                            {weakTopics.length > 0
                              ? `Focus on ${weakTopics[0].topic}`
                              : 'Reinforce lowest-mastery topic'}
                          </p>
                        </div>
                        <Brain className="h-5 w-5 shrink-0" />
                      </button>

                      <button
                        disabled={startingQuiz || dashboard.stats.retryableIncorrectCount === 0}
                        onClick={() => startQuiz({ mode: 'retry_incorrect' })}
                        className="flex items-center justify-between rounded-2xl border border-[#39334D]/12 bg-[#FFDDE8]/55 p-4 text-left transition-colors hover:bg-[#FFDDE8] disabled:opacity-50 dark:border-white/10 dark:bg-[#3F2334] cursor-pointer"
                      >
                        <div>
                          <p className="text-sm font-semibold">Retry Incorrect Questions</p>
                          <p className="mt-0.5 text-xs opacity-75">
                            {dashboard.stats.retryableIncorrectCount} missed questions queued
                          </p>
                        </div>
                        <RefreshCw className="h-5 w-5 shrink-0" />
                      </button>
                    </div>
                  </div>

                  {/* Announcements & Recommended Next Topics */}
                  <div className="space-y-4 rounded-3xl border border-[#39334D]/10 bg-white/85 p-6 lg:col-span-5 dark:border-white/10 dark:bg-[#211E30]">
                    <div className="flex items-center gap-2">
                      <Megaphone className="h-4 w-4 text-[#6B57A8] dark:text-[#CBBCE8]" />
                      <h2 className="font-display text-lg font-bold">Announcements & Next Topics</h2>
                    </div>

                    <div className="space-y-2.5">
                      {announcements.slice(0, 2).map((a) => (
                        <div
                          key={a.id}
                          className="rounded-2xl bg-[#FFF9EF] p-3.5 text-xs dark:bg-[#161421]"
                        >
                          <p className="font-semibold">{a.title}</p>
                          <p className="mt-1 opacity-75">{a.message}</p>
                        </div>
                      ))}
                    </div>

                    <div className="border-t border-[#39334D]/10 pt-3 dark:border-white/10">
                      <p className="text-xs font-semibold opacity-75">Recommended Next Topics</p>
                      <div className="mt-2 space-y-2">
                        {dashboard.recommendedTopics.slice(0, 3).map((rec) => (
                          <button
                            key={`${rec.subject}-${rec.topic}`}
                            onClick={() =>
                              startQuiz({ mode: 'adaptive', subject: rec.subject, topic: rec.topic })
                            }
                            className="flex w-full items-center justify-between rounded-xl bg-[#E9DDFB]/45 px-3.5 py-2.5 text-left text-xs hover:bg-[#E9DDFB]/80 dark:bg-[#2E2547] dark:hover:bg-[#3A3059] cursor-pointer"
                          >
                            <div>
                              <span className="font-semibold">{rec.topic}</span>
                              <span className="mx-1.5 opacity-50">·</span>
                              <span className="opacity-75">{rec.reason}</span>
                            </div>
                            <Play className="h-3.5 w-3.5 shrink-0" />
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {tab === 'quizzes' && (
              <div className="space-y-6">
                <div className="rounded-3xl border border-[#39334D]/10 bg-white/85 p-7 dark:border-white/10 dark:bg-[#211E30]">
                  <h1 className="font-display text-2xl font-bold">Start an Adaptive Subject Quiz</h1>
                  <p className="mt-1 text-sm text-[#39334D]/75 dark:text-[#F4F0FA]/75">
                    Select a subject and topic. Our Random Forest classifier targets{' '}
                    <span className="font-semibold">{dashboard.mlPrediction.recommendedDifficulty}</span> difficulty based on your current profile.
                  </p>

                  <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold">Subject</label>
                      <select
                        value={selectedSubject}
                        onChange={(e) => {
                          setSelectedSubject(e.target.value);
                          setSelectedTopic('All Topics');
                        }}
                        className="w-full rounded-xl border border-[#39334D]/15 bg-[#FFF9EF] px-4 py-2.5 text-sm dark:border-white/15 dark:bg-[#161421]"
                      >
                        <option value="All Subjects">All Subjects</option>
                        {subjects.map((s) => (
                          <option key={s.subject} value={s.subject}>
                            {s.subject} ({s.totalQuestions} Qs)
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="mb-1.5 block text-xs font-semibold">Topic</label>
                      <select
                        value={selectedTopic}
                        onChange={(e) => setSelectedTopic(e.target.value)}
                        className="w-full rounded-xl border border-[#39334D]/15 bg-[#FFF9EF] px-4 py-2.5 text-sm dark:border-white/15 dark:bg-[#161421]"
                      >
                        <option value="All Topics">All Topics</option>
                        {availableTopics.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-end">
                      <button
                        disabled={startingQuiz}
                        onClick={() => startQuiz({ mode: 'adaptive' })}
                        className="flex w-full items-center justify-center gap-2 rounded-2xl bg-[#39334D] py-2.5 text-sm font-semibold text-[#FFF9EF] hover:bg-[#2A253A] dark:bg-[#E9DDFB] dark:text-[#231E33] cursor-pointer"
                      >
                        <Play className="h-4 w-4" />
                        <span>{startingQuiz ? 'Preparing...' : 'Launch Adaptive Quiz'}</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Curated Quizzes from Admin */}
                <div className="rounded-3xl border border-[#39334D]/10 bg-white/85 p-7 dark:border-white/10 dark:bg-[#211E30]">
                  <h2 className="font-display text-xl font-bold">Active Curated Quizzes</h2>
                  <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                    {quizzes.map((qz) => (
                      <div
                        key={qz.id}
                        className="flex flex-col justify-between rounded-2xl border border-[#39334D]/10 bg-[#FFF9EF] p-5 dark:border-white/10 dark:bg-[#161421]"
                      >
                        <div>
                          <p className="text-xs font-semibold text-[#6B57A8] dark:text-[#CBBCE8]">
                            {qz.subject} · {qz.topics.join(', ')}
                          </p>
                          <h3 className="font-display mt-1 text-lg font-semibold">{qz.title}</h3>
                          <p className="font-mono-num mt-2 text-xs opacity-75">
                            {qz.question_count} Questions · {qz.duration_minutes} min · {qz.total_marks} marks
                          </p>
                        </div>

                        <button
                          disabled={startingQuiz}
                          onClick={() => startQuiz({ mode: 'quiz', quizId: qz.id })}
                          className="mt-4 inline-flex items-center justify-center gap-2 rounded-xl bg-[#DDEEFF] px-4 py-2 text-xs font-semibold text-[#1E3148] hover:bg-[#cbe3fc] dark:bg-[#1E3148] dark:text-[#DDEEFF] cursor-pointer"
                        >
                          <Play className="h-3.5 w-3.5" />
                          <span>Start Quiz</span>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {tab === 'progress' && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h1 className="font-display text-2xl font-bold">Student Progress & ML Analytics</h1>
                    <p className="text-sm text-[#39334D]/75 dark:text-[#F4F0FA]/75">
                      Track quiz accuracy, topic mastery, AI weak-topic detection, and difficulty progression.
                    </p>
                  </div>
                  <button
                    onClick={downloadReport}
                    className="inline-flex items-center gap-2 rounded-2xl bg-[#39334D] px-5 py-2.5 text-xs font-semibold text-[#FFF9EF] hover:bg-[#2A253A] dark:bg-[#E9DDFB] dark:text-[#231E33] cursor-pointer"
                  >
                    <Download className="h-4 w-4" />
                    <span>Download Performance Report (CSV)</span>
                  </button>
                </div>

                {/* Summary Stats */}
                <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
                  {[
                    { label: 'Total Quizzes', value: String(dashboard.stats.totalQuizzes), bg: 'bg-[#E9DDFB]/70 dark:bg-[#2E2547]' },
                    { label: 'Highest Score', value: `${dashboard.stats.highestScore}%`, bg: 'bg-[#DDF5E5]/70 dark:bg-[#1D362A]' },
                    { label: 'Average Score', value: `${dashboard.stats.avgScore}%`, bg: 'bg-[#DDEEFF]/70 dark:bg-[#1E3148]' },
                    { label: 'Current Grade', value: dashboard.stats.currentGrade, bg: 'bg-[#FFDDE8]/70 dark:bg-[#3F2334]' },
                    { label: 'Learning Streak', value: `${dashboard.student.streak_days}d`, bg: 'bg-[#FFE6D5]/70 dark:bg-[#402B22]' },
                  ].map((s) => (
                    <div key={s.label} className={`rounded-2xl border border-[#39334D]/10 p-4 dark:border-white/10 ${s.bg}`}>
                      <p className="text-xs opacity-75">{s.label}</p>
                      <p className="font-mono-num mt-1 text-xl font-bold">{s.value}</p>
                    </div>
                  ))}
                </div>

                {/* Chart.js Visualizations */}
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                  <div className="rounded-3xl border border-[#39334D]/10 bg-white/85 p-6 dark:border-white/10 dark:bg-[#211E30]">
                    <h2 className="font-display text-base font-bold">Accuracy & Weekly Progress Graph</h2>
                    <div className="mt-4 h-64">
                      <Line
                        data={progressChartData}
                        options={{
                          responsive: true,
                          maintainAspectRatio: false,
                          plugins: { legend: { labels: { color: chartTextColor } } },
                          scales: {
                            y: { min: 0, max: 100, ticks: { color: chartTextColor }, grid: { color: chartGridColor } },
                            x: { ticks: { color: chartTextColor }, grid: { color: chartGridColor } },
                          },
                        }}
                      />
                    </div>
                  </div>

                  <div className="rounded-3xl border border-[#39334D]/10 bg-white/85 p-6 dark:border-white/10 dark:bg-[#211E30]">
                    <h2 className="font-display text-base font-bold">Topic-Wise Performance</h2>
                    <div className="mt-4 h-64">
                      <Bar
                        data={topicChartData}
                        options={{
                          responsive: true,
                          maintainAspectRatio: false,
                          plugins: { legend: { labels: { color: chartTextColor } } },
                          scales: {
                            y: { min: 0, max: 100, ticks: { color: chartTextColor }, grid: { color: chartGridColor } },
                            x: { ticks: { color: chartTextColor }, grid: { color: chartGridColor } },
                          },
                        }}
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
                  <div className="rounded-3xl border border-[#39334D]/10 bg-white/85 p-6 lg:col-span-7 dark:border-white/10 dark:bg-[#211E30]">
                    <h2 className="font-display text-base font-bold">Adaptive Difficulty Progression</h2>
                    <div className="mt-4 h-56">
                      <Line
                        data={difficultyChartData}
                        options={{
                          responsive: true,
                          maintainAspectRatio: false,
                          plugins: { legend: { labels: { color: chartTextColor } } },
                          scales: {
                            y: {
                              min: 1,
                              max: 3,
                              ticks: {
                                stepSize: 1,
                                color: chartTextColor,
                                callback: (v) => (v === 3 ? 'Hard' : v === 2 ? 'Medium' : 'Easy'),
                              },
                              grid: { color: chartGridColor },
                            },
                            x: { ticks: { color: chartTextColor }, grid: { color: chartGridColor } },
                          },
                        }}
                      />
                    </div>
                  </div>

                  {/* AI Weak Topic Detection */}
                  <div className="rounded-3xl border border-[#39334D]/10 bg-white/85 p-6 lg:col-span-5 dark:border-white/10 dark:bg-[#211E30]">
                    <h2 className="font-display text-base font-bold">AI Weak-Topic Detection</h2>
                    <p className="mt-1 text-xs opacity-75">
                      Topics below 65% mastery are flagged for targeted revision.
                    </p>
                    <div className="mt-4 space-y-2.5">
                      {dashboard.topicPerformance.length === 0 ? (
                        <p className="text-xs opacity-70">Complete your first quiz to populate topic diagnostics.</p>
                      ) : (
                        dashboard.topicPerformance.map((tp) => (
                          <div
                            key={`${tp.subject}-${tp.topic}`}
                            className="flex items-center justify-between rounded-2xl bg-[#FFF9EF] px-4 py-3 text-xs dark:bg-[#161421]"
                          >
                            <div>
                              <p className="font-semibold">{tp.topic}</p>
                              <p className="opacity-70">
                                {tp.subject} · {tp.is_weak_topic ? 'Needs Practice' : tp.mastery_level}
                              </p>
                            </div>
                            <span className="font-mono-num font-bold">{tp.avg_score_pct}%</span>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {tab === 'achievements' && (
              <div className="space-y-6">
                <div className="rounded-3xl border border-[#39334D]/10 bg-white/85 p-7 dark:border-white/10 dark:bg-[#211E30]">
                  <h1 className="font-display text-2xl font-bold">Achievement Badges & Milestone Certificates</h1>
                  <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-3">
                    {dashboard.achievements.map((ach) => (
                      <div
                        key={ach.id}
                        className={`flex flex-col justify-between rounded-2xl border p-5 ${
                          ach.earned
                            ? 'border-emerald-300 bg-[#DDF5E5]/60 dark:border-emerald-800 dark:bg-[#1D362A]'
                            : 'border-[#39334D]/10 bg-[#FFF9EF]/70 opacity-70 dark:border-white/10 dark:bg-[#161421]'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between text-xs font-semibold">
                            <span>{ach.is_certificate ? 'Certificate' : 'Badge'}</span>
                            <span className="font-mono-num">+{ach.xp_reward} XP</span>
                          </div>
                          <h3 className="font-display mt-2 text-base font-bold">{ach.title}</h3>
                          <p className="mt-1 text-xs opacity-75">{ach.description}</p>
                        </div>

                        <div className="mt-4 pt-3 border-t border-[#39334D]/10 dark:border-white/10">
                          {ach.earned ? (
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                                Earned
                              </span>
                              {ach.is_certificate === 1 && (
                                <button
                                  onClick={() =>
                                    setCertificateModal({ title: ach.title, awardedAt: ach.awarded_at })
                                  }
                                  className="text-xs font-semibold underline cursor-pointer"
                                >
                                  View Certificate
                                </button>
                              )}
                            </div>
                          ) : (
                            <span className="text-xs opacity-65">Locked milestone</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Leaderboard */}
                <div className="rounded-3xl border border-[#39334D]/10 bg-white/85 p-7 dark:border-white/10 dark:bg-[#211E30]">
                  <h2 className="font-display text-xl font-bold">Global Student Leaderboard</h2>
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-[#39334D]/10 text-xs text-[#39334D]/70 dark:border-white/10 dark:text-[#F4F0FA]/70">
                          <th className="py-2.5 pr-4">Rank</th>
                          <th className="py-2.5 pr-4">Scholar</th>
                          <th className="py-2.5 pr-4">Tier</th>
                          <th className="py-2.5 pr-4 text-right">Quizzes</th>
                          <th className="py-2.5 pr-4 text-right">Avg Accuracy</th>
                          <th className="py-2.5 text-right">XP</th>
                        </tr>
                      </thead>
                      <tbody>
                        {leaderboard.map((row, idx) => (
                          <tr
                            key={row.student_id}
                            className="border-b border-[#39334D]/6 dark:border-white/5"
                          >
                            <td className="font-mono-num py-3 pr-4 font-bold">#{idx + 1}</td>
                            <td className="py-3 pr-4 font-semibold">{row.name}</td>
                            <td className="py-3 pr-4 text-xs">{row.current_level_label}</td>
                            <td className="font-mono-num py-3 pr-4 text-right">{row.quizzes_count}</td>
                            <td className="font-mono-num py-3 pr-4 text-right">{row.avg_accuracy}%</td>
                            <td className="font-mono-num py-3 text-right font-bold">{row.xp}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}
          </>
        ) : null}

        {/* Certificate Modal */}
        {certificateModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-sm">
            <div className="w-full max-w-lg rounded-3xl border border-[#6B57A8]/30 bg-[#FFF9EF] p-8 text-center text-[#39334D] shadow-xl dark:bg-[#211E30] dark:text-[#F4F0FA]">
              <p className="text-xs font-semibold tracking-widest text-[#6B57A8] dark:text-[#CBBCE8]">
                LUMINALEARN OFFICIAL CERTIFICATE
              </p>
              <h2 className="font-display mt-3 text-3xl font-bold">Certificate of Achievement</h2>
              <p className="mt-4 text-xs opacity-75">Proudly awarded to</p>
              <p className="font-display mt-1 text-2xl font-bold">{dashboard?.student.name}</p>
              <p className="mt-3 text-sm">
                For achieving the <span className="font-bold">{certificateModal.title}</span> milestone.
              </p>
              <div className="mt-7 flex justify-center gap-3">
                <button
                  onClick={() => downloadCertificateSvg(certificateModal.title)}
                  className="inline-flex items-center gap-2 rounded-2xl bg-[#39334D] px-5 py-2.5 text-xs font-semibold text-[#FFF9EF] dark:bg-[#E9DDFB] dark:text-[#231E33] cursor-pointer"
                >
                  <Download className="h-4 w-4" />
                  <span>Download Certificate</span>
                </button>
                <button
                  onClick={() => setCertificateModal(null)}
                  className="rounded-2xl border border-[#39334D]/20 px-5 py-2.5 text-xs font-semibold dark:border-white/20 cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
