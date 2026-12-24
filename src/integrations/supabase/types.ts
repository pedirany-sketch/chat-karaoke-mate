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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      bot_owners: {
        Row: {
          created_at: string
          role: string
          user_id: number
          username: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          role?: string
          user_id: number
          username?: string | null
        }
        Update: {
          created_at?: string
          role?: string
          user_id?: number
          username?: string | null
        }
        Relationships: []
      }
      bot_registrations: {
        Row: {
          bot_id: string
          bot_token: string | null
          last_update_at: string | null
          token_by: string | null
          token_set_at: string | null
          updates_count: number
          username: string | null
          webhook_set_at: string | null
        }
        ComputedFields: never
        Insert: {
          bot_id: string
          bot_token?: string | null
          last_update_at?: string | null
          token_by?: string | null
          token_set_at?: string | null
          updates_count?: number
          username?: string | null
          webhook_set_at?: string | null
        }
        Update: {
          bot_id?: string
          bot_token?: string | null
          last_update_at?: string | null
          token_by?: string | null
          token_set_at?: string | null
          updates_count?: number
          username?: string | null
          webhook_set_at?: string | null
        }
        Relationships: []
      }
      chat_memory: {
        Row: {
          chat_id: number
          created_at: string
          expires_at: string | null
          id: number
          key: string
          source: string
          user_id: number | null
          value: string
        }
        ComputedFields: never
        Insert: {
          chat_id: number
          created_at?: string
          expires_at?: string | null
          id?: number
          key: string
          source?: string
          user_id?: number | null
          value: string
        }
        Update: {
          chat_id?: number
          created_at?: string
          expires_at?: string | null
          id?: number
          key?: string
          source?: string
          user_id?: number | null
          value?: string
        }
        Relationships: []
      }
      distributed_locks: {
        Row: {
          acquired_at: string
          bot_id: string | null
          expires_at: string
          lock_key: string
          meta: NonNullable<Json>
          owner: string
        }
        ComputedFields: never
        Insert: {
          acquired_at?: string
          bot_id?: string | null
          expires_at: string
          lock_key: string
          meta?: NonNullable<Json>
          owner: string
        }
        Update: {
          acquired_at?: string
          bot_id?: string | null
          expires_at?: string
          lock_key?: string
          meta?: NonNullable<Json>
          owner?: string
        }
        Relationships: []
      }
      game_matches: {
        Row: {
          chat_id: number | null
          created_at: string
          ended_at: string | null
          guest_name: string | null
          guest_score: number | null
          guest_user_id: number | null
          host_name: string | null
          host_score: number | null
          host_user_id: number
          id: string
          mode: string
          seed: number
          started_at: string | null
          status: string
          winner_user_id: number | null
        }
        ComputedFields: never
        Insert: {
          chat_id?: number | null
          created_at?: string
          ended_at?: string | null
          guest_name?: string | null
          guest_score?: number | null
          guest_user_id?: number | null
          host_name?: string | null
          host_score?: number | null
          host_user_id: number
          id?: string
          mode?: string
          seed: number
          started_at?: string | null
          status?: string
          winner_user_id?: number | null
        }
        Update: {
          chat_id?: number | null
          created_at?: string
          ended_at?: string | null
          guest_name?: string | null
          guest_score?: number | null
          guest_user_id?: number | null
          host_name?: string | null
          host_score?: number | null
          host_user_id?: number
          id?: string
          mode?: string
          seed?: number
          started_at?: string | null
          status?: string
          winner_user_id?: number | null
        }
        Relationships: []
      }
      game_scores: {
        Row: {
          chat_id: number | null
          created_at: string
          display_name: string | null
          id: number
          score: number
          user_id: number
          wave: number
        }
        ComputedFields: never
        Insert: {
          chat_id?: number | null
          created_at?: string
          display_name?: string | null
          id?: number
          score?: number
          user_id: number
          wave?: number
        }
        Update: {
          chat_id?: number | null
          created_at?: string
          display_name?: string | null
          id?: number
          score?: number
          user_id?: number
          wave?: number
        }
        Relationships: []
      }
      game_tokens: {
        Row: {
          chat_id: number | null
          created_at: string
          display_name: string | null
          expires_at: string
          token: string
          user_id: number
        }
        ComputedFields: never
        Insert: {
          chat_id?: number | null
          created_at?: string
          display_name?: string | null
          expires_at: string
          token: string
          user_id: number
        }
        Update: {
          chat_id?: number | null
          created_at?: string
          display_name?: string | null
          expires_at?: string
          token?: string
          user_id?: number
        }
        Relationships: []
      }
      group_members: {
        Row: {
          chat_id: number
          created_at: string
          first_name: string | null
          is_verified: boolean
          messages_count: number
          muted_until: string | null
          reputation: number
          role: string
          updated_at: string
          user_id: number
          username: string | null
          vc_warns: number
          warns: number
        }
        ComputedFields: never
        Insert: {
          chat_id: number
          created_at?: string
          first_name?: string | null
          is_verified?: boolean
          messages_count?: number
          muted_until?: string | null
          reputation?: number
          role?: string
          updated_at?: string
          user_id: number
          username?: string | null
          vc_warns?: number
          warns?: number
        }
        Update: {
          chat_id?: number
          created_at?: string
          first_name?: string | null
          is_verified?: boolean
          messages_count?: number
          muted_until?: string | null
          reputation?: number
          role?: string
          updated_at?: string
          user_id?: number
          username?: string | null
          vc_warns?: number
          warns?: number
        }
        Relationships: []
      }
      group_settings: {
        Row: {
          ai_enabled: boolean
          ai_threshold: number
          antiflood_enabled: boolean
          antilink_enabled: boolean
          antiraid_enabled: boolean
          antispam_enabled: boolean
          banned_words: string[]
          captcha_enabled: boolean
          chat_id: number
          coop_mode: boolean
          dj_only: boolean
          flood_limit: number
          flood_window: number
          game_enabled: boolean
          locks: NonNullable<Json>
          max_queue: number
          max_warns: number
          memory_enabled: boolean
          memory_ttl_days: number
          mute_minutes: number
          night_mode: boolean
          persona: string
          punish_action: string
          rules_text: string | null
          service_clean: boolean
          strict_mode: boolean
          updated_at: string
          welcome_text: string | null
        }
        ComputedFields: never
        Insert: {
          ai_enabled?: boolean
          ai_threshold?: number
          antiflood_enabled?: boolean
          antilink_enabled?: boolean
          antiraid_enabled?: boolean
          antispam_enabled?: boolean
          banned_words?: string[]
          captcha_enabled?: boolean
          chat_id: number
          coop_mode?: boolean
          dj_only?: boolean
          flood_limit?: number
          flood_window?: number
          game_enabled?: boolean
          locks?: NonNullable<Json>
          max_queue?: number
          max_warns?: number
          memory_enabled?: boolean
          memory_ttl_days?: number
          mute_minutes?: number
          night_mode?: boolean
          persona?: string
          punish_action?: string
          rules_text?: string | null
          service_clean?: boolean
          strict_mode?: boolean
          updated_at?: string
          welcome_text?: string | null
        }
        Update: {
          ai_enabled?: boolean
          ai_threshold?: number
          antiflood_enabled?: boolean
          antilink_enabled?: boolean
          antiraid_enabled?: boolean
          antispam_enabled?: boolean
          banned_words?: string[]
          captcha_enabled?: boolean
          chat_id?: number
          coop_mode?: boolean
          dj_only?: boolean
          flood_limit?: number
          flood_window?: number
          game_enabled?: boolean
          locks?: NonNullable<Json>
          max_queue?: number
          max_warns?: number
          memory_enabled?: boolean
          memory_ttl_days?: number
          mute_minutes?: number
          night_mode?: boolean
          persona?: string
          punish_action?: string
          rules_text?: string | null
          service_clean?: boolean
          strict_mode?: boolean
          updated_at?: string
          welcome_text?: string | null
        }
        Relationships: []
      }
      media_queue: {
        Row: {
          chat_id: number
          created_at: string
          duration_sec: number | null
          id: number
          media_type: string
          position: number
          requested_by: number | null
          requested_by_name: string | null
          source_url: string | null
          status: string
          stream_url: string | null
          title: string
        }
        ComputedFields: never
        Insert: {
          chat_id: number
          created_at?: string
          duration_sec?: number | null
          id?: number
          media_type?: string
          position?: number
          requested_by?: number | null
          requested_by_name?: string | null
          source_url?: string | null
          status?: string
          stream_url?: string | null
          title: string
        }
        Update: {
          chat_id?: number
          created_at?: string
          duration_sec?: number | null
          id?: number
          media_type?: string
          position?: number
          requested_by?: number | null
          requested_by_name?: string | null
          source_url?: string | null
          status?: string
          stream_url?: string | null
          title?: string
        }
        Relationships: []
      }
      member_joins: {
        Row: {
          chat_id: number
          created_at: string
          id: number
          user_id: number
        }
        ComputedFields: never
        Insert: {
          chat_id: number
          created_at?: string
          id?: number
          user_id: number
        }
        Update: {
          chat_id?: number
          created_at?: string
          id?: number
          user_id?: number
        }
        Relationships: []
      }
      msg_activity: {
        Row: {
          chat_id: number
          created_at: string
          id: number
          text_hash: string | null
          user_id: number
        }
        ComputedFields: never
        Insert: {
          chat_id: number
          created_at?: string
          id?: number
          text_hash?: string | null
          user_id: number
        }
        Update: {
          chat_id?: number
          created_at?: string
          id?: number
          text_hash?: string | null
          user_id?: number
        }
        Relationships: []
      }
      pending_captcha: {
        Row: {
          answer: number
          chat_id: number
          created_at: string
          message_id: number | null
          user_id: number
        }
        ComputedFields: never
        Insert: {
          answer: number
          chat_id: number
          created_at?: string
          message_id?: number | null
          user_id: number
        }
        Update: {
          answer?: number
          chat_id?: number
          created_at?: string
          message_id?: number | null
          user_id?: number
        }
        Relationships: []
      }
      player_profiles: {
        Row: {
          display_name: string | null
          level: number
          losses: number
          matches: number
          skin: string
          updated_at: string
          user_id: number
          wins: number
          xp: number
        }
        ComputedFields: never
        Insert: {
          display_name?: string | null
          level?: number
          losses?: number
          matches?: number
          skin?: string
          updated_at?: string
          user_id: number
          wins?: number
          xp?: number
        }
        Update: {
          display_name?: string | null
          level?: number
          losses?: number
          matches?: number
          skin?: string
          updated_at?: string
          user_id?: number
          wins?: number
          xp?: number
        }
        Relationships: []
      }
      player_state: {
        Row: {
          bass: number
          chat_id: number
          current_track_id: number | null
          eq_preset: string
          lights: string
          panel_message_id: number | null
          position_sec: number
          repeat_mode: string
          shuffle: boolean
          speed: number
          status: string
          theme: string
          updated_at: string
          vc_muted: boolean
          volume: number
          worker_seen_at: string | null
        }
        ComputedFields: never
        Insert: {
          bass?: number
          chat_id: number
          current_track_id?: number | null
          eq_preset?: string
          lights?: string
          panel_message_id?: number | null
          position_sec?: number
          repeat_mode?: string
          shuffle?: boolean
          speed?: number
          status?: string
          theme?: string
          updated_at?: string
          vc_muted?: boolean
          volume?: number
          worker_seen_at?: string | null
        }
        Update: {
          bass?: number
          chat_id?: number
          current_track_id?: number | null
          eq_preset?: string
          lights?: string
          panel_message_id?: number | null
          position_sec?: number
          repeat_mode?: string
          shuffle?: boolean
          speed?: number
          status?: string
          theme?: string
          updated_at?: string
          vc_muted?: boolean
          volume?: number
          worker_seen_at?: string | null
        }
        Relationships: []
      }
      security_events: {
        Row: {
          action_taken: string | null
          chat_id: number
          created_at: string
          detail: string | null
          id: number
          kind: string
          risk: number
          user_id: number | null
        }
        ComputedFields: never
        Insert: {
          action_taken?: string | null
          chat_id: number
          created_at?: string
          detail?: string | null
          id?: number
          kind: string
          risk?: number
          user_id?: number | null
        }
        Update: {
          action_taken?: string | null
          chat_id?: number
          created_at?: string
          detail?: string | null
          id?: number
          kind?: string
          risk?: number
          user_id?: number | null
        }
        Relationships: []
      }
      star_payments: {
        Row: {
          amount: number
          chat_id: number | null
          created_at: string
          id: number
          payload: string
          plan: string
          refunded: boolean
          telegram_payment_charge_id: string
          user_id: number
        }
        ComputedFields: never
        Insert: {
          amount: number
          chat_id?: number | null
          created_at?: string
          id?: number
          payload: string
          plan: string
          refunded?: boolean
          telegram_payment_charge_id: string
          user_id: number
        }
        Update: {
          amount?: number
          chat_id?: number | null
          created_at?: string
          id?: number
          payload?: string
          plan?: string
          refunded?: boolean
          telegram_payment_charge_id?: string
          user_id?: number
        }
        Relationships: []
      }
      subscriptions: {
        Row: {
          created_at: string
          expires_at: string
          id: number
          plan: string
          scope: string
          scope_id: number
          source: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          expires_at: string
          id?: number
          plan?: string
          scope: string
          scope_id: number
          source?: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: number
          plan?: string
          scope?: string
          scope_id?: number
          source?: string
          updated_at?: string
        }
        Relationships: []
      }
      tg_groups: {
        Row: {
          assistant_at: string | null
          assistant_error: string | null
          assistant_id: number | null
          assistant_status: string
          chat_id: number
          created_at: string
          is_active: boolean
          title: string | null
          updated_at: string
          username: string | null
          voice_worker_id: string | null
        }
        ComputedFields: never
        Insert: {
          assistant_at?: string | null
          assistant_error?: string | null
          assistant_id?: number | null
          assistant_status?: string
          chat_id: number
          created_at?: string
          is_active?: boolean
          title?: string | null
          updated_at?: string
          username?: string | null
          voice_worker_id?: string | null
        }
        Update: {
          assistant_at?: string | null
          assistant_error?: string | null
          assistant_id?: number | null
          assistant_status?: string
          chat_id?: number
          created_at?: string
          is_active?: boolean
          title?: string | null
          updated_at?: string
          username?: string | null
          voice_worker_id?: string | null
        }
        Relationships: []
      }
      usage_counters: {
        Row: {
          count: number
          day: string
          feature: string
          scope_id: number
        }
        ComputedFields: never
        Insert: {
          count?: number
          day?: string
          feature: string
          scope_id: number
        }
        Update: {
          count?: number
          day?: string
          feature?: string
          scope_id?: number
        }
        Relationships: []
      }
      vc_actions: {
        Row: {
          action: string
          chat_id: number
          created_at: string
          id: number
          payload: NonNullable<Json>
          status: string
          target_user_id: number | null
        }
        ComputedFields: never
        Insert: {
          action: string
          chat_id: number
          created_at?: string
          id?: number
          payload?: NonNullable<Json>
          status?: string
          target_user_id?: number | null
        }
        Update: {
          action?: string
          chat_id?: number
          created_at?: string
          id?: number
          payload?: NonNullable<Json>
          status?: string
          target_user_id?: number | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      acquire_lock: {
        Args: {
          p_bot_id?: string
          p_key: string
          p_meta?: Json
          p_owner: string
          p_ttl_ms: number
        }
        Returns: boolean
      }
      record_bot_delivery: { Args: { p_bot_id: string }; Returns: undefined }
      release_lock: {
        Args: { p_key: string; p_owner: string }
        Returns: boolean
      }
      renew_lock: {
        Args: { p_key: string; p_owner: string; p_ttl_ms: number }
        Returns: boolean
      }
    }
    Enums: {
      [_ in never]: never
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
    Enums: {},
  },
} as const