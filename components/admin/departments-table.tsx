"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { createClient } from "@/lib/supabase/client"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Edit, Trash2, Monitor, ExternalLink, Settings, Loader2 } from "lucide-react"
import { cleanDepartmentCode, departmentCodeProblem, departmentErrorText } from "@/lib/department-code"
import { refreshDepartmentScreens } from "@/lib/screens"

type Department = { id: string; name: string; code: string; color: string }
import Link from "next/link"

interface DepartmentsTableProps {
  departments: Department[]
  /** מחיקת מחלקה — רק למנהל עם גישה מלאה */
  canDelete?: boolean
}

/** מה נמחק יחד עם המחלקה (נספר כשפותחים את חלון המחיקה) */
type Impact = { activities: number; residents: number }

const sameName = (a: string, b: string) => a.replace(/\s+/g, " ").trim() === b.replace(/\s+/g, " ").trim()

export function DepartmentsTable({ departments, canDelete = false }: DepartmentsTableProps) {
  const router = useRouter()
  const [deleting, setDeleting] = useState<Department | null>(null)
  const [impact, setImpact] = useState<Impact | null>(null)
  const [moveTo, setMoveTo] = useState("")
  const [confirmText, setConfirmText] = useState("")
  const [editingDept, setEditingDept] = useState<Department | null>(null)
  const [editForm, setEditForm] = useState({ name: "", code: "", color: "" })
  const [isDeleting, setIsDeleting] = useState(false)
  const [isSaving, setIsSaving] = useState(false)

  const [error, setError] = useState("")

  const openDelete = async (dept: Department) => {
    setEditingDept(null)
    setDeleting(dept)
    setImpact(null)
    setMoveTo("")
    setConfirmText("")
    setError("")
    const supabase = createClient()
    const [acts, res] = await Promise.all([
      supabase.from("activities").select("id", { count: "exact", head: true }).eq("department_id", dept.id),
      supabase.from("residents").select("id", { count: "exact", head: true }).eq("department_id", dept.id),
    ])
    if (acts.error || res.error) { setError("לא הצלחנו לבדוק מה יש במחלקה. בדקו את החיבור ופתחו שוב."); return }
    setImpact({ activities: acts.count ?? 0, residents: res.count ?? 0 })
  }

  const handleDelete = async () => {
    if (!deleting || !impact || !sameName(confirmText, deleting.name)) return
    setIsDeleting(true)
    setError("")
    const supabase = createClient()
    // הדיירים לא נמחקים: עוברים למחלקה אחרת, או נשארים בלי מחלקה (ואז משייכים אותם בעמוד הדיירים)
    if (impact.residents) {
      const moved = await supabase.from("residents").update({ department_id: moveTo || null }).eq("department_id", deleting.id)
      if (moved.error) { setIsDeleting(false); setError("הדיירים לא הועברו, ולכן המחלקה לא נמחקה: " + moved.error.message); return }
    }
    const { data, error: deleteError } = await supabase.from("departments").delete().eq("id", deleting.id).select("id")
    setIsDeleting(false)
    // לא נמחקה — החלון נשאר פתוח עם ההסבר
    if (deleteError) { setError("המחלקה לא נמחקה: " + departmentErrorText(deleteError)); return }
    if (!data?.length) { setError("המחלקה לא נמחקה (אולי כבר נמחקה, או שאין הרשאה). רעננו את העמוד ונסו שוב."); return }
    setDeleting(null)
    router.refresh()
  }

  const handleEdit = (dept: Department) => {
    setError("")
    setEditingDept(dept)
    setEditForm({ name: dept.name, code: dept.code, color: dept.color })
  }

  const handleSaveEdit = async () => {
    if (!editingDept) return
    setError("")
    const name = editForm.name.trim()
    const code = cleanDepartmentCode(editForm.code)
    if (!name) { setError("צריך שם למחלקה"); return }
    const problem = departmentCodeProblem(code)
    if (problem) { setError(problem); return }
    // הקוד הוא הכתובת של המסך: שינוי שלו מנתק את הטלוויזיות שפתוחות בכתובת הישנה
    if (code !== editingDept.code && !window.confirm(
      `שינוי הקוד משנה את הכתובת של המסך: /display/${code} במקום /display/${editingDept.code}.\n` +
      "טלוויזיות שפתוחות בכתובת הישנה יפסיקו להציג את הלוח עד שיעדכנו בהן את הכתובת. להמשיך?")) return
    setIsSaving(true)
    const supabase = createClient()
    const patch: Record<string, unknown> = { name, code, color: editForm.color }
    // שם חדש — התרגומים של השם הישן (למסך ההתמצאות) נמחקים, והשם יתורגם מחדש
    if (name !== editingDept.name) Object.assign(patch, { name_ar: null, name_ru: null, name_en: null })
    const { error: saveError } = await supabase.from("departments").update(patch).eq("id", editingDept.id)
    setIsSaving(false)
    if (saveError) { setError("לא נשמר: " + departmentErrorText(saveError)); return }
    // השם והצבע מופיעים מיד במסכים של המחלקה
    refreshDepartmentScreens(supabase, editingDept.id, 0)
    setEditingDept(null)
    router.refresh()
  }

  if (departments.length === 0) {
    return (
      <Card>
        <CardContent className="py-12 text-center">
          <p className="text-muted-foreground text-lg">
            אין מחלקות במערכת. לחץ על &quot;הוסף מחלקה&quot; כדי להתחיל.
          </p>
        </CardContent>
      </Card>
    )
  }

  const others = deleting ? departments.filter(d => d.id !== deleting.id) : []

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>רשימת מחלקות</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>צבע</TableHead>
                <TableHead>שם</TableHead>
                <TableHead>קוד</TableHead>
                <TableHead>פעולות</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {departments.map((dept) => (
                <TableRow key={dept.id}>
                  <TableCell>
                    <div
                      className="w-8 h-8 rounded-full border"
                      style={{ backgroundColor: dept.color }}
                    />
                  </TableCell>
                  <TableCell className="font-medium">{dept.name}</TableCell>
                  <TableCell className="text-muted-foreground">{dept.code}</TableCell>
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-2">
                      {/* מסך */}
                      <Link href={`/display/${dept.code}?preview=1`} target="_blank" title="פתיחת המסך">
                        <Button variant="outline" size="sm" className="gap-1">
                          <Monitor className="h-4 w-4" />
                          <ExternalLink className="h-3 w-3" />
                          <span className="sr-only">פתיחת המסך</span>
                        </Button>
                      </Link>
                      {/* הגדרות מסך */}
                      <Link href={`/admin/display-settings/${dept.code}`} title="הגדרות המסך">
                        <Button variant="outline" size="sm" className="gap-1">
                          <Settings className="h-4 w-4" />
                          <span className="sr-only">הגדרות המסך</span>
                        </Button>
                      </Link>
                      {/* עריכה */}
                      <Button variant="outline" size="sm" className="gap-1" onClick={() => handleEdit(dept)}>
                        <Edit className="h-4 w-4" /> עריכה
                      </Button>
                      {/* מחיקה */}
                      {canDelete && (
                        <Button variant="outline" size="sm" className="gap-1 text-destructive hover:text-destructive" onClick={() => openDelete(dept)}>
                          <Trash2 className="h-4 w-4" /> מחיקה
                        </Button>
                      )}
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {/* מחיקת מחלקה */}
      <Dialog open={!!deleting} onOpenChange={(open) => { if (!open && !isDeleting) { setDeleting(null); setError("") } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>מחיקת המחלקה «{deleting?.name}»</DialogTitle>
            <DialogDescription>אי אפשר לבטל את המחיקה.</DialogDescription>
          </DialogHeader>
          {!impact && !error ? (
            <p className="flex items-center gap-2 py-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" /> בודקים מה יש במחלקה…</p>
          ) : impact && deleting && (
            <div className="space-y-4">
              <ul className="list-disc space-y-1 ps-5 text-sm leading-relaxed">
                <li>{impact.activities ? `${impact.activities} פעילויות בלוח של המחלקה יימחקו.` : "אין פעילויות בלוח של המחלקה."}</li>
                <li>הגדרות המסך, המודעה, התמונות והנושאים של המחלקה יימחקו.</li>
                <li>טלוויזיה שמציגה את הכתובת <span dir="ltr">/display/{deleting.code}</span> תפסיק להציג לוח.</li>
              </ul>
              {impact.residents > 0 && (
                <div>
                  <label htmlFor="move-residents" className="text-sm font-medium">
                    {impact.residents === 1 ? "דייר אחד רשום" : `${impact.residents} דיירים רשומים`} במחלקה. הם לא יימחקו:
                  </label>
                  <select id="move-residents" value={moveTo} onChange={(e) => setMoveTo(e.target.value)}
                    className="mt-1 h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
                    <option value="">להשאיר בלי מחלקה (משייכים אחר כך בעמוד ״דיירים״)</option>
                    {others.map(d => <option key={d.id} value={d.id}>להעביר למחלקה {d.name}</option>)}
                  </select>
                </div>
              )}
              <div>
                <label htmlFor="confirm-dept-name" className="text-sm font-medium">כדי לאשר, כותבים את שם המחלקה: <b>{deleting.name}</b></label>
                <Input id="confirm-dept-name" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoComplete="off" className="mt-1" />
              </div>
            </div>
          )}
          {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{error}</p>}
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => { setDeleting(null); setError("") }} disabled={isDeleting}>
              ביטול
            </Button>
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={isDeleting || !impact || !deleting || !sameName(confirmText, deleting.name)}
            >
              {isDeleting ? "מוחקים..." : "מחיקה לצמיתות"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit Dialog */}
      <Dialog open={!!editingDept} onOpenChange={() => { setEditingDept(null); setError("") }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>עריכת מחלקה</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div>
              <label className="text-sm font-medium">שם המחלקה</label>
              <Input
                value={editForm.name}
                onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
              />
            </div>
            <div>
              <label className="text-sm font-medium">קוד</label>
              <Input
                value={editForm.code}
                onChange={(e) => setEditForm({ ...editForm, code: e.target.value })}
                dir="ltr"
              />
              <p className="text-xs text-muted-foreground mt-1">
                הקוד הוא הכתובת של המסך (<span dir="ltr">/display/{cleanDepartmentCode(editForm.code) || "…"}</span>). משנים אותו רק אם חייבים.
              </p>
            </div>
            <div>
              <label className="text-sm font-medium">צבע</label>
              <div className="flex gap-2">
                <Input
                  type="color"
                  value={editForm.color}
                  onChange={(e) => setEditForm({ ...editForm, color: e.target.value })}
                  className="w-16 h-10 p-1"
                />
                <Input
                  value={editForm.color}
                  onChange={(e) => setEditForm({ ...editForm, color: e.target.value })}
                  className="flex-1"
                />
              </div>
            </div>
          </div>
          {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-700">{error}</p>}
          <DialogFooter className="gap-2 sm:justify-between">
            {canDelete && editingDept ? (
              <Button variant="ghost" className="gap-1 text-destructive hover:text-destructive" onClick={() => openDelete(editingDept)}>
                <Trash2 className="h-4 w-4" /> מחיקת המחלקה
              </Button>
            ) : <span />}
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setEditingDept(null)}>
                ביטול
              </Button>
              <Button onClick={handleSaveEdit} disabled={isSaving}>
                {isSaving ? "שומר..." : "שמור"}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
