// Privacy boundary shared by the Google hook and server. No prompts, arguments,
// results, transcript paths or raw errors are allowed beyond this module.
export const GOOGLE_EVENTS = {
  antigravity: ['SessionStart', 'PreInvocation', 'PostInvocation', 'PreToolUse', 'PostToolUse', 'Stop'],
  'gemini-cli': ['SessionStart', 'SessionEnd', 'BeforeAgent', 'AfterAgent', 'BeforeTool', 'AfterTool', 'PreCompress', 'Notification'],
};
const id = (v) => typeof v === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(v) ? v : undefined;
const clean = (v, max) => typeof v === 'string' ? v.replace(/[\p{Cc}\p{Cf}]/gu, ' ').trim().slice(0, max) : undefined;

export function sanitizeGoogle(raw, provider, shareFileNames = false) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const agy = provider === 'antigravity';
  const event = agy ? raw.hookEventName : raw.hook_event_name;
  if (!GOOGLE_EVENTS[provider]?.includes(event)) return null;
  const conversation = id(agy ? raw.conversationId : raw.session_id);
  if (!conversation) return null;
  const root = agy && raw.rootConversationId !== undefined ? id(raw.rootConversationId) : conversation;
  if (!root) return null;
  const child = root !== conversation;
  const tool = agy ? raw.toolCall : { name: raw.tool_name, id: raw.tool_use_id, args: raw.tool_input };
  const names = {
    SessionStart: child ? 'SubagentStart' : 'SessionStart', SessionEnd: 'SessionEnd',
    PreInvocation: 'UserPromptSubmit', BeforeAgent: 'UserPromptSubmit',
    PreToolUse: 'PreToolUse', BeforeTool: 'PreToolUse',
    PostToolUse: 'PostToolUse', AfterTool: 'PostToolUse',
    Stop: child ? 'SubagentStop' : 'Stop', AfterAgent: 'Stop', PreCompress: 'PreCompact', Notification: 'Notification',
  };
  // PostInvocation is not a completed turn; the model may call more tools.
  if (!names[event]) return null;
  let name = names[event];
  if (event === 'Stop' && raw.fullyIdle === false && !['ERROR', 'USER_CANCELED'].includes(raw.terminationReason) && !raw.error) return null;
  if (event === 'Stop' && (raw.terminationReason === 'ERROR' || raw.error)) name = 'StopFailure';
  const failure = agy ? typeof raw.error === 'string' && raw.error.length > 0 : raw.tool_response?.error !== undefined;
  if (name === 'PostToolUse' && failure) name = 'PostToolUseFailure';
  if (name === 'PreToolUse' && ['ask_question', 'ask_user', 'ask_permission', 'ask_custom_permission'].includes(tool?.name)) name = 'PermissionRequest';
  /** @type {Record<string, unknown>} */
  const out = { hook_event_name: name, session_id: root };
  if (child) out.agent_id = conversation;
  if (agy && typeof raw.transcriptPath === 'string') {
    const surface = raw.transcriptPath.replaceAll('\\', '/').match(/(?:^|\/)(antigravity(?:-cli|-ide)?)\/brain\//i)?.[1]?.toLowerCase();
    if (surface) out.surface = surface === 'antigravity' ? 'app' : surface === 'antigravity-cli' ? 'cli' : 'ide';
  }
  if (agy && raw.terminationReason === 'USER_CANCELED') {
    out.hook_event_name = 'PostToolUseFailure'; out.is_interrupt = true; out.error_kind = 'interrupted';
  }
  const cwd = clean(raw.cwd || (agy ? raw.workspacePaths?.[0] : undefined), 1024);
  if (cwd) out.cwd = cwd;
  const model = clean(agy ? raw.modelName : raw.model, 100);
  if (model) out.model = model;
  if (typeof tool?.name === 'string' && /^[A-Za-z0-9_.:-]{1,128}$/.test(tool.name)) out.tool_name = tool.name;
  if (id(tool?.id)) out.tool_use_id = tool.id;
  if ((name === 'PostToolUseFailure' || name === 'StopFailure') && !out.is_interrupt) {
    const error = typeof raw.error === 'string' ? raw.error.slice(0, 4000) : '';
    out.error_kind = /permission|denied|forbidden|not allowed|unauthori[sz]ed/i.test(error) ? 'permission'
      : /timeout|timed out|deadline/i.test(error) ? 'timeout'
      : /not found|no such file|ENOENT/i.test(error) ? 'not_found' : 'other';
  }
  if (shareFileNames && /^(read_file|write_file|edit_file|view_file|write_to_file|replace_file_content)$/.test(tool?.name)) {
    const file = tool?.args?.Path ?? tool?.args?.file_path ?? tool?.args?.AbsolutePath ?? tool?.args?.TargetFile;
    if (typeof file === 'string') out.tool_detail = { file: clean(file.split(/[\\/]/).pop(), 120) };
  }
  return out;
}
