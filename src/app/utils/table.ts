// The first column stays on screen while the others scroll (#90, #302). The row's hover color is layered as an
// image, since the cell needs an opaque background to hide what scrolls under it
export const STICKY_COLUMN_CLASS_NAME =
  'sticky left-0 z-10 max-w-40 bg-background whitespace-normal sm:max-w-none shadow-[inset_-1px_0_0_var(--color-border)] in-[tr:is(:hover,:has([aria-expanded=true]))]:bg-linear-to-r in-[tr:is(:hover,:has([aria-expanded=true]))]:from-muted/50 in-[tr:is(:hover,:has([aria-expanded=true]))]:to-muted/50'

// The menu of the row stays on screen too, instead of after every column (#361)
export const STICKY_ACTIONS_CLASS_NAME =
  'sticky right-0 z-10 bg-background in-[tr:is(:hover,:has([aria-expanded=true]))]:bg-linear-to-r in-[tr:is(:hover,:has([aria-expanded=true]))]:from-muted/50 in-[tr:is(:hover,:has([aria-expanded=true]))]:to-muted/50'
