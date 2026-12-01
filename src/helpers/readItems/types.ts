import type { z } from "zod"

/** Where an answer didn't read, and how: a field's path and zod's issue code, never the value found there. */
type ItemIssue = { path: string; code: string }

/** An item of a list that didn't read against its schema: its place, the item as answered, and its issues. */
type UnreadableItem = { index: number; item: unknown; issues: ItemIssue[] }

/** A list read item by item: the items that read, and those that didn't. */
type ReadItems<T> = { read: T[]; unreadable: UnreadableItem[] }

type ReadItemsProps<T> = { items: readonly unknown[]; schema: z.ZodType<T> }

type IssuesOfProps = { error: z.ZodError }

type IssuesTextProps = { issues: readonly ItemIssue[] }

export type { IssuesOfProps, IssuesTextProps, ItemIssue, ReadItems, ReadItemsProps, UnreadableItem }
