const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

type TMigration = { name: string | null; hash: string }

type TMigrationDifferences = {
  pending: string[]
  unknown: string[]
  changed: string[]
}

const isLocalDatabase = (url: string | undefined): boolean => {
  if (!url) return false
  try {
    return LOCAL_HOSTS.has(new URL(url).hostname)
  } catch {
    return false
  }
}

const isLocalTestDatabase = (url: string | undefined): boolean =>
  isLocalDatabase(url) && new URL(url!).pathname.slice(1).endsWith('_test')

// The tests clear and populate their database, so they refuse any other one, production above all
// (#291). DATABASE_URL_UNPOOLED only exists in a hosted environment, so its presence means one leaked
const assertTestDatabase = (
  environment: Record<string, string | undefined>
): void => {
  if (environment.DATABASE_URL_UNPOOLED) {
    throw new Error(
      'Refusing to run the tests with DATABASE_URL_UNPOOLED set: only a hosted database has it'
    )
  }
  if (
    environment.DATABASE_URL &&
    !isLocalTestDatabase(environment.DATABASE_URL)
  ) {
    throw new Error(
      'Refusing to run the tests against a database that is not local and named *_test'
    )
  }
}

const findMigrationDifferences = (
  local: TMigration[],
  applied: TMigration[]
): TMigrationDifferences => {
  const appliedByName = new Map(
    applied.flatMap((migration) =>
      migration.name ? [[migration.name, migration.hash]] : []
    )
  )
  const localNames = new Set(local.map((migration) => migration.name))

  return {
    pending: local
      .filter((migration) => !appliedByName.has(migration.name!))
      .map((migration) => migration.name!),
    unknown: appliedByName
      .keys()
      .filter((name) => !localNames.has(name))
      .toArray(),
    changed: local
      .filter((migration) => {
        const hash = appliedByName.get(migration.name!)
        return hash !== undefined && hash !== migration.hash
      })
      .map((migration) => migration.name!)
  }
}

const hasMigrationDifferences = (differences: TMigrationDifferences): boolean =>
  Object.values(differences).some((names) => names.length > 0)

export {
  assertTestDatabase,
  findMigrationDifferences,
  hasMigrationDifferences,
  isLocalDatabase,
  isLocalTestDatabase
}
export type { TMigration, TMigrationDifferences }
