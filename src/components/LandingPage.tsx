import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Award,
  BarChart3,
  BookOpen,
  Brain,
  CheckCircle2,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  TrendingUp,
} from 'lucide-react';
import { apiRequest } from '../api';
import type { MLModelInfo } from '../types';

interface LandingPageProps {
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onOpenAuth: (mode: 'student-login' | 'student-register' | 'admin-login') => void;
}

export function LandingPage({ darkMode, onToggleDarkMode, onOpenAuth }: LandingPageProps) {
  const [mlInfo, setMlInfo] = useState<MLModelInfo | null>(null);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [howImgFailed, setHowImgFailed] = useState(false);

  useEffect(() => {
    apiRequest<MLModelInfo>('/api/ml/info')
      .then(setMlInfo)
      .catch(() => {});
  }, []);

  return (
    <div className="min-h-screen bg-[#FFF9EF] text-[#39334D] transition-colors duration-200 dark:bg-[#161421] dark:text-[#F4F0FA]">
      {/* Strict 3-Zone Top Bar */}
      <header className="mx-auto flex max-w-[1200px] items-center justify-between gap-8 px-6 py-5 border-b border-[#39334D]/10 dark:border-white/10">
        <a
          href="#top"
          className="font-display text-xl font-bold tracking-tight text-[#39334D] dark:text-[#F4F0FA] whitespace-nowrap shrink-0"
        >
          LuminaLearn
        </a>

        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#39334D]/75 dark:text-[#F4F0FA]/75">
          <a href="#features" className="hover:text-[#39334D] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
            Features
          </a>
          <a href="#how-it-works" className="hover:text-[#39334D] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
            How It Works
          </a>
          <a href="#adaptive-ml" className="hover:text-[#39334D] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
            Adaptive ML
          </a>
          <a href="#benefits" className="hover:text-[#39334D] dark:hover:text-white transition-colors whitespace-nowrap shrink-0">
            Benefits
          </a>
        </nav>

        <div className="flex items-center shrink-0">
          <button
            onClick={() => onOpenAuth('student-register')}
            className="rounded-xl bg-[#39334D] px-5 py-2.5 text-sm font-semibold text-[#FFF9EF] transition-transform duration-150 hover:-translate-y-0.5 hover:bg-[#2a253a] dark:bg-[#E9DDFB] dark:text-[#231E33] dark:hover:bg-[#dccbfa] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Get Started
          </button>
        </div>
      </header>

      <main id="top">
        {/* Hero Section */}
        <section className="mx-auto max-w-[1200px] px-6 pt-12 pb-16 lg:pt-16 lg:pb-20">
          <div className="mb-6 flex items-center justify-between">
            <p className="text-xs font-semibold tracking-wide text-[#5E547A] dark:text-[#CBBCE8]">
              Adaptive EdTech Platform · Random Forest Difficulty Engine · Interactive Analytics
            </p>
            <button
              onClick={onToggleDarkMode}
              aria-label="Toggle dark or light theme"
              className="inline-flex items-center gap-2 rounded-xl border border-[#39334D]/15 bg-white/70 px-3 py-1.5 text-xs font-medium text-[#39334D] transition-colors hover:bg-[#E9DDFB]/60 dark:border-white/15 dark:bg-[#231E33] dark:text-[#F4F0FA] dark:hover:bg-[#312A47] whitespace-nowrap shrink-0 cursor-pointer"
            >
              {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              <span>{darkMode ? 'Light Theme' : 'Dark Theme'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 items-stretch gap-10 lg:grid-cols-12">
            <div className="flex flex-col justify-center lg:col-span-6">
              <h1
                className="font-display font-bold tracking-tight text-[#39334D] dark:text-[#F4F0FA]"
                style={{ fontSize: 'clamp(2.35rem, 4.2vw, 3.75rem)', lineHeight: 1.08, textWrap: 'balance' }}
              >
                Learn Smarter. Grow Faster!
              </h1>

              <p className="mt-5 max-w-xl text-base leading-relaxed text-[#39334D]/80 dark:text-[#F4F0FA]/80 md:text-lg">
                LuminaLearn evaluates your quiz accuracy, response pace, and topic mastery with a trained Random Forest classifier to serve questions at the exact difficulty that builds lasting confidence.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  onClick={() => onOpenAuth('student-register')}
                  className="inline-flex items-center gap-2 rounded-2xl bg-[#39334D] px-6 py-3.5 text-sm font-semibold text-[#FFF9EF] shadow-sm transition-all duration-150 hover:-translate-y-0.5 hover:bg-[#2B263B] dark:bg-[#E9DDFB] dark:text-[#231E33] dark:hover:bg-[#dccbfa] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Get Started</span>
                  <ArrowRight className="h-4 w-4" />
                </button>

                <button
                  onClick={() => onOpenAuth('student-login')}
                  className="inline-flex items-center gap-2 rounded-2xl border border-[#39334D]/20 bg-[#DDEEFF] px-5 py-3.5 text-sm font-semibold text-[#39334D] transition-colors hover:bg-[#cbe3fc] dark:border-white/15 dark:bg-[#1E3148] dark:text-[#E8F2FF] dark:hover:bg-[#27405E] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <BookOpen className="h-4 w-4" />
                  <span>Student Login</span>
                </button>

                <button
                  onClick={() => onOpenAuth('admin-login')}
                  className="inline-flex items-center gap-2 rounded-2xl border border-[#39334D]/20 bg-[#E9DDFB] px-5 py-3.5 text-sm font-semibold text-[#39334D] transition-colors hover:bg-[#ddd0f7] dark:border-white/15 dark:bg-[#2E2547] dark:text-[#EFE8FC] dark:hover:bg-[#3A3059] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <ShieldCheck className="h-4 w-4" />
                  <span>Admin Login</span>
                </button>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="h-full overflow-hidden rounded-3xl border border-[#39334D]/10 bg-[#E9DDFB]/40 p-3 dark:border-white/10 dark:bg-[#231E33]">
                {!heroImgFailed ? (
                  <img
                    src="/src/assets/images/hero_adaptive_learning_1796559911839.jpg"
                    alt="Student studying with adaptive analytics charts and pastel learning tools"
                    referrerPolicy="no-referrer"
                    onError={() => setHeroImgFailed(true)}
                    className="h-full w-full min-h-[280px] rounded-2xl object-cover"
                  />
                ) : (
                  <div className="flex h-full min-h-[300px] flex-col items-center justify-center rounded-2xl bg-gradient-to-br from-[#E9DDFB] via-[#DDEEFF] to-[#DDF5E5] p-8 text-center dark:from-[#2E2547] dark:via-[#1E3148] dark:to-[#1D362A]">
                    <Brain className="mb-3 h-12 w-12 text-[#39334D] dark:text-[#F4F0FA]" />
                    <p className="font-display text-lg font-semibold">Adaptive Learning Workspace</p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 4-column quantitative proof strip below hero split */}
          <div className="mt-10 grid grid-cols-2 gap-4 md:grid-cols-4">
            <div className="rounded-2xl border border-[#39334D]/10 bg-[#DDF5E5]/70 p-5 dark:border-white/10 dark:bg-[#1D362A]">
              <p className="text-xs font-medium text-[#39334D]/70 dark:text-[#DDF5E5]/75">ML Validation Accuracy</p>
              <p className="font-mono-num mt-1 text-2xl font-bold">{mlInfo ? `${mlInfo.validationAccuracy}%` : '94.4%'}</p>
            </div>
            <div className="rounded-2xl border border-[#39334D]/10 bg-[#DDEEFF]/70 p-5 dark:border-white/10 dark:bg-[#1E3148]">
              <p className="text-xs font-medium text-[#39334D]/70 dark:text-[#DDEEFF]/75">Adaptive Difficulty Tiers</p>
              <p className="font-mono-num mt-1 text-2xl font-bold">3 Levels</p>
            </div>
            <div className="rounded-2xl border border-[#39334D]/10 bg-[#FFDDE8]/70 p-5 dark:border-white/10 dark:bg-[#3F2334]">
              <p className="text-xs font-medium text-[#39334D]/70 dark:text-[#FFDDE8]/75">Behavioral Features</p>
              <p className="font-mono-num mt-1 text-2xl font-bold">6 Signals</p>
            </div>
            <div className="rounded-2xl border border-[#39334D]/10 bg-[#FFE6D5]/70 p-5 dark:border-white/10 dark:bg-[#402B22]">
              <p className="text-xs font-medium text-[#39334D]/70 dark:text-[#FFE6D5]/75">Ensemble Trees</p>
              <p className="font-mono-num mt-1 text-2xl font-bold">{mlInfo ? `${mlInfo.nEstimators} CART` : '15 CART'}</p>
            </div>
          </div>
        </section>

        {/* Features Bento Grid */}
        <section id="features" className="mx-auto max-w-[1200px] px-6 py-14 border-t border-[#39334D]/10 dark:border-white/10">
          <div className="max-w-2xl">
            <p className="text-xs font-semibold text-[#645985] dark:text-[#CBBCE8]">Core Capabilities</p>
            <h2 className="font-display mt-2 text-3xl font-bold tracking-tight" style={{ textWrap: 'balance' }}>
              Designed for measurable mastery and joyful motivation
            </h2>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-5 md:grid-cols-3">
            <div className="rounded-3xl border border-[#39334D]/10 bg-[#E9DDFB]/65 p-7 md:col-span-2 dark:border-white/10 dark:bg-[#2E2547]">
              <div className="flex items-center justify-between text-xs font-semibold text-[#5B4D7A] dark:text-[#D5C7F2]">
                <span>01. Machine Learning Difficulty Engine</span>
                <span>Random Forest Classifier</span>
              </div>
              <h3 className="font-display mt-3 text-xl font-semibold">
                Questions adapt automatically after every single quiz
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-[#39334D]/80 dark:text-[#F4F0FA]/80">
                Instead of serving static question lists, our server-side Random Forest model evaluates your previous scores, correct/incorrect ratios, response speed, topic history, and prior difficulty to classify you as Beginner, Intermediate, or Advanced and unlock matching questions.
              </p>
            </div>

            <div className="rounded-3xl border border-[#39334D]/10 bg-[#FFDDE8]/65 p-7 dark:border-white/10 dark:bg-[#3F2334]">
              <p className="text-xs font-semibold text-[#7A3F57] dark:text-[#F8C6D8]">02. Sweet Rewards</p>
              <h3 className="font-display mt-3 text-xl font-semibold">
                Chocolate Shower Celebrations
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-[#39334D]/80 dark:text-[#F4F0FA]/80">
                Score an A or A+ to trigger animated falling chocolate bars, candies, confetti bursts, XP bonuses, and milestone certificates.
              </p>
            </div>

            <div className="rounded-3xl border border-[#39334D]/10 bg-[#DDF5E5]/65 p-7 dark:border-white/10 dark:bg-[#1D362A]">
              <p className="text-xs font-semibold text-[#2E6B47] dark:text-[#B9E9CA]">03. Targeted Practice</p>
              <h3 className="font-display mt-3 text-xl font-semibold">
                Weak-Topic & Smart Revision Mode
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-[#39334D]/80 dark:text-[#F4F0FA]/80">
                Automatically detects topics below 65% mastery and lets students retry previously missed questions with clear step-by-step explanations.
              </p>
            </div>

            <div className="rounded-3xl border border-[#39334D]/10 bg-[#DDEEFF]/65 p-7 md:col-span-2 dark:border-white/10 dark:bg-[#1E3148]">
              <div className="flex items-center justify-between text-xs font-semibold text-[#315B85] dark:text-[#B8D9FA]">
                <span>04. Educator Command Center</span>
                <span>AI Question Studio + CSV</span>
              </div>
              <h3 className="font-display mt-3 text-xl font-semibold">
                AI question drafting, CSV bulk import, and student risk analytics
              </h3>
              <p className="mt-2.5 text-sm leading-relaxed text-[#39334D]/80 dark:text-[#F4F0FA]/80">
                Administrators can generate draft questions for any topic and difficulty using Gemini AI, review and edit before publishing, import CSV question banks, monitor weekly participation charts, and award custom achievement certificates.
              </p>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="how-it-works" className="mx-auto max-w-[1200px] px-6 py-14 border-t border-[#39334D]/10 dark:border-white/10">
          <div className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <div className="overflow-hidden rounded-3xl border border-[#39334D]/10 bg-[#FFE6D5]/50 p-3 dark:border-white/10 dark:bg-[#231E33]">
                {!howImgFailed ? (
                  <img
                    src="/src/assets/images/how_it_works_ml_1796559910399.jpg"
                    alt="Stepping stone adaptive learning path with branching decision tree concepts"
                    referrerPolicy="no-referrer"
                    onError={() => setHowImgFailed(true)}
                    className="aspect-[4/3] w-full rounded-2xl object-cover"
                  />
                ) : (
                  <div className="flex aspect-[4/3] items-center justify-center rounded-2xl bg-[#FFE6D5] dark:bg-[#402B22]">
                    <TrendingUp className="h-12 w-12" />
                  </div>
                )}
              </div>
            </div>

            <div className="lg:col-span-7">
              <p className="text-xs font-semibold text-[#645985] dark:text-[#CBBCE8]">How It Works</p>
              <h2 className="font-display mt-2 text-3xl font-bold tracking-tight" style={{ textWrap: 'balance' }}>
                Four clear steps from first quiz to subject mastery
              </h2>

              <div className="mt-7 space-y-5">
                {[
                  {
                    step: '01. Choose Subject or Daily Adaptive Sprint',
                    desc: 'Pick Mathematics, Computer Science, or Science, or launch your Personalized Daily Quiz tailored to your history.',
                  },
                  {
                    step: '02. Capture Real-Time Performance Signals',
                    desc: 'As you answer questions, the platform records accuracy, response speed in seconds, and topic-level consistency.',
                  },
                  {
                    step: '03. Random Forest Classifies Your Tier',
                    desc: 'Our 15-tree ensemble predicts Beginner, Intermediate, or Advanced mastery and selects Easy, Medium, or Hard questions.',
                  },
                  {
                    step: '04. Celebrate Progress & Unlock Certificates',
                    desc: 'Earn grades A+ through E, trigger Chocolate Showers, track Chart.js growth graphs, and collect milestone badges.',
                  },
                ].map((item) => (
                  <div
                    key={item.step}
                    className="rounded-2xl border border-[#39334D]/10 bg-white/75 p-5 dark:border-white/10 dark:bg-[#211E30]"
                  >
                    <h3 className="font-display text-base font-semibold">{item.step}</h3>
                    <p className="mt-1 text-sm text-[#39334D]/75 dark:text-[#F4F0FA]/75">{item.desc}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Adaptive ML Breakdown & Benefits */}
        <section id="adaptive-ml" className="mx-auto max-w-[1200px] px-6 py-14 border-t border-[#39334D]/10 dark:border-white/10">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            <div className="rounded-3xl border border-[#39334D]/10 bg-white/80 p-8 lg:col-span-6 dark:border-white/10 dark:bg-[#211E30]">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#5E547A] dark:text-[#CBBCE8]">
                <BarChart3 className="h-4 w-4" />
                <span>Live Model Feature Weights</span>
              </div>
              <h3 className="font-display mt-2 text-2xl font-bold">Inside the Adaptive Classifier</h3>
              <p className="mt-2 text-sm text-[#39334D]/75 dark:text-[#F4F0FA]/75">
                Trained on {mlInfo?.trainingSamples ?? 360} student assessment profiles using Gini impurity CART trees.
              </p>

              <div className="mt-6 space-y-3.5">
                {Object.entries(
                  mlInfo?.featureImportances ?? {
                    prevQuizScorePct: 28.4,
                    topicPerformancePct: 24.1,
                    correctAnswersRatio: 20.5,
                    avgResponseTimeSec: 12.2,
                    prevDifficultyCode: 8.6,
                    incorrectAnswersRatio: 6.2,
                  }
                ).map(([feat, weight]) => (
                  <div key={feat}>
                    <div className="flex justify-between text-xs font-medium">
                      <span>{feat}</span>
                      <span className="font-mono-num font-semibold">{weight}%</span>
                    </div>
                    <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-[#39334D]/10 dark:bg-white/10">
                      <div
                        className="h-full rounded-full bg-[#6B57A8] dark:bg-[#BFA8F5]"
                        style={{ width: `${Math.min(100, weight * 2.2)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div id="benefits" className="flex flex-col justify-between rounded-3xl border border-[#39334D]/10 bg-[#FFE6D5]/55 p-8 lg:col-span-6 dark:border-white/10 dark:bg-[#352621]">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-[#7A4B31] dark:text-[#F7CBB2]">
                  <Sparkles className="h-4 w-4" />
                  <span>Benefits of Adaptive Learning</span>
                </div>
                <h3 className="font-display mt-2 text-2xl font-bold">
                  Why personalized pacing outperforms one-size-fits-all tests
                </h3>

                <ul className="mt-6 space-y-4 text-sm">
                  {[
                    'Prevents early frustration by reinforcing foundational concepts when scores dip below 60%.',
                    'Eliminates boredom by unlocking Hard analytical challenges as soon as mastery is proven.',
                    'Pinpoints exact weak topics so revision time focuses where it creates the biggest score lift.',
                    'Turns every milestone into tangible encouragement with streaks, XP levels, and Chocolate Showers.',
                  ].map((benefit) => (
                    <li key={benefit} className="flex items-start gap-3">
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#2E7D52] dark:text-[#8EE0B0]" />
                      <span className="leading-relaxed text-[#39334D]/85 dark:text-[#F4F0FA]/85">{benefit}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-8 flex flex-wrap items-center gap-3 pt-6 border-t border-[#39334D]/10 dark:border-white/10">
                <button
                  onClick={() => onOpenAuth('student-register')}
                  className="inline-flex items-center gap-2 rounded-2xl bg-[#39334D] px-5 py-3 text-sm font-semibold text-[#FFF9EF] hover:bg-[#2A253A] dark:bg-[#FFE6D5] dark:text-[#2A1D17] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Award className="h-4 w-4" />
                  <span>Create Student Account</span>
                </button>
                <button
                  onClick={() => onOpenAuth('admin-login')}
                  className="inline-flex items-center gap-2 rounded-2xl border border-[#39334D]/20 bg-white/80 px-5 py-3 text-sm font-semibold text-[#39334D] hover:bg-white dark:border-white/15 dark:bg-[#231E33] dark:text-[#F4F0FA] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Open Admin Console</span>
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[#39334D]/10 bg-[#FFF9EF] py-8 dark:border-white/10 dark:bg-[#161421]">
        <div className="mx-auto flex max-w-[1200px] flex-col items-center justify-between gap-4 px-6 text-xs text-[#39334D]/70 sm:flex-row dark:text-[#F4F0FA]/70">
          <p className="font-display text-sm font-semibold text-[#39334D] dark:text-[#F4F0FA]">
            LuminaLearn · Adaptive Quiz & Learning Platform
          </p>
          <div className="flex items-center gap-6">
            <button onClick={() => onOpenAuth('student-login')} className="hover:underline cursor-pointer">
              Student Portal
            </button>
            <button onClick={() => onOpenAuth('admin-login')} className="hover:underline cursor-pointer">
              Admin Portal
            </button>
            <span>Built with SQLite & Random Forest ML</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
