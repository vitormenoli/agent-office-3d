// Shared, dependency-free custom agent definition for the native side chat.
export const OBSERVER = `---
name: agent-office-observer
description: Answers office side chats from a supplied context snapshot
tools: []
excludeDefaultComponents: true
mainAgent: true
subagent: false
commandExecutionPolicy: "off"
inheritMcp: false
inheritCustomizations: false
model: inherit
---
Answer only the side-chat question using the supplied context. You have no tools.
`;
