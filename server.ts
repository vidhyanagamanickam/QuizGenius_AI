import 'dotenv/config';
import express, { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI, Type } from '@google/genai';
import { db, initializeDatabase, hashPassword, verifyPassword } from './server/db.ts';
import {
  getRandomForestModel,
  trainAndSaveRandomForest,
  predictAdaptiveDifficulty,
  difficultyToCode,
  type DifficultyLevel,
  type StudentPerformanceFeatures,
} from './server/ml/randomForest.ts';

initializeDatabase();
getRandomForestModel();

const app = express();
app.use(express.json({ limit: '2mb' }));

const PORT = 3000;

interface AuthContext {
  userId: number;
  role: 'student' | 'admin';
  name: string;
  email: string;
  studentId?: number;
  adminId?: number;
}

interface AuthedRequest extends Request {
  auth?: AuthContext;
}

function getGradeInfo(pct: number): { grade: string; remark: string; celebrationTier: 'chocolate' | 'stars' | 'encourage' } {
  if (pct >= 90) return { grade: 'A+', remark: 'Outstanding!', celebrationTier: 'chocolate' };
  if (pct >= 80) return { grade: 'A', remark: 'Excellent!', celebrationTier: 'chocolate' };
  if (pct >= 70) return { grade: 'B', remark: 'Great Job!', celebrationTier: 'stars' };
  if (pct >= 60) return { grade: 'C', remark: 'Good Effort!', celebrationTier: 'stars' };
  if (pct >= 40) return { grade: 'D', remark: 'Keep Practicing!', celebrationTier: 'encourage' };
  return { grade: 'E', remark: 'Never Give Up!', celebrationTier: 'encourage' };
}

function createSessionToken(userId: number, role: 'student' | 'admin'): string {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 1000 * 60 * 60 * 24 * 7).toISOString();
  db.prepare(`INSERT INTO Sessions (token, user_id, role, expires_at) VALUES (?, ?, ?, ?)`).run(
    token,
    userId,
    role,
    expiresAt
  );
  return token;
}

function resolveAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    res.status(401).json({ error: 'Invalid authentication token.' });
    return;
  }

  const session = db
    .prepare(
      `SELECT s.token, s.user_id, s.role, s.expires_at, u.name, u.email
       FROM Sessions s
       JOIN Users u ON u.id = s.user_id
       WHERE s.token = ?`
    )
    .get(token) as
    | { token: string; user_id: number; role: 'student' | 'admin'; expires_at: string; name: string; email: string }
    | undefined;

  if (!session || new Date(session.expires_at).getTime() < Date.now()) {
    if (session) {
      db.prepare(`DELETE FROM Sessions WHERE token = ?`).run(token);
    }
    res.status(401).json({ error: 'Session expired. Please sign in again.' });
    return;
  }

  const ctx: AuthContext = {
    userId: session.user_id,
    role: session.role,
    name: session.name,
    email: session.email,
  };

  if (session.role === 'student') {
    const stu = db.prepare(`SELECT id FROM Students WHERE user_id = ?`).get(session.user_id) as { id: number } | undefined;
    if (!stu) {
      res.status(403).json({ error: 'Student profile not found.' });
      return;
    }
    ctx.studentId = stu.id;
  } else if (session.role === 'admin') {
    const adm = db.prepare(`SELECT id FROM Admins WHERE user_id = ?`).get(session.user_id) as { id: number } | undefined;
    ctx.adminId = adm?.id;
  }

  req.auth = ctx;
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  resolveAuth(req, res, () => {
    if (req.auth?.role !== 'admin') {
      res.status(403).json({ error: 'Administrator access required.' });
      return;
    }
    next();
  });
}

function requireStudent(req: AuthedRequest, res: Response, next: NextFunction) {
  resolveAuth(req, res, () => {
    if (req.auth?.role !== 'student' || !req.auth.studentId) {
      res.status(403).json({ error: 'Student account access required.' });
      return;
    }
    next();
  });
}

function extractStudentFeatures(studentId: number, topic?: string): StudentPerformanceFeatures {
  const recentAttempts = db
    .prepare(
      `SELECT accuracy_pct, correct_count, incorrect_count, total_questions, recommended_difficulty, time_taken_sec
       FROM Quiz_Attempts
       WHERE student_id = ?
       ORDER BY id DESC
       LIMIT 5`
    )
    .all(studentId) as Array<{
    accuracy_pct: number;
    correct_count: number;
    incorrect_count: number;
    total_questions: number;
    recommended_difficulty: string;
    time_taken_sec: number;
  }>;

  if (recentAttempts.length === 0) {
    return {
      prevQuizScorePct: 50,
      correctAnswersRatio: 0.5,
      incorrectAnswersRatio: 0.5,
      avgResponseTimeSec: 20,
      topicPerformancePct: 50,
      prevDifficultyCode: 1,
    };
  }

  const latest = recentAttempts[0];
  const avgScore =
    recentAttempts.reduce((acc, a) => acc + a.accuracy_pct, 0) / recentAttempts.length;
  const totalQ = recentAttempts.reduce((acc, a) => acc + a.total_questions, 0) || 1;
  const totalCorrect = recentAttempts.reduce((acc, a) => acc + a.correct_count, 0);
  const totalTime = recentAttempts.reduce((acc, a) => acc + a.time_taken_sec, 0);

  let topicPerf = avgScore;
  if (topic) {
    const perfRow = db
      .prepare(`SELECT avg_score_pct FROM Performance WHERE student_id = ? AND topic = ?`)
      .get(studentId, topic) as { avg_score_pct: number } | undefined;
    if (perfRow) {
      topicPerf = perfRow.avg_score_pct;
    }
  }

  return {
    prevQuizScorePct: Number(avgScore.toFixed(2)),
    correctAnswersRatio: Number((totalCorrect / totalQ).toFixed(4)),
    incorrectAnswersRatio: Number((1 - totalCorrect / totalQ).toFixed(4)),
    avgResponseTimeSec: Number((totalTime / totalQ).toFixed(2)),
    topicPerformancePct: Number(topicPerf.toFixed(2)),
    prevDifficultyCode: difficultyToCode(latest.recommended_difficulty),
  };
}

function timingSafeStringMatch(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// ======================= AUTH ROUTES =======================

app.get('/api/auth/admin-status', (_req, res) => {
  const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
  const hasEnvPasscode = envPasscode.length > 0;
  const adminRow = db.prepare(`SELECT COUNT(*) as c FROM Users WHERE role = 'admin'`).get() as { c: number };
  const hasClaimedAdmin = adminRow.c > 0;
  res.json({
    configured: hasEnvPasscode || hasClaimedAdmin,
    hasEnvPasscode,
    hasClaimedAdmin,
  });
});

app.post('/api/auth/admin-setup', (req, res) => {
  const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
  if (envPasscode.length > 0) {
    res.status(403).json({ error: 'Admin passcode is configured via environment settings.' });
    return;
  }
  const existing = db.prepare(`SELECT COUNT(*) as c FROM Users WHERE role = 'admin'`).get() as { c: number };
  if (existing.c > 0) {
    res.status(403).json({ error: 'An administrator account has already been claimed.' });
    return;
  }

  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (name.length < 2 || !email.includes('@') || password.length < 6) {
    res.status(400).json({ error: 'Provide a valid name, email, and password (at least 6 characters).' });
    return;
  }

  const dup = db.prepare(`SELECT id FROM Users WHERE email = ?`).get(email);
  if (dup) {
    res.status(409).json({ error: 'Email is already registered.' });
    return;
  }

  const pwHash = hashPassword(password);
  const createTx = db.transaction(() => {
    const uRes = db
      .prepare(`INSERT INTO Users (name, email, password_hash, role, is_sample) VALUES (?, ?, ?, 'admin', 0)`)
      .run(name, email, pwHash);
    const userId = Number(uRes.lastInsertRowid);
    db.prepare(`INSERT INTO Admins (user_id, department, title) VALUES (?, 'Academic Intelligence', 'Lead Administrator')`).run(
      userId
    );
    return userId;
  });

  const userId = createTx();
  const token = createSessionToken(userId, 'admin');
  res.json({
    token,
    user: { id: userId, name, email, role: 'admin' },
  });
});

app.post('/api/auth/admin-login', (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!password) {
    res.status(400).json({ error: 'Password or passcode is required.' });
    return;
  }

  const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
  if (envPasscode.length > 0 && timingSafeStringMatch(password, envPasscode)) {
    // Environment passcode verified; attach to primary admin row or create one
    let adminUser = db
      .prepare(`SELECT id, name, email FROM Users WHERE role = 'admin' ORDER BY id ASC LIMIT 1`)
      .get() as { id: number; name: string; email: string } | undefined;

    if (!adminUser) {
      const targetEmail = email && email.includes('@') ? email : 'admin@luminalearn.edu';
      const uRes = db
        .prepare(`INSERT INTO Users (name, email, password_hash, role, is_sample) VALUES (?, ?, '', 'admin', 0)`)
        .run('Platform Admin', targetEmail);
      const userId = Number(uRes.lastInsertRowid);
      db.prepare(`INSERT INTO Admins (user_id) VALUES (?)`).run(userId);
      adminUser = { id: userId, name: 'Platform Admin', email: targetEmail };
    }

    const token = createSessionToken(adminUser.id, 'admin');
    res.json({
      token,
      user: { id: adminUser.id, name: adminUser.name, email: adminUser.email, role: 'admin' },
    });
    return;
  }

  if (!email) {
    res.status(400).json({ error: 'Administrator email and password are required.' });
    return;
  }

  const adminUser = db
    .prepare(`SELECT id, name, email, password_hash FROM Users WHERE email = ? AND role = 'admin'`)
    .get(email) as { id: number; name: string; email: string; password_hash: string } | undefined;

  if (!adminUser || !verifyPassword(password, adminUser.password_hash)) {
    res.status(401).json({ error: 'Invalid administrator credentials.' });
    return;
  }

  const token = createSessionToken(adminUser.id, 'admin');
  res.json({
    token,
    user: { id: adminUser.id, name: adminUser.name, email: adminUser.email, role: 'admin' },
  });
});

app.post('/api/auth/register', (req, res) => {
  const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (name.length < 2) {
    res.status(400).json({ error: 'Please enter your full name.' });
    return;
  }
  if (!email.includes('@') || email.length < 5) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }

  const existing = db.prepare(`SELECT id FROM Users WHERE email = ?`).get(email);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const pwHash = hashPassword(password);
  const createTx = db.transaction(() => {
    const uRes = db
      .prepare(`INSERT INTO Users (name, email, password_hash, role, is_sample) VALUES (?, ?, ?, 'student', 0)`)
      .run(name, email, pwHash);
    const userId = Number(uRes.lastInsertRowid);
    db.prepare(`INSERT INTO Students (user_id, xp, level, streak_days, daily_goal) VALUES (?, 50, 1, 1, 2)`).run(
      userId
    );
    return userId;
  });

  const userId = createTx();
  const token = createSessionToken(userId, 'student');
  res.json({
    token,
    user: { id: userId, name, email, role: 'student' },
  });
});

app.post('/api/auth/login', (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const user = db
    .prepare(`SELECT id, name, email, password_hash, role, is_sample FROM Users WHERE email = ? AND role = 'student'`)
    .get(email) as
    | { id: number; name: string; email: string; password_hash: string; role: string; is_sample: number }
    | undefined;

  if (!user || user.is_sample === 1 || !verifyPassword(password, user.password_hash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const token = createSessionToken(user.id, 'student');
  res.json({
    token,
    user: { id: user.id, name: user.name, email: user.email, role: 'student' },
  });
});

// Quick Sandbox Student Session (creates an isolated, non-privileged student guest profile)
app.post('/api/auth/guest-student', (req, res) => {
  const suffix = crypto.randomBytes(3).toString('hex');
  const displayName =
    typeof req.body?.name === 'string' && req.body.name.trim().length >= 2
      ? req.body.name.trim()
      : `Explorer ${suffix.toUpperCase()}`;
  const email = `guest.${suffix}@student.luminalearn.edu`;

  const createTx = db.transaction(() => {
    const uRes = db
      .prepare(`INSERT INTO Users (name, email, password_hash, role, is_sample) VALUES (?, ?, '', 'student', 1)`)
      .run(displayName, email);
    const userId = Number(uRes.lastInsertRowid);
    db.prepare(`INSERT INTO Students (user_id, xp, level, streak_days, daily_goal) VALUES (?, 100, 1, 1, 2)`).run(
      userId
    );
    return userId;
  });

  const userId = createTx();
  const token = createSessionToken(userId, 'student');
  res.json({
    token,
    user: { id: userId, name: displayName, email, role: 'student' },
  });
});

app.get('/api/auth/me', resolveAuth, (req: AuthedRequest, res) => {
  res.json({ user: req.auth });
});

app.post('/api/auth/logout', (req, res) => {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    db.prepare(`DELETE FROM Sessions WHERE token = ?`).run(token);
  }
  res.json({ ok: true });
});

// ======================= PUBLIC CATALOG & ML INFO =======================

app.get('/api/subjects', (_req, res) => {
  const rows = db
    .prepare(
      `SELECT subject, topic, difficulty, COUNT(*) as count
       FROM Questions
       WHERE status = 'published'
       GROUP BY subject, topic, difficulty
       ORDER BY subject, topic`
    )
    .all() as Array<{ subject: string; topic: string; difficulty: string; count: number }>;

  const subjectMap: Record<
    string,
    { subject: string; totalQuestions: number; topics: Record<string, { topic: string; count: number; difficulties: Record<string, number> }> }
  > = {};

  for (const r of rows) {
    if (!subjectMap[r.subject]) {
      subjectMap[r.subject] = { subject: r.subject, totalQuestions: 0, topics: {} };
    }
    subjectMap[r.subject].totalQuestions += r.count;
    if (!subjectMap[r.subject].topics[r.topic]) {
      subjectMap[r.subject].topics[r.topic] = {
        topic: r.topic,
        count: 0,
        difficulties: { Easy: 0, Medium: 0, Hard: 0 },
      };
    }
    subjectMap[r.subject].topics[r.topic].count += r.count;
    subjectMap[r.subject].topics[r.topic].difficulties[r.difficulty] = r.count;
  }

  const subjects = Object.values(subjectMap).map((s) => ({
    subject: s.subject,
    totalQuestions: s.totalQuestions,
    topics: Object.values(s.topics),
  }));

  res.json({ subjects });
});

app.get('/api/ml/info', (_req, res) => {
  const model = getRandomForestModel();
  res.json({
    algorithm: model.algorithm,
    version: model.version,
    trainedAt: model.trainedAt,
    nEstimators: model.nEstimators,
    maxDepth: model.maxDepth,
    trainingSamples: model.trainingSamples,
    validationAccuracy: model.validationAccuracy,
    featureNames: model.featureNames,
    featureImportances: model.featureImportances,
  });
});

app.get('/api/announcements', (_req, res) => {
  const rows = db
    .prepare(`SELECT id, title, message, priority, created_at FROM Announcements ORDER BY id DESC LIMIT 6`)
    .all();
  res.json({ announcements: rows });
});

app.get('/api/leaderboard', (_req, res) => {
  const rows = db
    .prepare(
      `SELECT u.name, s.id as student_id, s.xp, s.level, s.streak_days, s.current_level_label,
              COUNT(qa.id) as quizzes_count,
              COALESCE(ROUND(AVG(qa.accuracy_pct), 1), 0) as avg_accuracy,
              COALESCE(MAX(qa.accuracy_pct), 0) as best_accuracy
       FROM Students s
       JOIN Users u ON u.id = s.user_id
       LEFT JOIN Quiz_Attempts qa ON qa.student_id = s.id
       GROUP BY s.id
       ORDER BY s.xp DESC, avg_accuracy DESC
       LIMIT 10`
    )
    .all();
  res.json({ leaderboard: rows });
});

// ======================= STUDENT ROUTES =======================

app.get('/api/student/dashboard', requireStudent, (req: AuthedRequest, res) => {
  const studentId = req.auth!.studentId!;
  const student = db
    .prepare(
      `SELECT s.*, u.name, u.email
       FROM Students s
       JOIN Users u ON u.id = s.user_id
       WHERE s.id = ?`
    )
    .get(studentId) as {
    id: number;
    user_id: number;
    name: string;
    email: string;
    xp: number;
    level: number;
    streak_days: number;
    daily_goal: number;
    last_active_date: string;
    current_level_label: string;
    unlocked_difficulty: string;
  };

  const attempts = db
    .prepare(
      `SELECT id, subject, topic, mode, total_questions, correct_count, incorrect_count, score, max_score,
              accuracy_pct, grade, performance_level, recommended_difficulty, time_taken_sec, created_at
       FROM Quiz_Attempts
       WHERE student_id = ?
       ORDER BY id DESC
       LIMIT 20`
    )
    .all(studentId) as Array<{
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
    performance_level: string;
    recommended_difficulty: string;
    time_taken_sec: number;
    created_at: string;
  }>;

  const topicPerformance = db
    .prepare(
      `SELECT subject, topic, attempts_count, total_answered, correct_count, avg_score_pct, avg_response_time_sec, mastery_level, is_weak_topic
       FROM Performance
       WHERE student_id = ?
       ORDER BY avg_score_pct ASC`
    )
    .all(studentId) as Array<{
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

  const todayQuizzes = db
    .prepare(
      `SELECT COUNT(*) as c FROM Quiz_Attempts WHERE student_id = ? AND date(created_at) = date('now')`
    )
    .get(studentId) as { c: number };

  const incorrectCount = db
    .prepare(
      `SELECT COUNT(DISTINCT sa.question_id) as c
       FROM Student_Answers sa
       JOIN Quiz_Attempts qa ON qa.id = sa.attempt_id
       WHERE qa.student_id = ? AND sa.is_correct = 0`
    )
    .get(studentId) as { c: number };

  const achievements = db
    .prepare(
      `SELECT a.*, sb.awarded_at, sb.awarded_by,
              CASE WHEN sb.id IS NOT NULL THEN 1 ELSE 0 END as earned
       FROM Achievements a
       LEFT JOIN Student_Badges sb ON sb.achievement_id = a.id AND sb.student_id = ?
       ORDER BY earned DESC, a.xp_reward ASC`
    )
    .all(studentId);

  const features = extractStudentFeatures(studentId);
  const mlPrediction = predictAdaptiveDifficulty(features);

  const totalQuizzes = attempts.length;
  const highestScore = totalQuizzes > 0 ? Math.max(...attempts.map((a) => a.accuracy_pct)) : 0;
  const avgScore =
    totalQuizzes > 0
      ? Number((attempts.reduce((sum, a) => sum + a.accuracy_pct, 0) / totalQuizzes).toFixed(1))
      : 0;
  const currentGrade = totalQuizzes > 0 ? getGradeInfo(avgScore).grade : '—';

  // Recommended next topics (prioritize weak topics or unexplored topics)
  const allTopics = db
    .prepare(`SELECT DISTINCT subject, topic FROM Questions WHERE status = 'published'`)
    .all() as Array<{ subject: string; topic: string }>;
  const practicedMap = new Map(topicPerformance.map((p) => [`${p.subject}::${p.topic}`, p]));
  const recommendedTopics = allTopics
    .map((t) => {
      const perf = practicedMap.get(`${t.subject}::${t.topic}`);
      return {
        subject: t.subject,
        topic: t.topic,
        avgScore: perf ? perf.avg_score_pct : null,
        reason: perf
          ? perf.avg_score_pct < 65
            ? 'Needs reinforcement (weak topic detected)'
            : 'Ready for next difficulty tier'
          : 'Unexplored topic — build breadth',
        priority: perf ? (perf.avg_score_pct < 65 ? 1 : 3) : 2,
      };
    })
    .sort((a, b) => a.priority - b.priority)
    .slice(0, 4);

  res.json({
    student,
    stats: {
      totalQuizzes,
      highestScore,
      avgScore,
      currentGrade,
      todayQuizzes: todayQuizzes.c,
      retryableIncorrectCount: incorrectCount.c,
    },
    attempts,
    topicPerformance,
    achievements,
    mlPrediction,
    recommendedTopics,
  });
});

app.put('/api/student/goal', requireStudent, (req: AuthedRequest, res) => {
  const goal = Number(req.body?.dailyGoal);
  if (!Number.isInteger(goal) || goal < 1 || goal > 10) {
    res.status(400).json({ error: 'Daily goal must be between 1 and 10 quizzes.' });
    return;
  }
  db.prepare(`UPDATE Students SET daily_goal = ? WHERE id = ?`).run(goal, req.auth!.studentId!);
  res.json({ dailyGoal: goal });
});

app.get('/api/student/quizzes', requireStudent, (_req, res) => {
  const quizzes = db
    .prepare(`SELECT * FROM Quiz WHERE is_active = 1 ORDER BY id DESC`)
    .all() as Array<{
    id: number;
    title: string;
    subject: string;
    topics_json: string;
    duration_minutes: number;
    total_marks: number;
    question_count: number;
  }>;
  res.json({
    quizzes: quizzes.map((q) => ({
      ...q,
      topics: JSON.parse(q.topics_json || '[]'),
    })),
  });
});

app.post('/api/student/quiz/start', requireStudent, (req: AuthedRequest, res) => {
  const studentId = req.auth!.studentId!;
  const mode = (req.body?.mode as string) || 'adaptive';
  const subject = typeof req.body?.subject === 'string' ? req.body.subject.trim() : '';
  const topic = typeof req.body?.topic === 'string' ? req.body.topic.trim() : '';
  const quizId = req.body?.quizId ? Number(req.body.quizId) : null;
  const requestedCount = Math.min(10, Math.max(3, Number(req.body?.count) || 5));

  const features = extractStudentFeatures(studentId, topic || undefined);
  const mlPrediction = predictAdaptiveDifficulty(features);
  const targetDifficulty = mlPrediction.recommendedDifficulty;

  let selectedQuestions: Array<{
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
  }> = [];

  let resolvedSubject = subject || 'Mixed';
  let resolvedTopic = topic || 'Adaptive Mix';
  let durationMinutes = 8;

  if (mode === 'quiz' && quizId) {
    const quiz = db.prepare(`SELECT * FROM Quiz WHERE id = ? AND is_active = 1`).get(quizId) as
      | { id: number; title: string; subject: string; topics_json: string; duration_minutes: number; question_count: number }
      | undefined;
    if (!quiz) {
      res.status(404).json({ error: 'Selected quiz is not available.' });
      return;
    }
    const topics = JSON.parse(quiz.topics_json || '[]') as string[];
    resolvedSubject = quiz.subject;
    resolvedTopic = topics.join(', ') || quiz.title;
    durationMinutes = quiz.duration_minutes;

    const placeholders = topics.map(() => '?').join(',');
    const pool = topics.length
      ? (db
          .prepare(
            `SELECT id, subject, topic, question_text, option_a, option_b, option_c, option_d, difficulty, marks
             FROM Questions
             WHERE status = 'published' AND subject = ? AND topic IN (${placeholders})
             ORDER BY CASE WHEN difficulty = ? THEN 0 ELSE 1 END, RANDOM()
             LIMIT ?`
          )
          .all(quiz.subject, ...topics, targetDifficulty, quiz.question_count) as typeof selectedQuestions)
      : (db
          .prepare(
            `SELECT id, subject, topic, question_text, option_a, option_b, option_c, option_d, difficulty, marks
             FROM Questions
             WHERE status = 'published' AND subject = ?
             ORDER BY RANDOM()
             LIMIT ?`
          )
          .all(quiz.subject, quiz.question_count) as typeof selectedQuestions);
    selectedQuestions = pool;
  } else if (mode === 'retry_incorrect') {
    resolvedSubject = 'Revision';
    resolvedTopic = 'Previously Missed Questions';
    selectedQuestions = db
      .prepare(
        `SELECT DISTINCT q.id, q.subject, q.topic, q.question_text, q.option_a, q.option_b, q.option_c, q.option_d, q.difficulty, q.marks
         FROM Student_Answers sa
         JOIN Quiz_Attempts qa ON qa.id = sa.attempt_id
         JOIN Questions q ON q.id = sa.question_id
         WHERE qa.student_id = ? AND sa.is_correct = 0 AND q.status = 'published'
         ORDER BY RANDOM()
         LIMIT ?`
      )
      .all(studentId, requestedCount) as typeof selectedQuestions;
  } else if (mode === 'revision') {
    const weak = db
      .prepare(
        `SELECT subject, topic FROM Performance WHERE student_id = ? ORDER BY avg_score_pct ASC LIMIT 1`
      )
      .get(studentId) as { subject: string; topic: string } | undefined;
    resolvedSubject = weak?.subject || subject || 'Mathematics';
    resolvedTopic = weak?.topic || topic || 'Algebra';
    selectedQuestions = db
      .prepare(
        `SELECT id, subject, topic, question_text, option_a, option_b, option_c, option_d, difficulty, marks
         FROM Questions
         WHERE status = 'published' AND subject = ? AND topic = ?
         ORDER BY CASE WHEN difficulty = ? THEN 0 WHEN difficulty = 'Easy' THEN 1 ELSE 2 END, RANDOM()
         LIMIT ?`
      )
      .all(resolvedSubject, resolvedTopic, targetDifficulty, requestedCount) as typeof selectedQuestions;
  } else {
    // Adaptive, Daily, or Subject/Topic Quiz — prioritize ML-recommended difficulty!
    if (mode === 'daily') {
      const weak = db
        .prepare(`SELECT subject, topic FROM Performance WHERE student_id = ? ORDER BY avg_score_pct ASC LIMIT 1`)
        .get(studentId) as { subject: string; topic: string } | undefined;
      if (weak) {
        resolvedSubject = weak.subject;
        resolvedTopic = weak.topic;
      } else {
        resolvedSubject = 'All Subjects';
        resolvedTopic = 'Daily Adaptive Challenge';
      }
    }

    const conditions: string[] = [`status = 'published'`];
    const params: (string | number)[] = [];
    if (subject && subject !== 'All Subjects') {
      conditions.push('subject = ?');
      params.push(subject);
    }
    if (topic && topic !== 'All Topics' && topic !== 'Daily Adaptive Challenge') {
      conditions.push('topic = ?');
      params.push(topic);
    }

    selectedQuestions = db
      .prepare(
        `SELECT id, subject, topic, question_text, option_a, option_b, option_c, option_d, difficulty, marks
         FROM Questions
         WHERE ${conditions.join(' AND ')}
         ORDER BY CASE WHEN difficulty = ? THEN 0 ELSE 1 END, RANDOM()
         LIMIT ?`
      )
      .all(...params, targetDifficulty, requestedCount) as typeof selectedQuestions;
  }

  if (selectedQuestions.length === 0) {
    res.status(404).json({ error: 'No matching published questions found for this selection.' });
    return;
  }

  res.json({
    session: {
      mode,
      quizId,
      subject: resolvedSubject,
      topic: resolvedTopic,
      durationMinutes,
      mlRecommendation: mlPrediction,
      questions: selectedQuestions,
    },
  });
});

// Real-time mid-quiz adaptive question difficulty check & optional swap for remaining questions
app.post('/api/student/quiz/next-adaptive', requireStudent, (req: AuthedRequest, res) => {
  const studentId = req.auth!.studentId!;
  const answeredIds = Array.isArray(req.body?.answeredQuestionIds)
    ? req.body.answeredQuestionIds.map(Number).filter(Number.isFinite)
    : [];
  const correctSoFar = Number(req.body?.correctSoFar) || 0;
  const totalSoFar = Math.max(1, Number(req.body?.totalSoFar) || 1);
  const avgTimeSoFar = Math.max(2, Number(req.body?.avgTimeSoFar) || 15);
  const currentDifficulty = (req.body?.currentDifficulty as string) || 'Easy';
  const subject = typeof req.body?.subject === 'string' ? req.body.subject : '';
  const topic = typeof req.body?.topic === 'string' ? req.body.topic : '';

  const baseFeatures = extractStudentFeatures(studentId, topic || undefined);
  const liveScorePct = (correctSoFar / totalSoFar) * 100;

  const blendedFeatures: StudentPerformanceFeatures = {
    prevQuizScorePct: Number((0.4 * baseFeatures.prevQuizScorePct + 0.6 * liveScorePct).toFixed(2)),
    correctAnswersRatio: Number((correctSoFar / totalSoFar).toFixed(4)),
    incorrectAnswersRatio: Number((1 - correctSoFar / totalSoFar).toFixed(4)),
    avgResponseTimeSec: avgTimeSoFar,
    topicPerformancePct: Number((0.4 * baseFeatures.topicPerformancePct + 0.6 * liveScorePct).toFixed(2)),
    prevDifficultyCode: difficultyToCode(currentDifficulty),
  };

  const prediction = predictAdaptiveDifficulty(blendedFeatures);

  // Find an unasked question matching recommendedDifficulty if available
  const excludeSql = answeredIds.length ? `AND id NOT IN (${answeredIds.map(() => '?').join(',')})` : '';
  const filterParams: (string | number)[] = [...answeredIds];
  let subjectClause = '';
  if (subject && subject !== 'All Subjects' && subject !== 'Mixed' && subject !== 'Revision') {
    subjectClause += ' AND subject = ?';
    filterParams.push(subject);
  }
  if (topic && !['All Topics', 'Adaptive Mix', 'Daily Adaptive Challenge', 'Previously Missed Questions'].includes(topic)) {
    subjectClause += ' AND topic = ?';
    filterParams.push(topic);
  }

  const nextQ = db
    .prepare(
      `SELECT id, subject, topic, question_text, option_a, option_b, option_c, option_d, difficulty, marks
       FROM Questions
       WHERE status = 'published' ${excludeSql} ${subjectClause}
       ORDER BY CASE WHEN difficulty = ? THEN 0 ELSE 1 END, RANDOM()
       LIMIT 1`
    )
    .get(...filterParams, prediction.recommendedDifficulty);

  res.json({
    prediction,
    adaptedQuestion: nextQ || null,
  });
});

app.post('/api/student/quiz/submit', requireStudent, (req: AuthedRequest, res) => {
  const studentId = req.auth!.studentId!;
  const mode = typeof req.body?.mode === 'string' ? req.body.mode : 'adaptive';
  const quizId = req.body?.quizId ? Number(req.body.quizId) : null;
  const subject = typeof req.body?.subject === 'string' ? req.body.subject : 'Mixed';
  const topic = typeof req.body?.topic === 'string' ? req.body.topic : 'Adaptive Mix';
  const totalTimeSec = Math.max(1, Math.round(Number(req.body?.timeTakenSec) || 30));
  const answers = Array.isArray(req.body?.answers) ? req.body.answers : [];

  if (answers.length === 0) {
    res.status(400).json({ error: 'No quiz answers were submitted.' });
    return;
  }

  const questionIds = answers.map((a: { questionId: number }) => Number(a.questionId)).filter(Number.isFinite);
  if (questionIds.length === 0) {
    res.status(400).json({ error: 'Invalid question references.' });
    return;
  }

  const placeholders = questionIds.map(() => '?').join(',');
  const dbQuestions = db
    .prepare(`SELECT * FROM Questions WHERE id IN (${placeholders})`)
    .all(...questionIds) as Array<{
    id: number;
    subject: string;
    topic: string;
    question_text: string;
    option_a: string;
    option_b: string;
    option_c: string;
    option_d: string;
    correct_option: string;
    difficulty: DifficultyLevel;
    explanation: string;
    marks: number;
  }>;

  const qMap = new Map(dbQuestions.map((q) => [q.id, q]));

  let correctCount = 0;
  let score = 0;
  let maxScore = 0;
  let lastDiff: DifficultyLevel = 'Easy';

  const detailedReview: Array<{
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
  }> = [];

  const topicStatsMap = new Map<string, { subject: string; topic: string; total: number; correct: number; timeSum: number }>();

  for (const ans of answers) {
    const q = qMap.get(Number(ans.questionId));
    if (!q) continue;
    const selected = typeof ans.selectedOption === 'string' ? ans.selectedOption.toUpperCase() : '';
    const respTime = Math.max(1, Number(ans.responseTimeSec) || totalTimeSec / answers.length);
    const isCorrect = selected === q.correct_option;

    maxScore += q.marks;
    if (isCorrect) {
      correctCount++;
      score += q.marks;
    }
    lastDiff = q.difficulty;

    const key = `${q.subject}::${q.topic}`;
    const tEntry = topicStatsMap.get(key) || { subject: q.subject, topic: q.topic, total: 0, correct: 0, timeSum: 0 };
    tEntry.total++;
    if (isCorrect) tEntry.correct++;
    tEntry.timeSum += respTime;
    topicStatsMap.set(key, tEntry);

    detailedReview.push({
      questionId: q.id,
      subject: q.subject,
      topic: q.topic,
      questionText: q.question_text,
      options: {
        A: q.option_a,
        B: q.option_b,
        C: q.option_c,
        D: q.option_d,
      },
      selectedOption: selected,
      correctOption: q.correct_option,
      isCorrect,
      explanation: q.explanation,
      difficulty: q.difficulty,
      marks: q.marks,
      responseTimeSec: Number(respTime.toFixed(1)),
    });
  }

  const totalQuestions = detailedReview.length;
  const incorrectCount = totalQuestions - correctCount;
  const accuracyPct = totalQuestions > 0 ? Number(((correctCount / totalQuestions) * 100).toFixed(1)) : 0;
  const gradeInfo = getGradeInfo(accuracyPct);

  // Compute updated ML features incorporating this newly completed attempt!
  const avgRespTimeThisQuiz = totalTimeSec / Math.max(1, totalQuestions);
  const prevFeatures = extractStudentFeatures(studentId, topic);
  const blendedFeatures: StudentPerformanceFeatures = {
    prevQuizScorePct: Number((0.45 * prevFeatures.prevQuizScorePct + 0.55 * accuracyPct).toFixed(2)),
    correctAnswersRatio: Number((correctCount / Math.max(1, totalQuestions)).toFixed(4)),
    incorrectAnswersRatio: Number((incorrectCount / Math.max(1, totalQuestions)).toFixed(4)),
    avgResponseTimeSec: Number(avgRespTimeThisQuiz.toFixed(2)),
    topicPerformancePct: accuracyPct,
    prevDifficultyCode: difficultyToCode(lastDiff),
  };
  const mlPrediction = predictAdaptiveDifficulty(blendedFeatures);

  const newlyAwardedBadges: Array<{ id: number; title: string; description: string; xp_reward: number; is_certificate: number }> = [];

  const submitTx = db.transaction(() => {
    const attemptRes = db
      .prepare(
        `INSERT INTO Quiz_Attempts
         (student_id, quiz_id, subject, topic, mode, total_questions, correct_count, incorrect_count,
          score, max_score, accuracy_pct, grade, performance_level, recommended_difficulty, time_taken_sec)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        studentId,
        quizId,
        subject,
        topic,
        mode,
        totalQuestions,
        correctCount,
        incorrectCount,
        score,
        maxScore,
        accuracyPct,
        gradeInfo.grade,
        mlPrediction.level,
        mlPrediction.recommendedDifficulty,
        totalTimeSec
      );
    const attemptId = Number(attemptRes.lastInsertRowid);

    const insAns = db.prepare(
      `INSERT INTO Student_Answers (attempt_id, question_id, selected_option, is_correct, response_time_sec, difficulty_at_attempt)
       VALUES (?, ?, ?, ?, ?, ?)`
    );
    for (const item of detailedReview) {
      insAns.run(attemptId, item.questionId, item.selectedOption || '-', item.isCorrect ? 1 : 0, item.responseTimeSec, item.difficulty);
    }

    // Update topic-wise Performance table
    for (const t of topicStatsMap.values()) {
      const existingPerf = db
        .prepare(`SELECT * FROM Performance WHERE student_id = ? AND subject = ? AND topic = ?`)
        .get(studentId, t.subject, t.topic) as
        | { id: number; attempts_count: number; total_answered: number; correct_count: number; avg_response_time_sec: number }
        | undefined;

      if (existingPerf) {
        const newAttempts = existingPerf.attempts_count + 1;
        const newTotal = existingPerf.total_answered + t.total;
        const newCorrect = existingPerf.correct_count + t.correct;
        const newAvgPct = Number(((newCorrect / Math.max(1, newTotal)) * 100).toFixed(1));
        const newAvgTime = Number(
          (
            (existingPerf.avg_response_time_sec * existingPerf.total_answered + t.timeSum) /
            Math.max(1, newTotal)
          ).toFixed(1)
        );
        const mastery = newAvgPct >= 80 ? 'Advanced' : newAvgPct >= 60 ? 'Intermediate' : 'Beginner';
        const isWeak = newAvgPct < 65 ? 1 : 0;

        db.prepare(
          `UPDATE Performance
           SET attempts_count = ?, total_answered = ?, correct_count = ?, avg_score_pct = ?, avg_response_time_sec = ?,
               mastery_level = ?, is_weak_topic = ?, updated_at = datetime('now')
           WHERE id = ?`
        ).run(newAttempts, newTotal, newCorrect, newAvgPct, newAvgTime, mastery, isWeak, existingPerf.id);
      } else {
        const avgPct = Number(((t.correct / Math.max(1, t.total)) * 100).toFixed(1));
        const avgTime = Number((t.timeSum / Math.max(1, t.total)).toFixed(1));
        const mastery = avgPct >= 80 ? 'Advanced' : avgPct >= 60 ? 'Intermediate' : 'Beginner';
        const isWeak = avgPct < 65 ? 1 : 0;

        db.prepare(
          `INSERT INTO Performance (student_id, subject, topic, attempts_count, total_answered, correct_count, avg_score_pct, avg_response_time_sec, mastery_level, is_weak_topic)
           VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?)`
        ).run(studentId, t.subject, t.topic, t.total, t.correct, avgPct, avgTime, mastery, isWeak);
      }
    }

    // Update Student XP, level, streak, and unlocked difficulty
    const stu = db.prepare(`SELECT * FROM Students WHERE id = ?`).get(studentId) as {
      xp: number;
      level: number;
      streak_days: number;
      last_active_date: string;
      unlocked_difficulty: DifficultyLevel;
    };

    const todayStr = new Date().toISOString().slice(0, 10);
    const yesterdayStr = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    let newStreak = stu.streak_days;
    if (stu.last_active_date === yesterdayStr) newStreak += 1;
    else if (stu.last_active_date !== todayStr) newStreak = 1;

    const earnedXp = Math.max(20, score + (accuracyPct >= 80 ? 40 : 10));
    let totalXp = stu.xp + earnedXp;

    // Unlock progression: Easy -> Medium -> Hard
    let unlocked = stu.unlocked_difficulty;
    if (mlPrediction.recommendedDifficulty === 'Hard' || (unlocked === 'Medium' && accuracyPct >= 80)) {
      unlocked = 'Hard';
    } else if (mlPrediction.recommendedDifficulty === 'Medium' || accuracyPct >= 65) {
      if (unlocked === 'Easy') unlocked = 'Medium';
    }

    // Check & award achievements
    const allAchievements = db.prepare(`SELECT * FROM Achievements`).all() as Array<{
      id: number;
      title: string;
      description: string;
      criteria_type: string;
      criteria_value: number;
      xp_reward: number;
      is_certificate: number;
    }>;
    const totalAttemptsRow = db
      .prepare(`SELECT COUNT(*) as c FROM Quiz_Attempts WHERE student_id = ?`)
      .get(studentId) as { c: number };

    for (const ach of allAchievements) {
      const already = db
        .prepare(`SELECT id FROM Student_Badges WHERE student_id = ? AND achievement_id = ?`)
        .get(studentId, ach.id);
      if (already) continue;

      let qualifies = false;
      if (ach.criteria_type === 'quizzes_completed' && totalAttemptsRow.c >= ach.criteria_value) qualifies = true;
      if (ach.criteria_type === 'grade_aplus' && accuracyPct >= ach.criteria_value) qualifies = true;
      if (ach.criteria_type === 'streak_days' && newStreak >= ach.criteria_value) qualifies = true;
      if (ach.criteria_type === 'unlocked_hard' && unlocked === 'Hard') qualifies = true;
      if (ach.criteria_type === 'xp_total' && totalXp >= ach.criteria_value) qualifies = true;

      if (qualifies) {
        db.prepare(`INSERT INTO Student_Badges (student_id, achievement_id, awarded_by) VALUES (?, ?, 'Auto-Milestone')`).run(
          studentId,
          ach.id
        );
        totalXp += ach.xp_reward;
        newlyAwardedBadges.push(ach);
      }
    }

    const newLevel = Math.max(1, Math.floor(totalXp / 200) + 1);
    db.prepare(
      `UPDATE Students
       SET xp = ?, level = ?, streak_days = ?, last_active_date = ?, current_level_label = ?, unlocked_difficulty = ?
       WHERE id = ?`
    ).run(totalXp, newLevel, newStreak, todayStr, mlPrediction.level, unlocked, studentId);

    return { attemptId, earnedXp, totalXp, newLevel, newStreak, unlocked };
  });

  const outcome = submitTx();

  res.json({
    result: {
      attemptId: outcome.attemptId,
      totalQuestions,
      correctCount,
      incorrectCount,
      score,
      maxScore,
      accuracyPct,
      grade: gradeInfo.grade,
      remark: gradeInfo.remark,
      celebrationTier: gradeInfo.celebrationTier,
      performanceLevel: mlPrediction.level,
      recommendedDifficulty: mlPrediction.recommendedDifficulty,
      mlPrediction,
      timeTakenSec: totalTimeSec,
      earnedXp: outcome.earnedXp,
      totalXp: outcome.totalXp,
      newLevel: outcome.newLevel,
      newStreak: outcome.newStreak,
      unlockedDifficulty: outcome.unlocked,
      newlyAwardedBadges,
      review: detailedReview,
    },
  });
});

// ======================= ADMIN ROUTES =======================

app.get('/api/admin/overview', requireAdmin, (_req, res) => {
  const totalStudents = (db.prepare(`SELECT COUNT(*) as c FROM Students`).get() as { c: number }).c;
  const totalQuizzes = (db.prepare(`SELECT COUNT(*) as c FROM Quiz`).get() as { c: number }).c;
  const totalQuestions = (db.prepare(`SELECT COUNT(*) as c FROM Questions`).get() as { c: number }).c;
  const avgScoreRow = db
    .prepare(`SELECT COALESCE(ROUND(AVG(accuracy_pct), 1), 0) as avg_score FROM Quiz_Attempts`)
    .get() as { avg_score: number };

  const difficultyBreakdown = db
    .prepare(`SELECT difficulty, COUNT(*) as count FROM Questions GROUP BY difficulty`)
    .all() as Array<{ difficulty: string; count: number }>;

  const weeklyParticipation = db
    .prepare(
      `SELECT date(created_at) as day, COUNT(*) as attempts, ROUND(AVG(accuracy_pct), 1) as avg_accuracy
       FROM Quiz_Attempts
       WHERE created_at >= datetime('now', '-7 days')
       GROUP BY date(created_at)
       ORDER BY day ASC`
    )
    .all();

  const mostAttemptedQuestions = db
    .prepare(
      `SELECT q.id, q.question_text, q.subject, q.topic, q.difficulty,
              COUNT(sa.id) as attempts,
              SUM(CASE WHEN sa.is_correct = 0 THEN 1 ELSE 0 END) as wrong_count
       FROM Questions q
       JOIN Student_Answers sa ON sa.question_id = q.id
       GROUP BY q.id
       ORDER BY attempts DESC
       LIMIT 5`
    )
    .all();

  const hardestQuestions = db
    .prepare(
      `SELECT q.id, q.question_text, q.subject, q.topic, q.difficulty,
              COUNT(sa.id) as attempts,
              ROUND(AVG(CASE WHEN sa.is_correct = 0 THEN 100.0 ELSE 0.0 END), 1) as incorrect_rate
       FROM Questions q
       JOIN Student_Answers sa ON sa.question_id = q.id
       GROUP BY q.id
       HAVING attempts >= 1
       ORDER BY incorrect_rate DESC, attempts DESC
       LIMIT 5`
    )
    .all();

  res.json({
    metrics: {
      totalStudents,
      totalQuizzes,
      totalQuestions,
      avgStudentScore: avgScoreRow.avg_score,
    },
    difficultyBreakdown,
    weeklyParticipation,
    mostAttemptedQuestions,
    hardestQuestions,
  });
});

app.get('/api/admin/questions', requireAdmin, (req, res) => {
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
  const subject = typeof req.query.subject === 'string' ? req.query.subject.trim() : '';
  const difficulty = typeof req.query.difficulty === 'string' ? req.query.difficulty.trim() : '';

  const conditions: string[] = ['1=1'];
  const params: string[] = [];

  if (subject) {
    conditions.push('subject = ?');
    params.push(subject);
  }
  if (difficulty) {
    conditions.push('difficulty = ?');
    params.push(difficulty);
  }
  if (search) {
    conditions.push('(LOWER(question_text) LIKE ? OR LOWER(topic) LIKE ? OR LOWER(subject) LIKE ?)');
    params.push(`%${search}%`, `%${search}%`, `%${search}%`);
  }

  const questions = db
    .prepare(`SELECT * FROM Questions WHERE ${conditions.join(' AND ')} ORDER BY id DESC`)
    .all(...params);
  res.json({ questions });
});

app.post('/api/admin/questions', requireAdmin, (req: AuthedRequest, res) => {
  const {
    subject,
    topic,
    question_text,
    option_a,
    option_b,
    option_c,
    option_d,
    correct_option,
    difficulty,
    explanation,
    marks,
    status,
  } = req.body || {};

  if (
    !subject?.trim() ||
    !topic?.trim() ||
    !question_text?.trim() ||
    !option_a?.trim() ||
    !option_b?.trim() ||
    !option_c?.trim() ||
    !option_d?.trim() ||
    !['A', 'B', 'C', 'D'].includes(correct_option) ||
    !['Easy', 'Medium', 'Hard'].includes(difficulty)
  ) {
    res.status(400).json({ error: 'All question fields, four options, valid correct option (A-D), and difficulty are required.' });
    return;
  }

  const info = db
    .prepare(
      `INSERT INTO Questions
       (subject, topic, question_text, option_a, option_b, option_c, option_d, correct_option, difficulty, explanation, marks, status, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      subject.trim(),
      topic.trim(),
      question_text.trim(),
      option_a.trim(),
      option_b.trim(),
      option_c.trim(),
      option_d.trim(),
      correct_option,
      difficulty,
      (explanation || '').trim(),
      Math.max(1, Number(marks) || 10),
      status === 'draft' ? 'draft' : 'published',
      req.auth!.userId
    );

  const created = db.prepare(`SELECT * FROM Questions WHERE id = ?`).get(info.lastInsertRowid);
  res.status(201).json({ question: created });
});

app.put('/api/admin/questions/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const {
    subject,
    topic,
    question_text,
    option_a,
    option_b,
    option_c,
    option_d,
    correct_option,
    difficulty,
    explanation,
    marks,
    status,
  } = req.body || {};

  if (!Number.isInteger(id)) {
    res.status(400).json({ error: 'Invalid question ID.' });
    return;
  }

  if (
    !subject?.trim() ||
    !topic?.trim() ||
    !question_text?.trim() ||
    !['A', 'B', 'C', 'D'].includes(correct_option) ||
    !['Easy', 'Medium', 'Hard'].includes(difficulty)
  ) {
    res.status(400).json({ error: 'Invalid question update payload.' });
    return;
  }

  db.prepare(
    `UPDATE Questions
     SET subject = ?, topic = ?, question_text = ?, option_a = ?, option_b = ?, option_c = ?, option_d = ?,
         correct_option = ?, difficulty = ?, explanation = ?, marks = ?, status = ?
     WHERE id = ?`
  ).run(
    subject.trim(),
    topic.trim(),
    question_text.trim(),
    option_a.trim(),
    option_b.trim(),
    option_c.trim(),
    option_d.trim(),
    correct_option,
    difficulty,
    (explanation || '').trim(),
    Math.max(1, Number(marks) || 10),
    status === 'draft' ? 'draft' : 'published',
    id
  );

  const updated = db.prepare(`SELECT * FROM Questions WHERE id = ?`).get(id);
  res.json({ question: updated });
});

app.delete('/api/admin/questions/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id)) {
    res.status(400).json({ error: 'Invalid question ID.' });
    return;
  }
  db.prepare(`DELETE FROM Questions WHERE id = ?`).run(id);
  res.json({ ok: true });
});

// RFC-4180 compliant CSV line parser
function parseCsvLines(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        current += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(current.trim());
        current = '';
      } else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && next === '\n') i++;
        row.push(current.trim());
        if (row.some((cell) => cell.length > 0)) rows.push(row);
        row = [];
        current = '';
      } else {
        current += ch;
      }
    }
  }
  if (current.length > 0 || row.length > 0) {
    row.push(current.trim());
    if (row.some((cell) => cell.length > 0)) rows.push(row);
  }
  return rows;
}

app.post('/api/admin/questions/import-csv', requireAdmin, (req: AuthedRequest, res) => {
  const csv = typeof req.body?.csv === 'string' ? req.body.csv : '';
  if (!csv.trim()) {
    res.status(400).json({ error: 'CSV content is empty.' });
    return;
  }

  const rows = parseCsvLines(csv);
  if (rows.length < 2) {
    res.status(400).json({ error: 'CSV must include a header row and at least one question row.' });
    return;
  }

  const header = rows[0].map((h) => h.toLowerCase());
  const idx = (name: string) => header.indexOf(name);

  const requiredCols = ['subject', 'topic', 'question_text', 'option_a', 'option_b', 'option_c', 'option_d', 'correct_option', 'difficulty'];
  const missing = requiredCols.filter((c) => idx(c) === -1);
  if (missing.length > 0) {
    res.status(400).json({ error: `Missing required CSV columns: ${missing.join(', ')}` });
    return;
  }

  const insertQ = db.prepare(
    `INSERT INTO Questions
     (subject, topic, question_text, option_a, option_b, option_c, option_d, correct_option, difficulty, explanation, marks, status, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', ?)`
  );

  let importedCount = 0;
  const skippedRows: number[] = [];

  const tx = db.transaction(() => {
    for (let r = 1; r < rows.length; r++) {
      const cells = rows[r];
      const subject = cells[idx('subject')] || '';
      const topic = cells[idx('topic')] || '';
      const qText = cells[idx('question_text')] || '';
      const optA = cells[idx('option_a')] || '';
      const optB = cells[idx('option_b')] || '';
      const optC = cells[idx('option_c')] || '';
      const optD = cells[idx('option_d')] || '';
      const corr = (cells[idx('correct_option')] || '').toUpperCase();
      const diffRaw = (cells[idx('difficulty')] || '').toLowerCase();
      const diff = diffRaw === 'hard' ? 'Hard' : diffRaw === 'medium' ? 'Medium' : diffRaw === 'easy' ? 'Easy' : '';
      const exp = idx('explanation') !== -1 ? cells[idx('explanation')] || '' : '';
      const marks = idx('marks') !== -1 ? Math.max(1, Number(cells[idx('marks')]) || 10) : 10;

      if (!subject || !topic || !qText || !optA || !optB || !optC || !optD || !['A', 'B', 'C', 'D'].includes(corr) || !diff) {
        skippedRows.push(r + 1);
        continue;
      }

      insertQ.run(subject, topic, qText, optA, optB, optC, optD, corr, diff, exp, marks, req.auth!.userId);
      importedCount++;
    }
  });

  tx();
  res.json({ importedCount, skippedRows });
});

app.post('/api/admin/ai-generate-questions', requireAdmin, async (req, res) => {
  const subject = typeof req.body?.subject === 'string' ? req.body.subject.trim() : 'General Studies';
  const topic = typeof req.body?.topic === 'string' ? req.body.topic.trim() : '';
  const difficulty = ['Easy', 'Medium', 'Hard'].includes(req.body?.difficulty) ? req.body.difficulty : 'Medium';
  const count = Math.min(6, Math.max(1, Number(req.body?.count) || 3));

  if (!topic) {
    res.status(400).json({ error: 'Please specify a topic for AI question generation.' });
    return;
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    res.status(503).json({
      error: 'Gemini API key is not configured in Settings > Secrets. Please add GEMINI_API_KEY to generate AI questions.',
    });
    return;
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Generate ${count} high-quality educational multiple-choice questions on Subject: "${subject}", Topic: "${topic}", Difficulty: "${difficulty}". Each question must have exactly 4 distinct options (A, B, C, D), one unambiguous correct option letter ('A', 'B', 'C', or 'D'), a concise pedagogical explanation, and appropriate marks (10 for Easy, 15 for Medium, 20 for Hard).`,
      config: {
        systemInstruction:
          'You are an expert curriculum designer creating clear, accurate, engaging educational multiple-choice quiz questions.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              question_text: { type: Type.STRING },
              option_a: { type: Type.STRING },
              option_b: { type: Type.STRING },
              option_c: { type: Type.STRING },
              option_d: { type: Type.STRING },
              correct_option: { type: Type.STRING },
              explanation: { type: Type.STRING },
              marks: { type: Type.INTEGER },
            },
            required: [
              'question_text',
              'option_a',
              'option_b',
              'option_c',
              'option_d',
              'correct_option',
              'explanation',
              'marks',
            ],
          },
        },
      },
    });

    const rawText = (response.text ?? '[]').trim();
    const parsed = JSON.parse(rawText) as Array<Record<string, unknown>>;
    const suggestions = parsed.map((item) => ({
      subject,
      topic,
      difficulty,
      question_text: String(item.question_text || ''),
      option_a: String(item.option_a || ''),
      option_b: String(item.option_b || ''),
      option_c: String(item.option_c || ''),
      option_d: String(item.option_d || ''),
      correct_option: ['A', 'B', 'C', 'D'].includes(String(item.correct_option).toUpperCase())
        ? String(item.correct_option).toUpperCase()
        : 'A',
      explanation: String(item.explanation || ''),
      marks: Number(item.marks) || (difficulty === 'Hard' ? 20 : difficulty === 'Medium' ? 15 : 10),
    }));

    res.json({ suggestions });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to generate questions via Gemini API.';
    res.status(502).json({ error: `AI Generation Error: ${msg}` });
  }
});

app.get('/api/admin/students', requireAdmin, (_req, res) => {
  const students = db
    .prepare(
      `SELECT s.id as student_id, u.name, u.email, u.is_sample, s.xp, s.level, s.streak_days,
              s.current_level_label, s.unlocked_difficulty,
              COUNT(qa.id) as attempts_count,
              COALESCE(ROUND(AVG(qa.accuracy_pct), 1), 0) as avg_score,
              COALESCE(MAX(qa.accuracy_pct), 0) as best_score
       FROM Students s
       JOIN Users u ON u.id = s.user_id
       LEFT JOIN Quiz_Attempts qa ON qa.student_id = s.id
       GROUP BY s.id
       ORDER BY avg_score ASC, attempts_count DESC`
    )
    .all() as Array<{
    student_id: number;
    name: string;
    email: string;
    is_sample: number;
    xp: number;
    level: number;
    streak_days: number;
    current_level_label: string;
    unlocked_difficulty: string;
    attempts_count: number;
    avg_score: number;
    best_score: number;
  }>;

  const weakTopics = db
    .prepare(`SELECT student_id, topic, avg_score_pct FROM Performance WHERE is_weak_topic = 1`)
    .all() as Array<{ student_id: number; topic: string; avg_score_pct: number }>;

  const weakMap = new Map<number, Array<{ topic: string; avg_score_pct: number }>>();
  for (const w of weakTopics) {
    const list = weakMap.get(w.student_id) || [];
    list.push({ topic: w.topic, avg_score_pct: w.avg_score_pct });
    weakMap.set(w.student_id, list);
  }

  const enriched = students.map((st) => {
    const grade = st.attempts_count > 0 ? getGradeInfo(st.avg_score).grade : '—';
    const needsPractice = (st.attempts_count > 0 && st.avg_score < 65) || (weakMap.get(st.student_id)?.length || 0) > 0;
    return {
      ...st,
      grade,
      needsPractice,
      weakTopics: weakMap.get(st.student_id) || [],
    };
  });

  res.json({ students: enriched });
});

app.get('/api/admin/quizzes', requireAdmin, (_req, res) => {
  const quizzes = db.prepare(`SELECT * FROM Quiz ORDER BY id DESC`).all() as Array<{
    id: number;
    title: string;
    subject: string;
    topics_json: string;
    duration_minutes: number;
    total_marks: number;
    question_count: number;
    is_active: number;
    created_at: string;
  }>;
  res.json({
    quizzes: quizzes.map((q) => ({ ...q, topics: JSON.parse(q.topics_json || '[]') })),
  });
});

app.post('/api/admin/quizzes', requireAdmin, (req, res) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const subject = typeof req.body?.subject === 'string' ? req.body.subject.trim() : '';
  const topics = Array.isArray(req.body?.topics) ? req.body.topics : [];
  const durationMinutes = Math.max(1, Number(req.body?.duration_minutes) || 10);
  const totalMarks = Math.max(10, Number(req.body?.total_marks) || 50);
  const questionCount = Math.max(1, Number(req.body?.question_count) || 5);

  if (!title || !subject) {
    res.status(400).json({ error: 'Quiz title and subject are required.' });
    return;
  }

  const info = db
    .prepare(
      `INSERT INTO Quiz (title, subject, topics_json, duration_minutes, total_marks, question_count, is_active)
       VALUES (?, ?, ?, ?, ?, ?, 1)`
    )
    .run(title, subject, JSON.stringify(topics), durationMinutes, totalMarks, questionCount);

  const created = db.prepare(`SELECT * FROM Quiz WHERE id = ?`).get(info.lastInsertRowid);
  res.status(201).json({ quiz: created });
});

app.patch('/api/admin/quizzes/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  const isActive = req.body?.is_active ? 1 : 0;
  db.prepare(`UPDATE Quiz SET is_active = ? WHERE id = ?`).run(isActive, id);
  res.json({ ok: true });
});

app.delete('/api/admin/quizzes/:id', requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  db.prepare(`DELETE FROM Quiz WHERE id = ?`).run(id);
  res.json({ ok: true });
});

app.get('/api/admin/achievements', requireAdmin, (_req, res) => {
  const achievements = db.prepare(`SELECT * FROM Achievements ORDER BY id DESC`).all();
  res.json({ achievements });
});

app.post('/api/admin/achievements', requireAdmin, (req, res) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const description = typeof req.body?.description === 'string' ? req.body.description.trim() : '';
  const criteriaType = typeof req.body?.criteria_type === 'string' ? req.body.criteria_type : 'manual';
  const criteriaValue = Math.max(1, Number(req.body?.criteria_value) || 1);
  const xpReward = Math.max(10, Number(req.body?.xp_reward) || 100);
  const isCertificate = req.body?.is_certificate ? 1 : 0;

  if (!title || !description) {
    res.status(400).json({ error: 'Badge title and description are required.' });
    return;
  }

  const info = db
    .prepare(
      `INSERT INTO Achievements (title, description, icon, criteria_type, criteria_value, xp_reward, is_certificate)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(title, description, isCertificate ? 'award' : 'star', criteriaType, criteriaValue, xpReward, isCertificate);

  const created = db.prepare(`SELECT * FROM Achievements WHERE id = ?`).get(info.lastInsertRowid);
  res.status(201).json({ achievement: created });
});

app.post('/api/admin/award-badge', requireAdmin, (req: AuthedRequest, res) => {
  const studentId = Number(req.body?.studentId);
  const achievementId = Number(req.body?.achievementId);

  if (!Number.isInteger(studentId) || !Number.isInteger(achievementId)) {
    res.status(400).json({ error: 'Student and achievement IDs are required.' });
    return;
  }

  const ach = db.prepare(`SELECT xp_reward FROM Achievements WHERE id = ?`).get(achievementId) as
    | { xp_reward: number }
    | undefined;
  if (!ach) {
    res.status(404).json({ error: 'Achievement not found.' });
    return;
  }

  const existing = db
    .prepare(`SELECT id FROM Student_Badges WHERE student_id = ? AND achievement_id = ?`)
    .get(studentId, achievementId);
  if (existing) {
    res.status(409).json({ error: 'Student already holds this badge or certificate.' });
    return;
  }

  db.transaction(() => {
    db.prepare(`INSERT INTO Student_Badges (student_id, achievement_id, awarded_by) VALUES (?, ?, ?)`).run(
      studentId,
      achievementId,
      req.auth!.name
    );
    db.prepare(`UPDATE Students SET xp = xp + ? WHERE id = ?`).run(ach.xp_reward, studentId);
  })();

  res.json({ ok: true });
});

app.post('/api/admin/announcements', requireAdmin, (req, res) => {
  const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
  const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';
  const priority = req.body?.priority === 'highlight' ? 'highlight' : 'normal';

  if (!title || !message) {
    res.status(400).json({ error: 'Announcement title and message are required.' });
    return;
  }

  const info = db
    .prepare(`INSERT INTO Announcements (title, message, priority) VALUES (?, ?, ?)`)
    .run(title, message, priority);
  const created = db.prepare(`SELECT * FROM Announcements WHERE id = ?`).get(info.lastInsertRowid);
  res.status(201).json({ announcement: created });
});

app.delete('/api/admin/announcements/:id', requireAdmin, (req, res) => {
  db.prepare(`DELETE FROM Announcements WHERE id = ?`).run(Number(req.params.id));
  res.json({ ok: true });
});

app.post('/api/admin/ml/retrain', requireAdmin, (_req, res) => {
  const model = trainAndSaveRandomForest();
  res.json({
    algorithm: model.algorithm,
    version: model.version,
    trainedAt: model.trainedAt,
    nEstimators: model.nEstimators,
    trainingSamples: model.trainingSamples,
    validationAccuracy: model.validationAccuracy,
    featureImportances: model.featureImportances,
  });
});

// ======================= SERVER BOOTSTRAP =======================

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LuminaLearn server running on http://localhost:${PORT}`);
  });
}

startServer();
