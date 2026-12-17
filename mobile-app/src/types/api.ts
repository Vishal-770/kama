// Auth types (backend/app/views/auth.py & users.py)
export interface Tokens {
  access_token: string;
  token_type: string;
  expires_in: number;
  refresh_token?: string | null;
}

export interface Profile {
  username: string;
  email: string;
  created_at: string | null;
}

export interface UserProfile extends Profile {
  full_name: string | null;
  phone_number: string | null;
  updated_at: string;
  avatar_url: string | null;
}

export interface SessionInfo {
  id: string;
  client: "web" | "mobile";
  user_agent: string;
  client_ip: string | null;
  created_at: string;
  expires_at: string;
}

// Phase 1 Core Banking types (backend/app/views/banking.py)
export type TransactionCategory = "deposit" | "withdrawal" | "transfer" | "legacy";

export interface Balance {
  balance: number;
  currency: "INR";
}

export interface AccountInfo extends Balance {
  id: number;
  account_number: string;
  owner: string;
  nickname: string | null;
  account_code?: string;
  product_type?: string;
  holder_type?: string;
  kyc_level?: string;
  bank_name?: string;
  branch?: string;
  ifsc?: string;
  min_balance_rule?: number;
  overdraft_limit?: number;
  business_id?: string | null;
  opened_on?: string | null;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface Recipient {
  account_id: number;
  username: string;
  currency: "INR";
}

export interface Preview extends Recipient {
  amount: number;
}

export interface TransferInfo {
  id: number;
  reference_number: string;
  from_account_id: number;
  to_account_id: number;
  amount: number;
  currency: "INR";
  description: string | null;
  status: string;
  created_at: string;
}

export interface Transaction {
  id: number;
  account_id: number;
  currency: "INR";
  amount: number;
  type: "credit" | "debit";
  category: TransactionCategory;
  description: string | null;
  balance_after: number | null;
  transfer_id: number | null;
  reference_number: string | null;
  created_at: string;
}

export interface Page<T> {
  items: T[];
  next_cursor: number | null;
  has_more: boolean;
}

// Phase 2 Everyday Banking types (backend/app/views/*)
export interface SavedRecipient {
  id: number;
  recipient_account_id: number;
  username: string;
  masked_account_number: string;
  nickname: string;
  status: string;
  created_at: string;
}

export interface Dashboard {
  currency: "INR";
  total_balance: number;
  accounts: AccountInfo[];
  recent_transactions: Transaction[];
}

export interface Cashflow {
  currency: "INR";
  from_date: string;
  to_date: string;
  incoming: number;
  simulated_deposits: number;
  outgoing: number;
  net_change: number;
}

export interface Spending {
  currency: "INR";
  from_date: string;
  to_date: string;
  total: number;
  categories: Record<string, number>;
}

export interface Alert {
  id: number;
  event: string;
  entry_id: number;
  created_at: string;
  read_at: string | null;
}

export interface UnreadCount {
  count: number;
}

export interface StatementInfo {
  id: number;
  account_id: number;
  currency: "INR";
  from_date: string;
  to_date: string;
  format: "pdf" | "csv";
  status: string;
  opening_balance: number;
  closing_balance: number;
  created_at: string;
}
