import { NextRequest, NextResponse } from 'next/server'
import { getSession, type ApiSession } from '@/lib/api-auth'
import { coachTeamIds } from '@/lib/server/coach-scope'
import { getSupabaseAdmin } from '@/lib/supabase-admin'
import { readJson, dbError, badRequest, unauthorized } from '@/lib/api-fields'
import { isUuid } from '@/lib/server/documents'
import { PAYMENT_COLUMNS, paymentAccess, paymentRowProblem } from '@/lib/server/payments'

const forbidden = () => NextResponse.json({ error: 'Forbidden' }, { status: 403 })

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/

// GET /api/admin/payments?month=YYYY-MM   → every record of that month (monthly rows for the
//                                           month and per-session rows on its days)
// GET /api/admin/payments?from=YYYY-MM    → every record from that month on
// Admins see all students; coaches an administrator allowed see their own teams.
async function listPeriod(session: ApiSession, month: string | null, from: string | null) {
  if (session.role !== 'admin' && !(session.role === 'coach' && session.user.can_view_payments)) return forbidden()

  let query = getSupabaseAdmin().from('payments').select(`${PAYMENT_COLUMNS}, students!inner(team_id, academy)`)
    .order('period_label', { ascending: false })
    .limit(20_000)
  if (month) query = query.or(`period_label.eq.${month},period_label.like.${month}-%`)
  if (from) query = query.gte('period_label', from)
  if (session.role === 'coach') {
    const ids = await coachTeamIds(session)
    query = ids ? query.in('students.team_id', ids) : query.in('students.academy', session.academies)
  }

  const { data, error } = await query
  if (error) return dbError('payments.list-period', error)
  const rows = (data ?? []).map(r => {
    const { students: _s, ...row } = r as Record<string, unknown>
    return row
  })
  return NextResponse.json({ data: rows })
}

// GET /api/admin/payments?student_id=<uuid>  → that student's payment records, newest period first
export async function GET(req: NextRequest) {
  const session = await getSession()
  if (!session) return unauthorized()

  const params = req.nextUrl.searchParams
  const month = params.get('month'), from = params.get('from')
  if (month !== null || from !== null) {
    if (month !== null && !MONTH.test(month)) return badRequest('month must look like 2027-01')
    if (from !== null && !MONTH.test(from)) return badRequest('from must look like 2027-01')
    return listPeriod(session, month, from)
  }

  const studentId = params.get('student_id')
  if (!isUuid(studentId)) return badRequest('student_id is required')
  if (!(await paymentAccess(session, studentId)).view) return forbidden()

  const { data, error } = await getSupabaseAdmin()
    .from('payments').select(PAYMENT_COLUMNS).eq('student_id', studentId)
    .order('period_label', { ascending: false })
  if (error) return dbError('payments.list', error)
  return NextResponse.json({ data })
}

// POST { student_id, period_type, period_label, amount, status?, method?, paid_date?, notes? }
export async function POST(req: NextRequest) {
  const session = await getSession()
  if (!session) return unauthorized()

  const body = await readJson(req)
  if (!body) return badRequest('Invalid JSON body')
  const studentId = body.student_id
  if (!isUuid(studentId)) return badRequest('student_id is required')
  if (!(await paymentAccess(session, studentId)).edit) return forbidden()

  for (const k of ['period_type', 'period_label', 'amount'] as const) {
    if (!Object.hasOwn(body, k)) return badRequest(`${k} is required`)
  }
  const values: Record<string, unknown> = {
    student_id: studentId,
    period_type: body.period_type,
    period_label: body.period_label,
    amount: body.amount,
    status: body.status ?? 'unpaid',
    method: body.method ?? null,
    paid_date: body.paid_date ?? null,
    notes: typeof body.notes === 'string' ? body.notes.trim() : '',
  }
  const problem = paymentRowProblem(values)
  if (problem) return badRequest(problem)

  // One record per student per period.
  const db = getSupabaseAdmin()
  const { data: existing } = await db.from('payments').select('id')
    .eq('student_id', studentId).eq('period_type', values.period_type as string).eq('period_label', values.period_label as string).limit(1)
  if (existing && existing.length > 0) {
    return NextResponse.json({ error: 'There is already a payment recorded for that period' }, { status: 409 })
  }

  // Marking paid without a date means "today".
  if (values.status !== 'unpaid' && !values.paid_date) values.paid_date = new Date().toISOString().slice(0, 10)

  const { data, error } = await db.from('payments').insert(values).select(PAYMENT_COLUMNS).single()
  if (error) return dbError('payments.create', error)
  return NextResponse.json({ data }, { status: 201 })
}
