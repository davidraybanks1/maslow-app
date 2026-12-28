// Since phase 45 a written line or a bloom with no file is kept in the outbox
// and sent later. A test that wants to see what reaches the (fake) server
// sends what is waiting for that person here, through the app's own sender,
// oldest first, and empties the list. -> the answers, in order.
import { outbox, sendOp } from '../../../src/lib/sync'
import { outboxKey } from '../../../src/lib/outbox'

export async function sendWaiting(userId) {
  const answers = []
  for (const op of outbox.waiting(userId)) answers.push(await sendOp(op))
  localStorage.removeItem(outboxKey(userId))
  return answers
}

export const waiting = userId => outbox.waiting(userId)
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
