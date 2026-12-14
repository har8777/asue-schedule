import { Plus, Trash2, TriangleAlert } from 'lucide-react'
import { useEffect } from 'react'
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form'
import { Button } from '../../common/components/button.component'
import { FormField, SelectInput, TextInput } from '../../common/components/form-controls.component'
import { ImageUploadField } from '../../common/components/image-upload-field.component'
import { Card, PageHeader } from '../../common/components/page-header.component'
import { useToast } from '../../common/components/toast.context'
import { useDocumentTitle } from '../../common/hooks/use-document-title'
import { getErrorMessage } from '../../common/http/http-error'
import { SLOT_KEYS } from '../../schedule/schedule.constants'
import { useSettings } from '../settings.context'
import { settingsRequests } from '../settings.requests'
import type { PublicSettings } from '../settings.types'

interface SettingsForm extends Omit<PublicSettings, 'semesterStartDate' | 'activeSemester'> {
  semesterStartDate: string
  /** Ընտրացանկից գալիս է որպես տող՝ ուղարկելուց առաջ դառնում է թիվ։ */
  activeSemester: string
}

/** Համալսարանի ընդհանուր կարգավորումներ (միայն գլխավոր ադմինիստրատոր)։ */
export const SettingsPage = () => {
  useDocumentTitle('Կարգավորումներ')
  const toast = useToast()
  const { settings, setSettings, error: settingsError, reload: reloadSettings } = useSettings()
  const { register, control, handleSubmit, reset, setValue, getValues, formState } = useForm<SettingsForm>()
  // Պաշտոնյաների ցուցակը՝ ավելացվող/ջնջվող տողերով
  const officials = useFieldArray({ control, name: 'officials' })
  // Ստորագրությունների բլոկի անունները՝ առանձին վանդակների պիտակների համար
  const approverName = useWatch({ control, name: 'approverName' })
  const partTimeHeadName = useWatch({ control, name: 'partTimeHeadName' })

  useEffect(() => {
    reset({
      ...settings,
      semesterStartDate: settings.semesterStartDate ?? '',
      activeSemester: String(settings.activeSemester),
    })
  }, [settings, reset])

  const onSubmit = async (values: SettingsForm) => {
    try {
      const updated = await settingsRequests.update({
        ...values,
        weeksCount: Number(values.weeksCount),
        activeSemester: Number(values.activeSemester) === 2 ? 2 : 1,
        semesterStartDate: values.semesterStartDate || null,
      })
      setSettings(updated)
      toast.success('Կարգավորումները պահպանվեցին')
    } catch (error) {
      toast.error(getErrorMessage(error))
    }
  }

  return (
    <>
      <PageHeader title="Կարգավորումներ" />
      {settingsError && (
        <div
          className="mb-4 flex max-w-3xl flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm dark:border-amber-800 dark:bg-amber-950/40"
          role="alert"
        >
          <TriangleAlert className="size-4 shrink-0 text-amber-700 dark:text-amber-300" />
          <p className="flex-1 font-semibold text-amber-900 dark:text-amber-200">
            Կարգավորումները սերվերից չբեռնվեցին. ցուցադրվում են նախնական արժեքները։ {settingsError}
          </p>
          <Button variant="secondary" size="sm" onClick={() => void reloadSettings()}>
            Կրկին փորձել
          </Button>
        </div>
      )}
      <form onSubmit={handleSubmit(onSubmit)} className="flex max-w-3xl flex-col gap-4" noValidate>
        <Card className="grid gap-4 p-5 sm:grid-cols-2">
          <FormField label="Համալսարանի անվանում" error={formState.errors.universityName?.message}>
            <TextInput {...register('universityName', { required: 'Պարտադիր դաշտ' })} />
          </FormField>
          <FormField label="Կիսամյակ" hint="Ցուցադրվում է դասացուցակի վերնագրում" error={formState.errors.semesterLabel?.message}>
            <TextInput {...register('semesterLabel', { required: 'Պարտադիր դաշտ' })} />
          </FormField>
          <FormField
            label="Ընթացիկ կիսամյակ"
            hint="Ուսումնական պլանը պահում է երկուսն էլ. դասացուցակում առաջարկվում են այս կիսամյակի առարկաները"
          >
            <SelectInput
              {...register('activeSemester', {
                // Վերնագրի տեքստը թարմացվում է միայն եթե այն ստանդարտն է՝ ձեռքով գրվածին չենք դիպչում
                onChange: (event: { target: { value: string } }) => {
                  const current = getValues('semesterLabel')
                  if (current === '1-ին կիսամյակ' || current === '2-րդ կիսամյակ' || !current) {
                    setValue('semesterLabel', event.target.value === '2' ? '2-րդ կիսամյակ' : '1-ին կիսամյակ')
                  }
                },
              })}
            >
              <option value="1">1-ին կիսամյակ</option>
              <option value="2">2-րդ կիսամյակ</option>
            </SelectInput>
          </FormField>
          <FormField label="Կիսամյակի սկիզբ" hint="Օգտագործվում է օրացույցի (.ics) ֆայլերում">
            <TextInput type="date" {...register('semesterStartDate')} />
          </FormField>
          <FormField label="Շաբաթների քանակ" error={formState.errors.weeksCount?.message}>
            <TextInput type="number" min={1} max={30} {...register('weeksCount', { required: 'Պարտադիր դաշտ', min: { value: 1, message: '1-30' }, max: { value: 30, message: '1-30' } })} />
          </FormField>
        </Card>

        <Card className="p-5">
          <h2 className="mb-1 font-bold">Պաշտոնական ձևի մակագրություններ</h2>
          <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
            Ցուցադրվում են դասացուցակի «Պաշտոնական» տեսքում և արտահանվող ֆայլերում։
          </p>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Ուսումնական տարի" hint="Օր.՝ 2026-2027։ Դատարկի դեպքում հաշվվում է կիսամյակի սկզբից">
              <TextInput placeholder="2026-2027" {...register('academicYear', { maxLength: 20 })} />
            </FormField>
            <FormField label="Հաստատման ամսաթիվ" hint="Ինչպես թղթային տարբերակում, օր.՝ «28» օգոստոսի 2026թ.">
              <TextInput {...register('approvalDate', { maxLength: 40 })} />
            </FormField>
            <FormField label="Հաստատողի պաշտոնը">
              <TextInput placeholder="ՊՐՈՌԵԿՏՈՐ" {...register('approverTitle', { maxLength: 60 })} />
            </FormField>
            <FormField label="Հաստատողի անուն/ազգանուն">
              <TextInput {...register('approverName', { maxLength: 80 })} />
            </FormField>
            <FormField label="Ստորագրողի պաշտոնը">
              <TextInput placeholder="Ակադեմիական կազմի սպասարկման բաժնի պետ" {...register('partTimeHeadLabel', { maxLength: 80 })} />
            </FormField>
            <FormField label="Ստորագրողի անուն/ազգանուն" hint="Բոլոր դասացուցակների ստորագրության առաջին տողում">
              <TextInput {...register('partTimeHeadName', { maxLength: 80 })} />
            </FormField>
          </div>
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            Ֆակուլտետի դեկանի անունը և ստորագրությունը վերցվում են «Ֆակուլտետներ» բաժնից։
          </p>
        </Card>

        <Card className="p-5">
          <h2 className="mb-1 font-bold">Ստորագրություններ և կնիք</h2>
          <p className="mb-4 text-xs text-slate-500 dark:text-slate-400">
            Պատկերները դրվում են փաստաթղթում իրենց տեղերում ինքնաբերաբար՝ ստորագրությունը գծի վրա, կնիքը՝ հաստատման
            դաշտի կողքին։ Սկանի <strong>սպիտակ ֆոնը հանվում է ինքնաբերաբար</strong>, որ կնիքի տակի գրվածքը երևա։
            PNG, JPEG կամ WEBP, մինչև 300 ԿԲ։
          </p>

          <div className="grid gap-4 sm:grid-cols-2">
            <Controller
              control={control}
              name="logo"
              render={({ field }) => (
                <ImageUploadField
                  label="ՀՊՏՀ-ի լոգոն"
                  hint="Պահվում է, բայց փաստաթղթում չի երևում, քանի դեռ միացված չէ ներքևի «Ցուցադրել լոգոն» վանդակը"
                  value={field.value ?? ''}
                  onChange={field.onChange}
                />
              )}
            />
            <Controller
              control={control}
              name="seal"
              render={({ field }) => (
                <ImageUploadField
                  label="Կնիքը"
                  hint="Դրվում է «ՀԱՍՏԱՏՈՒՄ ԵՄ» դաշտի աջ կողմում"
                  value={field.value ?? ''}
                  onChange={field.onChange}
                />
              )}
            />
            <Controller
              control={control}
              name="approverSignature"
              render={({ field }) => (
                <ImageUploadField
                  label="Հաստատողի ստորագրությունը"
                  hint="Պրոռեկտորի ստորագրությունը՝ «ՀԱՍՏԱՏՈՒՄ ԵՄ» դաշտում"
                  value={field.value ?? ''}
                  onChange={field.onChange}
                />
              )}
            />
            <Controller
              control={control}
              name="partTimeHeadSignature"
              render={({ field }) => (
                <ImageUploadField
                  label="Ստորագրողի ստորագրությունը"
                  hint="Բոլոր դասացուցակների ներքևում՝ առաջին տողում"
                  value={field.value ?? ''}
                  onChange={field.onChange}
                />
              )}
            />
          </div>

          <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-xl bg-slate-100 p-3 text-xs dark:bg-slate-800/60">
            <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-brand-600" {...register('showLogo')} />
            <span className="text-slate-700 dark:text-slate-200">
              <b>Ցուցադրել լոգոն և կնիքը փաստաթղթում</b>
              <br />
              Անջատված վիճակում լոգոն ու կնիքը պահվում են, բայց ոչ մի տեղ չեն երևում։ Միացնելուց հետո լոգոն կհայտնվի
              փաստաթղթի վերևի ձախ անկյունում, իսկ կնիքը՝ «ՀԱՍՏԱՏՈՒՄ ԵՄ» դաշտի աջ կողմում՝ <b>հանրային էջում</b> և
              ներբեռնվող ֆայլերում։
            </span>
          </label>

          <label className="mt-3 flex cursor-pointer items-start gap-3 rounded-xl bg-amber-50 p-3 text-xs dark:bg-amber-950/40">
            <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-brand-600" {...register('showSignatures')} />
            <span className="text-amber-900 dark:text-amber-200">
              <b>Ցուցադրել ստորագրությունները փաստաթղթում</b>
              <br />
              Անջատված վիճակում ստորագրությունները պահվում են, բայց ոչ մի տեղ չեն երևում — որպեսզի դեռ չհաստատված
              դասացուցակը պատահաբար ստորագրված չդուրս գա։ Միացնելուց հետո դրանք կերևան նաև <b>հանրային էջում</b> և
              ներբեռնվող ֆայլերում։
            </span>
          </label>

          <div className="mt-2 rounded-xl border border-amber-200 bg-white p-3 text-xs dark:border-amber-900/60 dark:bg-slate-900">
            <p className="mb-2 font-bold text-amber-900 dark:text-amber-200">Առանձին ստորագրություններ՝ ըստ անվան</p>
            <div className="flex flex-col gap-2">
              <label className="flex cursor-pointer items-center gap-2">
                <input type="checkbox" className="size-4 accent-brand-600" {...register('showApproverSignature')} />
                <span>
                  Հաստատողի ստորագրությունը
                  <span className="text-slate-500"> — {approverName || 'անունը դատարկ է'}</span>
                </span>
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input type="checkbox" className="size-4 accent-brand-600" {...register('showPartTimeHeadSignature')} />
                <span>
                  Ակադեմիական կազմի բաժնի պետի ստորագրությունը
                  <span className="text-slate-500"> — {partTimeHeadName || 'անունը դատարկ է'}</span>
                </span>
              </label>
              <label className="flex cursor-pointer items-center gap-2">
                <input type="checkbox" className="size-4 accent-brand-600" {...register('showDeanSignature')} />
                <span>
                  Ֆակուլտետի դեկանի ստորագրությունը
                  <span className="text-slate-500"> — դեկանը փոխվում է «Ֆակուլտետներ» բաժնում կամ դասացուցակի էջում</span>
                </span>
              </label>
            </div>
            <p className="mt-2 text-[11px] text-slate-500">
              Այս վանդակները գործում են միայն վերևի «Ցուցադրել ստորագրությունները» միացված լինելու դեպքում։
            </p>
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="mb-1 font-bold">Դասաժամերի ժամեր</h2>
          <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
            Դասացուցակում ցուցադրվում է միայն դասաժամի համարը (1-2, 3-4 …)՝ ինչպես պաշտոնական ձևում։ Այս ժամերը
            օգտագործվում են միայն օրացույցի (.ics) ֆայլերում։
          </p>
          {formState.errors.slotTimes && (
            <p className="mb-1 text-xs font-medium text-red-600" role="alert">
              Լրացրեք բոլոր դասաժամերի սկիզբն ու ավարտը՝ պահպանելու համար։
            </p>
          )}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {SLOT_KEYS.map((slot) => (
              <div key={slot} className="flex items-center gap-2">
                <span className="w-14 font-mono text-sm font-bold">{slot}</span>
                <TextInput
                  type="time"
                  className="min-w-0"
                  aria-label={`${slot} սկիզբ`}
                  {...register(`slotTimes.${slot}.start`, { required: 'Լրացրեք ժամը' })}
                />
                <span className="text-slate-400">–</span>
                <TextInput
                  type="time"
                  className="min-w-0"
                  aria-label={`${slot} ավարտ`}
                  {...register(`slotTimes.${slot}.end`, { required: 'Լրացրեք ժամը' })}
                />
              </div>
            ))}
          </div>
        </Card>

        <Card className="p-5">
          <h2 className="mb-1 font-bold">Պաշտոնյաներ</h2>
          <p className="mb-3 text-xs text-slate-500 dark:text-slate-400">
            Անուն և պաշտոն զույգերը։ Օգտատեր ստեղծելիս կամ խմբագրելիս անունը գրելուց հետո պաշտոնը լրացվում է
            ինքնաշխատ՝ այս ցուցակից։ Պաշտոնը փոխելու համար բավական է ուղղել այստեղ։
          </p>
          <div className="flex flex-col gap-2">
            {officials.fields.map((item, index) => (
              <div key={item.id} className="flex items-center gap-2">
                <TextInput
                  aria-label={`Պաշտոնյա ${index + 1}՝ անուն, ազգանուն`}
                  placeholder="Անուն, ազգանուն"
                  {...register(`officials.${index}.name`)}
                />
                <TextInput
                  aria-label={`Պաշտոնյա ${index + 1}՝ պաշտոն`}
                  placeholder="Պաշտոն"
                  {...register(`officials.${index}.position`)}
                />
                <Button
                  variant="ghost"
                  size="icon"
                  className="shrink-0 text-red-500"
                  aria-label={`Ջնջել ${index + 1}-րդ տողը`}
                  onClick={() => officials.remove(index)}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            ))}
            {officials.fields.length === 0 && (
              <p className="text-xs text-slate-400">Ցուցակը դատարկ է։ Ավելացրեք առաջին պաշտոնյային։</p>
            )}
          </div>
          <Button
            variant="secondary"
            size="sm"
            className="mt-3"
            icon={<Plus className="size-4" />}
            onClick={() => officials.append({ name: '', position: '' })}
          >
            Ավելացնել
          </Button>
        </Card>

        <Button type="submit" className="self-start" isLoading={formState.isSubmitting}>
          Պահպանել
        </Button>
      </form>
    </>
  )
}
