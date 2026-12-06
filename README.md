# LuminaLearn — AI-Powered Adaptive Quiz & Learning Platform

LuminaLearn is an interactive, full-stack educational quiz and learning platform featuring a real **Random Forest Classifier** for adaptive difficulty recommendations, **SQLite** persistent storage, **Chart.js** progress visualizations, **Gemini AI** question drafting for educators, and performance-tiered **Chocolate Shower** celebrations.

## Key Features

- **Adaptive Machine Learning Engine (`server/ml/randomForest.ts`)**:
  - 15-tree CART Random Forest ensemble trained on 360 student assessment profiles and serialized to `server/ml/adaptive_rf_model.json`.
  - Extracts 6 behavioral features (`prevQuizScorePct`, `correctAnswersRatio`, `incorrectAnswersRatio`, `avgResponseTimeSec`, `topicPerformancePct`, `prevDifficultyCode`) to classify learners into **Beginner**, **Intermediate**, or **Advanced** and automatically serve **Easy**, **Medium**, or **Hard** questions.
- **Student Dashboard & Quiz System**:
  - Separate registration, login, and instant Explorer sandbox session.
  - Adaptive subject/topic quizzes, curated quizzes, Personalized Daily Quiz, Smart Revision Mode (weak-topic detection), and Retry Incorrect Questions mode.
  - Real-time timer, progress bar, mid-quiz ML adaptation, grade system (`A+` through `E`), animated Chocolate Shower celebration, XP/leveling, streaks, leaderboard, downloadable CSV performance reports, and SVG milestone certificates.
- **Admin Console**:
  - Role-protected Admin login (with first-run admin setup or `ADMIN_PASSCODE` environment override).
  - Full Question Bank CRUD, search/filter, and RFC-4180 CSV bulk import.
  - Server-side **Gemini AI Question Generator** (`gemini-4-hydrogen`) with review-before-publish workflow.
  - Student performance monitoring (flags students needing additional practice), Quiz manager, Achievement/Certificate awards, Announcements, and Chart.js analytics.

## Database Schema (`database.sqlite`)

Normalized SQLite schema initialized in `server/db.ts`:
`Users`, `Students`, `Admins`, `Questions`, `Quiz`, `Quiz_Attempts`, `Student_Answers`, `Performance`, `Achievements`, `Student_Badges`, `Announcements`, and `Sessions`.

## Installation & Execution

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure environment variables (optional secrets in `.env` or Settings > Secrets):
   - `GEMINI_API_KEY`: Enables the Admin AI Question Generator.
   - `ADMIN_PASSCODE`: Optional server-side admin passcode (if unset, claim the admin account via the inline First-Run Admin Setup form).
3. Start the full-stack server (port `3000`):
   ```bash
   npm run dev
   ```
4. Build for production:
   ```bash
   npm run build
   npm start
   ```
