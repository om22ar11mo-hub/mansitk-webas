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
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      sign_words: { Row: { id: string; word: string; takes: Json; created_by: string; status: string; created_at: string }; Insert: { id?: string; word: string; takes: Json; created_by?: string; status?: string; created_at?: string }; Update: Partial<{ id: string; word: string; takes: Json; created_by: string; status: string; created_at: string }>; Relationships: [] }
      activity: {
        Row: {
          created_at: string
          detail: string | null
          event: string
          id: string
          user_id: string | null
        }
        Insert: {
          created_at?: string
          detail?: string | null
          event: string
          id?: string
          user_id?: string | null
        }
        Update: {
          created_at?: string
          detail?: string | null
          event?: string
          id?: string
          user_id?: string | null
        }
        Relationships: []
      }
      admin_ai_messages: {
        Row: {
          actions: string | null
          answered_at: string | null
          created_at: string
          error_text: string | null
          id: string
          question: string
          reply: string | null
          status: string
          user_id: string
        }
        Insert: {
          actions?: string | null
          answered_at?: string | null
          created_at?: string
          error_text?: string | null
          id?: string
          question: string
          reply?: string | null
          status?: string
          user_id: string
        }
        Update: {
          actions?: string | null
          answered_at?: string | null
          created_at?: string
          error_text?: string | null
          id?: string
          question?: string
          reply?: string | null
          status?: string
          user_id?: string
        }
        Relationships: []
      }
      announcements: {
        Row: {
          content: string
          created_at: string
          created_by: string
          id: string
          image_url: string | null
          pinned: boolean
          title: string
          type: string
        }
        Insert: {
          content: string
          created_at?: string
          created_by?: string
          id?: string
          image_url?: string | null
          pinned?: boolean
          title: string
          type?: string
        }
        Update: {
          content?: string
          created_at?: string
          created_by?: string
          id?: string
          image_url?: string | null
          pinned?: boolean
          title?: string
          type?: string
        }
        Relationships: []
      }
      banned_words: {
        Row: {
          created_at: string
          id: string
          word: string
        }
        Insert: {
          created_at?: string
          id?: string
          word: string
        }
        Update: {
          created_at?: string
          id?: string
          word?: string
        }
        Relationships: []
      }
      book_events: {
        Row: {
          book_id: string
          created_at: string
          event_type: string
          id: string
          session_id: string
          user_id: string
        }
        Insert: {
          book_id: string
          created_at?: string
          event_type: string
          id?: string
          session_id?: string
          user_id: string
        }
        Update: {
          book_id?: string
          created_at?: string
          event_type?: string
          id?: string
          session_id?: string
          user_id?: string
        }
        Relationships: []
      }
      books: {
        Row: {
          book_type: string
          created_at: string
          created_by: string
          download_count: number
          file_url: string
          grade: string | null
          id: string
          material_type: string
          note: string | null
          pages: number | null
          section: string | null
          slug: string

          subject: string
          subject_id: string | null
          term: string | null
          title: string
          view_count: number
        }
        Insert: {
          book_type?: string
          created_at?: string
          created_by?: string
          download_count?: number
          file_url: string
          grade?: string | null
          id?: string
          material_type?: string
          note?: string | null
          pages?: number | null
          section?: string | null
          slug?: string

          subject: string
          subject_id?: string | null
          term?: string | null
          title: string
          view_count?: number
        }
        Update: {
          book_type?: string
          created_at?: string
          created_by?: string
          download_count?: number
          file_url?: string
          grade?: string | null
          id?: string
          material_type?: string
          note?: string | null
          pages?: number | null
          section?: string | null
          slug?: string

          subject?: string
          subject_id?: string | null
          term?: string | null
          title?: string
          view_count?: number
        }
        Relationships: []
      }
      chat_messages: {
        Row: {
          created_at: string
          id: string
          name: string
          text: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          name?: string
          text: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          text?: string
          user_id?: string
        }
        Relationships: []
      }
      course_videos: {
        Row: {
          course_id: string
          created_at: string
          id: string
          position: number
          video_id: string
        }
        Insert: {
          course_id: string
          created_at?: string
          id?: string
          position?: number
          video_id: string
        }
        Update: {
          course_id?: string
          created_at?: string
          id?: string
          position?: number
          video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_videos_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "course_videos_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "videos"
            referencedColumns: ["id"]
          },
        ]
      }
      courses: {
        Row: {
          cover_url: string | null
          created_at: string
          description: string | null
          id: string
          position: number
          teacher_id: string
          title: string
          updated_at: string
          grade: string | null
          subject_id: string | null
          section: string | null
          term: string | null
        }
        Insert: {
          cover_url?: string | null
          created_at?: string
          description?: string | null
          id?: string
          position?: number
          teacher_id: string
          title: string
          updated_at?: string
          grade?: string | null
          subject_id?: string | null
          section?: string | null
          term?: string | null
        }
        Update: {
          cover_url?: string | null
          created_at?: string
          description?: string | null
          id?: string
          position?: number
          teacher_id?: string
          title?: string
          updated_at?: string
          grade?: string | null
          subject_id?: string | null
          section?: string | null
          term?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "courses_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "youtube_links"
            referencedColumns: ["id"]
          },
        ]
      }
      direct_messages: {
        Row: {
          created_at: string
          from_admin: boolean
          id: string
          read_at: string | null
          sender_id: string
          student_id: string
          text: string
        }
        Insert: {
          created_at?: string
          from_admin?: boolean
          id?: string
          read_at?: string | null
          sender_id: string
          student_id: string
          text: string
        }
        Update: {
          created_at?: string
          from_admin?: boolean
          id?: string
          read_at?: string | null
          sender_id?: string
          student_id?: string
          text?: string
        }
        Relationships: []
      }
      hadiths: {
        Row: {
          created_at: string
          id: string
          ref: string
          tafsir: string | null
          text: string
        }
        Insert: {
          created_at?: string
          id?: string
          ref: string
          tafsir?: string | null
          text: string
        }
        Update: {
          created_at?: string
          id?: string
          ref?: string
          tafsir?: string | null
          text?: string
        }
        Relationships: []
      }
      materials: {
        Row: {
          course_id: string | null
          created_at: string
          external_file_url: string | null
          file_url: string | null
          id: string
          teacher_id: string | null
          title: string
          video_id: string | null
        }
        Insert: {
          course_id?: string | null
          created_at?: string
          external_file_url?: string | null
          file_url?: string | null
          id?: string
          teacher_id?: string | null
          title: string
          video_id?: string | null
        }
        Update: {
          course_id?: string | null
          created_at?: string
          external_file_url?: string | null
          file_url?: string | null
          id?: string
          teacher_id?: string | null
          title?: string
          video_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "materials_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "materials_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "youtube_links"
            referencedColumns: ["id"]
          },
        ]
      }
      password_reset_requests: {
        Row: {
          attempts: number
          created_at: string
          email: string | null
          id: string
          last_error: string | null
          link_created_at: string | null
          name: string
          note: string | null
          phone: string
          recovery_link: string | null
          request_token: string
          status: string
          updated_at: string
          user_id: string | null
        }
        Insert: {
          attempts?: number
          created_at?: string
          email?: string | null
          id?: string
          last_error?: string | null
          link_created_at?: string | null
          name: string
          note?: string | null
          phone: string
          recovery_link?: string | null
          request_token?: string
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          attempts?: number
          created_at?: string
          email?: string | null
          id?: string
          last_error?: string | null
          link_created_at?: string | null
          name?: string
          note?: string | null
          phone?: string
          recovery_link?: string | null
          request_token?: string
          status?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      private_notes: {
        Row: {
          body: string
          created_at: string
          id: string
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          body?: string
          created_at?: string
          id?: string
          title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          active_session: string | null
          avatar_url: string | null
          banned: boolean
          city: string | null
          created_at: string
          elective: string | null
          governorate: string | null
          grade: string | null
          id: string
          name: string
          phone: string | null
          study_path: string | null
          track: string | null
        }
        Insert: {
          active_session?: string | null
          avatar_url?: string | null
          banned?: boolean
          city?: string | null
          created_at?: string
          elective?: string | null
          governorate?: string | null
          grade?: string | null
          id: string
          name?: string
          phone?: string | null
          study_path?: string | null
          track?: string | null
        }
        Update: {
          active_session?: string | null
          avatar_url?: string | null
          banned?: boolean
          city?: string | null
          created_at?: string
          elective?: string | null
          governorate?: string | null
          grade?: string | null
          id?: string
          name?: string
          phone?: string | null
          study_path?: string | null
          track?: string | null
        }
        Relationships: []
      }
      quiz_attempts: {
        Row: {
          analysis: string | null
          answers: Json
          created_at: string
          id: string
          quiz_id: string
          score: number
          total: number
          user_id: string
          weak_topics: string[]
        }
        Insert: {
          analysis?: string | null
          answers?: Json
          created_at?: string
          id?: string
          quiz_id: string
          score?: number
          total?: number
          user_id: string
          weak_topics?: string[]
        }
        Update: {
          analysis?: string | null
          answers?: Json
          created_at?: string
          id?: string
          quiz_id?: string
          score?: number
          total?: number
          user_id?: string
          weak_topics?: string[]
        }
        Relationships: [
          {
            foreignKeyName: "quiz_attempts_quiz_id_fkey"
            columns: ["quiz_id"]
            isOneToOne: false
            referencedRelation: "quizzes"
            referencedColumns: ["id"]
          },
        ]
      }
      quiz_questions: {
        Row: {
          correct_index: number
          created_at: string
          id: string
          options: string[]
          position: number
          question: string
          quiz_id: string
          topic: string | null
        }
        Insert: {
          correct_index?: number
          created_at?: string
          id?: string
          options: string[]
          position?: number
          question: string
          quiz_id: string
          topic?: string | null
        }
        Update: {
          correct_index?: number
          created_at?: string
          id?: string
          options?: string[]
          position?: number
          question?: string
          quiz_id?: string
          topic?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "quiz_questions_quiz_id_fkey"
            columns: ["quiz_id"]
            isOneToOne: false
            referencedRelation: "quizzes"
            referencedColumns: ["id"]
          },
        ]
      }
      quizzes: {
        Row: {
          course_id: string
          created_at: string
          duration_minutes: number
          id: string
          title: string
        }
        Insert: {
          course_id: string
          created_at?: string
          duration_minutes?: number
          id?: string
          title: string
        }
        Update: {
          course_id?: string
          created_at?: string
          duration_minutes?: number
          id?: string
          title?: string
        }
        Relationships: [
          {
            foreignKeyName: "quizzes_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
        ]
      }
      quran_verses: {
        Row: {
          created_at: string
          id: string
          ref: string
          tafsir: string | null
          text: string
        }
        Insert: {
          created_at?: string
          id?: string
          ref: string
          tafsir?: string | null
          text: string
        }
        Update: {
          created_at?: string
          id?: string
          ref?: string
          tafsir?: string | null
          text?: string
        }
        Relationships: []
      }
      support_tickets: {
        Row: {
          admin_reply: string | null
          created_at: string
          id: string
          message: string
          replied_at: string | null
          status: string
          student_name: string
          subject: string
          user_id: string
        }
        Insert: {
          admin_reply?: string | null
          created_at?: string
          id?: string
          message: string
          replied_at?: string | null
          status?: string
          student_name?: string
          subject: string
          user_id: string
        }
        Update: {
          admin_reply?: string | null
          created_at?: string
          id?: string
          message?: string
          replied_at?: string | null
          status?: string
          student_name?: string
          subject?: string
          user_id?: string
        }
        Relationships: []
      }
      user_presence: {
        Row: {
          created_at: string
          current_page: string | null
          last_seen: string
          online: boolean
          session_started_at: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          current_page?: string | null
          last_seen?: string
          online?: boolean
          session_started_at?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          current_page?: string | null
          last_seen?: string
          online?: boolean
          session_started_at?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      subjects: {
        Row: {
          created_at: string
          id: string
          name: string
        }
        Insert: {
          created_at?: string
          id?: string
          name: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
        }
        Relationships: []
      }
      ai_conversations: {
        Row: {
          created_at: string
          id: string
          title: string
          updated_at: string
          user_id: string
        }
        Insert: {
          created_at?: string
          id?: string
          title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      ai_messages: {
        Row: {
          attachments: Json
          content: string
          conversation_id: string
          created_at: string
          id: string
          role: string
        }
        Insert: {
          attachments?: Json
          content?: string
          conversation_id: string
          created_at?: string
          id?: string
          role: string
        }
        Update: {
          attachments?: Json
          content?: string
          conversation_id?: string
          created_at?: string
          id?: string
          role?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      video_progress: {
        Row: {
          completed: boolean
          course_id: string | null
          duration_seconds: number
          updated_at: string
          user_id: string
          video_id: string
          watched_seconds: number
        }
        Insert: {
          completed?: boolean
          course_id?: string | null
          duration_seconds?: number
          updated_at?: string
          user_id: string
          video_id: string
          watched_seconds?: number
        }
        Update: {
          completed?: boolean
          course_id?: string | null
          duration_seconds?: number
          updated_at?: string
          user_id?: string
          video_id?: string
          watched_seconds?: number
        }
        Relationships: [
          {
            foreignKeyName: "video_progress_course_id_fkey"
            columns: ["course_id"]
            isOneToOne: false
            referencedRelation: "courses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "video_progress_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "videos"
            referencedColumns: ["id"]
          },
        ]
      }
      videos: {
        Row: {
          created_at: string
          downloadable: boolean
          id: string
          kind: string
          teacher_id: string | null
          title: string
          url: string
          grade: string | null
          subject_id: string | null
          section: string | null
          term: string | null
          system: string | null
          year: string | null
          review_type: string | null
          note: string | null
        }
        Insert: {
          created_at?: string
          downloadable?: boolean
          id?: string
          kind?: string
          teacher_id?: string | null
          title: string
          url: string
          grade?: string | null
          subject_id?: string | null
          section?: string | null
          term?: string | null
          system?: string | null
          year?: string | null
          review_type?: string | null
          note?: string | null
        }
        Update: {
          created_at?: string
          downloadable?: boolean
          id?: string
          kind?: string
          teacher_id?: string | null
          title?: string
          url?: string
          grade?: string | null
          subject_id?: string | null
          section?: string | null
          term?: string | null
          system?: string | null
          year?: string | null
          review_type?: string | null
          note?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "videos_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "youtube_links"
            referencedColumns: ["id"]
          },
        ]
      }
      youtube_links: {
        Row: {
          created_at: string
          icon: string
          icon_url: string | null
          id: string
          name: string
          subject: string
          url: string | null
        }
        Insert: {
          created_at?: string
          icon?: string
          icon_url?: string | null
          id?: string
          name: string
          subject: string
          url: string | null
        }
        Update: {
          created_at?: string
          icon?: string
          icon_url?: string | null
          id?: string
          name?: string
          subject?: string
          url?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      set_book_taxonomy: {
        Args: {
          p_book_id: string
          p_grade?: string | null
          p_book_type?: string | null
          p_section?: string | null
          p_subject_name?: string | null
          p_term?: string | null
        }
        Returns: Database["public"]["Tables"]["books"]["Row"]
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      increment_book_download: {
        Args: { _book_id: string }
        Returns: undefined
      }
      increment_book_view: { Args: { _book_id: string }; Returns: undefined }
      is_admin: { Args: never; Returns: boolean }
      set_student_banned: {
        Args: { _banned: boolean; _target: string }
        Returns: undefined
      }
    }
    Enums: {
      app_role: "admin" | "student"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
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
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "student"],
    },
  },
} as const
