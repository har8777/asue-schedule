import { useAsyncData } from '../../common/hooks/use-async-data'
import { examsRequests } from '../exams.requests'

/**
 * Կուրսերի քննությունների քանակները՝ «Քննագրաֆիկ» բաժնի ցանկի համար։
 * Քանի որ քննագրաֆիկը փակ է, անանուն օգտատիրոջը հարցում չի ուղարկվում։
 */
export const useExamSummary = (enabled = true) =>
  useAsyncData(() => (enabled ? examsRequests.summary() : Promise.resolve([])), [enabled])
