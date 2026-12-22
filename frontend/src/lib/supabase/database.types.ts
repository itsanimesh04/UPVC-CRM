export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export interface Database {
  public: {
    Tables: {
      organizations: {
        Row: {
          id: string
          name: string
          slug: string
          settings: Json
          quote_seq: number
          order_seq: number
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          name: string
          slug: string
          settings?: Json
          quote_seq?: number
          order_seq?: number
          created_at?: string
          updated_at?: string
        }
        Update: {
          name?: string
          slug?: string
          settings?: Json
          updated_at?: string
        }
        Relationships: []
      }
      org_memberships: {
        Row: {
          org_id: string
          user_id: string
          role: Database['public']['Enums']['org_role']
          display_name: string
          email: string
          created_at: string
        }
        Insert: {
          org_id: string
          user_id: string
          role?: Database['public']['Enums']['org_role']
          display_name?: string
          email?: string
          created_at?: string
        }
        Update: {
          role?: Database['public']['Enums']['org_role']
          display_name?: string
        }
        Relationships: []
      }
      org_invitations: {
        Row: {
          id: string
          org_id: string
          email: string
          role: Database['public']['Enums']['org_role']
          invited_by: string
          accepted_at: string | null
          expires_at: string
          created_at: string
        }
        Insert: {
          id?: string
          org_id: string
          email: string
          role: Database['public']['Enums']['org_role']
          invited_by: string
          accepted_at?: string | null
          expires_at?: string
          created_at?: string
        }
        Update: {
          accepted_at?: string | null
        }
        Relationships: []
      }
      catalog_masters: {
        Row: {
          org_id: string
          revision: number
          definitions: Json
          lists: Json
          default_list: string
          version: number
          updated_by: string | null
          updated_at: string
        }
        Insert: {
          org_id: string
          revision?: number
          definitions: Json
          lists: Json
          default_list: string
          version?: number
          updated_by?: string | null
          updated_at?: string
        }
        Update: {
          revision?: number
          definitions?: Json
          lists?: Json
          default_list?: string
          version?: number
          updated_by?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      customers: {
        Row: {
          id: string
          org_id: string
          name: string
          phone: string
          email: string
          address: string
          gstin: string
          notes: string
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: {
          id?: string
          org_id: string
          name: string
          phone?: string
          email?: string
          address?: string
          gstin?: string
          notes?: string
          created_by?: string | null
        }
        Update: {
          name?: string
          phone?: string
          email?: string
          address?: string
          gstin?: string
          notes?: string
          updated_at?: string
        }
        Relationships: []
      }
      quotes: {
        Row: {
          id: string
          org_id: string
          customer_id: string
          number: string
          title: string
          quote_date: string
          status: Database['public']['Enums']['quote_status']
          version: number
          book: Json | null
          paper: Json | null
          installation: Json | null
          extras: Json | null
          items: Json
          rates: Json
          adjustments: Json
          computed_totals: Json
          locked_revision_id: string | null
          updated_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: never
        Update: never
        Relationships: []
      }
      quote_revisions: {
        Row: {
          id: string
          org_id: string
          quote_id: string
          revision: number
          label: string
          note: string
          provisional: boolean
          snapshot: Json
          computed_totals: Json
          approval_state: Database['public']['Enums']['revision_approval_state']
          decided_at: string | null
          decided_by: string | null
          decided_by_name: string | null
          decision_note: string | null
          customer_reference: string | null
          created_by: string | null
          created_by_name: string
          created_at: string
        }
        Insert: never
        Update: never
        Relationships: []
      }
      orders: {
        Row: {
          id: string
          org_id: string
          quote_id: string
          revision_id: string | null
          revision_label: string
          order_number: string
          customer_id: string
          title: string
          status: Database['public']['Enums']['order_status']
          due_date: string | null
          po_number: string
          notes: string
          version: number
          snapshot: Json
          computed_totals: Json
          production: Json
          installation: Json | null
          payments: Json
          created_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: never
        Update: never
        Relationships: []
      }
      audit_logs: {
        Row: {
          id: string
          org_id: string
          actor_id: string | null
          action: string
          entity_type: string
          entity_id: string | null
          metadata: Json
          created_at: string
        }
        Insert: never
        Update: never
        Relationships: []
      }
    }
    Views: Record<string, never>
    Functions: {
      create_organization_workspace: {
        Args: { p_name: string; p_settings: Json; p_master: Json }
        Returns: string
      }
      accept_org_invitation: {
        Args: { p_invitation_id: string }
        Returns: string
      }
      decide_quote_revision_atomic: {
        Args: {
          p_org_id: string
          p_quote_id: string
          p_revision_id: string
          p_decision: Database['public']['Enums']['revision_approval_state']
          p_actor_name: string
          p_decision_note: string
          p_customer_ref: string
        }
        Returns: Database['public']['Tables']['quote_revisions']['Row']
      }
      unlock_quote_draft_atomic: {
        Args: { p_org_id: string; p_quote_id: string; p_expected_version: number }
        Returns: Database['public']['Tables']['quotes']['Row']
      }
      update_order_atomic: {
        Args: {
          p_org_id: string
          p_order_id: string
          p_expected_version: number
          p_status: Database['public']['Enums']['order_status']
          p_due_date: string | null
          p_po_number: string
          p_notes: string
          p_production: Json
          p_installation: Json | null
          p_payments: Json
        }
        Returns: Database['public']['Tables']['orders']['Row']
      }
    }
    Enums: {
      org_role: 'owner' | 'admin' | 'estimator' | 'workshop' | 'viewer'
      quote_status: 'draft' | 'quoted' | 'won' | 'lost'
      revision_approval_state: 'pending' | 'approved' | 'rejected' | 'superseded'
      order_status:
        'confirmed' | 'in_production' | 'ready' | 'dispatched' | 'installed' | 'completed' | 'cancelled'
    }
    CompositeTypes: Record<string, never>
  }
}
