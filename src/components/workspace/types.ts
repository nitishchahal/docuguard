import type { LucideIcon } from 'lucide-react';

export type WorkspaceTab =
  | 'query'
  | 'guest_chat'
  | 'knowledge'
  | 'approvals'
  | 'eval'
  | 'observability'
  | 'profile';

export interface WorkspaceNavItem {
  id: WorkspaceTab;
  label: string;
  icon: LucideIcon;
}
