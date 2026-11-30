import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { DesktopWindowControlButtons } from '../components/DesktopWindowControls';

const moduleUrl = new URL('./UpstreamUpdateNoticeView.tsx', import.meta.url);
const noticeModule = await import(moduleUrl.href).catch(() => null);

assert.ok(noticeModule, 'App should show a non-blocking upstream version notice');

const { UpstreamUpdateNoticeView } = noticeModule;
const markup = renderToStaticMarkup(
  <div data-dashboard-chrome>
    <UpstreamUpdateNoticeView
      message="A new version of OpenChatCut, V0.2.0, is available (current version V0.1.9). You can download and install it directly."
      actionLabel="Download update"
      closeLabel="Close"
      onAction={() => undefined}
      onDismiss={() => undefined}
    />
    <DesktopWindowControlButtons
      translate={(text) => text}
      onAction={() => undefined}
    />
  </div>,
);

assert.match(markup, /A new version of OpenChatCut, V0\.2\.0/, 'New version notice must clearly state the official product and version');
assert.match(markup, />Download update<\/button>/, 'Desktop new version notice must provide a direct download action');
assert.match(markup, /role="status"/, 'Non-blocking notice should use status semantics');
assert.doesNotMatch(markup, /<a\b/, 'Update entry must go through controlled desktop IPC, not an arbitrary link');
assert.match(markup, /top:50%/, 'Update notice should be vertically centered on the home page');
assert.match(markup, /left:50%/, 'Update notice should be horizontally centered on the home page');
assert.match(markup, /z-index:190/, 'Update notice must sit below the settings dialog to avoid covering settings actions');
assert.match(markup, /transform:translate\(-50%,\s*-50%\)/, 'Update notice should align its own center with the window center');
assert.match(markup, /aria-label="Window controls"/, 'Desktop window controls must be renderable in the same dashboard chrome as the home page update notice');
assert.equal((markup.match(/class="cc-window-control /g) ?? []).length, 3, 'macOS title bar should keep the three window control buttons');


console.log('upstream-update-notice.verify: dashboard-only centered upstream update notice OK');
