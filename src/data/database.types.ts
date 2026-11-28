// Generated from the groomers-bay Supabase project (Supabase MCP generate_typescript_types), trimmed to the
// Database type the client uses. Do not edit by hand: regenerate after each migration.
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      cars: {
        Row: {
          colour: string
          make: string
          rego: string
          slot: string | null
          status: Database["public"]["Enums"]["car_status"]
          yard_id: string | null
        }
        Insert: {
          colour: string
          make: string
          rego: string
          slot?: string | null
          status?: Database["public"]["Enums"]["car_status"]
          yard_id?: string | null
        }
        Update: {
          colour?: string
          make?: string
          rego?: string
          slot?: string | null
          status?: Database["public"]["Enums"]["car_status"]
          yard_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cars_yard_id_slot_fkey"
            columns: ["yard_id", "slot"]
            isOneToOne: true
            referencedRelation: "slots"
            referencedColumns: ["yard_id", "code"]
          },
        ]
      }
      feedback: {
        Row: {
          body: string
          created_at: string | null
          created_on: string
          id: string
          kind: Database["public"]["Enums"]["feedback_kind"] | null
          staff_id: string | null
          status: Database["public"]["Enums"]["feedback_status"]
        }
        Insert: {
          body: string
          created_at?: string | null
          created_on: string
          id?: string
          kind?: Database["public"]["Enums"]["feedback_kind"] | null
          staff_id?: string | null
          status?: Database["public"]["Enums"]["feedback_status"]
        }
        Update: {
          body?: string
          created_at?: string | null
          created_on?: string
          id?: string
          kind?: Database["public"]["Enums"]["feedback_kind"] | null
          staff_id?: string | null
          status?: Database["public"]["Enums"]["feedback_status"]
        }
        Relationships: [
          {
            foreignKeyName: "feedback_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
        ]
      }
      feedback_replies: {
        Row: {
          author_id: string
          body: string
          created_at: string
          feedback_id: string
          id: string
          seen_at: string | null
        }
        Insert: {
          author_id: string
          body: string
          created_at?: string
          feedback_id: string
          id?: string
          seen_at?: string | null
        }
        Update: {
          author_id?: string
          body?: string
          created_at?: string
          feedback_id?: string
          id?: string
          seen_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "feedback_replies_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feedback_replies_feedback_id_fkey"
            columns: ["feedback_id"]
            isOneToOne: false
            referencedRelation: "feedback"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feedback_replies_feedback_id_fkey"
            columns: ["feedback_id"]
            isOneToOne: false
            referencedRelation: "feedback_list"
            referencedColumns: ["id"]
          },
        ]
      }
      sections: {
        Row: {
          bays_per_row: number
          facing: Database["public"]["Enums"]["facing"]
          id: string
          name: string
          prefix: string
          row_count: number
          x: number
          y: number
          yard_id: string
        }
        Insert: {
          bays_per_row: number
          facing: Database["public"]["Enums"]["facing"]
          id?: string
          name: string
          prefix: string
          row_count: number
          x: number
          y: number
          yard_id: string
        }
        Update: {
          bays_per_row?: number
          facing?: Database["public"]["Enums"]["facing"]
          id?: string
          name?: string
          prefix?: string
          row_count?: number
          x?: number
          y?: number
          yard_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "sections_yard_id_fkey"
            columns: ["yard_id"]
            isOneToOne: false
            referencedRelation: "yards"
            referencedColumns: ["id"]
          },
        ]
      }
      task_photos: {
        Row: {
          path: string
          task_id: string
          uploaded_at: string
          uploaded_by: string
        }
        Insert: {
          path: string
          task_id: string
          uploaded_at?: string
          uploaded_by: string
        }
        Update: {
          path?: string
          task_id?: string
          uploaded_at?: string
          uploaded_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "task_photos_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_photos_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
        ]
      }
      slots: {
        Row: {
          code: string
          section_id: string | null
          vertical: boolean
          x: number
          y: number
          yard_id: string
        }
        Insert: {
          code: string
          section_id?: string | null
          vertical: boolean
          x: number
          y: number
          yard_id: string
        }
        Update: {
          code?: string
          section_id?: string | null
          vertical?: boolean
          x?: number
          y?: number
          yard_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "slots_section_id_fkey"
            columns: ["section_id"]
            isOneToOne: false
            referencedRelation: "sections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "slots_yard_id_fkey"
            columns: ["yard_id"]
            isOneToOne: false
            referencedRelation: "yards"
            referencedColumns: ["id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          device: string
          endpoint: string
          p256dh: string
          staff_id: string
        }
        Insert: {
          auth: string
          created_at?: string
          device?: string
          endpoint: string
          p256dh: string
          staff_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          device?: string
          endpoint?: string
          p256dh?: string
          staff_id?: string
        }
        Relationships: []
      }
      staff: {
        Row: {
          active: boolean
          id: string
          login: string
          name: string
          rank: number
          role: Database["public"]["Enums"]["staff_role"]
          shift_status: Database["public"]["Enums"]["shift_status"]
        }
        Insert: {
          active?: boolean
          id: string
          login: string
          name: string
          rank: number
          role: Database["public"]["Enums"]["staff_role"]
          shift_status?: Database["public"]["Enums"]["shift_status"]
        }
        Update: {
          active?: boolean
          id?: string
          login?: string
          name?: string
          rank?: number
          role?: Database["public"]["Enums"]["staff_role"]
          shift_status?: Database["public"]["Enums"]["shift_status"]
        }
        Relationships: []
      }
      staff_emails: {
        Row: {
          email_ready_alerts: boolean
          self_set_at: string | null
          staff_id: string
          work_email: string | null
        }
        Insert: {
          email_ready_alerts?: boolean
          self_set_at?: string | null
          staff_id: string
          work_email?: string | null
        }
        Update: {
          email_ready_alerts?: boolean
          self_set_at?: string | null
          staff_id?: string
          work_email?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "staff_emails_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: true
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
        ]
      }
      task_log: {
        Row: {
          action: Database["public"]["Enums"]["log_action"]
          at: string
          id: number
          note: string | null
          rego: string | null
          staff_id: string
          target_staff_id: string | null
          task_id: string | null
        }
        Insert: {
          action: Database["public"]["Enums"]["log_action"]
          at?: string
          id?: never
          note?: string | null
          rego?: string | null
          staff_id: string
          target_staff_id?: string | null
          task_id?: string | null
        }
        Update: {
          action?: Database["public"]["Enums"]["log_action"]
          at?: string
          id?: never
          note?: string | null
          rego?: string | null
          staff_id?: string
          target_staff_id?: string | null
          task_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "task_log_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "task_log_task_id_fkey"
            columns: ["task_id"]
            isOneToOne: false
            referencedRelation: "tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      tasks: {
        Row: {
          assigned_to: string | null
          created_at: string
          created_by: string
          details: string
          done_by: string | null
          edited_at: string | null
          finish_note: string | null
          finished_at: string | null
          flagged: boolean
          id: string
          priority: Database["public"]["Enums"]["task_priority"] | null
          rego: string | null
          scheduled_for: string | null
          start_by: string | null
          started_at: string | null
          status: Database["public"]["Enums"]["task_status"]
          type: Database["public"]["Enums"]["task_type"]
        }
        Insert: {
          assigned_to?: string | null
          created_at?: string
          created_by: string
          details?: string
          done_by?: string | null
          edited_at?: string | null
          finish_note?: string | null
          finished_at?: string | null
          flagged?: boolean
          id?: string
          priority?: Database["public"]["Enums"]["task_priority"] | null
          rego?: string | null
          scheduled_for?: string | null
          start_by?: string | null
          started_at?: string | null
          status?: Database["public"]["Enums"]["task_status"]
          type: Database["public"]["Enums"]["task_type"]
        }
        Update: {
          assigned_to?: string | null
          created_at?: string
          created_by?: string
          details?: string
          done_by?: string | null
          edited_at?: string | null
          finish_note?: string | null
          finished_at?: string | null
          flagged?: boolean
          id?: string
          priority?: Database["public"]["Enums"]["task_priority"] | null
          rego?: string | null
          scheduled_for?: string | null
          start_by?: string | null
          started_at?: string | null
          status?: Database["public"]["Enums"]["task_status"]
          type?: Database["public"]["Enums"]["task_type"]
        }
        Relationships: [
          {
            foreignKeyName: "tasks_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "tasks_created_by_fkey"
            columns: ["created_by"]
            isOneToOne: false
            referencedRelation: "staff"
            referencedColumns: ["id"]
          },
        ]
      }
      yards: {
        Row: {
          id: string
          name: string
          sort: number
        }
        Insert: {
          id: string
          name: string
          sort: number
        }
        Update: {
          id?: string
          name?: string
          sort?: number
        }
        Relationships: []
      }
    }
    Views: {
      feedback_list: {
        Row: {
          anonymous: boolean | null
          body: string
          created_at: string | null
          created_on: string
          id: string
          kind: Database["public"]["Enums"]["feedback_kind"] | null
          mine: boolean | null
          sender_name: string | null
          status: Database["public"]["Enums"]["feedback_status"]
        }
        Relationships: []
      }
      feedback_reply_list: {
        Row: {
          author_name: string | null
          body: string
          created_at: string
          feedback_id: string
          id: string
          mine: boolean | null
          seen_at: string | null
        }
        Relationships: [
          {
            foreignKeyName: "feedback_replies_feedback_id_fkey"
            columns: ["feedback_id"]
            isOneToOne: false
            referencedRelation: "feedback"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "feedback_replies_feedback_id_fkey"
            columns: ["feedback_id"]
            isOneToOne: false
            referencedRelation: "feedback_list"
            referencedColumns: ["id"]
          },
        ]
      }
      job_history: {
        Row: {
          asked_by: string | null
          assigned_to: string | null
          at: string | null
          details: string | null
          flagged: boolean | null
          id: string | null
          kind: string | null
          note: string | null
          rego: string | null
          type: Database["public"]["Enums"]["task_type"] | null
        }
        Relationships: []
      }
    }
    Functions: {
      add_staff: {
        Args: { p_id: string; p_login: string; p_name: string; p_role: Database["public"]["Enums"]["staff_role"] }
        Returns: undefined
      }
      end_sessions: { Args: { p_user: string }; Returns: undefined }
      log_pin_reset: { Args: { p_staff: string }; Returns: undefined }
      remove_push_subscription: { Args: { p_endpoint: string }; Returns: undefined }
      save_push_subscription: {
        Args: { p_auth: string; p_device?: string; p_endpoint: string; p_p256dh: string }
        Returns: undefined
      }
      set_email_ready_alerts: { Args: { p_on: boolean }; Returns: undefined }
      set_staff_active: { Args: { p_active: boolean; p_staff: string }; Returns: undefined }
      set_work_email: { Args: { p_email: string; p_staff: string }; Returns: undefined }
      update_staff: {
        Args: { p_name: string; p_role: Database["public"]["Enums"]["staff_role"]; p_staff: string }
        Returns: undefined
      }
      cancel_task: { Args: { p_task: string }; Returns: undefined }
      claim_task: { Args: { p_task: string }; Returns: undefined }
      create_task: {
        Args: {
          p_assigned_to?: string
          p_choice?: string
          p_details?: string
          p_done_by?: string
          p_priority?: Database["public"]["Enums"]["task_priority"]
          p_rego?: string
          p_scheduled_for?: string
          p_start_by?: string
          p_type: Database["public"]["Enums"]["task_type"]
        }
        Returns: string
      }
      finish_task: {
        Args: { p_flagged?: boolean; p_note?: string; p_task: string }
        Returns: undefined
      }
      release_task: { Args: { p_task: string; p_to: string }; Returns: undefined }
      remove_car: { Args: { p_note?: string; p_rego: string }; Returns: undefined }
      reset_demo: { Args: never; Returns: undefined }
      demo_mode: { Args: never; Returns: boolean }
      can_read_feedback: { Args: never; Returns: boolean }
      mark_feedback_seen: { Args: never; Returns: undefined }
      reply_feedback: { Args: { p_body: string; p_feedback: string }; Returns: undefined }
      send_feedback: {
        Args: { p_anonymous: boolean; p_body: string; p_kind?: string }
        Returns: string | null
      }
      set_feedback_status: { Args: { p_feedback: string; p_status: string }; Returns: undefined }
      set_car_status: {
        Args: { p_rego: string; p_status: Database["public"]["Enums"]["car_status"] }
        Returns: undefined
      }
      add_task_photo: {
        Args: { p_path: string; p_task: string }
        Returns: undefined
      }
      save_yard_layout: {
        Args: { p_name: string; p_sections: Json; p_slots: Json; p_yard: string }
        Returns: undefined
      }
      set_shift_status: {
        Args: { p_status: Database["public"]["Enums"]["shift_status"] }
        Returns: undefined
      }
      save_car: {
        Args: {
          p_colour: string
          p_is_new?: boolean
          p_make: string
          p_note?: string
          p_rego: string
          p_slot?: string
          p_yard?: string
        }
        Returns: undefined
      }
      start_task: { Args: { p_task: string }; Returns: undefined }
      update_task: {
        Args: {
          p_assigned_to: string
          p_details: string
          p_done_by: string
          p_expected_edited_at: string
          p_priority: Database["public"]["Enums"]["task_priority"]
          p_rego: string
          p_scheduled_for: string
          p_start_by: string
          p_task: string
        }
        Returns: undefined
      }
    }
    Enums: {
      log_action:
        | "created"
        | "sorted_myself"
        | "started"
        | "finished"
        | "cancelled"
        | "car_saved"
        | "car_removed"
        | "edited"
        | "shift_changed"
        | "car_status"
        | "yard_edited"
        | "photo_added"
        | "staff_added"
        | "staff_changed"
        | "pin_reset"
        | "claimed"
        | "reassigned"
        | "released"
        | "code_sign_in"
      car_status: "needs_groom" | "ready" | "sold" | "on_hold"
      facing: "gate" | "left" | "right"
      feedback_kind: "bug" | "idea" | "like"
      feedback_status: "received" | "working" | "fixed"
      shift_status: "on_shift" | "on_break" | "off"
      staff_role: "groomer" | "sales" | "manager" | "gm" | "admin"
      task_priority: "low" | "medium" | "high"
      task_status: "queued" | "in_progress" | "done" | "cancelled"
      task_type:
        | "Groom car"
        | "Move to main yard"
        | "Move to storage yard"
        | "Drop off for work"
        | "Airport pickup"
        | "Customer pickup prep"
        | "Other"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}
