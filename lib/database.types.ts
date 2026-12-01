type LinkCodeRow = {
  code: string;
  mc_uuid: string;
  mc_username: string;
  created_at: string;
  expires_at: string;
  used_at: string | null;
};

type KickAccountRow = {
  mc_uuid: string;
  mc_username: string;
  kick_user_id: string;
  kick_username: string;
  profile_picture: string | null;
  access_token_encrypted: string;
  refresh_token_encrypted: string;
  access_token_expires_at: string;
  linked_at: string;
  updated_at: string;
};

export type Database = {
  public: {
    Tables: {
      mc_link_codes: {
        Row: LinkCodeRow;
        Insert: Omit<LinkCodeRow, "created_at" | "used_at"> & {
          created_at?: string;
          used_at?: string | null;
        };
        Update: Partial<LinkCodeRow>;
        Relationships: [];
      };
      kick_accounts: {
        Row: KickAccountRow;
        Insert: KickAccountRow;
        Update: Partial<KickAccountRow>;
        Relationships: [];
      };
      kick_send_limits: {
        Row: { mc_uuid: string; last_sent_at: string };
        Insert: { mc_uuid: string; last_sent_at?: string };
        Update: { mc_uuid?: string; last_sent_at?: string };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      complete_kick_link: {
        Args: {
          p_code: string;
          p_kick_user_id: string;
          p_kick_username: string;
          p_profile_picture: string | null;
          p_access_token_encrypted: string;
          p_refresh_token_encrypted: string;
          p_access_token_expires_at: string;
        };
        Returns: { mc_uuid: string }[];
      };
      claim_kick_send: {
        Args: { p_mc_uuid: string };
        Returns: boolean;
      };
      unlink_kick_account: {
        Args: { p_mc_uuid: string };
        Returns: undefined;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
