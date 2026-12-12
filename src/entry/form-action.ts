import { revalidatePath } from 'next/cache'
import * as z from 'zod'
import { pt } from 'zod/locales'

import type { TAuditActor } from '@/models/audit-event/utils'

import { type TActionState, toActionError } from './action'

z.config(pt())

type TAction<TInputData, TOutputData> = (
  data: TInputData
) => Promise<TOutputData>

type TError<T> = Partial<Record<keyof T, string>>

export type TState<TInputData, TOutputData> = TActionState<TOutputData> & {
  errors?: TError<TInputData>
}

// A field named `name[]` may repeat (a checkbox list), so it becomes the list of its values
const parseFormData = <T>(formData: FormData): T => {
  const data: Record<string, FormDataEntryValue | FormDataEntryValue[]> = {}
  for (const [key, value] of formData) {
    if (key.endsWith('[]')) {
      const name = key.slice(0, -2)
      const list = data[name]
      data[name] = Array.isArray(list) ? [...list, value] : [value]
    } else {
      data[key] = value
    }
  }
  return data as T
}

const parseErrors = <T>(error: z.ZodError): TError<T> => {
  const { properties } = z.treeifyError(error) as unknown as {
    properties: Record<string, { errors: string[] }>
  }
  const errors = Object.fromEntries(
    Object.entries(properties).map(([key, value]) => [key, value.errors[0]])
  ) as TError<T>
  return errors
}

export const handleFormAction = async <TInputData, TOutputData>(
  action: TAction<TInputData, TOutputData>,
  initialState: TState<TInputData, TOutputData>,
  formData: FormData,
  revalidationPath?: string
): Promise<TState<TInputData, TOutputData>> => {
  try {
    const formObject = parseFormData<TInputData>(formData)
    const data = await action(formObject)
    if (revalidationPath) revalidatePath(revalidationPath)
    return {
      ...initialState,
      data,
      success: true,
      errors: undefined,
      fatalError: false,
      message: undefined,
      action: undefined
    }
  } catch (error) {
    if (error instanceof z.ZodError) {
      console.error(error)
      const errors = parseErrors<TInputData>(error)
      return {
        ...initialState,
        errors,
        success: false,
        fatalError: false,
        message: undefined,
        action: undefined
      }
    }

    return { ...initialState, errors: undefined, ...toActionError(error) }
  }
}

// The member comes from the session, never from the form, so it is a second argument of the model (#226)
export const withActor =
  <TInputData, TOutputData>(
    action: (data: TInputData, actor: TAuditActor) => Promise<TOutputData>,
    actor: TAuditActor
  ): TAction<TInputData, TOutputData> =>
  async (data) =>
    await action(data, actor)
