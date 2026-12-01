import React, { useState } from 'react';
import { ArrowUpCircle, Building2, ScrollText, ShieldAlert } from 'lucide-react';
import type {
  AuditLog,
  BusinessSettings,
  Profile,
  SystemUpdateRecord,
} from '../types.ts';
import { BusinessSettingsView } from './BusinessSettingsView.tsx';
import { SecurityCenterView } from './SecurityCenterView.tsx';
import { AuditLogView } from './AuditLogView.tsx';
import { SystemUpdatesView } from './SystemUpdatesView.tsx';

export type SystemAdminTab = 'config' | 'security' | 'audit' | 'updates';

interface SystemAdminViewProps {
  initialTab?: SystemAdminTab;
  settings: BusinessSettings;
  profile?: Profile;
  isOwner: boolean;
  isAuditor?: boolean;
  isOnline: boolean;
  auditLogs: AuditLog[];
  onUpdated: (next: BusinessSettings) => void;
  onManageStaff: () => void;
  onFingerprintChanged: () => void;
  onUpdatePublished: (release: SystemUpdateRecord) => void;
  onRefreshDashboard: () => void;
}

export const SystemAdminView: React.FC<SystemAdminViewProps> = ({
  initialTab = 'config',
  settings,
  profile,
  isOwner,
  isAuditor = false,
  isOnline,
  auditLogs,
  onUpdated,
  onManageStaff,
  onFingerprintChanged,
  onUpdatePublished,
  onRefreshDashboard,
}) => {
  const canInspectSecurityAndAudit = isOwner || isAuditor;
  const [activeTab, setActiveTab] = useState<SystemAdminTab>(
    !canInspectSecurityAndAudit && initialTab !== 'config' ? 'config' : initialTab
  );

  const resolvedTab: SystemAdminTab =
    !isOwner && !isAuditor
      ? 'config'
      : isAuditor && (activeTab === 'config' || activeTab === 'updates')
        ? 'security'
        : activeTab;

  return (
    <div className="space-y-6">
      {/* System Administration Navigation Strip */}
      <div className="border border-zinc-800 bg-[#111114] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-[#D4AF37]">
            System Administration · INNOWEAR FASHION COLLECTION IEM
          </p>
          <p className="text-xs text-zinc-400 mt-0.5">
            Business configuration, security policies &amp; incidents, audit trail, and live
            platform releases.
          </p>
        </div>

        <div className="flex flex-wrap items-center border border-zinc-800 bg-[#09090B] p-0.5 text-xs shrink-0">
          {!isAuditor && (
            <button
              type="button"
              onClick={() => setActiveTab('config')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                resolvedTab === 'config'
                  ? 'bg-[#D4AF37] text-[#09090B] font-semibold'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              <Building2 className="h-3.5 w-3.5" />
              <span>Business &amp; Passcode</span>
            </button>
          )}

          {canInspectSecurityAndAudit && (
            <>
              <button
                type="button"
                onClick={() => setActiveTab('security')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  resolvedTab === 'security'
                    ? 'bg-[#D4AF37] text-[#09090B] font-semibold'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                <ShieldAlert className="h-3.5 w-3.5" />
                <span>Security Center</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('audit')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  resolvedTab === 'audit'
                    ? 'bg-[#D4AF37] text-[#09090B] font-semibold'
                    : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                <ScrollText className="h-3.5 w-3.5" />
                <span>Audit Log</span>
              </button>
            </>
          )}

          {isOwner && (
            <button
              type="button"
              onClick={() => setActiveTab('updates')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                resolvedTab === 'updates'
                  ? 'bg-[#D4AF37] text-[#09090B] font-semibold'
                  : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              <ArrowUpCircle className="h-3.5 w-3.5" />
              <span>System Updates</span>
            </button>
          )}
        </div>
      </div>

      {resolvedTab === 'config' && !isAuditor && (
        <BusinessSettingsView
          settings={settings}
          profile={profile}
          isOwner={isOwner}
          isOnline={isOnline}
          onUpdated={onUpdated}
          onManageStaff={onManageStaff}
          onViewAuditLog={isOwner ? () => setActiveTab('audit') : undefined}
          onOpenSystemUpdates={isOwner ? () => setActiveTab('updates') : undefined}
          onFingerprintChanged={onFingerprintChanged}
        />
      )}

      {resolvedTab === 'security' && canInspectSecurityAndAudit && (
        <SecurityCenterView
          isOwner={isOwner}
          isOnline={isOnline}
          onDataChanged={onRefreshDashboard}
          onManageEmployees={isOwner ? onManageStaff : undefined}
        />
      )}

      {resolvedTab === 'audit' && canInspectSecurityAndAudit && (
        <AuditLogView
          isOwner={isOwner}
          canViewReadOnly={isAuditor}
          isOnline={isOnline}
          settings={settings}
          fallbackLogs={auditLogs}
        />
      )}

      {resolvedTab === 'updates' && isOwner && (
        <SystemUpdatesView
          isOwner={isOwner}
          isOnline={isOnline}
          onUpdatePublished={onUpdatePublished}
          onRefreshDashboard={onRefreshDashboard}
        />
      )}
    </div>
  );
};
