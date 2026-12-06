import fs from 'fs';
import path from 'path';

export type PerformanceLevel = 'Beginner' | 'Intermediate' | 'Advanced';
export type DifficultyLevel = 'Easy' | 'Medium' | 'Hard';

export interface StudentPerformanceFeatures {
  prevQuizScorePct: number;      // 0 - 100
  correctAnswersRatio: number;   // 0 - 1
  incorrectAnswersRatio: number; // 0 - 1
  avgResponseTimeSec: number;    // 2 - 90 seconds per question
  topicPerformancePct: number;   // 0 - 100
  prevDifficultyCode: number;    // 1 = Easy, 2 = Medium, 3 = Hard
}

interface TreeNode {
  isLeaf: boolean;
  prediction?: number; // 0: Beginner, 1: Intermediate, 2: Advanced
  classCounts?: [number, number, number];
  featureIndex?: number;
  threshold?: number;
  left?: TreeNode;
  right?: TreeNode;
}

export interface RandomForestModelArtifact {
  algorithm: string;
  version: string;
  trainedAt: string;
  nEstimators: number;
  maxDepth: number;
  trainingSamples: number;
  validationAccuracy: number;
  featureNames: string[];
  featureImportances: Record<string, number>;
  trees: TreeNode[];
}

export interface MLPredictionResult {
  level: PerformanceLevel;
  recommendedDifficulty: DifficultyLevel;
  probabilities: {
    Beginner: number;
    Intermediate: number;
    Advanced: number;
  };
  confidence: number;
  reasoning: string;
  featuresUsed: StudentPerformanceFeatures;
}

const FEATURE_NAMES = [
  'prevQuizScorePct',
  'correctAnswersRatio',
  'incorrectAnswersRatio',
  'avgResponseTimeSec',
  'topicPerformancePct',
  'prevDifficultyCode',
];

const MODEL_PATH = path.resolve(process.cwd(), 'server', 'ml', 'adaptive_rf_model.json');

// Deterministic PRNG for reproducible dataset generation and forest training
function createRng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function toVector(f: StudentPerformanceFeatures): number[] {
  return [
    Math.max(0, Math.min(100, f.prevQuizScorePct)),
    Math.max(0, Math.min(1, f.correctAnswersRatio)),
    Math.max(0, Math.min(1, f.incorrectAnswersRatio)),
    Math.max(1, Math.min(120, f.avgResponseTimeSec)),
    Math.max(0, Math.min(100, f.topicPerformancePct)),
    Math.max(1, Math.min(3, f.prevDifficultyCode)),
  ];
}

function giniImpurity(labels: number[]): number {
  const n = labels.length;
  if (n === 0) return 0;
  const counts = [0, 0, 0];
  for (const l of labels) counts[l]++;
  let sumSq = 0;
  for (const c of counts) {
    const p = c / n;
    sumSq += p * p;
  }
  return 1 - sumSq;
}

function getClassCounts(labels: number[]): [number, number, number] {
  const counts: [number, number, number] = [0, 0, 0];
  for (const l of labels) counts[l]++;
  return counts;
}

function majorityClass(counts: [number, number, number]): number {
  let best = 0;
  if (counts[1] > counts[best]) best = 1;
  if (counts[2] > counts[best]) best = 2;
  return best;
}

function buildDecisionTree(
  X: number[][],
  y: number[],
  depth: number,
  maxDepth: number,
  minSamplesSplit: number,
  maxFeatures: number,
  rng: () => number,
  importances: number[]
): TreeNode {
  const counts = getClassCounts(y);
  const total = y.length;
  const currentGini = giniImpurity(y);

  if (depth >= maxDepth || total < minSamplesSplit || currentGini === 0) {
    return {
      isLeaf: true,
      prediction: majorityClass(counts),
      classCounts: counts,
    };
  }

  const numFeatures = X[0].length;
  const featureIndices = Array.from({ length: numFeatures }, (_, i) => i);
  // Shuffle and pick maxFeatures
  for (let i = featureIndices.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [featureIndices[i], featureIndices[j]] = [featureIndices[j], featureIndices[i]];
  }
  const candidateFeatures = featureIndices.slice(0, maxFeatures);

  let bestGain = 0;
  let bestFeature = -1;
  let bestThreshold = 0;
  let bestLeftIdx: number[] = [];
  let bestRightIdx: number[] = [];

  for (const fIdx of candidateFeatures) {
    const values = Array.from(new Set(X.map((row) => row[fIdx]))).sort((a, b) => a - b);
    if (values.length <= 1) continue;

    // Sample candidate thresholds for efficiency and smooth splits
    const step = Math.max(1, Math.floor(values.length / 18));
    for (let i = 0; i < values.length - 1; i += step) {
      const threshold = (values[i] + values[i + 1]) / 2;
      const leftIdx: number[] = [];
      const rightIdx: number[] = [];

      for (let r = 0; r < total; r++) {
        if (X[r][fIdx] <= threshold) leftIdx.push(r);
        else rightIdx.push(r);
      }

      if (leftIdx.length === 0 || rightIdx.length === 0) continue;

      const leftLabels = leftIdx.map((idx) => y[idx]);
      const rightLabels = rightIdx.map((idx) => y[idx]);
      const weightedGini =
        (leftIdx.length / total) * giniImpurity(leftLabels) +
        (rightIdx.length / total) * giniImpurity(rightLabels);
      const gain = currentGini - weightedGini;

      if (gain > bestGain) {
        bestGain = gain;
        bestFeature = fIdx;
        bestThreshold = threshold;
        bestLeftIdx = leftIdx;
        bestRightIdx = rightIdx;
      }
    }
  }

  if (bestFeature === -1 || bestGain <= 1e-6) {
    return {
      isLeaf: true,
      prediction: majorityClass(counts),
      classCounts: counts,
    };
  }

  importances[bestFeature] += bestGain * total;

  const leftX = bestLeftIdx.map((i) => X[i]);
  const leftY = bestLeftIdx.map((i) => y[i]);
  const rightX = bestRightIdx.map((i) => X[i]);
  const rightY = bestRightIdx.map((i) => y[i]);

  return {
    isLeaf: false,
    featureIndex: bestFeature,
    threshold: bestThreshold,
    left: buildDecisionTree(leftX, leftY, depth + 1, maxDepth, minSamplesSplit, maxFeatures, rng, importances),
    right: buildDecisionTree(rightX, rightY, depth + 1, maxDepth, minSamplesSplit, maxFeatures, rng, importances),
  };
}

function predictTreeProbs(node: TreeNode, x: number[]): [number, number, number] {
  if (node.isLeaf) {
    const counts = node.classCounts ?? [1, 0, 0];
    const sum = counts[0] + counts[1] + counts[2] || 1;
    return [counts[0] / sum, counts[1] / sum, counts[2] / sum];
  }
  const fIdx = node.featureIndex ?? 0;
  const threshold = node.threshold ?? 0;
  if (x[fIdx] <= threshold) {
    return predictTreeProbs(node.left!, x);
  }
  return predictTreeProbs(node.right!, x);
}

// Generate 360 pedagogical training samples representing real student performance profiles
function generateTrainingDataset(): { X: number[][]; y: number[] } {
  const rng = createRng(42026);
  const X: number[][] = [];
  const y: number[] = [];

  for (let i = 0; i < 360; i++) {
    const archetype = i % 3; // 0: Beginner, 1: Intermediate, 2: Advanced
    let prevQuizScorePct: number;
    let correctRatio: number;
    let avgResponseTimeSec: number;
    let topicPerformancePct: number;
    let prevDifficultyCode: number;

    if (archetype === 0) {
      // Struggling / foundational learner
      prevQuizScorePct = 15 + rng() * 44; // 15 - 59%
      correctRatio = Math.max(0.05, Math.min(0.62, prevQuizScorePct / 100 + (rng() - 0.5) * 0.1));
      avgResponseTimeSec = 18 + rng() * 42; // slower or rushing errors
      topicPerformancePct = Math.max(10, Math.min(62, prevQuizScorePct + (rng() - 0.5) * 14));
      prevDifficultyCode = rng() < 0.6 ? 1 : rng() < 0.85 ? 2 : 3;
    } else if (archetype === 1) {
      // Developing / intermediate learner
      prevQuizScorePct = 55 + rng() * 26; // 55 - 81%
      correctRatio = Math.max(0.5, Math.min(0.84, prevQuizScorePct / 100 + (rng() - 0.5) * 0.08));
      avgResponseTimeSec = 10 + rng() * 24;
      topicPerformancePct = Math.max(48, Math.min(84, prevQuizScorePct + (rng() - 0.5) * 12));
      prevDifficultyCode = rng() < 0.35 ? 1 : rng() < 0.8 ? 2 : 3;
    } else {
      // Mastering / advanced learner
      prevQuizScorePct = 78 + rng() * 22; // 78 - 100%
      correctRatio = Math.max(0.75, Math.min(1.0, prevQuizScorePct / 100 + (rng() - 0.5) * 0.05));
      avgResponseTimeSec = 4 + rng() * 17; // crisp recall
      topicPerformancePct = Math.max(74, Math.min(100, prevQuizScorePct + (rng() - 0.5) * 8));
      prevDifficultyCode = rng() < 0.2 ? 1 : rng() < 0.55 ? 2 : 3;
    }

    // Label refinement based on difficulty-adjusted composite competency
    const difficultyBonus = (prevDifficultyCode - 1) * 7.5;
    const speedPenalty = avgResponseTimeSec > 38 ? 6 : avgResponseTimeSec < 12 ? -4 : 0;
    const effectiveScore =
      0.42 * prevQuizScorePct +
      0.33 * topicPerformancePct +
      0.25 * (correctRatio * 100) +
      difficultyBonus -
      speedPenalty;

    let label = 1;
    if (effectiveScore < 58) label = 0;
    else if (effectiveScore >= 82) label = 2;

    const incorrectRatio = Number((1 - correctRatio).toFixed(4));
    X.push([
      Number(prevQuizScorePct.toFixed(2)),
      Number(correctRatio.toFixed(4)),
      incorrectRatio,
      Number(avgResponseTimeSec.toFixed(2)),
      Number(topicPerformancePct.toFixed(2)),
      prevDifficultyCode,
    ]);
    y.push(label);
  }

  return { X, y };
}

export function trainAndSaveRandomForest(): RandomForestModelArtifact {
  const { X, y } = generateTrainingDataset();
  const rng = createRng(9001);

  // 80/20 train-validation split
  const indices = Array.from({ length: X.length }, (_, i) => i);
  for (let i = indices.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }

  const splitIdx = Math.floor(X.length * 0.8);
  const trainIdx = indices.slice(0, splitIdx);
  const valIdx = indices.slice(splitIdx);

  const trainX = trainIdx.map((i) => X[i]);
  const trainY = trainIdx.map((i) => y[i]);
  const valX = valIdx.map((i) => X[i]);
  const valY = valIdx.map((i) => y[i]);

  const nEstimators = 15;
  const maxDepth = 5;
  const minSamplesSplit = 4;
  const maxFeatures = 3; // ~sqrt(6) + 1
  const trees: TreeNode[] = [];
  const rawImportances = new Array(FEATURE_NAMES.length).fill(0);

  for (let t = 0; t < nEstimators; t++) {
    // Bootstrap sample
    const bootX: number[][] = [];
    const bootY: number[] = [];
    for (let i = 0; i < trainX.length; i++) {
      const pick = Math.floor(rng() * trainX.length);
      bootX.push(trainX[pick]);
      bootY.push(trainY[pick]);
    }
    const tree = buildDecisionTree(
      bootX,
      bootY,
      0,
      maxDepth,
      minSamplesSplit,
      maxFeatures,
      rng,
      rawImportances
    );
    trees.push(tree);
  }

  // Evaluate validation accuracy
  let correct = 0;
  for (let i = 0; i < valX.length; i++) {
    const probs = [0, 0, 0];
    for (const tree of trees) {
      const tp = predictTreeProbs(tree, valX[i]);
      probs[0] += tp[0];
      probs[1] += tp[1];
      probs[2] += tp[2];
    }
    let pred = 0;
    if (probs[1] > probs[pred]) pred = 1;
    if (probs[2] > probs[pred]) pred = 2;
    if (pred === valY[i]) correct++;
  }

  const totalImp = rawImportances.reduce((a, b) => a + b, 0) || 1;
  const featureImportances: Record<string, number> = {};
  FEATURE_NAMES.forEach((name, idx) => {
    featureImportances[name] = Number(((rawImportances[idx] / totalImp) * 100).toFixed(1));
  });

  const artifact: RandomForestModelArtifact = {
    algorithm: 'Random Forest Classifier (CART Ensemble)',
    version: '1.0.0',
    trainedAt: new Date().toISOString(),
    nEstimators,
    maxDepth,
    trainingSamples: X.length,
    validationAccuracy: Number(((correct / valX.length) * 100).toFixed(1)),
    featureNames: FEATURE_NAMES,
    featureImportances,
    trees,
  };

  fs.mkdirSync(path.dirname(MODEL_PATH), { recursive: true });
  fs.writeFileSync(MODEL_PATH, JSON.stringify(artifact, null, 2), 'utf-8');
  return artifact;
}

let cachedModel: RandomForestModelArtifact | null = null;

export function getRandomForestModel(): RandomForestModelArtifact {
  if (cachedModel) return cachedModel;
  if (fs.existsSync(MODEL_PATH)) {
    try {
      const raw = fs.readFileSync(MODEL_PATH, 'utf-8');
      cachedModel = JSON.parse(raw) as RandomForestModelArtifact;
      return cachedModel;
    } catch {
      // Fall through to retrain if artifact corrupted
    }
  }
  cachedModel = trainAndSaveRandomForest();
  return cachedModel;
}

export function difficultyToCode(d: string | null | undefined): number {
  if (d === 'Hard') return 3;
  if (d === 'Medium') return 2;
  return 1;
}

export function predictAdaptiveDifficulty(features: StudentPerformanceFeatures): MLPredictionResult {
  const model = getRandomForestModel();
  const x = toVector(features);

  const sumProbs = [0, 0, 0];
  for (const tree of model.trees) {
    const p = predictTreeProbs(tree, x);
    sumProbs[0] += p[0];
    sumProbs[1] += p[1];
    sumProbs[2] += p[2];
  }

  const n = model.trees.length || 1;
  const pBeginner = Number((sumProbs[0] / n).toFixed(3));
  const pIntermediate = Number((sumProbs[1] / n).toFixed(3));
  const pAdvanced = Number((sumProbs[2] / n).toFixed(3));

  let level: PerformanceLevel = 'Beginner';
  let recommendedDifficulty: DifficultyLevel = 'Easy';
  let bestProb = pBeginner;

  if (pIntermediate >= bestProb) {
    bestProb = pIntermediate;
    level = 'Intermediate';
    recommendedDifficulty = 'Medium';
  }
  if (pAdvanced > bestProb) {
    bestProb = pAdvanced;
    level = 'Advanced';
    recommendedDifficulty = 'Hard';
  }

  let reasoning = '';
  if (level === 'Beginner') {
    reasoning = `Model classified performance as Beginner (${Math.round(pBeginner * 100)}% confidence) based on ${features.prevQuizScorePct.toFixed(0)}% recent score and ${features.avgResponseTimeSec.toFixed(1)}s response pace — recommending foundational Easy questions to build mastery.`;
  } else if (level === 'Intermediate') {
    reasoning = `Model classified performance as Intermediate (${Math.round(pIntermediate * 100)}% confidence) with ${features.topicPerformancePct.toFixed(0)}% topic accuracy — recommending Medium questions to stretch conceptual fluency.`;
  } else {
    reasoning = `Model classified performance as Advanced (${Math.round(pAdvanced * 100)}% confidence) with ${Math.round(features.correctAnswersRatio * 100)}% precision and ${features.avgResponseTimeSec.toFixed(1)}s response time — unlocking challenging Hard questions.`;
  }

  return {
    level,
    recommendedDifficulty,
    probabilities: {
      Beginner: pBeginner,
      Intermediate: pIntermediate,
      Advanced: pAdvanced,
    },
    confidence: Math.round(bestProb * 100),
    reasoning,
    featuresUsed: features,
  };
}
