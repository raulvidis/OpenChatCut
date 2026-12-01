import type { ReactNode } from 'react';
import { theme } from '../../theme';
import { useT } from '../../i18n/locale';
import { VendorIcon } from './vendorIcons';
import { MuseAccountCard } from './MuseAccountCard';
import { ModelCapabilityEditor } from './ModelCapabilityEditor';
import { SettingsNoteAction } from './SettingsNoteAction.tsx';
import { modelValue, vendorConfigured, type SettingsVendorPage } from './settingsSchema';
import { fieldCardBox, ON, pageNote, pane } from './settingsVendorPane.styles';
import type { FieldCtx } from './settingsVendorPane';

/** Muse backend page: CLI/account status, the model picker and the capability override editor. */
export function MuseVendorPane({ page, hint, ctx, children, rawOverrides, onOverridesChange }: {
  page: SettingsVendorPage; hint: string; ctx: FieldCtx; children: ReactNode;
  rawOverrides: string; onOverridesChange: (value: string) => void;
}) {
  const t = useT();
  const status = ctx.muse.status;
  const statusLabel = !status ? t('Status unknown')
    : !status.installed ? t('CLI not installed')
      : status.account?.loggedIn ? t('Signed in')
        : status.error || ctx.muse.error ? t('Connection error') : t('Signed out');
  const on = vendorConfigured(ctx.status, page, ctx.codex.status, ctx.copilot.status, ctx.claudeCode.status, status);
  const capabilityModelId = (ctx.values.MUSE_MODEL ?? modelValue(ctx.status, 'MUSE_MODEL'))
    || ctx.muse.models.find((model) => model.isDefault)?.id
    || '';
  return (
    <div style={pane}>
      <div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <VendorIcon vendor={page.vendor} size={18} />
          <b style={{ fontSize: 13 }}>{t(page.title)}</b>
          <span style={{ fontSize: 11, color: on ? ON : theme.textDim }}>{statusLabel}</span>
        </div>
        <div style={{ fontSize: 11.5, color: theme.textDim, marginTop: 3, paddingLeft: 26 }}>{t(hint)}</div>
      </div>
      <MuseAccountCard controller={ctx.muse} />
      <section style={fieldCardBox}>
        {page.note && <div style={pageNote}>{t(page.note)}</div>}
        {page.noteAction && <SettingsNoteAction config={page.noteAction} onOpenPage={ctx.openPage} />}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 7, marginTop: page.note ? 9 : 0 }}>
          {children}
        </div>
        {capabilityModelId && (
          <ModelCapabilityEditor backend="muse" provider="meta"
            modelId={capabilityModelId}
            rawOverrides={rawOverrides}
            onChange={onOverridesChange} />
        )}
      </section>
    </div>
  );
}
