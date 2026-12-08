export const getPeriod = (
  formData: FormData
): { initialDate?: string; finalDate?: string } => ({
  initialDate: formData.get('inicio')?.toString() || undefined,
  finalDate: formData.get('fim')?.toString() || undefined
})
