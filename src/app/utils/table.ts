// The first column stays on screen while the others scroll (#90, #302). The row's hover color is layered as an
// image, since the cell needs an opaque background to hide what scrolls under it
export const STICKY_COLUMN_CLASS_NAME =
  'sticky left-0 z-10 bg-background shadow-[inset_-1px_0_0_var(--color-border)] in-[tr:is(:hover,:has([aria-expanded=true]))]:bg-linear-to-r in-[tr:is(:hover,:has([aria-expanded=true]))]:from-muted/50 in-[tr:is(:hover,:has([aria-expanded=true]))]:to-muted/50'
