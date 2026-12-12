import { randomUUID } from 'node:crypto'

import type { TAuditActor } from '@/models/audit-event/utils'

// `audit_events.actor_id` has no foreign key, so the tests write as a member without an account
export const TEST_ACTOR: TAuditActor = {
  id: randomUUID(),
  name: 'Equipe de testes'
}
