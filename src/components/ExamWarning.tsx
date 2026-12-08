// Home: a warning while some exam is 🟡 tight or 🔴 short (Students → Exam period).
import { Link } from 'react-router-dom'
import { useI18n } from '../i18n'
import { useExamPlan } from './useExamPlan'

export default function ExamWarning() {
  const { t } = useI18n()
  const p = t.students.period
  const { rows } = useExamPlan()
  const red = rows.filter((r) => r.light === 'red').length
  const amber = rows.filter((r) => r.light === 'amber').length
  if (red + amber === 0) return null
  return (
    <div className={`${red ? 'warn-box' : 'note'} row spread exam-warning`}>
      <span>
        {red ? '🔴' : '🟡'} {p.homeWarn(red, amber)}
      </span>
      <Link className="btn" to="/students?tab=period">
        {p.homeLink}
      </Link>
    </div>
  )
}
