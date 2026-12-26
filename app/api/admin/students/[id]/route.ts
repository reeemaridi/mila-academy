import { NextRequest, NextResponse } from 'next/server'
import { getSession, requireRole } from '@/lib/api-auth'
import { getSupabaseAdmin } from '@/lib/supabase-admin'
import { STUDENT_FIELDS, PAYMENT_FIELDS, paymentProblem, pick, readJson, dbError, badRequest, unauthorized, notFound, stripPayments } from '@/lib/api-fields'
import { removeOwnerDocuments } from '@/lib/server/documents'
import { coachTeamIds, inCoachScope } from '@/lib/server/coach-scope'
import { withStats } from '@/lib/server/student-stats'

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession()
  if (!session) return unauthorized()

  const { id } = await params

  // Parents and students may only read the record they're linked to. Previously
  // this endpoint returned any student to any logged-in account, so a parent
  // could change the id in the URL and read another family's medical notes,
  // emergency contacts and payment status.
  if (session.role === 'parent' || session.role === 'student') {
    if (!session.studentId || session.studentId !== id) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }
  }

  const { data: found, error } = await getSupabaseAdmin().from('students').select('*').eq('id', id).maybeSingle()
  if (error) return dbError('students.get', error)
  if (!found) return notFound('Student not found')
  const [data] = await withStats([found as Record<string, unknown> & { id: string; team_id: string | null; academy: string }])
  // "Coach Notes (private)" are for staff: they used to be sent to the
  // student's own parent/student login too.
  if (session.role === 'parent' || session.role === 'student') {
    const { notes: _notes, ...rest } = data as Record<string, unknown>
    // The child's own login doesn't see fees either (see lib/server/payments.ts).
    const visible = session.role === 'student' ? stripPayments(rest) : rest
    return NextResponse.json({ data: { ...visible, notes: '' } })
  }
  if (session.role === 'coach') {
    const ok = inCoachScope(await coachTeamIds(session), session, data)
    if (!ok) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    if (!session.user.can_view_payments) return NextResponse.json({ data: stripPayments(data) })
  }
  return NextResponse.json({ data })
}

// Also used to archive/restore — pass { archived_at: <ISO string> } to archive,
// or { archived_at: null } to restore.
// Admins may change any field. A coach may change the coach notes of students
// in their own teams, and, if an administrator allowed them to handle payments
// (can_view_payments), the payment fields too.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession()
  if (!session) return unauthorized()
  const isAdmin = session.role === 'admin'
  const isCoach = session.role === 'coach'
  const isPaymentsCoach = isCoach && !!session.user.can_view_payments
  if (!isAdmin && !isCoach) return unauthorized()

  const { id } = await params
  const body = await readJson(req)
  if (!body) return badRequest('Invalid JSON body')

  // Whitelisted — an unfiltered update let a caller rewrite `id` or `created_at`.
  const values = pick(body, isAdmin ? STUDENT_FIELDS : isPaymentsCoach ? [...PAYMENT_FIELDS, 'notes'] : ['notes'])
  if (Object.keys(values).length === 0) return badRequest(isAdmin ? 'No updatable fields provided' : isPaymentsCoach ? 'You can only change payment details and notes' : 'You can only change the notes')
  if (Object.hasOwn(values, 'notes') && (typeof values.notes !== 'string' || values.notes.length > 5000)) return badRequest('Notes are too long (5000 characters)')

  if (Object.hasOwn(values, 'name') && (typeof values.name !== 'string' || !values.name.trim())) return badRequest('name is required')
  if (Object.hasOwn(values, 'academy') && values.academy !== 'MFA' && values.academy !== 'MBA') return badRequest('academy must be MFA or MBA')

  const problem = paymentProblem(values)
  if (problem) return badRequest(problem)

  if (!isAdmin) {
    const { data: s } = await getSupabaseAdmin().from('students').select('team_id, academy').eq('id', id).maybeSingle()
    if (!s) return notFound('Student not found')
    const inScope = inCoachScope(await coachTeamIds(session), session, s)
    if (!inScope) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const { data, error } = await getSupabaseAdmin()
    .from('students').update(values).eq('id', id).select().maybeSingle()
  if (error) return dbError('students.update', error)
  if (!data) return notFound('Student not found')

  // The linked parent/student login follows the student to their new academy.
  if (Object.hasOwn(values, 'academy')) {
    const { error: loginError } = await getSupabaseAdmin()
      .from('app_users').update({ academies: [data.academy] }).eq('student_id', id).in('role', ['parent', 'student'])
    if (loginError) console.error('[api:students.update-login]', loginError.message)
  }
  return NextResponse.json({ data })
}

// Permanent delete — admin only. A linked login is removed with the student.
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await requireRole('admin'))) return unauthorized()

  const { id } = await params
  const db = getSupabaseAdmin()
  await removeOwnerDocuments('student', id)
  // Their linked logins go too, along with any files those accounts hold.
  const { data: logins } = await db.from('app_users').select('id').eq('student_id', id).in('role', ['parent', 'student'])
  for (const l of logins ?? []) await removeOwnerDocuments('user', l.id)
  await db.from('app_users').delete().eq('student_id', id).in('role', ['parent', 'student'])
  const { error, count } = await db
    .from('students').delete({ count: 'exact' }).eq('id', id)
  if (error) return dbError('students.delete', error)
  if (!count) return notFound('Student not found')
  return NextResponse.json({ ok: true })
}
