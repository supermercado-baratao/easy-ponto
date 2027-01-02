type TPreviewUser = { id: string; name: string; detail?: string }

// Who a batch saves for, and who it leaves out and why
export const BulkPreview = ({
  idPrefix,
  summary,
  includedTitle,
  users,
  excluded
}: {
  idPrefix: string
  // What happens to one employee and to many, such as "recebe a justificativa"
  summary: { one: string; many: string }
  includedTitle: string
  users: TPreviewUser[]
  excluded: { user: TPreviewUser; label: string }[]
}) => (
  <>
    <p className="text-sm">
      {users.length === 1
        ? `1 funcionário ${summary.one}`
        : `${users.length} funcionários ${summary.many}`}
      {excluded.length > 0 &&
        (excluded.length === 1
          ? ' e 1 fica de fora'
          : ` e ${excluded.length} ficam de fora`)}
      .
    </p>
    {excluded.length > 0 && (
      <section
        aria-labelledby={`${idPrefix}-excluded-title`}
        className="flex flex-col gap-2 text-sm"
      >
        <h3 id={`${idPrefix}-excluded-title`} className="font-medium">
          Ficam de fora
        </h3>
        <ul className="flex flex-col gap-1">
          {excluded.map(({ user, label }) => (
            <li key={user.id}>
              {user.name}:{' '}
              <span className="text-muted-foreground">{label}</span>
            </li>
          ))}
        </ul>
      </section>
    )}
    {users.length > 0 && (
      <section
        aria-labelledby={`${idPrefix}-included-title`}
        className="flex flex-col gap-2 text-sm"
      >
        <h3 id={`${idPrefix}-included-title`} className="font-medium">
          {includedTitle}
        </h3>
        <ul className="flex flex-col gap-1">
          {users.map((user) => (
            <li key={user.id}>
              {user.name}
              {user.detail && (
                <span className="text-muted-foreground">{`: ${user.detail}`}</span>
              )}
            </li>
          ))}
        </ul>
      </section>
    )}
  </>
)
