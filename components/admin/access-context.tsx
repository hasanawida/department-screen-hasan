"use client"

// ההרשאות של המנהל המחובר, לרכיבים שרצים בדפדפן (נקבעות בשרת, ב-layout של הניהול).
// מחוץ לניהול (עמודי צוות וכו׳) אין ספק — ואז הכל פתוח כמו קודם.
import { createContext, useContext } from "react"
import { FULL_ACCESS, type AdminAccess } from "@/lib/admin-access"

const AccessContext = createContext<AdminAccess>(FULL_ACCESS)

export function AdminAccessProvider({ access, children }: { access: AdminAccess; children: React.ReactNode }) {
  return <AccessContext.Provider value={access}>{children}</AccessContext.Provider>
}

export function useAdminAccess(): AdminAccess {
  return useContext(AccessContext)
}
