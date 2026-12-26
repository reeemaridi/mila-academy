// Billing periods and the month's money figures, from the payment ledger
// (the `payments` table, through /api/admin/payments).
//
// The academy starts billing in January 2027: no month before that is offered,
// and nothing is counted as owed for a month until that month has begun. With
// no payments recorded yet, revenue and outstanding are therefore 0.
//
// These used to come from a fixed list of six 2026 months, a $150 fee written
// into the code, and marks kept in each browser's localStorage, so the totals
// were made up and differed from one computer to the next.
import { handleUnauthorized } from '@/lib/auth'
import type { StudentRow } from '../students/data'

export const BILLING_START = '2027-01'

export type PayStatus = 'paid' | 'unpaid' | 'partial'
export type PayMethod = 'cash' | 'bank' | 'whatsapp'

export interface LedgerRow {
  id: string
  student_id: string
  period_type: 'monthly' | 'per_session'
  /** "YYYY-MM" for monthly, "YYYY-MM-DD" for per-session */
  period_label: string
  amount: number
  status: PayStatus
  paid_date: string | null
  method: PayMethod | null
  notes: string
}

const pad = (n: number) => String(n).padStart(2, '0')

/** This month as "YYYY-MM", in the browser's own time zone. */
export function thisMonth(now = new Date()): string {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}`
}

/** "2027-01" → "January 2027" */
export function monthLabel(key: string): string {
  const [y, m] = key.split('-').map(Number)
  return new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
}

/**
 * Every billing month, oldest first: January 2027 through December of this
 * year (or of 2027 while it is still 2026), so the whole year is always listed.
 */
export function billingMonths(now = new Date()): string[] {
  const startYear = Number(BILLING_START.slice(0, 4))
  const lastYear = Math.max(startYear, now.getFullYear())
  const out: string[] = []
  for (let y = startYear; y <= lastYear; y++) {
    for (let m = 1; m <= 12; m++) {
      const key = `${y}-${pad(m)}`
      if (key >= BILLING_START) out.push(key)
    }
  }
  return out
}

/** The month to show by default: this month, or January 2027 before billing starts. */
export function currentBillingMonth(now = new Date()): string {
  const m = thisMonth(now)
  return m < BILLING_START ? BILLING_START : m
}

/** Nothing is owed for a month that has not started yet. */
export function monthHasStarted(key: string, now = new Date()): boolean {
  return key <= thisMonth(now)
}

async function json(res: Response) {
  const body = await res.json().catch(() => ({}))
  if (res.status === 401) throw new Error(await handleUnauthorized())
  if (!res.ok) throw new Error(body?.error ?? `Request failed (${res.status})`)
  return body
}

/** Every ledger record of one month (monthly rows and per-session days). */
export async function fetchMonthPayments(month: string): Promise<LedgerRow[]> {
  const { data } = await json(await fetch(`/api/admin/payments?month=${month}`, { cache: 'no-store' }))
  return data as LedgerRow[]
}

/** Every ledger record since billing started. */
export async function fetchAllPayments(): Promise<LedgerRow[]> {
  const { data } = await json(await fetch(`/api/admin/payments?from=${BILLING_START}`, { cache: 'no-store' }))
  return data as LedgerRow[]
}

export async function recordPayment(input: Omit<LedgerRow, 'id' | 'notes'> & { notes?: string }): Promise<LedgerRow> {
  const { data } = await json(await fetch('/api/admin/payments', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
  }))
  return data as LedgerRow
}

export async function updatePayment(id: string, patch: Partial<Pick<LedgerRow, 'amount' | 'status' | 'method' | 'paid_date' | 'notes'>>): Promise<LedgerRow> {
  const { data } = await json(await fetch(`/api/admin/payments/${id}`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch),
  }))
  return data as LedgerRow
}

export interface StudentMonth {
  student: StudentRow
  /** The monthly record for the month, if one was recorded. */
  monthly: LedgerRow | null
  /** Per-session records on days of the month. */
  sessions: LedgerRow[]
  /** What the student is expected to pay for the month. */
  due: number
  /** What was actually received for the month (paid and part-paid records). */
  paid: number
  /** due − paid, never negative, and 0 until the month has started. */
  outstanding: number
  status: PayStatus
}

const received = (r: LedgerRow) => (r.status === 'unpaid' ? 0 : Number(r.amount) || 0)

/**
 * One student's position for a month.
 *  - monthly billing: due is the fee on the student's record (or the recorded
 *    amount if no fee is set); paid is what the month's record says was received.
 *  - per-session billing: due is the total of the sessions recorded that month.
 */
export function studentMonth(student: StudentRow, rows: LedgerRow[], month: string, now = new Date()): StudentMonth {
  const mine = rows.filter(r => r.student_id === student.id)
  const monthly = mine.find(r => r.period_type === 'monthly' && r.period_label === month) ?? null
  const sessions = mine.filter(r => r.period_type === 'per_session' && r.period_label.startsWith(`${month}-`))
  const fee = Number(student.payment_amount) || 0

  let due: number
  if (student.payment_type === 'per_session') {
    due = sessions.reduce((s, r) => s + (Number(r.amount) || 0), 0) + (monthly ? Math.max(fee, Number(monthly.amount) || 0) : 0)
  } else {
    due = fee > 0 ? fee : (monthly ? Number(monthly.amount) || 0 : 0)
  }
  const paid = (monthly ? received(monthly) : 0) + sessions.reduce((s, r) => s + received(r), 0)
  const outstanding = monthHasStarted(month, now) ? Math.max(0, due - paid) : 0
  const status: PayStatus = due > 0 && paid >= due ? 'paid' : paid > 0 ? 'partial' : (due === 0 && (monthly?.status === 'paid')) ? 'paid' : 'unpaid'
  return { student, monthly, sessions, due, paid, outstanding, status }
}

export function monthTotals(list: StudentMonth[]) {
  return {
    collected: list.reduce((s, r) => s + r.paid, 0),
    outstanding: list.reduce((s, r) => s + r.outstanding, 0),
    paid: list.filter(r => r.status === 'paid').length,
    partial: list.filter(r => r.status === 'partial').length,
    // "Unpaid" means someone actually owes money now, not just "no record yet".
    unpaid: list.filter(r => r.outstanding > 0 && r.status === 'unpaid').length,
  }
}
