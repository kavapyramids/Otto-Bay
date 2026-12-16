
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "alert_settings": {
                  Row: {
                    "email_car_moved": boolean,"email_flagged": boolean,"email_my_requests": boolean,"email_new_job": boolean,"email_reminders": boolean,"push_car_moved": boolean | null,"push_car_ready": boolean,"push_flagged": boolean,"push_my_requests": boolean,"push_new_job": boolean,"push_reminders": boolean,"staff_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "email_car_moved"?: boolean,"email_flagged"?: boolean,"email_my_requests"?: boolean,"email_new_job"?: boolean,"email_reminders"?: boolean,"push_car_moved"?: boolean | null,"push_car_ready"?: boolean,"push_flagged"?: boolean,"push_my_requests"?: boolean,"push_new_job"?: boolean,"push_reminders"?: boolean,"staff_id": string
                  }
                  Update: {
                    "email_car_moved"?: boolean,"email_flagged"?: boolean,"email_my_requests"?: boolean,"email_new_job"?: boolean,"email_reminders"?: boolean,"push_car_moved"?: boolean | null,"push_car_ready"?: boolean,"push_flagged"?: boolean,"push_my_requests"?: boolean,"push_new_job"?: boolean,"push_reminders"?: boolean,"staff_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "alert_settings_staff_id_fkey"
      columns: ["staff_id"]
isOneToOne: true
      referencedRelation: "staff"
      referencedColumns: ["id"]
    }
                  ]
                },"board_pings": {
                  Row: {
                    "at": string,"id": number
                  }
                  ComputedFields: never
                  Insert: {
                    "at"?: string,"id"?: never
                  }
                  Update: {
                    "at"?: string,"id"?: never
                  }
                  Relationships: [
                    
                  ]
                },"car_note_photos": {
                  Row: {
                    "added_by": string,"created_at": string,"id": string,"note_id": string,"path": string
                  }
                  ComputedFields: never
                  Insert: {
                    "added_by": string,"created_at"?: string,"id"?: string,"note_id": string,"path": string
                  }
                  Update: {
                    "added_by"?: string,"created_at"?: string,"id"?: string,"note_id"?: string,"path"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "car_note_photos_added_by_fkey"
      columns: ["added_by"]
isOneToOne: false
      referencedRelation: "staff"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "car_note_photos_note_id_fkey"
      columns: ["note_id"]
isOneToOne: false
      referencedRelation: "car_notes"
      referencedColumns: ["id"]
    }
                  ]
                },"car_notes": {
                  Row: {
                    "body": string,"created_at": string,"created_by": string,"id": string,"rego": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"created_at"?: string,"created_by": string,"id"?: string,"rego": string
                  }
                  Update: {
                    "body"?: string,"created_at"?: string,"created_by"?: string,"id"?: string,"rego"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "car_notes_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "staff"
      referencedColumns: ["id"]
    }
                  ]
                },"cars": {
                  Row: {
                    "away_note": string | null,"body_type": string | null,"changed_at": string,"colour": string,"make": string,"new_or_used": string | null,"picked_up_at": string | null,"registered": boolean,"rego": string,"slot": string | null,"sold_at": string | null,"sold_from": Database["public"]['Enums']["car_status"] | null,"status": Database["public"]['Enums']["car_status"],"stock_no": string | null,"unavailable": boolean,"yard_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "away_note"?: string | null,"body_type"?: string | null,"changed_at"?: string,"colour": string,"make": string,"new_or_used"?: string | null,"picked_up_at"?: string | null,"registered"?: boolean,"rego": string,"slot"?: string | null,"sold_at"?: string | null,"sold_from"?: Database["public"]['Enums']["car_status"] | null,"status"?: Database["public"]['Enums']["car_status"],"stock_no"?: string | null,"unavailable"?: boolean,"yard_id"?: string | null
                  }
                  Update: {
                    "away_note"?: string | null,"body_type"?: string | null,"changed_at"?: string,"colour"?: string,"make"?: string,"new_or_used"?: string | null,"picked_up_at"?: string | null,"registered"?: boolean,"rego"?: string,"slot"?: string | null,"sold_at"?: string | null,"sold_from"?: Database["public"]['Enums']["car_status"] | null,"status"?: Database["public"]['Enums']["car_status"],"stock_no"?: string | null,"unavailable"?: boolean,"yard_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "cars_colour_fkey"
      columns: ["colour"]
isOneToOne: false
      referencedRelation: "colours"
      referencedColumns: ["name"]
    },{
      foreignKeyName: "cars_yard_id_slot_fkey"
      columns: ["yard_id","slot"]
isOneToOne: true
      referencedRelation: "slots"
      referencedColumns: ["yard_id","code"]
    }
                  ]
                },"colours": {
                  Row: {
                    "added_at": string,"added_by": string | null,"name": string,"paint": string
                  }
                  ComputedFields: never
                  Insert: {
                    "added_at"?: string,"added_by"?: string | null,"name": string,"paint": string
                  }
                  Update: {
                    "added_at"?: string,"added_by"?: string | null,"name"?: string,"paint"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "colours_added_by_fkey"
      columns: ["added_by"]
isOneToOne: false
      referencedRelation: "staff"
      referencedColumns: ["id"]
    }
                  ]
                },"feedback": {
                  Row: {
                    "body": string,"created_at": string | null,"created_on": string,"id": string,"kind": Database["public"]['Enums']["feedback_kind"] | null,"staff_id": string | null,"status": Database["public"]['Enums']["feedback_status"]
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"created_at"?: string | null,"created_on": string,"id"?: string,"kind"?: Database["public"]['Enums']["feedback_kind"] | null,"staff_id"?: string | null,"status"?: Database["public"]['Enums']["feedback_status"]
                  }
                  Update: {
                    "body"?: string,"created_at"?: string | null,"created_on"?: string,"id"?: string,"kind"?: Database["public"]['Enums']["feedback_kind"] | null,"staff_id"?: string | null,"status"?: Database["public"]['Enums']["feedback_status"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "feedback_staff_id_fkey"
      columns: ["staff_id"]
isOneToOne: false
      referencedRelation: "staff"
      referencedColumns: ["id"]
    }
                  ]
                },"feedback_replies": {
                  Row: {
                    "author_id": string,"body": string,"created_at": string,"feedback_id": string,"id": string,"seen_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id": string,"body": string,"created_at"?: string,"feedback_id": string,"id"?: string,"seen_at"?: string | null
                  }
                  Update: {
                    "author_id"?: string,"body"?: string,"created_at"?: string,"feedback_id"?: string,"id"?: string,"seen_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "feedback_replies_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "staff"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "feedback_replies_feedback_id_fkey"
      columns: ["feedback_id"]
isOneToOne: false
      referencedRelation: "feedback"
      referencedColumns: ["id"]
    }
                  ]
                },"push_subscriptions": {
                  Row: {
                    "auth": string,"created_at": string,"device": string,"endpoint": string,"p256dh": string,"staff_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "auth": string,"created_at"?: string,"device"?: string,"endpoint": string,"p256dh": string,"staff_id": string
                  }
                  Update: {
                    "auth"?: string,"created_at"?: string,"device"?: string,"endpoint"?: string,"p256dh"?: string,"staff_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "push_subscriptions_staff_id_fkey"
      columns: ["staff_id"]
isOneToOne: false
      referencedRelation: "staff"
      referencedColumns: ["id"]
    }
                  ]
                },"sections": {
                  Row: {
                    "bays_per_row": number,"facing": Database["public"]['Enums']["facing"],"id": string,"name": string,"prefix": string,"row_count": number,"x": number,"y": number,"yard_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "bays_per_row": number,"facing": Database["public"]['Enums']["facing"],"id"?: string,"name": string,"prefix": string,"row_count": number,"x": number,"y": number,"yard_id": string
                  }
                  Update: {
                    "bays_per_row"?: number,"facing"?: Database["public"]['Enums']["facing"],"id"?: string,"name"?: string,"prefix"?: string,"row_count"?: number,"x"?: number,"y"?: number,"yard_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sections_yard_id_fkey"
      columns: ["yard_id"]
isOneToOne: false
      referencedRelation: "yards"
      referencedColumns: ["id"]
    }
                  ]
                },"slots": {
                  Row: {
                    "code": string,"name": string | null,"section_id": string | null,"vertical": boolean,"x": number,"y": number,"yard_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "code": string,"name"?: string | null,"section_id"?: string | null,"vertical": boolean,"x": number,"y": number,"yard_id": string
                  }
                  Update: {
                    "code"?: string,"name"?: string | null,"section_id"?: string | null,"vertical"?: boolean,"x"?: number,"y"?: number,"yard_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "slots_section_id_fkey"
      columns: ["section_id"]
isOneToOne: false
      referencedRelation: "sections"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "slots_yard_id_fkey"
      columns: ["yard_id"]
isOneToOne: false
      referencedRelation: "yards"
      referencedColumns: ["id"]
    }
                  ]
                },"staff": {
                  Row: {
                    "active": boolean,"id": string,"login": string,"name": string,"rank": number,"role": Database["public"]['Enums']["staff_role"],"shift_status": Database["public"]['Enums']["shift_status"],"team": Database["public"]['Enums']["staff_team"] | null
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"id": string,"login": string,"name": string,"rank": number,"role": Database["public"]['Enums']["staff_role"],"shift_status"?: Database["public"]['Enums']["shift_status"],"team"?: Database["public"]['Enums']["staff_team"] | null
                  }
                  Update: {
                    "active"?: boolean,"id"?: string,"login"?: string,"name"?: string,"rank"?: number,"role"?: Database["public"]['Enums']["staff_role"],"shift_status"?: Database["public"]['Enums']["shift_status"],"team"?: Database["public"]['Enums']["staff_team"] | null
                  }
                  Relationships: [
                    
                  ]
                },"staff_emails": {
                  Row: {
                    "email_ready_alerts": boolean,"self_set_at": string | null,"staff_id": string,"work_email": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "email_ready_alerts"?: boolean,"self_set_at"?: string | null,"staff_id": string,"work_email"?: string | null
                  }
                  Update: {
                    "email_ready_alerts"?: boolean,"self_set_at"?: string | null,"staff_id"?: string,"work_email"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "staff_emails_staff_id_fkey"
      columns: ["staff_id"]
isOneToOne: true
      referencedRelation: "staff"
      referencedColumns: ["id"]
    }
                  ]
                },"staff_prefs": {
                  Row: {
                    "car_columns": (string)[],"staff_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "car_columns": (string)[],"staff_id": string
                  }
                  Update: {
                    "car_columns"?: (string)[],"staff_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "staff_prefs_staff_id_fkey"
      columns: ["staff_id"]
isOneToOne: true
      referencedRelation: "staff"
      referencedColumns: ["id"]
    }
                  ]
                },"task_handovers": {
                  Row: {
                    "at": string,"by_id": string,"from_id": string,"id": string,"note": string | null,"started_at": string,"task_id": string,"to_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "at"?: string,"by_id": string,"from_id": string,"id"?: string,"note"?: string | null,"started_at": string,"task_id": string,"to_id"?: string | null
                  }
                  Update: {
                    "at"?: string,"by_id"?: string,"from_id"?: string,"id"?: string,"note"?: string | null,"started_at"?: string,"task_id"?: string,"to_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "task_handovers_by_id_fkey"
      columns: ["by_id"]
isOneToOne: false
      referencedRelation: "staff"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "task_handovers_from_id_fkey"
      columns: ["from_id"]
isOneToOne: false
      referencedRelation: "staff"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "task_handovers_task_id_fkey"
      columns: ["task_id"]
isOneToOne: false
      referencedRelation: "tasks"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "task_handovers_to_id_fkey"
      columns: ["to_id"]
isOneToOne: false
      referencedRelation: "staff"
      referencedColumns: ["id"]
    }
                  ]
                },"task_log": {
                  Row: {
                    "action": Database["public"]['Enums']["log_action"],"at": string,"id": number,"note": string | null,"rego": string | null,"staff_id": string,"target_staff_id": string | null,"task_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "action": Database["public"]['Enums']["log_action"],"at"?: string,"id"?: never,"note"?: string | null,"rego"?: string | null,"staff_id": string,"target_staff_id"?: string | null,"task_id"?: string | null
                  }
                  Update: {
                    "action"?: Database["public"]['Enums']["log_action"],"at"?: string,"id"?: never,"note"?: string | null,"rego"?: string | null,"staff_id"?: string,"target_staff_id"?: string | null,"task_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "task_log_staff_id_fkey"
      columns: ["staff_id"]
isOneToOne: false
      referencedRelation: "staff"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "task_log_target_staff_id_fkey"
      columns: ["target_staff_id"]
isOneToOne: false
      referencedRelation: "staff"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "task_log_task_id_fkey"
      columns: ["task_id"]
isOneToOne: false
      referencedRelation: "tasks"
      referencedColumns: ["id"]
    }
                  ]
                },"task_photos": {
                  Row: {
                    "path": string,"task_id": string,"uploaded_at": string,"uploaded_by": string
                  }
                  ComputedFields: never
                  Insert: {
                    "path": string,"task_id": string,"uploaded_at"?: string,"uploaded_by": string
                  }
                  Update: {
                    "path"?: string,"task_id"?: string,"uploaded_at"?: string,"uploaded_by"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "task_photos_task_id_fkey"
      columns: ["task_id"]
isOneToOne: false
      referencedRelation: "tasks"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "task_photos_uploaded_by_fkey"
      columns: ["uploaded_by"]
isOneToOne: false
      referencedRelation: "staff"
      referencedColumns: ["id"]
    }
                  ]
                },"tasks": {
                  Row: {
                    "assigned_to": string | null,"back_rego": string | null,"back_to_place": string | null,"back_to_yard": string | null,"created_at": string,"created_by": string,"details": string,"done_by": string | null,"edited_at": string | null,"either_team": boolean,"finish_note": string | null,"finished_at": string | null,"flagged": boolean,"fuel": string | null,"id": string,"move_to_place": string | null,"move_to_yard": string | null,"paused_at": string | null,"priority": Database["public"]['Enums']["task_priority"] | null,"rego": string | null,"scheduled_for": string | null,"sender_team": Database["public"]['Enums']["staff_team"] | null,"start_by": string | null,"started_at": string | null,"status": Database["public"]['Enums']["task_status"],"status_before": Database["public"]['Enums']["car_status"] | null,"team": Database["public"]['Enums']["staff_team"],"type": Database["public"]['Enums']["task_type"]
                  }
                  ComputedFields: never
                  Insert: {
                    "assigned_to"?: string | null,"back_rego"?: string | null,"back_to_place"?: string | null,"back_to_yard"?: string | null,"created_at"?: string,"created_by": string,"details"?: string,"done_by"?: string | null,"edited_at"?: string | null,"either_team"?: boolean,"finish_note"?: string | null,"finished_at"?: string | null,"flagged"?: boolean,"fuel"?: string | null,"id"?: string,"move_to_place"?: string | null,"move_to_yard"?: string | null,"paused_at"?: string | null,"priority"?: Database["public"]['Enums']["task_priority"] | null,"rego"?: string | null,"scheduled_for"?: string | null,"sender_team"?: Database["public"]['Enums']["staff_team"] | null,"start_by"?: string | null,"started_at"?: string | null,"status"?: Database["public"]['Enums']["task_status"],"status_before"?: Database["public"]['Enums']["car_status"] | null,"team"?: Database["public"]['Enums']["staff_team"],"type": Database["public"]['Enums']["task_type"]
                  }
                  Update: {
                    "assigned_to"?: string | null,"back_rego"?: string | null,"back_to_place"?: string | null,"back_to_yard"?: string | null,"created_at"?: string,"created_by"?: string,"details"?: string,"done_by"?: string | null,"edited_at"?: string | null,"either_team"?: boolean,"finish_note"?: string | null,"finished_at"?: string | null,"flagged"?: boolean,"fuel"?: string | null,"id"?: string,"move_to_place"?: string | null,"move_to_yard"?: string | null,"paused_at"?: string | null,"priority"?: Database["public"]['Enums']["task_priority"] | null,"rego"?: string | null,"scheduled_for"?: string | null,"sender_team"?: Database["public"]['Enums']["staff_team"] | null,"start_by"?: string | null,"started_at"?: string | null,"status"?: Database["public"]['Enums']["task_status"],"status_before"?: Database["public"]['Enums']["car_status"] | null,"team"?: Database["public"]['Enums']["staff_team"],"type"?: Database["public"]['Enums']["task_type"]
                  }
                  Relationships: [
                    {
      foreignKeyName: "tasks_assigned_to_fkey"
      columns: ["assigned_to"]
isOneToOne: false
      referencedRelation: "staff"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tasks_back_to_yard_fkey"
      columns: ["back_to_yard"]
isOneToOne: false
      referencedRelation: "yards"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tasks_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "staff"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tasks_move_to_yard_fkey"
      columns: ["move_to_yard"]
isOneToOne: false
      referencedRelation: "yards"
      referencedColumns: ["id"]
    }
                  ]
                },"yard_blocks": {
                  Row: {
                    "h": number,"id": string,"kind": string,"name": string | null,"w": number,"x": number,"y": number,"yard_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "h": number,"id": string,"kind": string,"name"?: string | null,"w": number,"x": number,"y": number,"yard_id": string
                  }
                  Update: {
                    "h"?: number,"id"?: string,"kind"?: string,"name"?: string | null,"w"?: number,"x"?: number,"y"?: number,"yard_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "yard_blocks_yard_id_fkey"
      columns: ["yard_id"]
isOneToOne: false
      referencedRelation: "yards"
      referencedColumns: ["id"]
    }
                  ]
                },"yard_layout_changes": {
                  Row: {
                    "after": NonNullable<Json>,"before": NonNullable<Json>,"log_id": number,"yard_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "after": NonNullable<Json>,"before": NonNullable<Json>,"log_id": number,"yard_id": string
                  }
                  Update: {
                    "after"?: NonNullable<Json>,"before"?: NonNullable<Json>,"log_id"?: number,"yard_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "yard_layout_changes_log_id_fkey"
      columns: ["log_id"]
isOneToOne: true
      referencedRelation: "task_log"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "yard_layout_changes_yard_id_fkey"
      columns: ["yard_id"]
isOneToOne: false
      referencedRelation: "yards"
      referencedColumns: ["id"]
    }
                  ]
                },"yards": {
                  Row: {
                    "id": string,"layout_version": number,"name": string,"sort": number
                  }
                  ComputedFields: never
                  Insert: {
                    "id": string,"layout_version"?: number,"name": string,"sort": number
                  }
                  Update: {
                    "id"?: string,"layout_version"?: number,"name"?: string,"sort"?: number
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            "job_history": {
                  Row: {
                    "asked_by": string | null,"assigned_to": string | null,"at": string | null,"back_rego": string | null,"back_to_place": string | null,"back_to_yard": string | null,"details": string | null,"flagged": boolean | null,"fuel": string | null,"id": string | null,"kind": string | null,"move_to_place": string | null,"move_to_yard": string | null,"moved": (string)[] | null,"note": string | null,"rego": string | null,"sender_team": Database["public"]['Enums']["staff_team"] | null,"team": Database["public"]['Enums']["staff_team"] | null,"type": Database["public"]['Enums']["task_type"] | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                }
          }
          Functions: {
            "add_car":
{ Args: { "p_body_type"?: string,"p_colour": string,"p_make": string,"p_new_or_used": string,"p_note"?: string,"p_registered": boolean,"p_rego": string,"p_slot"?: string,"p_status": string,"p_stock_no": string,"p_yard"?: string }; Returns: undefined
                           },
"add_car_note":
{ Args: { "p_body": string,"p_rego": string }; Returns: string
                           },
"add_car_note_photo":
{ Args: { "p_note": string,"p_path": string }; Returns: undefined
                           },
"add_colour":
{ Args: { "p_name": string,"p_paint": string }; Returns: string
                           },
"add_staff":
{ Args: { "p_id": string,"p_login": string,"p_name": string,"p_role": Database["public"]['Enums']["staff_role"],"p_team"?: Database["public"]['Enums']["staff_team"] }; Returns: undefined
                           },
"add_task_photo":
{ Args: { "p_path": string,"p_task": string }; Returns: undefined
                           },
"can_read_feedback":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"cancel_task":
{ Args: { "p_task": string }; Returns: undefined
                           },
"car_notes_enabled":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"car_notes_for":
{ Args: { "p_rego": string }; Returns: {
              "author_name": string,"body": string,"created_at": string,"id": string,"mine": boolean,"photo_added_by": (string)[],"photo_paths": (string)[]
            }[]
                           },
"car_notes_latest":
{ Args: Record<PropertyKey, never>; Returns: {
              "at": string,"body": string,"rego": string
            }[]
                           },
"car_panel_latest":
{ Args: Record<PropertyKey, never>; Returns: {
              "at": string | null,"author_name": string | null,"body": string | null,"job_type": Database["public"]['Enums']["task_type"] | null,"photo_bucket": string | null,"photo_count": number,"photo_path": string | null,"rego": string,"source": string | null
            }[]
                           },
"car_panel_notes":
{ Args: { "p_rego": string }; Returns: {
              "at": string,"author_name": string,"body": string | null,"id": string,"job_id": string | null,"job_type": Database["public"]['Enums']["task_type"] | null,"mine": boolean,"photo_added_by": (string)[],"photo_paths": (string)[],"source": string
            }[]
                           },
"claim_reminders":
{ Args: { "p_task_ids": (string)[] }; Returns: (string)[]
                           },
"claim_task":
{ Args: { "p_task": string }; Returns: undefined
                           },
"clear_pin":
{ Args: { "p_staff": string }; Returns: undefined
                           },
"create_task":
{ Args: { "p_assigned_to"?: string,"p_choice"?: string,"p_details"?: string,"p_done_by"?: string,"p_priority"?: Database["public"]['Enums']["task_priority"],"p_rego"?: string,"p_scheduled_for"?: string,"p_start_by"?: string,"p_type": Database["public"]['Enums']["task_type"] }; Returns: string
                           } |
{ Args: { "p_assigned_to": string,"p_back_rego": string,"p_back_to_place": string,"p_back_to_yard": string,"p_choice": string,"p_details": string,"p_done_by": string,"p_fuel": string,"p_move_to_place": string,"p_move_to_yard": string,"p_priority": Database["public"]['Enums']["task_priority"],"p_rego": string,"p_scheduled_for": string,"p_start_by": string,"p_team": Database["public"]['Enums']["staff_team"],"p_type": Database["public"]['Enums']["task_type"] }; Returns: string
                           },
"delete_car_note":
{ Args: { "p_note": string }; Returns: (string)[]
                           },
"delete_task_photo":
{ Args: { "p_path": string }; Returns: (string)[]
                           },
"department_report":
{ Args: { "p_from": string,"p_to": string }; Returns: {
              "jobs": number,"receiver_team": Database["public"]['Enums']["staff_team"],"sender_team": Database["public"]['Enums']["staff_team"]
            }[]
                           },
"edit_car":
{ Args: { "p_body_type"?: string,"p_colour": string,"p_key": string,"p_make": string,"p_new_or_used"?: string,"p_note"?: string,"p_registered": boolean,"p_rego": string,"p_slot"?: string,"p_stock_no": string,"p_yard"?: string }; Returns: undefined
                           },
"email_change_confirm":
{ Args: { "p_code_hash": string,"p_ip_hash": string,"p_ip_unknown": boolean,"p_session": string,"p_staff": string }; Returns: {
              "new_email": string,"old_email": string,"outcome": string
            }[]
                           },
"email_change_request":
{ Args: { "p_code_hash": string,"p_email_hash": string,"p_ip_hash": string,"p_ip_unknown": boolean,"p_new_email": string,"p_secret": string,"p_session": string,"p_staff": string }; Returns: {
              "alarm": boolean,"email": string,"outcome": string
            }[]
                           },
"end_sessions":
{ Args: { "p_user": string }; Returns: undefined
                           },
"feedback_items":
{ Args: { "p_mine": boolean }; Returns: {
              "anonymous": boolean,"body": string,"created_at": string,"created_on": string,"id": string,"kind": Database["public"]['Enums']["feedback_kind"],"mine": boolean,"sender_name": string,"status": Database["public"]['Enums']["feedback_status"]
            }[]
                           },
"feedback_reply_items":
{ Args: { "p_mine": boolean }; Returns: {
              "author_name": string,"body": string,"created_at": string,"feedback_id": string,"id": string,"mine": boolean,"seen": boolean
            }[]
                           },
"finish_task":
{ Args: { "p_flagged"?: boolean,"p_note"?: string,"p_task": string }; Returns: undefined
                           } |
{ Args: { "p_back_slot": string,"p_flagged": boolean,"p_fuel": string,"p_note": string,"p_slot": string,"p_task": string }; Returns: undefined
                           },
"issue_temp_password":
{ Args: { "p_email": string,"p_email_hash": string,"p_reissue": boolean,"p_secret": string,"p_staff": string }; Returns: string
                           },
"make_temp_password":
{ Args: { "p_email_hash": string,"p_kind": string,"p_secret": string,"p_staff": string }; Returns: string
                           },
"mark_feedback_seen":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"hand_over":
{ Args: { "p_note": string,"p_task": string,"p_to": string }; Returns: undefined
                           },
"mark_already_groomed":
{ Args: { "p_rego": string }; Returns: undefined
                           },
"mark_picked_up":
{ Args: { "p_rego": string }; Returns: undefined
                           },
"mark_sold":
{ Args: { "p_done_by": string,"p_rego": string,"p_send_groom": boolean }; Returns: string
                           },
"move_car":
{ Args: { "p_from_slot": string,"p_from_yard": string,"p_rego": string,"p_slot": string,"p_yard": string }; Returns: undefined
                           },
"my_sign_in_ways":
{ Args: Record<PropertyKey, never>; Returns: {
              "has_password": boolean,"has_pin": boolean
            }[]
                           },
"password_change":
{ Args: { "p_ip_hash": string,"p_ip_unknown": boolean,"p_new_secret": string,"p_old_secret": string,"p_session": string,"p_staff": string }; Returns: string
                           },
"password_first_use":
{ Args: { "p_email": string,"p_email_hash": string,"p_ip_hash": string,"p_ip_unknown": boolean,"p_new_secret": string,"p_pin_password": string,"p_secret": string }; Returns: {
              "alarm": boolean,"email": string,"outcome": string,"staff_id": string
            }[]
                           },
"password_pin_check":
{ Args: { "p_ip_hash": string,"p_ip_unknown": boolean,"p_pin_password": string,"p_secret": string,"p_staff": string }; Returns: string
                           },
"password_pin_confirm":
{ Args: { "p_secret": string,"p_staff": string }; Returns: boolean
                           },
"password_reset_request":
{ Args: { "p_code_hash": string,"p_email": string,"p_email_hash": string,"p_ip_hash": string,"p_ip_unknown": boolean }; Returns: {
              "alarm": boolean,"email": string,"outcome": string
            }[]
                           },
"password_reset_use":
{ Args: { "p_code_hash": string,"p_email": string,"p_email_hash": string,"p_ip_hash": string,"p_ip_unknown": boolean,"p_new_secret": string }; Returns: {
              "email": string,"outcome": string,"staff_id": string
            }[]
                           },
"password_sign_in":
{ Args: { "p_email": string,"p_email_hash": string,"p_ip_hash": string,"p_ip_unknown": boolean,"p_secret": string }; Returns: {
              "alarm": boolean,"email": string,"outcome": string,"staff_id": string
            }[]
                           },
"password_states":
{ Args: Record<PropertyKey, never>; Returns: {
              "active": boolean,"expires_at": string,"login": string,"state": string,"work_email": string
            }[]
                           },
"pin_change_check":
{ Args: { "p_ip_hash": string,"p_ip_unknown": boolean,"p_new": string,"p_new_pin": string,"p_old": string,"p_old_pin": string,"p_staff": string }; Returns: string
                           },
"pin_in_use":
{ Args: { "p_password": string,"p_pin": string }; Returns: boolean
                           },
"pin_sign_in":
{ Args: { "p_email"?: string,"p_email_hash"?: string,"p_ip_hash": string,"p_ip_unknown": boolean,"p_legacy_pin": string,"p_password": string }; Returns: {
              "alarm": boolean,"email": string,"legacy": boolean,"outcome": string,"staff_id": string
            }[]
                           },
"refuse_password_sign_in":
{ Args: { "event": Json }; Returns: Json
                           },
"release_task":
{ Args: { "p_task": string,"p_to": string }; Returns: undefined
                           },
"remove_car":
{ Args: { "p_note"?: string,"p_rego": string }; Returns: undefined
                           },
"remove_my_pin":
{ Args: { "p_ip_hash": string,"p_ip_unknown": boolean,"p_secret": string,"p_session": string,"p_staff": string }; Returns: string
                           },
"remove_password":
{ Args: { "p_email_hash": string,"p_staff": string }; Returns: undefined
                           },
"remove_push_subscription":
{ Args: { "p_endpoint": string }; Returns: undefined
                           },
"reply_feedback":
{ Args: { "p_body": string,"p_feedback": string }; Returns: undefined
                           },
"save_car":
{ Args: { "p_body_type"?: string,"p_colour": string,"p_is_new"?: boolean,"p_make": string,"p_note"?: string,"p_rego": string,"p_slot"?: string,"p_yard"?: string }; Returns: undefined
                           },
"save_push_subscription":
{ Args: { "p_auth": string,"p_device"?: string,"p_endpoint": string,"p_p256dh": string }; Returns: undefined
                           },
"save_car_details":
{ Args: { "p_body_type": string,"p_colour": string,"p_key": string,"p_make": string,"p_new_or_used": string,"p_registered": boolean,"p_rego": string,"p_stock_no": string }; Returns: undefined
                           },
"save_yard_layout":
{ Args: { "p_name": string,"p_sections": Json,"p_slots": Json,"p_yard": string }; Returns: undefined
                           } |
{ Args: { "p_blocks": Json,"p_name": string,"p_sections": Json,"p_slots": Json,"p_yard": string }; Returns: undefined
                           } |
{ Args: { "p_blocks": Json,"p_name": string,"p_sections": Json,"p_slots": Json,"p_version": number,"p_yard": string }; Returns: undefined
                           },
"send_feedback":
{ Args: { "p_anonymous": boolean,"p_body": string,"p_kind"?: string }; Returns: string
                           },
"set_alert_setting":
{ Args: { "p_on": boolean,"p_setting": string }; Returns: undefined
                           },
"set_car_columns":
{ Args: { "p_columns": (string)[] }; Returns: undefined
                           },
"set_car_flag":
{ Args: { "p_flag": string,"p_on": boolean,"p_rego": string }; Returns: undefined
                           },
"set_car_status":
{ Args: { "p_rego": string,"p_status": Database["public"]['Enums']["car_status"] }; Returns: undefined
                           },
"set_email_ready_alerts":
{ Args: { "p_on": boolean }; Returns: undefined
                           },
"set_feedback_status":
{ Args: { "p_feedback": string,"p_status": string }; Returns: undefined
                           },
"set_shift_status":
{ Args: { "p_status": Database["public"]['Enums']["shift_status"] }; Returns: undefined
                           },
"set_staff_active":
{ Args: { "p_active": boolean,"p_staff": string }; Returns: undefined
                           },
"set_staff_team":
{ Args: { "p_staff": string,"p_team": Database["public"]['Enums']["staff_team"] }; Returns: undefined
                           },
"set_work_email":
{ Args: { "p_email": string,"p_staff": string }; Returns: undefined
                           },
"sign_in_code_request":
{ Args: { "p_code_hash": string,"p_email": string,"p_email_hash": string,"p_ip_hash": string,"p_ip_unknown": boolean }; Returns: {
              "alarm": boolean,"email": string,"outcome": string
            }[]
                           },
"sign_in_code_use":
{ Args: { "p_code_hash": string,"p_email": string,"p_email_hash": string,"p_ip_hash": string,"p_ip_unknown": boolean }; Returns: {
              "email": string,"outcome": string,"staff_id": string
            }[]
                           },
"staff_not_set_up":
{ Args: Record<PropertyKey, never>; Returns: string[]
                           },
"start_task":
{ Args: { "p_task": string }; Returns: undefined
                           },
"unlock_sign_in":
{ Args: { "p_email_hash": string,"p_staff": string }; Returns: undefined
                           },
"update_staff":
{ Args: { "p_name": string,"p_role": Database["public"]['Enums']["staff_role"],"p_staff": string }; Returns: undefined
                           },
"update_task":
{ Args: { "p_assigned_to": string,"p_details": string,"p_done_by": string,"p_expected_edited_at": string,"p_priority": Database["public"]['Enums']["task_priority"],"p_rego": string,"p_start_by": string,"p_task": string }; Returns: undefined
                           } |
{ Args: { "p_assigned_to": string,"p_details": string,"p_done_by": string,"p_expected_edited_at": string,"p_priority": Database["public"]['Enums']["task_priority"],"p_rego": string,"p_scheduled_for": string,"p_start_by": string,"p_task": string }; Returns: undefined
                           } |
{ Args: { "p_assigned_to": string,"p_back_rego": string,"p_back_to_place": string,"p_back_to_yard": string,"p_details": string,"p_done_by": string,"p_expected_edited_at": string,"p_fuel": string,"p_move_to_place": string,"p_move_to_yard": string,"p_priority": Database["public"]['Enums']["task_priority"],"p_rego": string,"p_scheduled_for": string,"p_start_by": string,"p_task": string,"p_team": Database["public"]['Enums']["staff_team"] }; Returns: undefined
                           },
"yard_layout_history":
{ Args: { "p_before"?: number,"p_limit"?: number }; Returns: {
              "after": Json,"at": string,"before": Json,"id": number,"who": string,"yard_id": string
            }[]
                           }
          }
          Enums: {
            "car_status": "needs_groom"|"ready"|"sold"|"on_hold"|"needs_service","facing": "gate"|"left"|"right","feedback_kind": "bug"|"idea"|"like","feedback_status": "received"|"working"|"fixed","log_action": "created"|"sorted_myself"|"started"|"finished"|"cancelled"|"car_saved"|"car_removed"|"edited"|"shift_changed"|"car_status"|"yard_edited"|"photo_added"|"staff_added"|"staff_changed"|"pin_reset"|"claimed"|"reassigned"|"released"|"code_sign_in"|"photo_removed"|"setup_code"|"temp_password"|"password_set"|"sign_in_unlocked"|"car_moved"|"password_reset"|"email_changed"|"car_flag"|"car_picked_up"|"car_registered"|"colour_added"|"paused"|"resumed"|"handed_over"|"already_groomed","shift_status": "on_shift"|"on_break"|"off","staff_role": "groomer"|"sales"|"manager"|"gm"|"admin"|"team_manager"|"mechanic","staff_team": "new_cars"|"used_cars"|"service"|"groomers","task_priority": "low"|"medium"|"high","task_status": "queued"|"in_progress"|"done"|"cancelled","task_type": "Groom car"|"Move to main yard"|"Move to storage yard"|"Drop off for work"|"Airport pickup"|"Customer pickup prep"|"Other"|"Fill tank"|"Move car"|"Service"
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            "car_status": ["needs_groom", "ready", "sold", "on_hold", "needs_service"],"facing": ["gate", "left", "right"],"feedback_kind": ["bug", "idea", "like"],"feedback_status": ["received", "working", "fixed"],"log_action": ["created", "sorted_myself", "started", "finished", "cancelled", "car_saved", "car_removed", "edited", "shift_changed", "car_status", "yard_edited", "photo_added", "staff_added", "staff_changed", "pin_reset", "claimed", "reassigned", "released", "code_sign_in", "photo_removed", "setup_code", "temp_password", "password_set", "sign_in_unlocked", "car_moved", "password_reset", "email_changed", "car_flag", "car_picked_up", "car_registered", "colour_added", "paused", "resumed", "handed_over", "already_groomed"],"shift_status": ["on_shift", "on_break", "off"],"staff_role": ["groomer", "sales", "manager", "gm", "admin", "team_manager", "mechanic"],"staff_team": ["new_cars", "used_cars", "service", "groomers"],"task_priority": ["low", "medium", "high"],"task_status": ["queued", "in_progress", "done", "cancelled"],"task_type": ["Groom car", "Move to main yard", "Move to storage yard", "Drop off for work", "Airport pickup", "Customer pickup prep", "Other", "Fill tank", "Move car", "Service"]
          }
        }
} as const
