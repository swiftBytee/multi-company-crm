export type OperationMode =
  | "Add"
  | "Edit"
  | "View"
  | "Delete"
  | "Approve"
  | "Confirmed"
  | "Print";

export interface ApiResponse<T> {
  success: boolean;
  message?: string;
  code?: string;
  data: T;
  meta?: {
    total?: number;
    page?: number;
    limit?: number;
    [key: string]: unknown;
  };
  details?: unknown;
}

export interface SelectOption {
  label: string;
  value: string;
  subtitle?: string;
}
