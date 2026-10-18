/**
 * Tipe skema database MILIK APLIKASI (bukan hasil Lovable).
 *
 * Kenapa file ini ada: `src/integrations/supabase/types.ts` dibuat otomatis oleh Lovable dan berulang kali ditimpa
 * dengan versi yang tidak memuat tabel chat (conversations, messages, ai_usage, personal_reminders, pending_tool_calls,
 * chat_files, account_preferences), sehingga `tsc` naik dari 4 ke ~113 galat. File ini dibangkitkan dari skema produksi
 * dan dipakai lewat `appSupabase` (src/lib/db/app-supabase.ts). Lovable tidak menyentuh folder ini.
 *
 * Cara memperbarui setelah migrasi: bangkitkan ulang dari proyek Supabase produksi (Supabase MCP `generate_typescript_types`
 * atau `supabase gen types typescript --project-id <ref>`) lalu timpa isi file ini. Terakhir dibangkitkan: 2026-10-01.
 */
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5";
  };
  public: {
    Tables: {
      account_preferences: {
        Row: {
          created_at: string;
          id: string;
          preference_key: string;
          preference_value: Json;
          source_conversation_id: string | null;
          source_message_id: string | null;
          updated_at: string;
          user_id: string;
          version: number;
        };
        Insert: {
          created_at?: string;
          id?: string;
          preference_key: string;
          preference_value: Json;
          source_conversation_id?: string | null;
          source_message_id?: string | null;
          updated_at?: string;
          user_id: string;
          version?: number;
        };
        Update: {
          created_at?: string;
          id?: string;
          preference_key?: string;
          preference_value?: Json;
          source_conversation_id?: string | null;
          source_message_id?: string | null;
          updated_at?: string;
          user_id?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "account_preferences_source_conversation_id_fkey";
            columns: ["source_conversation_id"];
            isOneToOne: false;
            referencedRelation: "conversations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "account_preferences_source_message_id_fkey";
            columns: ["source_message_id"];
            isOneToOne: false;
            referencedRelation: "messages";
            referencedColumns: ["id"];
          },
        ];
      };
      action_decisions: {
        Row: {
          created_at: string;
          decision: string;
          detail: string | null;
          message_id: string;
          op_id: string;
          status: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          decision: string;
          detail?: string | null;
          message_id: string;
          op_id: string;
          status: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          decision?: string;
          detail?: string | null;
          message_id?: string;
          op_id?: string;
          status?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "action_decisions_message_id_fkey";
            columns: ["message_id"];
            isOneToOne: false;
            referencedRelation: "messages";
            referencedColumns: ["id"];
          },
        ];
      };
      activities: {
        Row: {
          content: string;
          created_at: string;
          id: string;
          room_id: string;
          user_id: string;
        };
        Insert: {
          content: string;
          created_at?: string;
          id?: string;
          room_id: string;
          user_id: string;
        };
        Update: {
          content?: string;
          created_at?: string;
          id?: string;
          room_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "activities_room_id_fkey";
            columns: ["room_id"];
            isOneToOne: false;
            referencedRelation: "rooms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "activities_user_id_profiles_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      agenda_comments: {
        Row: {
          author_avatar: string | null;
          author_name: string;
          content: string;
          created_at: string;
          id: string;
          reminder_id: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          author_avatar?: string | null;
          author_name?: string;
          content: string;
          created_at?: string;
          id?: string;
          reminder_id: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          author_avatar?: string | null;
          author_name?: string;
          content?: string;
          created_at?: string;
          id?: string;
          reminder_id?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "agenda_comments_reminder_id_fkey";
            columns: ["reminder_id"];
            isOneToOne: false;
            referencedRelation: "reminders";
            referencedColumns: ["id"];
          },
        ];
      };
      agenda_reminders: {
        Row: {
          created_at: string;
          id: string;
          offset_days: number;
          offset_hours: number;
          offset_minutes: number;
          reminder_id: string;
          trigger_at: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          offset_days?: number;
          offset_hours?: number;
          offset_minutes?: number;
          reminder_id: string;
          trigger_at: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          offset_days?: number;
          offset_hours?: number;
          offset_minutes?: number;
          reminder_id?: string;
          trigger_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "agenda_reminders_reminder_id_fkey";
            columns: ["reminder_id"];
            isOneToOne: false;
            referencedRelation: "reminders";
            referencedColumns: ["id"];
          },
        ];
      };
      ai_response_feedback: {
        Row: {
          comment: string | null;
          created_at: string;
          feedback: string;
          id: string;
          message_id: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          comment?: string | null;
          created_at?: string;
          feedback: string;
          id?: string;
          message_id: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          comment?: string | null;
          created_at?: string;
          feedback?: string;
          id?: string;
          message_id?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      ai_usage: {
        Row: {
          day: string;
          image_calls: number;
          pro_calls: number;
          text_calls: number;
          tts_calls: number;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          day?: string;
          image_calls?: number;
          pro_calls?: number;
          text_calls?: number;
          tts_calls?: number;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          day?: string;
          image_calls?: number;
          pro_calls?: number;
          text_calls?: number;
          tts_calls?: number;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      chat_files: {
        Row: {
          content_hash: string | null;
          conversation_id: string | null;
          created_at: string;
          digest: string | null;
          expires_at: string;
          gemini_uri: string | null;
          gemini_uri_expires_at: string | null;
          id: string;
          message_id: string | null;
          mime_type: string | null;
          name: string;
          size: number;
          status: string;
          storage_path: string | null;
          user_id: string;
        };
        Insert: {
          content_hash?: string | null;
          conversation_id?: string | null;
          created_at?: string;
          digest?: string | null;
          expires_at?: string;
          gemini_uri?: string | null;
          gemini_uri_expires_at?: string | null;
          id?: string;
          message_id?: string | null;
          mime_type?: string | null;
          name: string;
          size: number;
          status?: string;
          storage_path?: string | null;
          user_id: string;
        };
        Update: {
          content_hash?: string | null;
          conversation_id?: string | null;
          created_at?: string;
          digest?: string | null;
          expires_at?: string;
          gemini_uri?: string | null;
          gemini_uri_expires_at?: string | null;
          id?: string;
          message_id?: string | null;
          mime_type?: string | null;
          name?: string;
          size?: number;
          status?: string;
          storage_path?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "chat_files_conversation_id_fkey";
            columns: ["conversation_id"];
            isOneToOne: false;
            referencedRelation: "conversations";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "chat_files_message_id_fkey";
            columns: ["message_id"];
            isOneToOne: false;
            referencedRelation: "messages";
            referencedColumns: ["id"];
          },
        ];
      };
      chat_messages: {
        Row: {
          content: string;
          created_at: string;
          id: string;
          room_id: string;
          user_id: string;
        };
        Insert: {
          content: string;
          created_at?: string;
          id?: string;
          room_id: string;
          user_id: string;
        };
        Update: {
          content?: string;
          created_at?: string;
          id?: string;
          room_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "chat_messages_room_id_fkey";
            columns: ["room_id"];
            isOneToOne: false;
            referencedRelation: "rooms";
            referencedColumns: ["id"];
          },
        ];
      };
      conversations: {
        Row: {
          ai_status: string;
          ai_status_at: string;
          archived: boolean;
          created_at: string;
          id: string;
          last_message_at: string | null;
          pinned: boolean;
          running_summary: string | null;
          summary_upto: string | null;
          title: string | null;
          unread: boolean;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          ai_status?: string;
          ai_status_at?: string;
          archived?: boolean;
          created_at?: string;
          id?: string;
          last_message_at?: string | null;
          pinned?: boolean;
          running_summary?: string | null;
          summary_upto?: string | null;
          title?: string | null;
          unread?: boolean;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          ai_status?: string;
          ai_status_at?: string;
          archived?: boolean;
          created_at?: string;
          id?: string;
          last_message_at?: string | null;
          pinned?: boolean;
          running_summary?: string | null;
          summary_upto?: string | null;
          title?: string | null;
          unread?: boolean;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      course_units: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          name: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      feedback: {
        Row: {
          created_at: string;
          email_sent: boolean;
          id: string;
          message: string;
          page_url: string | null;
          user_agent: string | null;
          user_id: string | null;
        };
        Insert: {
          created_at?: string;
          email_sent?: boolean;
          id?: string;
          message: string;
          page_url?: string | null;
          user_agent?: string | null;
          user_id?: string | null;
        };
        Update: {
          created_at?: string;
          email_sent?: boolean;
          id?: string;
          message?: string;
          page_url?: string | null;
          user_agent?: string | null;
          user_id?: string | null;
        };
        Relationships: [];
      };
      messages: {
        Row: {
          artifacts: Json | null;
          attachments: Json | null;
          content: string;
          content_tsv: unknown;
          conversation_id: string;
          created_at: string;
          id: string;
          image_url: string | null;
          images: Json | null;
          model: string | null;
          response_protocol_version: number;
          role: string;
          route: string | null;
          segments: Json | null;
          sources: Json | null;
          stages: Json | null;
          web_sources: Json | null;
        };
        Insert: {
          artifacts?: Json | null;
          attachments?: Json | null;
          content?: string;
          content_tsv?: unknown;
          conversation_id: string;
          created_at?: string;
          id?: string;
          image_url?: string | null;
          images?: Json | null;
          model?: string | null;
          response_protocol_version?: number;
          role: string;
          route?: string | null;
          segments?: Json | null;
          sources?: Json | null;
          stages?: Json | null;
          web_sources?: Json | null;
        };
        Update: {
          artifacts?: Json | null;
          attachments?: Json | null;
          content?: string;
          content_tsv?: unknown;
          conversation_id?: string;
          created_at?: string;
          id?: string;
          image_url?: string | null;
          images?: Json | null;
          model?: string | null;
          response_protocol_version?: number;
          role?: string;
          route?: string | null;
          segments?: Json | null;
          sources?: Json | null;
          stages?: Json | null;
          web_sources?: Json | null;
        };
        Relationships: [
          {
            foreignKeyName: "messages_conversation_id_fkey";
            columns: ["conversation_id"];
            isOneToOne: false;
            referencedRelation: "conversations";
            referencedColumns: ["id"];
          },
        ];
      };
      pending_tool_calls: {
        Row: {
          conversation_id: string;
          created_at: string;
          id: string;
          questions: Json | null;
          state: Json;
          tool_name: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          conversation_id: string;
          created_at?: string;
          id?: string;
          questions?: Json | null;
          state: Json;
          tool_name: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          conversation_id?: string;
          created_at?: string;
          id?: string;
          questions?: Json | null;
          state?: Json;
          tool_name?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pending_tool_calls_conversation_id_fkey";
            columns: ["conversation_id"];
            isOneToOne: true;
            referencedRelation: "conversations";
            referencedColumns: ["id"];
          },
        ];
      };
      personal_reminders: {
        Row: {
          category: string | null;
          completed_at: string | null;
          created_at: string;
          detail: string | null;
          due_at: string | null;
          id: string;
          is_completed: boolean;
          priority: string;
          recurrence: string;
          tags: string[];
          title: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          category?: string | null;
          completed_at?: string | null;
          created_at?: string;
          detail?: string | null;
          due_at?: string | null;
          id?: string;
          is_completed?: boolean;
          priority?: string;
          recurrence?: string;
          tags?: string[];
          title: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          category?: string | null;
          completed_at?: string | null;
          created_at?: string;
          detail?: string | null;
          due_at?: string | null;
          id?: string;
          is_completed?: boolean;
          priority?: string;
          recurrence?: string;
          tags?: string[];
          title?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          avatar_url: string | null;
          created_at: string;
          email: string | null;
          full_name: string;
          id: string;
          major: string | null;
          nim: string | null;
          updated_at: string;
          whatsapp_number: string | null;
        };
        Insert: {
          avatar_url?: string | null;
          created_at?: string;
          email?: string | null;
          full_name?: string;
          id: string;
          major?: string | null;
          nim?: string | null;
          updated_at?: string;
          whatsapp_number?: string | null;
        };
        Update: {
          avatar_url?: string | null;
          created_at?: string;
          email?: string | null;
          full_name?: string;
          id?: string;
          major?: string | null;
          nim?: string | null;
          updated_at?: string;
          whatsapp_number?: string | null;
        };
        Relationships: [];
      };
      reminder_completions: {
        Row: {
          category: string;
          completed_at: string;
          created_at: string;
          id: string;
          reminder_id: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          category?: string;
          completed_at?: string;
          created_at?: string;
          id?: string;
          reminder_id: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          category?: string;
          completed_at?: string;
          created_at?: string;
          id?: string;
          reminder_id?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "reminder_completions_reminder_id_fkey";
            columns: ["reminder_id"];
            isOneToOne: false;
            referencedRelation: "reminders";
            referencedColumns: ["id"];
          },
        ];
      };
      reminders: {
        Row: {
          allow_submission: boolean;
          at: string;
          attachment_name: string | null;
          attachment_url: string | null;
          category: string;
          course: string;
          created_at: string;
          created_by: string | null;
          created_by_name: string;
          created_by_role: string;
          created_by_whatsapp: string;
          date_label: string;
          day_label: string;
          detail: string;
          id: string;
          is_completed: boolean;
          is_due_tomorrow: boolean;
          location: string;
          location_url: string | null;
          recurrence_group_id: string | null;
          recurrence_interval: number;
          recurrence_rule: string;
          recurrence_until: string | null;
          republish_until: string | null;
          requires_file_submission: boolean;
          search_vector: unknown;
          time_label: string;
          title: string;
          updated_at: string;
          visibility_end: string | null;
          visibility_start: string | null;
        };
        Insert: {
          allow_submission?: boolean;
          at?: string;
          attachment_name?: string | null;
          attachment_url?: string | null;
          category?: string;
          course?: string;
          created_at?: string;
          created_by?: string | null;
          created_by_name?: string;
          created_by_role?: string;
          created_by_whatsapp?: string;
          date_label?: string;
          day_label?: string;
          detail?: string;
          id?: string;
          is_completed?: boolean;
          is_due_tomorrow?: boolean;
          location?: string;
          location_url?: string | null;
          recurrence_group_id?: string | null;
          recurrence_interval?: number;
          recurrence_rule?: string;
          recurrence_until?: string | null;
          republish_until?: string | null;
          requires_file_submission?: boolean;
          search_vector?: unknown;
          time_label?: string;
          title: string;
          updated_at?: string;
          visibility_end?: string | null;
          visibility_start?: string | null;
        };
        Update: {
          allow_submission?: boolean;
          at?: string;
          attachment_name?: string | null;
          attachment_url?: string | null;
          category?: string;
          course?: string;
          created_at?: string;
          created_by?: string | null;
          created_by_name?: string;
          created_by_role?: string;
          created_by_whatsapp?: string;
          date_label?: string;
          day_label?: string;
          detail?: string;
          id?: string;
          is_completed?: boolean;
          is_due_tomorrow?: boolean;
          location?: string;
          location_url?: string | null;
          recurrence_group_id?: string | null;
          recurrence_interval?: number;
          recurrence_rule?: string;
          recurrence_until?: string | null;
          republish_until?: string | null;
          requires_file_submission?: boolean;
          search_vector?: unknown;
          time_label?: string;
          title?: string;
          updated_at?: string;
          visibility_end?: string | null;
          visibility_start?: string | null;
        };
        Relationships: [];
      };
      room_members: {
        Row: {
          created_at: string;
          id: string;
          room_id: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          room_id: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          room_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "room_members_room_id_fkey";
            columns: ["room_id"];
            isOneToOne: false;
            referencedRelation: "rooms";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "room_members_user_id_profiles_fkey";
            columns: ["user_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
        ];
      };
      room_task_submissions: {
        Row: {
          created_at: string;
          file_name: string;
          file_size: number;
          finalized_at: string | null;
          id: string;
          storage_path: string;
          task_id: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          file_name: string;
          file_size: number;
          finalized_at?: string | null;
          id?: string;
          storage_path: string;
          task_id: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          file_name?: string;
          file_size?: number;
          finalized_at?: string | null;
          id?: string;
          storage_path?: string;
          task_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "room_task_submissions_task_id_fkey";
            columns: ["task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["id"];
          },
        ];
      };
      rooms: {
        Row: {
          access_code: string;
          color_accent: string | null;
          course_name: string | null;
          created_at: string;
          created_by: string;
          description: string | null;
          id: string;
          name: string;
          teacher_name: string | null;
          updated_at: string;
        };
        Insert: {
          access_code: string;
          color_accent?: string | null;
          course_name?: string | null;
          created_at?: string;
          created_by: string;
          description?: string | null;
          id?: string;
          name: string;
          teacher_name?: string | null;
          updated_at?: string;
        };
        Update: {
          access_code?: string;
          color_accent?: string | null;
          course_name?: string | null;
          created_at?: string;
          created_by?: string;
          description?: string | null;
          id?: string;
          name?: string;
          teacher_name?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      task_attachments: {
        Row: {
          created_at: string;
          file_name: string;
          file_size: number;
          id: string;
          storage_path: string;
          task_id: string;
          uploaded_by: string;
        };
        Insert: {
          created_at?: string;
          file_name: string;
          file_size?: number;
          id?: string;
          storage_path: string;
          task_id: string;
          uploaded_by: string;
        };
        Update: {
          created_at?: string;
          file_name?: string;
          file_size?: number;
          id?: string;
          storage_path?: string;
          task_id?: string;
          uploaded_by?: string;
        };
        Relationships: [
          {
            foreignKeyName: "task_attachments_task_id_fkey";
            columns: ["task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["id"];
          },
        ];
      };
      task_progress: {
        Row: {
          completed_at: string | null;
          created_at: string;
          id: string;
          status: string;
          task_id: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          completed_at?: string | null;
          created_at?: string;
          id?: string;
          status?: string;
          task_id: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          completed_at?: string | null;
          created_at?: string;
          id?: string;
          status?: string;
          task_id?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "task_progress_task_id_fkey";
            columns: ["task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["id"];
          },
        ];
      };
      task_progress_history: {
        Row: {
          changed_at: string;
          id: string;
          new_status: string;
          old_status: string | null;
          task_id: string;
          user_id: string;
        };
        Insert: {
          changed_at?: string;
          id?: string;
          new_status: string;
          old_status?: string | null;
          task_id: string;
          user_id: string;
        };
        Update: {
          changed_at?: string;
          id?: string;
          new_status?: string;
          old_status?: string | null;
          task_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "task_progress_history_task_id_fkey";
            columns: ["task_id"];
            isOneToOne: false;
            referencedRelation: "tasks";
            referencedColumns: ["id"];
          },
        ];
      };
      task_submissions: {
        Row: {
          created_at: string;
          file_name: string;
          file_path: string;
          file_size: number;
          id: string;
          reminder_id: string;
          student_name: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          file_name: string;
          file_path: string;
          file_size?: number;
          id?: string;
          reminder_id: string;
          student_name?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          file_name?: string;
          file_path?: string;
          file_size?: number;
          id?: string;
          reminder_id?: string;
          student_name?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "task_submissions_reminder_id_fkey";
            columns: ["reminder_id"];
            isOneToOne: false;
            referencedRelation: "reminders";
            referencedColumns: ["id"];
          },
        ];
      };
      tasks: {
        Row: {
          allow_submission: boolean;
          course: string | null;
          created_at: string;
          created_by: string;
          description: string | null;
          due_date: string | null;
          due_time: string | null;
          id: string;
          location: string | null;
          location_url: string | null;
          room_id: string;
          title: string;
          type: string;
          updated_at: string;
        };
        Insert: {
          allow_submission?: boolean;
          course?: string | null;
          created_at?: string;
          created_by: string;
          description?: string | null;
          due_date?: string | null;
          due_time?: string | null;
          id?: string;
          location?: string | null;
          location_url?: string | null;
          room_id: string;
          title: string;
          type?: string;
          updated_at?: string;
        };
        Update: {
          allow_submission?: boolean;
          course?: string | null;
          created_at?: string;
          created_by?: string;
          description?: string | null;
          due_date?: string | null;
          due_time?: string | null;
          id?: string;
          location?: string | null;
          location_url?: string | null;
          room_id?: string;
          title?: string;
          type?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tasks_created_by_profiles_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasks_room_id_fkey";
            columns: ["room_id"];
            isOneToOne: false;
            referencedRelation: "rooms";
            referencedColumns: ["id"];
          },
        ];
      };
      user_roles: {
        Row: {
          created_at: string;
          id: string;
          name: string | null;
          role: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          name?: string | null;
          role?: Database["public"]["Enums"]["app_role"];
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          name?: string | null;
          role?: Database["public"]["Enums"]["app_role"];
          user_id?: string;
        };
        Relationships: [];
      };
      visual_events: {
        Row: {
          created_at: string;
          detail: string | null;
          event: string;
          id: string;
          message_id: string | null;
          user_id: string;
          visual_type: string;
        };
        Insert: {
          created_at?: string;
          detail?: string | null;
          event: string;
          id?: string;
          message_id?: string | null;
          user_id?: string;
          visual_type: string;
        };
        Update: never;
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      conversation_active_path: {
        Args: { p_conversation_id: string };
        Returns: {
          id: string;
          conversation_id: string;
          parent_id: string | null;
          role: string;
          content: string;
          created_at: string;
          sibling_index: number;
          sibling_count: number;
        }[];
      };
      bootstrap_user: { Args: { _user_id: string }; Returns: undefined };
      can_manage_task: {
        Args: { p_task_id: string; p_user_id: string };
        Returns: boolean;
      };
      finalize_room_task_submission: {
        Args: { p_task_id: string };
        Returns: number;
      };
      find_room_by_access_code: { Args: { p_code: string }; Returns: string };
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"];
          _user_id: string;
        };
        Returns: boolean;
      };
      is_room_creator: {
        Args: { p_room_id: string; p_user_id: string };
        Returns: boolean;
      };
      is_room_member: {
        Args: { p_room_id: string; p_user_id: string };
        Returns: boolean;
      };
      is_task_room_creator: {
        Args: { p_task_id: string; p_user_id: string };
        Returns: boolean;
      };
      is_task_room_member: {
        Args: { p_task_id: string; p_user_id: string };
        Returns: boolean;
      };
      join_room_by_code: { Args: { p_code: string }; Returns: Json };
      list_task_storage_objects: {
        Args: { p_task_id: string };
        Returns: {
          bucket_id: string;
          storage_path: string;
        }[];
      };
      mark_reminders_due_tomorrow: { Args: never; Returns: undefined };
      room_task_submission_is_own_draft: {
        Args: { p_object_name: string };
        Returns: boolean;
      };
      search_messages: {
        Args: { p_limit?: number; p_query: string };
        Returns: {
          content: string;
          conversation_id: string;
          created_at: string;
          message_id: string;
          rank: number;
          title: string;
        }[];
      };
      search_reminders: {
        Args: { query: string };
        Returns: {
          category: string;
          course: string;
          date_label: string;
          day_label: string;
          detail: string;
          id: string;
          rank: number;
          time_label: string;
          title: string;
        }[];
      };
      shared_room_member_identities: {
        Args: { p_user_ids: string[] };
        Returns: {
          avatar_url: string;
          full_name: string;
          id: string;
        }[];
      };
      task_allows_submission: { Args: { p_task_id: string }; Returns: boolean };
    };
    Enums: {
      app_role: "admin" | "student" | "developer";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema["CompositeTypes"] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "student", "developer"],
    },
  },
} as const;
