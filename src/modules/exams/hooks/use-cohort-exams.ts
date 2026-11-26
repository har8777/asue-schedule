import { useCallback } from 'react'
import { useAsyncData } from '../../common/hooks/use-async-data'
import { examsRequests } from '../exams.requests'
import type { CohortExams, Exam } from '../exams.types'

/** Բեռնում է կուրսի քննագրաֆիկը և տեղայնորեն թարմացնում գրառումները՝ առանց ամբողջ էջի վերաբեռնման։ */
export const useCohortExams = (cohortId: string | undefined) => {
  const { data, error, isLoading, reload, setData } = useAsyncData<CohortExams | null>(
    () => (cohortId ? examsRequests.get(cohortId) : Promise.resolve(null)),
    [cohortId],
  )

  const applyExam = useCallback(
    (exam: Exam) => {
      setData((current) => {
        if (!current) return current
        const exists = current.exams.some((item) => item.id === exam.id)
        const exams = exists
          ? current.exams.map((item) => (item.id === exam.id ? exam : item))
          : [...current.exams, exam]
        return { ...current, exams }
      })
    },
    [setData],
  )

  const removeExam = useCallback(
    (examId: string) => {
      setData((current) => (current ? { ...current, exams: current.exams.filter((item) => item.id !== examId) } : current))
    },
    [setData],
  )

  return { schedule: data, error, isLoading, reload, applyExam, removeExam }
}
