import { EyeOff } from 'lucide-react'
import { Link } from 'react-router-dom'
import { APP_ROUTES } from '../../../app/app.routes'
import { cn } from '../../common/utils/classnames'

const CHIP =
  'inline-block cursor-pointer rounded-full bg-amber-200/70 px-2.5 py-0.5 text-xs font-bold text-amber-900 underline-offset-2 transition-colors hover:underline dark:bg-amber-900/60 dark:text-amber-100'

export interface DraftEntry {
  id: string
  name: string
  /** Կուրսի դեպքում՝ որ ֆակուլտետինն է։ */
  parentName?: string
}

interface PublishBannerProps {
  faculties: DraftEntry[]
  cohorts: DraftEntry[]
}

/**
 * Ցույց է տալիս, թե **որ** ֆակուլտետներն ու կուրսերը դեռ սևագիր են. դրանք չեն
 * երևում ոչ ֆակուլտետների ադմինների, ոչ էլ ուսանողների մոտ։
 */
export const PublishBanner = ({ faculties, cohorts }: PublishBannerProps) => {
  if (faculties.length === 0 && cohorts.length === 0) return null

  return (
    <div className="mb-4 flex flex-col gap-2 rounded-xl bg-amber-50 px-4 py-3 text-sm dark:bg-amber-950/40">
      <div className="flex flex-wrap items-center gap-2">
        <EyeOff className="size-4 shrink-0 text-amber-700 dark:text-amber-300" />
        <p className="flex-1 font-semibold text-amber-900 dark:text-amber-200">Չհրապարակված՝ դրանք տեսնում եք միայն Դուք</p>
        <Link to={APP_ROUTES.admin.faculties} className="font-bold text-amber-900 underline dark:text-amber-200">
          Հրապարակել
        </Link>
      </div>
      {/* Պիտակի վրա սեղմելը տանում է այնտեղ, որտեղ այն հրապարակվում է */}
      <ul className="flex flex-wrap gap-1.5 pl-6">
        {faculties.map((item) => (
          <li key={item.id}>
            <Link to={APP_ROUTES.admin.faculties} className={cn(CHIP, 'hover:bg-amber-300/80 dark:hover:bg-amber-800')}>
              Ֆակուլտետ՝ {item.name}
            </Link>
          </li>
        ))}
        {cohorts.map((item) => (
          <li key={item.id}>
            <Link
              to={APP_ROUTES.admin.editor(item.id)}
              className={cn(CHIP, 'hover:bg-amber-300/80 dark:hover:bg-amber-800')}
            >
              {item.parentName ? `${item.parentName} — ` : ''}
              {item.name}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
