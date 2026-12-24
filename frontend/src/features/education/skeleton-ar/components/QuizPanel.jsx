/**
 * QuizPanel — the "find the bone" quiz (spec §5). Shows the current prompt, the
 * running score, and the result of the last tap. A correct tap (left or right
 * both count) reveals a Next button; a wrong tap names the bone they hit and lets
 * them try again. After 10 questions it shows the final score. Score is kept in
 * memory only. Labels are hidden by the engine while the quiz is active.
 *
 * Author: Muhammad Hashir Javed
 */
export default function QuizPanel({ quiz, actions }) {
  if (!quiz) return null
  const { questions, idx, score, result, done } = quiz
  const total = questions.length

  if (done) {
    return (
      <div className="skl-quiz">
        <div className="skl-quiz__card">
          <span className="skl-quiz__eyebrow">Quiz complete</span>
          <h3 className="skl-quiz__score">{score} / {total}</h3>
          <p className="skl-quiz__msg">
            {score === total ? 'Perfect! You know your bones.' : score >= total * 0.6 ? 'Nicely done.' : 'Keep practising — try again!'}
          </p>
          <div className="skl-quiz__actions">
            <button type="button" className="har__start" onClick={actions.startQuiz}>Play again</button>
            <button type="button" className="har__start har__start--ghost" onClick={actions.exitQuiz}>Done</button>
          </div>
        </div>
      </div>
    )
  }

  const q = questions[idx]
  return (
    <div className="skl-quiz skl-quiz--bar">
      <div className="skl-quiz__bar">
        <div className="skl-quiz__prompt">
          <span className="skl-quiz__count">Question {idx + 1} / {total} · Score {score}</span>
          <strong>{q.prompt}</strong>
          {!result && <span className="skl-quiz__hint">Tap the bone on the skeleton.</span>}
          {result?.correct && <span className="skl-quiz__ok">✓ Correct — that’s the {q.name.toLowerCase()}.</span>}
          {result && !result.correct && (
            <span className="skl-quiz__no">✗ That’s the {result.tapped.toLowerCase()}. Try again.</span>
          )}
        </div>
        <div className="skl-quiz__bar-actions">
          {result?.correct && (
            <button type="button" className="skl-chip skl-chip--accent" onClick={actions.quizNext}>
              {idx + 1 >= total ? 'See score' : 'Next'}
            </button>
          )}
          <button type="button" className="skl-chip" onClick={actions.exitQuiz}>Exit</button>
        </div>
      </div>
    </div>
  )
}
