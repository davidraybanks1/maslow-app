export const DEFAULT_NOTIF_TYPES = { streaks: true, skips: true, plain: true }

export function practiceNotifCopy({ labels, streak, daysSinceLast, types }) {
  const t = { ...DEFAULT_NOTIF_TYPES, ...(types || {}) }

  if (labels.length > 1) {
    if (t.plain === false) return null
    const lower = labels
    const title = labels.length === 2
      ? `${lower[0]} and ${lower[1]}`
      : `${lower[0]}, ${lower[1]} and ${lower[2]}`
    return { title, body: 'this is usually about when you do them.' }
  }

  const label = labels[0]

  // The words match the reminders screen: the title is the practice's own
  // name, and nothing counts days or states a history. Which of the three is
  // sent still depends on the recent days; only the wording does not say so.
  if (streak >= 3) {
    if (t.streaks === false) return null
    return { title: label, body: 'today too, if you’re up for it.' }
  }

  if (daysSinceLast !== null && daysSinceLast >= 3) {
    if (t.skips === false) return null
    return { title: label, body: 'no rush. it’s here when you want it.' }
  }

  if (t.plain === false) return null
  return { title: label, body: 'this is usually about when you do it.' }
}

// One checklist item at its own time: the practice as the title, the item as
// the body, nothing else. It only arrives when the item isn't ticked yet.
export function checklistItemNotifCopy({ practiceLabel, item }) {
  return { title: practiceLabel, body: item }
}
