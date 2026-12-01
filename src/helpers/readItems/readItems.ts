import { ISSUE_SEPARATOR, ISSUES_SEPARATOR, PATH_SEPARATOR, ROOT_PATH } from "./constants"
import type { IssuesOfProps, IssuesTextProps, ItemIssue, ReadItems, ReadItemsProps } from "./types"

/** A parse's issues, each as its path and code alone: never a value, which may be anything the answer held. */
function issuesOf({ error }: IssuesOfProps): ItemIssue[] {
  return error.issues.map(issue => ({
    path: issue.path.length === 0 ? ROOT_PATH : issue.path.map(step => String(step)).join(PATH_SEPARATOR),
    code: issue.code,
  }))
}

/** Issues in one line, for a log or a decline's reason: `payload.kind:invalid_value, reason:invalid_value`. */
function issuesText({ issues }: IssuesTextProps): string {
  return issues.map(issue => `${issue.path}${ISSUE_SEPARATOR}${issue.code}`).join(ISSUES_SEPARATOR)
}

/**
 * A list read item by item against the schema of one: an item that doesn't read is set aside with its issues, and
 * the rest read, so one item of a new shape never makes the whole list unreadable.
 */
function readItems<T>({ items, schema }: ReadItemsProps<T>): ReadItems<T> {
  const read: T[] = []
  const unreadable: ReadItems<T>["unreadable"] = []
  items.forEach((item, index) => {
    const parsed = schema.safeParse(item)
    if (parsed.success) {
      read.push(parsed.data)
      return
    }
    unreadable.push({ index, item, issues: issuesOf({ error: parsed.error }) })
  })
  return { read, unreadable }
}

export { issuesOf, issuesText, readItems }
