// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import type { ReactNode } from 'react';

interface EmptyStateProps {
  icon: ReactNode;
  /** Decorative illustration shown above the title in place of the icon orb. */
  art?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
}

export default function EmptyState({ icon, art, title, description, action }: EmptyStateProps) {
  return (
    <div className="glass-empty-state state-panel">
      {art ?? <div className="state-orb" aria-hidden>{icon}</div>}
      <h3 className="state-title">{title}</h3>
      {description && <p className="state-body">{description}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}
