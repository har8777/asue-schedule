import { useEffect, useRef } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import {
  AUTH_CONSTANTS,
  FACULTY_ADMIN_PERMISSIONS,
  PERMISSION_HINTS,
  PERMISSION_LABELS,
  PERMISSION_VALUES,
  ROLE_LABELS,
  USER_ROLES,
  type Permission,
  type UserRole,
} from '../../auth/auth.constants'
import { useAuth } from '../../auth/auth.context'
import { Button } from '../../common/components/button.component'
import { ComboboxInput } from '../../common/components/combobox-input.component'
import { FormField, SelectInput, TextInput } from '../../common/components/form-controls.component'
import { Modal } from '../../common/components/modal.component'
import { useToast } from '../../common/components/toast.context'
import { getErrorMessage } from '../../common/http/http-error'
import type { Faculty } from '../../faculties/faculties.types'
import { useSettings } from '../../settings/settings.context'
import { usersRequests } from '../users.requests'
import type { User } from '../users.types'

/** Անունները համեմատվում են առանց ավելորդ բացատների և մեծատառերի։ */
const normalizeName = (value: string): string => value.trim().toLowerCase().replace(/\s+/g, ' ')

interface UserForm {
  username: string
  displayName: string
  position: string
  password: string
  role: UserRole
  facultyId: string
  permissions: Permission[]
}

interface UserFormModalProps {
  isOpen: boolean
  user: User | null
  faculties: Faculty[]
  onClose: () => void
  onSaved: () => void
}

const toFormValues = (user: User | null): UserForm => ({
  username: user?.username ?? '',
  displayName: user?.displayName ?? '',
  position: user?.position ?? '',
  password: '',
  role: user?.role ?? USER_ROLES.ADMIN,
  facultyId: user?.facultyId ?? '',
  permissions: user?.permissions ?? [],
})

export const UserFormModal = ({ isOpen, user, faculties, onClose, onSaved }: UserFormModalProps) => {
  const toast = useToast()
  const isEdit = user !== null
  const { settings } = useSettings()
  // Դեր և թույլտվություն տալը միայն գլխավոր ադմինի իրավունքն է։ «Օգտատերեր»
  // թույլտվությամբ հաշիվը տեսնում է ձևը, բայց այս երկու դաշտը՝ ոչ։
  const { isSuperAdmin } = useAuth()
  const { control, register, handleSubmit, reset, setValue, getValues, formState } = useForm<UserForm>({
    defaultValues: toFormValues(user),
  })
  const role = useWatch({ control, name: 'role' })
  // Վերջին անգամ ավտոմատ լրացված պաշտոնը. ձեռքով գրվածը չենք վերագրում
  const autoFilled = useRef('')

  useEffect(() => {
    if (isOpen) {
      reset(toFormValues(user))
      autoFilled.current = ''
    }
  }, [isOpen, user, reset])

  /**
   * Անունը գրելուց հետո պաշտոնը լրացվում է «Կարգավորումներ → Պաշտոնյաներ»
   * ցուցակից։ Ձեռքով գրված պաշտոնը մնում է անփոփոխ։
   */
  const fillPositionFor = (name: string) => {
    const match = settings.officials.find((official) => normalizeName(official.name) === normalizeName(name))
    if (!match) return
    const current = getValues('position')
    if (current && current !== autoFilled.current) return
    autoFilled.current = match.position
    setValue('position', match.position, { shouldDirty: true })
  }

  const onSubmit = async (values: UserForm) => {
    const facultyId = values.role === USER_ROLES.ADMIN ? values.facultyId : null
    try {
      if (user) {
        await usersRequests.update(user.id, {
          displayName: values.displayName.trim(),
          position: values.position.trim(),
          ...(isSuperAdmin ? { role: values.role, permissions: values.permissions } : {}),
          facultyId,
          password: values.password || undefined,
        })
      } else {
        await usersRequests.create({
          username: values.username.trim(),
          displayName: values.displayName.trim(),
          position: values.position.trim(),
          password: values.password,
          role: values.role,
          facultyId,
          permissions: values.permissions,
        })
      }
      toast.success(isEdit ? 'Օգտատերը թարմացվեց' : 'Օգտատերը ստեղծվեց')
      onSaved()
      onClose()
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  const passwordRules = {
    minLength: { value: AUTH_CONSTANTS.MIN_PASSWORD_LENGTH, message: `Առնվազն ${AUTH_CONSTANTS.MIN_PASSWORD_LENGTH} նիշ` },
    ...(isEdit ? {} : { required: 'Մուտքագրեք գաղտնաբառը' }),
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isEdit ? 'Խմբագրել օգտատիրոջը' : 'Նոր օգտատեր'}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Չեղարկել
          </Button>
          <Button type="submit" form="user-form" isLoading={formState.isSubmitting}>
            Պահպանել
          </Button>
        </>
      }
    >
      <form id="user-form" onSubmit={handleSubmit(onSubmit)} className="grid gap-4 sm:grid-cols-2" noValidate>
        <FormField label="Մուտքանուն" error={formState.errors.username?.message} hint="Լատինատառ, թվեր, . _ -">
          <TextInput
            disabled={isEdit}
            autoCapitalize="none"
            {...register('username', {
              required: 'Մուտքագրեք մուտքանունը',
              pattern: { value: /^[a-zA-Z0-9._-]{3,40}$/, message: '3-40 նիշ՝ լատինատառ, թվեր, . _ -' },
            })}
          />
        </FormField>
        <FormField label="Անուն, ազգանուն" error={formState.errors.displayName?.message}>
          <Controller
            control={control}
            name="displayName"
            rules={{ required: 'Մուտքագրեք անունը', maxLength: { value: 100, message: 'Առավելագույնը 100 նիշ' } }}
            render={({ field }) => (
              <ComboboxInput
                value={field.value}
                options={settings.officials.map((official) => official.name)}
                hasError={Boolean(formState.errors.displayName)}
                onChange={(value) => {
                  field.onChange(value)
                  fillPositionFor(value)
                }}
                onBlur={field.onBlur}
              />
            )}
          />
        </FormField>
        <FormField
          label="Պաշտոն"
          error={formState.errors.position?.message}
          hint="Ոչ պարտադիր։ Լրացվում է ինքնաշխատ, եթե անունը կա պաշտոնյաների ցուցակում"
        >
          <TextInput {...register('position', { maxLength: { value: 100, message: 'Առավելագույնը 100 նիշ' } })} />
        </FormField>
        {isSuperAdmin && (
          <FormField label="Դեր">
            <SelectInput {...register('role')}>
              {Object.values(USER_ROLES).map((value) => (
                <option key={value} value={value}>
                  {ROLE_LABELS[value]}
                </option>
              ))}
            </SelectInput>
          </FormField>
        )}
        {role === USER_ROLES.ADMIN && (
          <FormField label="Ֆակուլտետ" error={formState.errors.facultyId?.message}>
            <SelectInput {...register('facultyId', { required: 'Ընտրեք ֆակուլտետը' })}>
              <option value="">— Ընտրեք —</option>
              {faculties.map((faculty) => (
                <option key={faculty.id} value={faculty.id}>
                  {faculty.name}
                </option>
              ))}
            </SelectInput>
          </FormField>
        )}
        {isSuperAdmin && role === USER_ROLES.ACADEMIC_STAFF && (
          <div className="rounded-xl border border-slate-200 p-4 sm:col-span-2 dark:border-slate-800">
            <p className="font-semibold">Ի՞նչ է թույլատրվում</p>
            <p className="mt-0.5 mb-3 text-xs text-slate-500 dark:text-slate-400">
              Այս հաշիվը տեսնում է ամբողջ համալսարանը, բայց փոփոխություն կարող է անել միայն նշված բաժիններում։
              Նշումը ցանկացած պահի կարելի է հանել՝ առանց հաշիվը ջնջելու։
            </p>
            <Controller
              control={control}
              name="permissions"
              render={({ field }) => (
                <div className="grid gap-2 sm:grid-cols-2">
                  {PERMISSION_VALUES.map((permission) => {
                    const isChecked = field.value.includes(permission)
                    return (
                      <label
                        key={permission}
                        className="flex cursor-pointer items-start gap-2 rounded-lg p-2 hover:bg-slate-50 dark:hover:bg-slate-800/60"
                      >
                        <input
                          type="checkbox"
                          className="mt-0.5 size-4 shrink-0 cursor-pointer accent-brand-600"
                          checked={isChecked}
                          onChange={() =>
                            field.onChange(
                              isChecked
                                ? field.value.filter((item) => item !== permission)
                                : [...field.value, permission],
                            )
                          }
                        />
                        <span className="min-w-0">
                          <span className="block text-sm font-medium">{PERMISSION_LABELS[permission]}</span>
                          <span className="block text-xs text-slate-500 dark:text-slate-400">
                            {PERMISSION_HINTS[permission]}
                          </span>
                        </span>
                      </label>
                    )
                  })}
                </div>
              )}
            />
          </div>
        )}
        {/* Ֆակուլտետի ադմինին տրվող թույլտվությունները՝ միայն իր ֆակուլտետի սահմաններում */}
        {isSuperAdmin && role === USER_ROLES.ADMIN && (
          <Controller
            control={control}
            name="permissions"
            render={({ field }) => (
              <div className="grid gap-2 sm:col-span-2">
                {FACULTY_ADMIN_PERMISSIONS.map((permission) => {
                  const isChecked = field.value.includes(permission)
                  return (
                    <label
                      key={permission}
                      className="flex cursor-pointer items-start gap-2 rounded-xl border border-slate-200 p-3 hover:bg-slate-50 dark:border-slate-800 dark:hover:bg-slate-800/60"
                    >
                      <input
                        type="checkbox"
                        className="mt-0.5 size-4 shrink-0 cursor-pointer accent-brand-600"
                        checked={isChecked}
                        onChange={() =>
                          field.onChange(
                            isChecked ? field.value.filter((item) => item !== permission) : [...field.value, permission],
                          )
                        }
                      />
                      <span className="min-w-0">
                        <span className="block text-sm font-medium">{PERMISSION_LABELS[permission]}</span>
                        <span className="block text-xs text-slate-500 dark:text-slate-400">
                          {PERMISSION_HINTS[permission]}։ Միայն իր ֆակուլտետում։
                        </span>
                      </span>
                    </label>
                  )
                })}
              </div>
            )}
          />
        )}
        <FormField
          label={isEdit ? 'Նոր գաղտնաբառ' : 'Գաղտնաբառ'}
          error={formState.errors.password?.message}
          hint={isEdit ? 'Թողեք դատարկ՝ չփոխելու համար' : undefined}
          className="sm:col-span-2"
        >
          <TextInput type="password" autoComplete="new-password" {...register('password', passwordRules)} />
        </FormField>
      </form>
    </Modal>
  )
}
