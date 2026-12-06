import Database from 'better-sqlite3';
import crypto from 'crypto';
import path from 'path';

const DB_PATH = path.resolve(process.cwd(), 'database.sqlite');
export const db = new Database(DB_PATH);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

export function initializeDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS Users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('student', 'admin')),
      is_sample INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS Students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE,
      xp INTEGER NOT NULL DEFAULT 0,
      level INTEGER NOT NULL DEFAULT 1,
      streak_days INTEGER NOT NULL DEFAULT 1,
      daily_goal INTEGER NOT NULL DEFAULT 2,
      last_active_date TEXT NOT NULL DEFAULT (date('now')),
      current_level_label TEXT NOT NULL DEFAULT 'Beginner' CHECK(current_level_label IN ('Beginner', 'Intermediate', 'Advanced')),
      unlocked_difficulty TEXT NOT NULL DEFAULT 'Easy' CHECK(unlocked_difficulty IN ('Easy', 'Medium', 'Hard')),
      FOREIGN KEY (user_id) REFERENCES Users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS Admins (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE,
      department TEXT NOT NULL DEFAULT 'Academic Curriculum',
      title TEXT NOT NULL DEFAULT 'Platform Administrator',
      FOREIGN KEY (user_id) REFERENCES Users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS Questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      subject TEXT NOT NULL,
      topic TEXT NOT NULL,
      question_text TEXT NOT NULL,
      option_a TEXT NOT NULL,
      option_b TEXT NOT NULL,
      option_c TEXT NOT NULL,
      option_d TEXT NOT NULL,
      correct_option TEXT NOT NULL CHECK(correct_option IN ('A', 'B', 'C', 'D')),
      difficulty TEXT NOT NULL CHECK(difficulty IN ('Easy', 'Medium', 'Hard')),
      explanation TEXT NOT NULL DEFAULT '',
      marks INTEGER NOT NULL DEFAULT 10,
      status TEXT NOT NULL DEFAULT 'published' CHECK(status IN ('published', 'draft')),
      created_by INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (created_by) REFERENCES Users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS Quiz (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      subject TEXT NOT NULL,
      topics_json TEXT NOT NULL,
      duration_minutes INTEGER NOT NULL DEFAULT 10,
      total_marks INTEGER NOT NULL DEFAULT 50,
      question_count INTEGER NOT NULL DEFAULT 5,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS Quiz_Attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      quiz_id INTEGER,
      subject TEXT NOT NULL,
      topic TEXT NOT NULL,
      mode TEXT NOT NULL DEFAULT 'adaptive',
      total_questions INTEGER NOT NULL,
      correct_count INTEGER NOT NULL,
      incorrect_count INTEGER NOT NULL,
      score INTEGER NOT NULL,
      max_score INTEGER NOT NULL,
      accuracy_pct REAL NOT NULL,
      grade TEXT NOT NULL,
      performance_level TEXT NOT NULL CHECK(performance_level IN ('Beginner', 'Intermediate', 'Advanced')),
      recommended_difficulty TEXT NOT NULL CHECK(recommended_difficulty IN ('Easy', 'Medium', 'Hard')),
      time_taken_sec INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (student_id) REFERENCES Students(id) ON DELETE CASCADE,
      FOREIGN KEY (quiz_id) REFERENCES Quiz(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS Student_Answers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      attempt_id INTEGER NOT NULL,
      question_id INTEGER NOT NULL,
      selected_option TEXT NOT NULL,
      is_correct INTEGER NOT NULL,
      response_time_sec REAL NOT NULL,
      difficulty_at_attempt TEXT NOT NULL,
      FOREIGN KEY (attempt_id) REFERENCES Quiz_Attempts(id) ON DELETE CASCADE,
      FOREIGN KEY (question_id) REFERENCES Questions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS Performance (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      subject TEXT NOT NULL,
      topic TEXT NOT NULL,
      attempts_count INTEGER NOT NULL DEFAULT 0,
      total_answered INTEGER NOT NULL DEFAULT 0,
      correct_count INTEGER NOT NULL DEFAULT 0,
      avg_score_pct REAL NOT NULL DEFAULT 0,
      avg_response_time_sec REAL NOT NULL DEFAULT 0,
      mastery_level TEXT NOT NULL DEFAULT 'Beginner',
      is_weak_topic INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(student_id, subject, topic),
      FOREIGN KEY (student_id) REFERENCES Students(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS Achievements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      icon TEXT NOT NULL DEFAULT 'award',
      criteria_type TEXT NOT NULL,
      criteria_value INTEGER NOT NULL DEFAULT 1,
      xp_reward INTEGER NOT NULL DEFAULT 100,
      is_certificate INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS Student_Badges (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      achievement_id INTEGER NOT NULL,
      awarded_at TEXT NOT NULL DEFAULT (datetime('now')),
      awarded_by TEXT NOT NULL DEFAULT 'System',
      UNIQUE(student_id, achievement_id),
      FOREIGN KEY (student_id) REFERENCES Students(id) ON DELETE CASCADE,
      FOREIGN KEY (achievement_id) REFERENCES Achievements(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS Announcements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      priority TEXT NOT NULL DEFAULT 'normal',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS Sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      role TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES Users(id) ON DELETE CASCADE
    );
  `);

  seedInitialData();
}

function seedInitialData() {
  const qCount = db.prepare('SELECT COUNT(*) as c FROM Questions').get() as { c: number };
  if (qCount.c === 0) {
    const questions = [
      // MATHEMATICS - Algebra
      ['Mathematics', 'Algebra', 'If 3x + 7 = 22, what is the value of x?', '3', '4', '5', '6', 'C', 'Easy', 'Subtract 7 from both sides to get 3x = 15, then divide by 3 to obtain x = 5.', 10],
      ['Mathematics', 'Algebra', 'Which expression is equivalent to (x + 4)(x - 4)?', 'x^2 + 8x - 16', 'x^2 - 16', 'x^2 + 16', 'x^2 - 8x + 16', 'B', 'Easy', 'Using the difference of squares identity (a + b)(a - b) = a^2 - b^2 gives x^2 - 16.', 10],
      ['Mathematics', 'Algebra', 'What is the sum of the roots of the quadratic equation 2x^2 - 10x + 8 = 0?', '4', '5', '-5', '8', 'B', 'Medium', 'By Vieta’s formulas, the sum of roots is -b/a = -(-10)/2 = 5.', 15],
      ['Mathematics', 'Algebra', 'For which value of k does the system 2x + 3y = 6 and 4x + ky = 12 have infinitely many solutions?', '3', '4', '6', '9', 'C', 'Medium', 'The second equation is 2 times the first when k = 2 * 3 = 6, making the lines coincident.', 15],
      ['Mathematics', 'Algebra', 'If log_2(x - 1) + log_2(x + 1) = 3, what is the positive solution for x?', '2', '3', '4', '5', 'B', 'Hard', 'Combine logs: log_2(x^2 - 1) = 3 => x^2 - 1 = 8 => x^2 = 9 => x = 3 (since x > 1).', 20],
      ['Mathematics', 'Algebra', 'Find the minimum value of f(x) = x^2 - 6x + 14 for all real x.', '3', '5', '8', '14', 'B', 'Hard', 'Completing the square: (x - 3)^2 + 5. Since (x - 3)^2 >= 0, the minimum value is 5.', 20],

      // MATHEMATICS - Probability & Statistics
      ['Mathematics', 'Probability', 'A fair six-sided die is rolled once. What is the probability of rolling an even number?', '1/6', '1/3', '1/2', '2/3', 'C', 'Easy', 'The even outcomes are {2, 4, 6}, which is 3 out of 6 equally likely outcomes = 1/2.', 10],
      ['Mathematics', 'Probability', 'Two fair coins are tossed simultaneously. What is the probability of getting at least one head?', '1/4', '1/2', '3/4', '1', 'C', 'Easy', 'The sample space is {HH, HT, TH, TT}. Three of the four outcomes have at least one head.', 10],
      ['Mathematics', 'Probability', 'A bag contains 4 red and 6 blue marbles. Two marbles are drawn without replacement. What is the probability both are red?', '2/15', '4/25', '6/45', '1/5', 'A', 'Medium', 'P(first red) = 4/10, P(second red) = 3/9. Product = 12/90 = 2/15.', 15],
      ['Mathematics', 'Probability', 'If P(A) = 0.5, P(B) = 0.4, and A and B are independent events, what is P(A ∪ B)?', '0.9', '0.7', '0.2', '0.8', 'B', 'Medium', 'P(A ∪ B) = P(A) + P(B) - P(A)P(B) = 0.5 + 0.4 - 0.2 = 0.7.', 15],
      ['Mathematics', 'Probability', 'In a test where 1% of people have a condition, a test has 99% sensitivity and 95% specificity. Roughly what is P(condition | positive)?', '99%', '50%', '16.7%', '1%', 'C', 'Hard', 'By Bayes’ theorem: (0.01*0.99) / (0.01*0.99 + 0.99*0.05) = 0.0099 / 0.0594 ≈ 16.7%.', 20],
      ['Mathematics', 'Probability', 'What is the variance of a Bernoulli random variable with success probability p = 0.3?', '0.30', '0.70', '0.21', '0.09', 'C', 'Hard', 'Variance of Bernoulli(p) is p(1 - p) = 0.3 * 0.7 = 0.21.', 20],

      // COMPUTER SCIENCE - Python & Algorithms
      ['Computer Science', 'Python & Algorithms', 'What is the output of len([10, 20, 30, 40][1:3]) in Python?', '1', '2', '3', '4', 'B', 'Easy', 'Slicing [1:3] extracts elements at indices 1 and 2 ([20, 30]), which has length 2.', 10],
      ['Computer Science', 'Python & Algorithms', 'Which data structure operates strictly on a Last-In, First-Out (LIFO) principle?', 'Queue', 'Stack', 'Linked List', 'Hash Table', 'B', 'Easy', 'A Stack pushes and pops elements from the top, following Last-In, First-Out.', 10],
      ['Computer Science', 'Python & Algorithms', 'What is the worst-case time complexity of Binary Search on a sorted array of n elements?', 'O(1)', 'O(log n)', 'O(n)', 'O(n log n)', 'B', 'Medium', 'Binary Search halves the search space on each step, requiring at most log_2(n) comparisons.', 15],
      ['Computer Science', 'Python & Algorithms', 'Which sorting algorithm achieves O(n log n) worst-case time complexity using divide-and-conquer?', 'Bubble Sort', 'Insertion Sort', 'Merge Sort', 'Selection Sort', 'C', 'Medium', 'Merge Sort recursively splits and merges halves in O(n log n) even in the worst case.', 15],
      ['Computer Science', 'Python & Algorithms', 'In Dijkstra’s shortest path algorithm with a binary min-heap, what is the time complexity for V vertices and E edges?', 'O(V^2)', 'O((V + E) log V)', 'O(V * E)', 'O(E)', 'B', 'Hard', 'Each extract-min and decrease-key takes O(log V), yielding O((V + E) log V).', 20],
      ['Computer Science', 'Python & Algorithms', 'Why is memoization effective for overlapping subproblems in dynamic programming?', 'It sorts input data first', 'It caches computed subproblem results to avoid redundant recursion', 'It removes base cases', 'It converts graphs to trees', 'B', 'Hard', 'Memoization stores subproblem outputs in a lookup table so each unique state is solved once.', 20],

      // COMPUTER SCIENCE - Machine Learning
      ['Computer Science', 'Machine Learning', 'Which type of machine learning uses labeled input-output pairs during training?', 'Unsupervised Learning', 'Supervised Learning', 'Reinforcement Learning', 'Clustering', 'B', 'Easy', 'Supervised learning trains models on labeled examples containing features and target outputs.', 10],
      ['Computer Science', 'Machine Learning', 'What does Scikit-learn’s train_test_split primarily help prevent?', 'Syntax errors', 'Overfitting evaluation bias', 'Missing imports', 'Database locks', 'B', 'Easy', 'Evaluating on an unseen test split ensures we measure generalization rather than memorization.', 10],
      ['Computer Science', 'Machine Learning', 'What impurity metric is commonly minimized when splitting nodes in a CART Decision Tree classifier?', 'Euclidean Distance', 'Gini Impurity', 'R-squared', 'Cosine Similarity', 'B', 'Medium', 'CART classification trees minimize Gini Impurity (or Entropy) at each candidate split.', 15],
      ['Computer Science', 'Machine Learning', 'How does a Random Forest reduce variance compared to a single Decision Tree?', 'By removing features permanently', 'By averaging predictions across bootstrapped trees with random feature subsets', 'By increasing tree depth to infinity', 'By ignoring outliers', 'B', 'Medium', 'Bagging (bootstrap aggregating) plus random feature sub-sampling decorrelates trees and cuts variance.', 15],
      ['Computer Science', 'Machine Learning', 'When evaluating an imbalanced binary classifier, which metric balances precision and recall?', 'Accuracy', 'F1-Score', 'Mean Squared Error', 'Silhouette Score', 'B', 'Hard', 'F1-Score is the harmonic mean of precision and recall, making it robust to class imbalance.', 20],
      ['Computer Science', 'Machine Learning', 'In gradient descent, what happens if the learning rate is set much too high?', 'Convergence becomes exact in one step', 'Loss may overshoot minima and diverge', 'Regularization turns off', 'Training data doubles', 'B', 'Hard', 'Excessively large steps overshoot the valley of the loss surface, causing oscillation or divergence.', 20],

      // SCIENCE - Physics & Chemistry
      ['Science', 'Physics', 'What is the SI unit of electric current?', 'Volt', 'Ohm', 'Ampere', 'Watt', 'C', 'Easy', 'Electric current is measured in Amperes (A), representing coulombs per second.', 10],
      ['Science', 'Physics', 'According to Newton’s Second Law, what equals mass multiplied by acceleration?', 'Momentum', 'Net Force', 'Kinetic Energy', 'Power', 'B', 'Easy', 'Newton’s Second Law states F = m * a.', 10],
      ['Science', 'Physics', 'An object is thrown upward at 20 m/s (g = 10 m/s^2). How long does it take to reach maximum height?', '1 s', '2 s', '4 s', '10 s', 'B', 'Medium', 'At peak height v = 0. Using v = u - gt => 0 = 20 - 10t => t = 2 s.', 15],
      ['Science', 'Physics', 'Two resistors of 6 Ω and 3 Ω are connected in parallel. What is their equivalent resistance?', '9 Ω', '4.5 Ω', '2 Ω', '1.5 Ω', 'C', 'Medium', '1/R_eq = 1/6 + 1/3 = 3/6 = 1/2, so R_eq = 2 Ω.', 15],
      ['Science', 'Physics', 'In the photoelectric effect, increasing the frequency of incident light above threshold directly increases what?', 'Work function', 'Maximum kinetic energy of emitted electrons', 'Wavelength', 'Planck’s constant', 'B', 'Hard', 'By Einstein’s equation K_max = hf - φ, higher frequency increases electron kinetic energy.', 20],
      ['Science', 'Physics', 'What happens to the de Broglie wavelength of a particle if its momentum is doubled?', 'It doubles', 'It halves', 'It quadruples', 'It stays constant', 'B', 'Hard', 'Since λ = h / p, doubling momentum p halves the de Broglie wavelength λ.', 20],

      // SCIENCE - Biology
      ['Science', 'Biology', 'Which organelle is responsible for generating most of the cell’s ATP energy?', 'Ribosome', 'Golgi Apparatus', 'Mitochondrion', 'Lysosome', 'C', 'Easy', 'Mitochondria perform cellular respiration to produce ATP.', 10],
      ['Science', 'Biology', 'During photosynthesis, which gas do plants primarily absorb from the atmosphere?', 'Oxygen', 'Nitrogen', 'Carbon Dioxide', 'Argon', 'C', 'Easy', 'Plants fix atmospheric CO2 into glucose during the Calvin cycle of photosynthesis.', 10],
      ['Science', 'Biology', 'Which enzyme unwinds the DNA double helix ahead of the replication fork?', 'DNA Polymerase', 'DNA Helicase', 'RNA Primase', 'DNA Ligase', 'B', 'Medium', 'Helicase breaks hydrogen bonds between complementary bases to separate the two strands.', 15],
      ['Science', 'Biology', 'What physiological mechanism shifts the hemoglobin oxygen-dissociation curve to the right during intense exercise?', 'Bohr Effect', 'Osmosis', 'Active Transport', 'Calvin Shift', 'A', 'Medium', 'Higher CO2 and lower pH reduce hemoglobin’s O2 affinity (Bohr effect), releasing more O2 to muscles.', 15],
      ['Science', 'Biology', 'If a codon on mRNA is 5\'-AUG-3\', what is the complementary tRNA anticodon?', '3\'-UAC-5\'', '5\'-TAC-3\'', '3\'-UAG-5\'', '5\'-GUA-3\'', 'A', 'Hard', 'RNA pairs A-U and G-C antiparallel, so 5\'-AUG-3\' pairs with 3\'-UAC-5\'.', 20],
      ['Science', 'Biology', 'In the lac operon of E. coli, what happens when lactose (allolactose) is present?', 'It activates the repressor', 'It binds the repressor, allowing RNA polymerase to transcribe structural genes', 'It destroys the promoter', 'It stops translation', 'B', 'Hard', 'Allolactose acts as an inducer that inactivates the lac repressor, enabling transcription.', 20],
    ];

    const insertQ = db.prepare(`
      INSERT INTO Questions (subject, topic, question_text, option_a, option_b, option_c, option_d, correct_option, difficulty, explanation, marks, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published')
    `);
    const insertMany = db.transaction((rows: (string | number)[][]) => {
      for (const r of rows) insertQ.run(...r);
    });
    insertMany(questions);
  }

  const quizCount = db.prepare('SELECT COUNT(*) as c FROM Quiz').get() as { c: number };
  if (quizCount.c === 0) {
    const insertQuiz = db.prepare(`
      INSERT INTO Quiz (title, subject, topics_json, duration_minutes, total_marks, question_count, is_active)
      VALUES (?, ?, ?, ?, ?, ?, 1)
    `);
    insertQuiz.run('Algebra & Problem Solving Sprint', 'Mathematics', JSON.stringify(['Algebra']), 10, 75, 5);
    insertQuiz.run('Probability & Bayesian Thinking', 'Mathematics', JSON.stringify(['Probability']), 10, 75, 5);
    insertQuiz.run('Python Algorithms & Complexity', 'Computer Science', JSON.stringify(['Python & Algorithms']), 12, 80, 5);
    insertQuiz.run('Machine Learning Foundations', 'Computer Science', JSON.stringify(['Machine Learning']), 12, 80, 5);
    insertQuiz.run('Physics & Cellular Biology Mix', 'Science', JSON.stringify(['Physics', 'Biology']), 15, 90, 6);
  }

  const achCount = db.prepare('SELECT COUNT(*) as c FROM Achievements').get() as { c: number };
  if (achCount.c === 0) {
    const insertAch = db.prepare(`
      INSERT INTO Achievements (title, description, icon, criteria_type, criteria_value, xp_reward, is_certificate)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    insertAch.run('First Steps Scholar', 'Completed your very first adaptive quiz session.', 'sparkles', 'quizzes_completed', 1, 50, 0);
    insertAch.run('Chocolate Champion', 'Achieved an A+ grade (90% or higher) on any quiz.', 'award', 'grade_aplus', 90, 200, 1);
    insertAch.run('Consistent Learner', 'Maintained a 3-day active learning streak.', 'flame', 'streak_days', 3, 120, 0);
    insertAch.run('Adaptive Trailblazer', 'Unlocked the Hard difficulty tier via ML classification.', 'zap', 'unlocked_hard', 1, 250, 1);
    insertAch.run('Quiz Enthusiast', 'Completed 5 quizzes across any subjects.', 'book-open', 'quizzes_completed', 5, 180, 0);
    insertAch.run('Mastery Honor Roll', 'Reached 1,000 total XP points on the platform.', 'trophy', 'xp_total', 1000, 300, 1);
  }

  const annCount = db.prepare('SELECT COUNT(*) as c FROM Announcements').get() as { c: number };
  if (annCount.c === 0) {
    db.prepare(`INSERT INTO Announcements (title, message, priority) VALUES (?, ?, ?)`).run(
      'Adaptive Difficulty Engine Active',
      'Our Random Forest difficulty engine automatically tailors Easy, Medium, and Hard questions after every quiz you complete.',
      'highlight'
    );
    db.prepare(`INSERT INTO Announcements (title, message, priority) VALUES (?, ?, ?)`).run(
      'Weekly Chocolate Champion Challenge',
      'Score 90% or above on any subject quiz this week to trigger the Chocolate Shower celebration and earn your Honor Certificate.',
      'normal'
    );
  }

  // Seed sample historical student profiles (non-login display records with is_sample=1 and empty password_hash)
  // so Leaderboard, Analytics, and Admin Student Monitoring work immediately on first visit.
  const userCount = db.prepare('SELECT COUNT(*) as c FROM Users WHERE role = ?').get('student') as { c: number };
  if (userCount.c === 0) {
    const samples = [
      { name: 'Aarav Sharma', email: 'aarav.sample@luminalearn.edu', xp: 1240, level: 7, streak: 6, label: 'Advanced', unlocked: 'Hard', scores: [82, 88, 94], grade: 'A+' },
      { name: 'Maya Lin', email: 'maya.sample@luminalearn.edu', xp: 920, level: 5, streak: 4, label: 'Intermediate', unlocked: 'Medium', scores: [68, 76, 84], grade: 'A' },
      { name: 'Lucas Vance', email: 'lucas.sample@luminalearn.edu', xp: 540, level: 3, streak: 2, label: 'Beginner', unlocked: 'Easy', scores: [45, 52, 58], grade: 'D' },
    ];
    const insUser = db.prepare(`INSERT INTO Users (name, email, password_hash, role, is_sample) VALUES (?, ?, '', 'student', 1)`);
    const insStu = db.prepare(`INSERT INTO Students (user_id, xp, level, streak_days, current_level_label, unlocked_difficulty) VALUES (?, ?, ?, ?, ?, ?)`);
    const insAtt = db.prepare(`
      INSERT INTO Quiz_Attempts (student_id, subject, topic, mode, total_questions, correct_count, incorrect_count, score, max_score, accuracy_pct, grade, performance_level, recommended_difficulty, time_taken_sec, created_at)
      VALUES (?, ?, ?, 'adaptive', 5, ?, ?, ?, 75, ?, ?, ?, ?, ?, datetime('now', ?))
    `);
    const insPerf = db.prepare(`
      INSERT INTO Performance (student_id, subject, topic, attempts_count, total_answered, correct_count, avg_score_pct, avg_response_time_sec, mastery_level, is_weak_topic)
      VALUES (?, ?, ?, 3, 15, ?, ?, ?, ?, ?)
    `);

    for (const s of samples) {
      const uRes = insUser.run(s.name, s.email);
      const sRes = insStu.run(uRes.lastInsertRowid, s.xp, s.level, s.streak, s.label, s.unlocked);
      const stuId = Number(sRes.lastInsertRowid);
      s.scores.forEach((sc, idx) => {
        const correct = Math.round((sc / 100) * 5);
        insAtt.run(
          stuId,
          idx % 2 === 0 ? 'Mathematics' : 'Computer Science',
          idx % 2 === 0 ? 'Algebra' : 'Machine Learning',
          correct,
          5 - correct,
          Math.round((sc / 100) * 75),
          sc,
          sc >= 90 ? 'A+' : sc >= 80 ? 'A' : sc >= 70 ? 'B' : sc >= 60 ? 'C' : 'D',
          s.label,
          s.unlocked,
          75 + idx * 10,
          `-${3 - idx} days`
        );
      });
      const avg = s.scores.reduce((a, b) => a + b, 0) / s.scores.length;
      insPerf.run(stuId, 'Mathematics', 'Algebra', Math.round((avg / 100) * 15), avg, s.label === 'Advanced' ? 11.4 : 22.8, s.label, avg < 60 ? 1 : 0);
    }
  }
}
