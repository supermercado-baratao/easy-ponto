'use client'

import { Select as SelectPrimitive } from '@base-ui/react/select'
import { cn } from 'cn'
import { ComponentProps, ReactNode } from 'react'

import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle
} from '@/app/components/ui/shadcn/card'
import { Label } from '@/app/components/ui/shadcn/label'
import {
  Select as _Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue
} from '@/app/components/ui/shadcn/select'
import { Textarea } from '@/app/components/ui/shadcn/textarea'

import { FieldInput, type TFieldInputProps } from './field-input/field-input'
import { SettingsRow } from './settings'

// The settings pages lay their fields out as rows (#254)
type TFieldLayout = 'stacked' | 'row'

type TFormCardProps = {
  title: string
  description: string
  // A form that is the whole page names it, so its title is the page heading
  titleAs?: 'h1' | 'span'
} & ComponentProps<'div'>

export const FormCard = ({
  title,
  description,
  titleAs: Title = 'span',
  children,
  className,
  ...props
}: TFormCardProps) => {
  return (
    <Card className={cn('w-full', className)} {...props}>
      <CardHeader>
        <CardTitle>
          <Title>{title}</Title>
        </CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      {children}
    </Card>
  )
}

type TFormFieldProps = ComponentProps<'input'> &
  Pick<TFieldInputProps, 'keepOnReset'> & {
    name: string
    label: string | ReactNode
    description?: string
    error?: string
    layout?: TFieldLayout
  }

export const FormField = (props: TFormFieldProps) => {
  const {
    name,
    label,
    description,
    error,
    layout = 'stacked',
    className,
    id = name,
    'aria-describedby': ariaDescribedBy,
    ...inputProps
  } = props
  const descriptionId = `${id}-description`
  const errorId = `${id}-error`
  const describedBy = [
    ariaDescribedBy,
    description && descriptionId,
    error && errorId
  ]
    .filter(Boolean)
    .join(' ')
  const fieldLabel =
    typeof label === 'string' ? (
      <Label htmlFor={id} className={error ? 'text-destructive' : undefined}>
        {label}
      </Label>
    ) : (
      label
    )
  const input = (
    <FieldInput
      {...inputProps}
      id={id}
      name={name}
      aria-describedby={describedBy || undefined}
      aria-invalid={!!error}
    />
  )

  if (layout === 'row') {
    return (
      <SettingsRow
        label={fieldLabel}
        description={description}
        descriptionId={descriptionId}
        error={error}
        errorId={errorId}
        className={className}
      >
        {input}
      </SettingsRow>
    )
  }

  return (
    <div className={cn('grid content-start gap-3', className)}>
      {fieldLabel}
      {input}
      {description && (
        <p id={descriptionId} className="-mt-1 text-sm text-muted-foreground">
          {description}
        </p>
      )}
      {error && (
        <p id={errorId} className="relative bottom-3 text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

type TFormTextareaProps = ComponentProps<'textarea'> & {
  name: string
  label: string
  error?: string
}

export const FormTextarea = ({
  name,
  label,
  error,
  className,
  id = name,
  ...textareaProps
}: TFormTextareaProps) => {
  const errorId = `${id}-error`

  return (
    <div className={cn('grid gap-3', className)}>
      <Label htmlFor={id} className={error ? 'text-destructive' : undefined}>
        {label}
      </Label>
      <Textarea
        {...textareaProps}
        id={id}
        name={name}
        aria-describedby={error ? errorId : undefined}
        aria-invalid={!!error}
      />
      {error && (
        <p id={errorId} className="relative bottom-3 text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}

export const Select = ({
  options,
  placeholder,
  label,
  description,
  error,
  name,
  id = name,
  defaultValue,
  resetKey = defaultValue,
  onValueChange,
  disabled,
  layout = 'stacked',
  className,
  ...props
}: {
  // A select only read on the client (e.g. one that picks the URL the form posts to) sends no field
  name?: string
  disabled?: boolean
  defaultValue?: string | null
  // A select whose value the client keeps mounts again only on this key: remounting on each choice would
  // drop the focus (#300)
  resetKey?: string | null
  onValueChange?: (value: string | null) => void
  placeholder: string
  label?: string
  description?: string
  options: { value: string | null; label: string }[]
  error?: string
  layout?: TFieldLayout
} & Omit<ComponentProps<'div'>, 'defaultValue'>) => {
  const descriptionId = `${id}-description`
  const errorId = `${id}-error`
  const describedBy = [description && descriptionId, error && errorId]
    .filter(Boolean)
    .join(' ')
  // Select.Label focuses the trigger without opening the popup, which a native <label> does (Base UI docs, "Labeling a select")
  const selectLabel = (
    <SelectPrimitive.Label
      className={cn(
        'text-sm leading-none font-medium select-none',
        error && 'text-destructive'
      )}
    >
      {label}
    </SelectPrimitive.Label>
  )
  const trigger = (
    <>
      <SelectTrigger
        id={id}
        className="w-full"
        aria-invalid={!!error}
        aria-describedby={describedBy || undefined}
      >
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          <SelectLabel>{placeholder}</SelectLabel>
          {options.map((option) => (
            <SelectItem key={option.value ?? ''} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </>
  )

  return (
    <_Select
      key={resetKey}
      name={name}
      defaultValue={defaultValue}
      onValueChange={onValueChange}
      disabled={disabled}
      items={options}
    >
      {layout === 'row' ? (
        <SettingsRow
          label={selectLabel}
          description={description}
          descriptionId={descriptionId}
          error={error}
          errorId={errorId}
          className={className}
        >
          {trigger}
        </SettingsRow>
      ) : (
        <div className={cn('grid content-start gap-3', className)} {...props}>
          {selectLabel}
          {trigger}
          {description && (
            <p
              id={descriptionId}
              className="-mt-1 text-sm text-muted-foreground"
            >
              {description}
            </p>
          )}
          {error && (
            <p id={errorId} className="relative bottom-3 text-destructive">
              {error}
            </p>
          )}
        </div>
      )}
    </_Select>
  )
}
