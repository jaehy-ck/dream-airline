export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

type MemberRow = {
  id: string
  student_id: string
  name: string
  birth_date_hash: string | null
  admin_password_hash: string | null
  password_hash: string | null
  role: 'user' | 'admin'
  created_at: string
  last_login_at: string | null
}

export type Database = {
  public: {
    Tables: {
      members: {
        Row: MemberRow
        Insert: never
        Update: never
        Relationships: []
      }
      auth_attempts: {
        Row: {
          id: number
          student_id: string
          action: string
          success: boolean
          created_at: string
        }
        Insert: never
        Update: never
        Relationships: []
      }
    }
    Views: Record<string, never>
    Functions: {
      auth_begin_login: {
        Args: { p_student_id: string; p_name: string }
        Returns: Json
      }
      auth_signup: {
        Args: { p_student_id: string; p_name: string; p_birth_date: string; p_password: string }
        Returns: Json
      }
      auth_verify_member_password: {
        Args: { p_student_id: string; p_name: string; p_password: string }
        Returns: Json
      }
      auth_verify_admin_password: {
        Args: { p_student_id: string; p_name: string; p_password: string }
        Returns: Json
      }
    }
    Enums: {
      member_role: 'user' | 'admin'
    }
    CompositeTypes: Record<string, never>
  }
}
