import { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  Brain,
  CheckCircle2,
  Clock,
  RotateCcw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { apiRequest } from '../api';
import { ChocolateShower } from './ChocolateShower';
import type { MLPrediction, QuizQuestionPublic, QuizSessionData, QuizSubmissionResult } from '../types';

interface QuizPlayerProps {
  token: string;
  session: QuizSessionData;
  onExit: () => void;
  onCompleted: () => void;
}

interface AnswerRecord {
  questionId: number;
  selectedOption: string;
  responseTimeSec: number;
}

export function QuizPlayer({ token, session, onExit, onCompleted }: QuizPlayerProps) {
  const [questions, setQuestions] = useState<QuizQuestionPublic[]>(session.questions);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [selectedOption, setSelectedOption] = useState<string>('');
  const [answers, setAnswers] = useState<AnswerRecord[]>([]);
  const [secondsLeft, setSecondsLeft] = useState(session.durationMinutes * 60);
  const [totalElapsed, setTotalElapsed] = useState(0);
  const [liveMl, setLiveMl] = useState<MLPrediction>(session.mlRecommendation);
  const [submitting, setSubmitting] = useState(false);
  const [adapting, setAdapting] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<QuizSubmissionResult | null>(null);
  const [trophyImgFailed, setTrophyImgFailed] = useState(false);

  const questionStartRef = useRef<number>(Date.now());
  const submittedRef = useRef(false);

  // Timer countdown
  useEffect(() => {
    if (result) return;
    const timer = setInterval(() => {
      setTotalElapsed((e) => e + 1);
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          if (!submittedRef.current) {
            void submitQuiz(answers);
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result]);

  const currentQuestion = questions[currentIndex];
  const progressPct = Math.round(((currentIndex + (result ? 1 : 0)) / questions.length) * 100);

  const formatClock = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const submitQuiz = async (finalAnswers: AnswerRecord[]) => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    setSubmitting(true);
    setError('');
    try {
      const payloadAnswers =
        finalAnswers.length > 0
          ? finalAnswers
          : questions.map((q) => ({ questionId: q.id, selectedOption: '', responseTimeSec: 15 }));

      const res = await apiRequest<{ result: QuizSubmissionResult }>('/api/student/quiz/submit', {
        method: 'POST',
        token,
        body: {
          mode: session.mode,
          quizId: session.quizId,
          subject: session.subject,
          topic: session.topic,
          timeTakenSec: Math.max(1, totalElapsed),
          answers: payloadAnswers,
        },
      });
      setResult(res.result);
      onCompleted();
    } catch (err) {
      submittedRef.current = false;
      setError(err instanceof Error ? err.message : 'Failed to submit quiz.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleNextOrSubmit = async () => {
    if (!selectedOption || !currentQuestion) return;

    const elapsedForQ = Math.max(1, (Date.now() - questionStartRef.current) / 1000);
    const updatedAnswers: AnswerRecord[] = [
      ...answers,
      {
        questionId: currentQuestion.id,
        selectedOption,
        responseTimeSec: Number(elapsedForQ.toFixed(1)),
      },
    ];
    setAnswers(updatedAnswers);
    setSelectedOption('');

    const isLast = currentIndex >= questions.length - 1;
    if (isLast) {
      await submitQuiz(updatedAnswers);
      return;
    }

    // In adaptive/daily mode, run live Random Forest adaptation before loading next question!
    if (session.mode === 'adaptive' || session.mode === 'daily') {
      setAdapting(true);
      try {
        const avgTime =
          updatedAnswers.reduce((s, a) => s + a.responseTimeSec, 0) / updatedAnswers.length;
        const answeredIds = questions.slice(0, currentIndex + 1).map((q) => q.id);
        const resp = await apiRequest<{ prediction: MLPrediction; adaptedQuestion: QuizQuestionPublic | null }>(
          '/api/student/quiz/next-adaptive',
          {
            method: 'POST',
            token,
            body: {
              answeredQuestionIds: answeredIds,
              correctSoFar: Math.round(updatedAnswers.length * 0.7), // estimated pace signal; true scoring runs server-side on submit
              totalSoFar: updatedAnswers.length,
              avgTimeSoFar: avgTime,
              currentDifficulty: currentQuestion.difficulty,
              subject: session.subject,
              topic: session.topic,
            },
          }
        );
        setLiveMl(resp.prediction);
        if (resp.adaptedQuestion && !questions.some((q) => q.id === resp.adaptedQuestion!.id)) {
          const nextQuestions = [...questions];
          nextQuestions[currentIndex + 1] = resp.adaptedQuestion;
          setQuestions(nextQuestions);
        }
      } catch {
        // Keep pre-selected next question smoothly if adaptation check skips
      } finally {
        setAdapting(false);
      }
    }

    questionStartRef.current = Date.now();
    setCurrentIndex((i) => i + 1);
  };

  if (result) {
    const sweetMessage =
      result.grade === 'A+'
        ? "Wow! You're a Chocolate Champion! 🍫"
        : result.grade === 'A'
        ? 'Brilliant Performance! Keep Shining! 🌟'
        : result.grade === 'B' || result.grade === 'C'
        ? 'You did it! Learning looks good on you! 💖'
        : 'Every expert was once a beginner — keep going! ✨';

    return (
      <div className="mx-auto max-w-[1000px] space-y-6 pb-12">
        <ChocolateShower tier={result.celebrationTier} grade={result.grade} active={true} />

        {/* Celebration Result Card */}
        <div
          className={`rounded-3xl border border-[#39334D]/12 p-8 dark:border-white/15 ${
            result.celebrationTier === 'chocolate'
              ? 'bg-gradient-to-br from-[#FFE6D5] via-[#FFDDE8] to-[#E9DDFB] dark:from-[#3A2721] dark:via-[#3B2130] dark:to-[#2C2344]'
              : result.celebrationTier === 'stars'
              ? 'bg-gradient-to-br from-[#DDEEFF] via-[#DDF5E5] to-[#FFF9EF] dark:from-[#1E3148] dark:via-[#1D362A] dark:to-[#211E30]'
              : 'bg-gradient-to-br from-[#E9DDFB] to-[#FFF9EF] dark:from-[#2E2547] dark:to-[#211E30]'
          }`}
        >
          <div className="grid grid-cols-1 items-center gap-8 md:grid-cols-12">
            <div className="md:col-span-8">
              <p className="text-xs font-semibold text-[#5E547A] dark:text-[#D5C7F2]">
                Quiz Complete · {session.subject} · {session.topic}
              </p>
              <h2 className="font-display mt-2 text-3xl font-bold tracking-tight">{sweetMessage}</h2>
              <p className="mt-2 text-sm text-[#39334D]/80 dark:text-[#F4F0FA]/80">
                Grade <span className="font-bold">{result.grade}</span> — {result.remark} You earned{' '}
                <span className="font-mono-num font-bold">+{result.earnedXp} XP</span> and reached Level{' '}
                <span className="font-mono-num font-bold">{result.newLevel}</span>.
              </p>

              <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="rounded-2xl bg-white/75 p-3.5 dark:bg-black/25">
                  <p className="text-[11px] font-medium opacity-75">Accuracy</p>
                  <p className="font-mono-num mt-0.5 text-xl font-bold">{result.accuracyPct}%</p>
                </div>
                <div className="rounded-2xl bg-white/75 p-3.5 dark:bg-black/25">
                  <p className="text-[11px] font-medium opacity-75">Total Score</p>
                  <p className="font-mono-num mt-0.5 text-xl font-bold">
                    {result.score}/{result.maxScore}
                  </p>
                </div>
                <div className="rounded-2xl bg-white/75 p-3.5 dark:bg-black/25">
                  <p className="text-[11px] font-medium opacity-75">Correct / Wrong</p>
                  <p className="font-mono-num mt-0.5 text-xl font-bold">
                    {result.correctCount} / {result.incorrectCount}
                  </p>
                </div>
                <div className="rounded-2xl bg-white/75 p-3.5 dark:bg-black/25">
                  <p className="text-[11px] font-medium opacity-75">Time Taken</p>
                  <p className="font-mono-num mt-0.5 text-xl font-bold">{formatClock(result.timeTakenSec)}</p>
                </div>
              </div>
            </div>

            <div className="flex flex-col items-center justify-center md:col-span-4">
              {!trophyImgFailed ? (
                <img
                  src="/src/assets/images/celebration_chocolate_trophy_1796559910973.jpg"
                  alt="Golden star trophy with chocolate squares and pastel ribbons"
                  referrerPolicy="no-referrer"
                  onError={() => setTrophyImgFailed(true)}
                  className="h-44 w-44 rounded-3xl border border-[#39334D]/10 object-cover shadow-md"
                />
              ) : (
                <div className="flex h-44 w-44 items-center justify-center rounded-3xl bg-white/70 dark:bg-black/25">
                  <Award className="h-16 w-16 text-amber-500" />
                </div>
              )}
              <p className="mt-3 text-xs font-semibold">
                Grade {result.grade} · {result.performanceLevel} Tier
              </p>
            </div>
          </div>
        </div>

        {/* ML Adaptive Update Card */}
        <div className="rounded-3xl border border-[#39334D]/10 bg-white/85 p-6 dark:border-white/10 dark:bg-[#211E30]">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2.5">
              <Brain className="h-5 w-5 text-[#6B57A8] dark:text-[#CBBCE8]" />
              <div>
                <h3 className="font-display text-lg font-semibold">Random Forest Difficulty Adaptation</h3>
                <p className="text-xs text-[#39334D]/75 dark:text-[#F4F0FA]/75">{result.mlPrediction.reasoning}</p>
              </div>
            </div>
            <div className="text-right">
              <p className="text-xs font-medium opacity-70">Next Recommended Difficulty</p>
              <p className="font-display text-lg font-bold text-[#6B57A8] dark:text-[#CBBCE8]">
                {result.recommendedDifficulty} ({result.mlPrediction.confidence}% confidence)
              </p>
            </div>
          </div>

          <div className="mt-4 grid grid-cols-3 gap-3">
            {(['Beginner', 'Intermediate', 'Advanced'] as const).map((lvl) => {
              const prob = Math.round(result.mlPrediction.probabilities[lvl] * 100);
              return (
                <div key={lvl} className="rounded-2xl bg-[#FFF9EF] p-3 dark:bg-[#161421]">
                  <div className="flex justify-between text-xs font-medium">
                    <span>{lvl}</span>
                    <span className="font-mono-num">{prob}%</span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-[#39334D]/10 dark:bg-white/10">
                    <div className="h-full rounded-full bg-[#6B57A8] dark:bg-[#BFA8F5]" style={{ width: `${prob}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Newly Awarded Badges */}
        {result.newlyAwardedBadges.length > 0 && (
          <div className="rounded-3xl border border-[#39334D]/10 bg-[#DDF5E5]/70 p-6 dark:border-white/10 dark:bg-[#1D362A]">
            <h3 className="font-display text-lg font-semibold flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-emerald-700 dark:text-emerald-300" />
              <span>New Achievements Unlocked!</span>
            </h3>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {result.newlyAwardedBadges.map((b) => (
                <div key={b.id} className="rounded-2xl bg-white/80 p-4 dark:bg-black/25">
                  <p className="font-semibold text-sm">{b.title}</p>
                  <p className="mt-0.5 text-xs opacity-75">{b.description}</p>
                  <p className="font-mono-num mt-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                    +{b.xp_reward} Bonus XP
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Answer Review & Explanations */}
        <div className="rounded-3xl border border-[#39334D]/10 bg-white/85 p-6 dark:border-white/10 dark:bg-[#211E30]">
          <h3 className="font-display text-lg font-semibold">Question Review & Explanations</h3>
          <div className="mt-4 space-y-4">
            {result.review.map((item, idx) => (
              <div
                key={item.questionId}
                className="rounded-2xl border border-[#39334D]/10 bg-[#FFF9EF]/70 p-5 dark:border-white/10 dark:bg-[#161421]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#39334D]/70 dark:text-[#F4F0FA]/70">
                  <span>
                    Question {idx + 1} · {item.topic} · {item.difficulty}
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold">
                    {item.isCorrect ? (
                      <>
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                        <span className="text-emerald-700 dark:text-emerald-300">Correct (+{item.marks} marks)</span>
                      </>
                    ) : (
                      <>
                        <XCircle className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
                        <span className="text-rose-700 dark:text-rose-300">Incorrect (Selected {item.selectedOption || 'None'})</span>
                      </>
                    )}
                  </span>
                </div>

                <p className="mt-2 font-medium text-sm">{item.questionText}</p>
                <p className="mt-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                  Correct Answer: {item.correctOption} — {item.options[item.correctOption]}
                </p>
                {item.explanation && (
                  <p className="mt-1.5 text-xs leading-relaxed text-[#39334D]/80 dark:text-[#F4F0FA]/80">
                    Explanation: {item.explanation}
                  </p>
                )}
              </div>
            ))}
          </div>

          <div className="mt-6 flex justify-end gap-3">
            <button
              onClick={onExit}
              className="inline-flex items-center gap-2 rounded-2xl bg-[#39334D] px-6 py-3 text-sm font-semibold text-[#FFF9EF] hover:bg-[#2A253A] dark:bg-[#E9DDFB] dark:text-[#231E33] cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
              <span>Return to Dashboard</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[820px] space-y-6 pb-10">
      {/* Top Quiz Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-[#39334D]/10 bg-white/85 px-6 py-4 dark:border-white/10 dark:bg-[#211E30]">
        <div>
          <p className="text-xs font-medium text-[#39334D]/70 dark:text-[#F4F0FA]/70">
            {session.subject} · {session.topic} · {liveMl.level} Tier
          </p>
          <p className="font-display text-lg font-bold">
            Question {currentIndex + 1} of {questions.length}
          </p>
        </div>

        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1.5 rounded-xl bg-[#FFE6D5] px-3.5 py-2 text-xs font-semibold text-[#5C3118] dark:bg-[#402B22] dark:text-[#FFD6BD]">
            <Clock className="h-4 w-4" />
            <span className="font-mono-num">{formatClock(secondsLeft)}</span>
          </div>
          <button
            onClick={onExit}
            className="text-xs font-semibold text-[#39334D]/70 hover:text-[#39334D] dark:text-[#F4F0FA]/70 dark:hover:text-white cursor-pointer"
          >
            Exit Quiz
          </button>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#39334D]/10 dark:bg-white/10">
        <div
          className="h-full rounded-full bg-[#6B57A8] transition-all duration-200 dark:bg-[#BFA8F5]"
          style={{ width: `${progressPct}%` }}
        />
      </div>

      {error && (
        <div className="rounded-2xl bg-[#FFDDE8] px-4 py-3 text-xs font-semibold text-rose-900 dark:bg-rose-950/60 dark:text-rose-200">
          {error}
        </div>
      )}

      {/* Question Card */}
      {currentQuestion && (
        <div className="rounded-3xl border border-[#39334D]/10 bg-white/90 p-7 dark:border-white/10 dark:bg-[#211E30]">
          <div className="flex items-center justify-between text-xs font-medium text-[#39334D]/70 dark:text-[#F4F0FA]/70">
            <span>
              Topic: {currentQuestion.topic} · Difficulty: {currentQuestion.difficulty}
            </span>
            <span className="font-mono-num font-semibold">{currentQuestion.marks} marks</span>
          </div>

          <h2 className="font-display mt-4 text-xl font-semibold leading-snug md:text-2xl">
            {currentQuestion.question_text}
          </h2>

          <div className="mt-6 space-y-3">
            {(['A', 'B', 'C', 'D'] as const).map((letter) => {
              const optText =
                letter === 'A'
                  ? currentQuestion.option_a
                  : letter === 'B'
                  ? currentQuestion.option_b
                  : letter === 'C'
                  ? currentQuestion.option_c
                  : currentQuestion.option_d;
              const isSelected = selectedOption === letter;
              return (
                <button
                  key={letter}
                  type="button"
                  onClick={() => setSelectedOption(letter)}
                  className={`flex w-full items-center gap-4 rounded-2xl border p-4 text-left transition-all duration-150 cursor-pointer ${
                    isSelected
                      ? 'border-[#6B57A8] bg-[#E9DDFB]/75 shadow-sm dark:border-[#BFA8F5] dark:bg-[#2E2547]'
                      : 'border-[#39334D]/12 bg-[#FFF9EF]/60 hover:bg-[#DDEEFF]/50 dark:border-white/10 dark:bg-[#161421] dark:hover:bg-[#1E3148]'
                  }`}
                >
                  <span
                    className={`font-mono-num flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-xs font-bold ${
                      isSelected
                        ? 'bg-[#39334D] text-white dark:bg-[#E9DDFB] dark:text-[#231E33]'
                        : 'bg-[#39334D]/10 text-[#39334D] dark:bg-white/10 dark:text-white'
                    }`}
                  >
                    {letter}
                  </span>
                  <span className="text-sm font-medium">{optText}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-7 flex items-center justify-between pt-4 border-t border-[#39334D]/10 dark:border-white/10">
            <p className="text-xs text-[#39334D]/65 dark:text-[#F4F0FA]/65">
              {adapting ? 'Adjusting next question difficulty...' : `ML Target Difficulty: ${liveMl.recommendedDifficulty}`}
            </p>
            <button
              type="button"
              disabled={!selectedOption || submitting || adapting}
              onClick={handleNextOrSubmit}
              className="inline-flex items-center gap-2 rounded-2xl bg-[#39334D] px-6 py-3 text-sm font-semibold text-[#FFF9EF] transition-colors hover:bg-[#2A253A] disabled:opacity-45 dark:bg-[#E9DDFB] dark:text-[#231E33] cursor-pointer"
            >
              <span>
                {submitting
                  ? 'Grading...'
                  : currentIndex >= questions.length - 1
                  ? 'Submit Quiz'
                  : 'Next Question'}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
