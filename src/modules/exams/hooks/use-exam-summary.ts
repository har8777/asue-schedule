import { useAsyncData } from '../../common/hooks/use-async-data'
import { examsRequests } from '../exams.requests'

/**
 * Կուրսերի քննությունների քանակները՝ «Քննագրաֆիկ» բաժնի ցանկի համար։
 * Սերվերը վերադարձնում է միայն այն կուրսերը, որոնց քննագրաֆիկը այս դիտողին
 * բաց է. դրսի դիտողին՝ միայն հրապարակվածները։
 */
export const useExamSummary = (enabled = true) =>
  useAsyncData(() => (enabled ? examsRequests.summary() : Promise.resolve([])), [enabled])
