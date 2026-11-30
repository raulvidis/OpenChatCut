import { lazy, Suspense, useState, useEffect, useRef, type CSSProperties } from 'react';
import { theme } from '../theme';
import { Icon, type IconName } from './icons';
import { ExportHistory } from './ExportHistory';
import { loadMcpGuideDialog } from './settings/mcpGuideLoader';
import { useT } from '../i18n/locale';
import { invokeAction, bindAction } from '../shortcuts/actionRegistry';
import { DesktopWindowControls } from './DesktopWindowControls';
import { TopBarIconButton } from './TopBarIconButton';

// Lazy, like the dashboard's copy of this dialog. A static import here put the
// whole MCP guide into the editor's eager chunk and made every lazy() built on
// loadMcpGuideDialog ineffective, dashboard included — both top bars have to go
// through the thunk for either to be split.
const McpGuideDialog = lazy(() => loadMcpGuideDialog().then((m) => ({ default: m.McpGuideDialog })));

interface TopBarProps {
  projectId: string;
  projectName: string;
  canUndo: boolean;
  canRedo: boolean;
  exporting?: boolean;
  exportJobCount?: number;
  onHome?: () => void;
  onRename?: (name: string) => void;
}

export function TopBar({ projectName, canUndo, canRedo, exporting, exportJobCount = 0, onHome, onRename }: TopBarProps) {
  const t = useT();
  const isMacDesktop = window.openChatCutDesktop?.platform === 'darwin';
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(projectName);
  const [mcpOpen, setMcpOpen] = useState(false);
  // The settings dialog (and anything else) can summon the MCP guide through the
  // action registry: the Anthropic pane names this panel as the way in for
  // Claude Code subscribers, so it has to be able to actually open it.
  useEffect(() => bindAction('open-mcp-guide', () => setMcpOpen(true)), []);
  const commit = () => { setEditing(false); if (onRename && draft.trim() && draft.trim() !== projectName) onRename(draft.trim()); };

  return (
    <header className={`cc-topbar cc-window-titlebar${isMacDesktop ? ' cc-window-titlebar--mac' : ''}`} style={{ gridColumn: '1 / -1', gridRow: 1, position: 'relative', height: '100%', display: 'flex', alignItems: 'center', padding: '0 6px', borderBottom: `0.5px solid ${theme.border}`, background: theme.panel, gap: 4 }}>
      <DesktopWindowControls />
      {/* home in a rounded chip + a vertical divider */}
      <button className="cc-tip" data-tip={t('Back to projects')} aria-label={t('Back to projects')} onClick={onHome}
        style={{ width: 28, height: 28, background: 'none', border: 'none', borderRadius: 4, cursor: onHome ? 'pointer' : 'default', padding: 0, lineHeight: 0, display: 'grid', placeItems: 'center', color: theme.textDim }}
        onMouseEnter={(e) => { if (onHome) { e.currentTarget.style.color = theme.text; e.currentTarget.style.background = theme.panelAlt; } }}
        onMouseLeave={(e) => { e.currentTarget.style.color = theme.textDim; e.currentTarget.style.background = 'none'; }}>
        <Icon name="home" size={16} />
      </button>
      <span style={{ width: 1, height: 20, background: theme.border, margin: '0 4px' }} />

      {/* center: project title (no collaboration on local single machine, no collaborator users icon)*/}
      <div className="cc-topbar-title" style={{ position: 'absolute', left: '50%', transform: 'translateX(-50%)', display: 'flex', gap: 8, justifyContent: 'center', alignItems: 'center', fontSize: 12, color: theme.text }}>
        {editing ? (
          <input autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={commit}
            onKeyDown={(e) => { if (e.key === 'Enter') commit(); if (e.key === 'Escape') setEditing(false); }}
            style={{ font: 'inherit', fontSize: 14, textAlign: 'center', background: theme.panelAlt, color: theme.text, border: `0.5px solid ${theme.accent}`, borderRadius: 5, padding: '2px 8px', minWidth: 200 }} />
        ) : (
          <span onDoubleClick={() => { if (onRename) { setDraft(projectName); setEditing(true); } }} title={onRename ? t('Double-click to rename') : undefined} style={{ cursor: onRename ? 'text' : 'default' }}>{projectName}</span>
        )}
      </div>

      <div className="cc-topbar-actions">

      {/* right: undo · redo · change log · more · export history · layout · export */}
      <TopBarIconButton icon="undo" label={t('Undo')} onClick={() => invokeAction('undo', undefined, 'toolbar')} disabled={!canUndo} />
      <TopBarIconButton icon="redo" label={t('Redo')} onClick={() => invokeAction('redo', undefined, 'toolbar')} disabled={!canRedo} />
      <span id="cc-agent-change-log-slot" style={{ display: 'contents' }} />
      <TopBarMoreMenu label={t('More')} items={[
        { icon: 'history', label: t('Version History'), run: () => invokeAction('open-history', undefined, 'toolbar') },
        { icon: 'palette', label: t('Design style (brand)'), run: () => invokeAction('open-design', undefined, 'toolbar') },
        { icon: 'keyboard', label: t('Edit keyboard shortcuts'), run: () => invokeAction('keyboard-shortcuts', undefined, 'toolbar') },
        { icon: 'plug', label: t('External agents (MCP)'), run: () => setMcpOpen(true) },
      ]} />
      {/* self-contained: trigger + popover, global export history, zero props */}
      <ExportHistory />
      <TopBarIconButton icon="layoutPanel" label={t('Toggle panel layout')} onClick={() => invokeAction('toggle-layout', undefined, 'toolbar')} />
      <button onClick={() => invokeAction('open-export', undefined, 'toolbar')}
        className="cc-tip cc-tip-r"
        data-tip={exporting ? t('View background export tasks') : t('Export MP4')}
        aria-label={exporting ? t('View background export tasks') : t('Export MP4')}
        style={{ minWidth: 58, height: 24, background: theme.accent, color: theme.onAccent, border: 'none', borderRadius: 5, padding: '0 10px', fontSize: 12, fontWeight: 600, cursor: 'pointer', marginLeft: 6, marginRight: 4 }}>
        {exporting ? t('{n} exports', { n: Math.max(1, exportJobCount) }) : t('Export')}
      </button>
      </div>
      {/* No fallback: a dialog that is still loading shows nothing, exactly as it
          did before it was opened — the same treatment the other overlays get. */}
      <Suspense fallback={null}>
        {mcpOpen && <McpGuideDialog onClose={() => setMcpOpen(false)} />}
      </Suspense>
    </header>
  );
}

interface MoreItem { icon: IconName; label: string; run: () => void }

/** Overflow menu for rarely used top-bar actions; every entry stays one click away. */
function TopBarMoreMenu({ items, label }: { items: MoreItem[]; label: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => { if (e.target instanceof Node && !ref.current?.contains(e.target)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onPointer); document.removeEventListener('keydown', onKey); };
  }, [open]);
  return (
    <span ref={ref} style={{ position: 'relative', display: 'inline-flex' }}>
      <TopBarIconButton icon="more" label={label} onClick={() => setOpen((v) => !v)} />
      {open && (
        <div role="menu" aria-label={label} style={menuStyle}>
          {items.map((item) => (
            <button key={item.label} type="button" role="menuitem" style={menuItemStyle}
              onClick={() => { setOpen(false); item.run(); }}
              onMouseEnter={(e) => { e.currentTarget.style.background = theme.hover; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = 'none'; }}>
              <span style={{ color: theme.textDim, display: 'inline-flex' }}><Icon name={item.icon} size={14} /></span>
              {item.label}
            </button>
          ))}
        </div>
      )}
    </span>
  );
}

const menuStyle: CSSProperties = {
  position: 'absolute', top: 32, right: 0, zIndex: 50, minWidth: 200, padding: 4,
  display: 'flex', flexDirection: 'column', background: theme.panelAlt,
  border: `0.5px solid ${theme.border}`, borderRadius: 8,
  boxShadow: '0 8px 24px rgba(var(--cc-shadow-rgb), 0.32)',
};
const menuItemStyle: CSSProperties = {
  display: 'flex', alignItems: 'center', gap: 8, height: 28, padding: '0 8px',
  background: 'none', border: 'none', borderRadius: 5, color: theme.text,
  fontSize: 12, textAlign: 'left', cursor: 'pointer', whiteSpace: 'nowrap',
};
