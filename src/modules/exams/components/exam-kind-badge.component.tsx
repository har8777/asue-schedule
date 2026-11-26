import { Badge } from '../../common/components/page-header.component'
import { cn } from '../../common/utils/classnames'
import { EXAM_KIND_BADGE_CLASSES, EXAM_KIND_LABELS, type ExamKind } from '../exams.constants'

/** Քննության տեսակը՝ «Քննություն», «Ստուգարք», «Խորհրդատվություն», «Պաշտպանություն»։ */
export const ExamKindBadge = ({ kind }: { kind: ExamKind }) => (
  <Badge className={cn('whitespace-nowrap', EXAM_KIND_BADGE_CLASSES[kind])}>{EXAM_KIND_LABELS[kind]}</Badge>
)
